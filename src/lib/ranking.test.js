import { describe, it, expect } from 'vitest'
import { computeImpactScores, gameImpact, fmtImpact, GRADE_OUT_IMPACT } from './ranking.js'

/** A game_stats row with every stat at zero. */
const line = (player_id, o = {}) => ({
  player_id, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fga: 0, fta: 0, graded_out: false, ...o,
})
/** A series_player_stats row. */
const stat = (player_id, primary_side = 'our', o = {}) => ({ player_id, primary_side, is_swing: false, ...o })
/** n games of the same line for one player. */
const games = (player_id, n, o) => Array.from({ length: n }, () => line(player_id, o))
const byId = (out, id) => out.find(p => p.player_id === id)

describe('gameImpact', () => {
  it('applies the method weights', () => {
    // 20 − 1.10×(14 + 0.44×5) + 0.5×6 + 0.4×5 + 0.75×2 + 0.6×1 − 1×3
    const r = line('a', { pts: 20, fga: 14, fta: 5, ast: 6, reb: 5, stl: 2, blk: 1, tov: 3 })
    expect(gameImpact(r)).toBeCloseTo(20 - 1.1 * (14 + 2.2) + 3 + 2 + 1.5 + 0.6 - 3, 6)
  })
  it('counts a graded-out game as −6 however good the box score looks', () => {
    expect(gameImpact(line('a', { pts: 40, fga: 15, graded_out: true }))).toBe(GRADE_OUT_IMPACT)
    expect(GRADE_OUT_IMPACT).toBe(-6)
  })
  it('keeps a graded-out box score that is already worse than −6', () => {
    // 6 pts on 2-of-11 with 6 turnovers ≈ −12.1 before the grade-out
    expect(gameImpact(line('a', { pts: 6, fga: 11, tov: 6, graded_out: true }))).toBeCloseTo(6 - 12.1 - 6, 6)
  })
})

describe('computeImpactScores', () => {
  it('returns an empty list for no players', () => {
    expect(computeImpactScores([])).toEqual([])
    expect(computeImpactScores(null)).toEqual([])
  })

  it('averages per-game impact into IMP/G and stores it as impact_score', () => {
    const rows = [line('a', { pts: 10 }), line('a', { pts: 4 })]
    const [p] = computeImpactScores([stat('a')], rows, 'our')
    expect(p.imp_g).toBe(7)
    expect(p.impact_score).toBe(7)
    expect(p.gp).toBe(2)
  })

  it('assigns tiers from IMP/G cutoffs', () => {
    const rows = [...games('e', 4, { pts: 6 }), ...games('s', 4, { pts: 3 }), ...games('r', 4, { pts: 0 }), ...games('g', 4, { pts: -3, tov: 3 })]
    const out = computeImpactScores(['e', 's', 'r', 'g'].map(id => stat(id)), rows, 'our')
    expect(out.map(p => [p.player_id, p.tier])).toEqual([['e', 'ELITE'], ['s', 'STRONG'], ['r', 'SOLID'], ['g', 'G_TIER']])
  })

  it('flags a SOLID at +1.5 or below as a close call', () => {
    const rows = [...games('a', 2, { pts: 1 }), ...games('b', 2, { pts: 2 })]
    const out = computeImpactScores([stat('a'), stat('b')], rows, 'our')
    expect(byId(out, 'a').tags).toContain('CLOSE CALL')
    expect(byId(out, 'b').tags).not.toContain('CLOSE CALL')
  })

  it('caps a player who missed games at STRONG', () => {
    const rows = [...games('full', 4, { pts: 1 }), ...games('part', 3, { pts: 10 })]
    const part = byId(computeImpactScores([stat('full'), stat('part')], rows, 'our'), 'part')
    expect(part.tier).toBe('STRONG')
    expect(part.tags).toContain('GP:3')
  })

  it('makes a one-game player SOLID in a longer series', () => {
    const rows = [...games('full', 4), line('one', { pts: 20 })]
    expect(byId(computeImpactScores([stat('full'), stat('one')], rows, 'our'), 'one').tier).toBe('SOLID')
  })

  describe('grade-outs', () => {
    it('are not an automatic G Tier — one bad game is averaged in', () => {
      // three +10 games and a grade-out: (30 − 6) / 4 = +6, still averaged, but tagged
      const rows = [...games('a', 3, { pts: 10 }), line('a', { pts: 30, graded_out: true })]
      const [p] = computeImpactScores([stat('a')], rows, 'our')
      expect(p.imp_g).toBe(6)
      expect(p.tier).not.toBe('G_TIER')
      expect(p.tags).toContain('GRADED OUT')
    })
    it('make ELITE very hard to reach', () => {
      // +8 a game is ELITE on its own; one grade-out in four drags it to +4.5
      const clean = computeImpactScores([stat('a')], games('a', 4, { pts: 8 }), 'our')[0]
      const go = computeImpactScores([stat('a')], [...games('a', 3, { pts: 8 }), line('a', { graded_out: true })], 'our')[0]
      expect(clean.tier).toBe('ELITE')
      expect(go.imp_g).toBe(4.5)
      expect(go.tier).toBe('STRONG')
    })
    it('leave a one-game player who graded out in G Tier', () => {
      const rows = [...games('full', 4), line('one', { graded_out: true })]
      expect(byId(computeImpactScores([stat('full'), stat('one')], rows, 'our'), 'one').tier).toBe('G_TIER')
    })
  })

  describe('MVP', () => {
    const rows = [...games('ourBest', 2, { pts: 8 }), ...games('theirBest', 2, { pts: 12 }), ...games('theirOther', 2, { pts: 3 })]
    const stats = [stat('ourBest', 'our'), stat('theirBest', 'opp'), stat('theirOther', 'opp')]

    it('goes to the best IMP/G on the winning team, never the losing team', () => {
      expect(computeImpactScores(stats, rows, 'our').filter(p => p.is_mvp).map(p => p.player_id)).toEqual(['ourBest'])
      expect(computeImpactScores(stats, rows, 'opp').filter(p => p.is_mvp).map(p => p.player_id)).toEqual(['theirBest'])
    })
    it('goes to one player even when two round to the same IMP/G', () => {
      const r = [line('x', { pts: 5.32 }), line('y', { pts: 5.26 })]
      const out = computeImpactScores([stat('x'), stat('y')], r, 'our')
      expect(out.map(p => p.imp_g)).toEqual([5.3, 5.3])
      expect(out.filter(p => p.is_mvp).map(p => p.player_id)).toEqual(['x'])
    })
    it('is not given for a tied series', () => {
      expect(computeImpactScores(stats, rows, null).some(p => p.is_mvp)).toBe(false)
    })
  })

  it('numbers players within each tier from 1, best first', () => {
    const rows = [...games('a', 2, { pts: 3 }), ...games('b', 2, { pts: 4 })]
    const out = computeImpactScores([stat('a'), stat('b')], rows, 'our')
    expect(out.map(p => [p.player_id, p.rank_in_tier])).toEqual([['b', 1], ['a', 2]])
  })

  it('does not mutate its input', () => {
    const s = [stat('a')]
    const before = JSON.stringify(s)
    computeImpactScores(s, games('a', 2, { pts: 5 }), 'our')
    expect(JSON.stringify(s)).toBe(before)
  })
})

describe('fmtImpact', () => {
  it('signs the number', () => {
    expect(fmtImpact(6.2)).toBe('+6.2')
    expect(fmtImpact(-1.44)).toBe('−1.4')
    expect(fmtImpact(0)).toBe('0.0')
    expect(fmtImpact(null)).toBe('0.0')
  })
})
