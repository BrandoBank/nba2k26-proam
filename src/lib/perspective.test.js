import { describe, it, expect } from 'vitest'
import { seriesOutcome, gameOutcome } from './perspective'
import { computeImpactScores, winnerSide } from './ranking'

const series = { our_wins: 1, opp_wins: 3, our_team_name: 'Team A', opp_team_name: 'Team B' }

describe('seriesOutcome', () => {
  it('shows a Team A player their own loss', () => {
    expect(seriesOutcome(series, 'our')).toMatchObject({ mine: true, wins: 1, losses: 3, result: 'L', label: '1–3 L' })
  })
  it('shows a Team B player their win', () => {
    expect(seriesOutcome(series, 'opp')).toMatchObject({ mine: true, wins: 3, losses: 1, result: 'W', label: '3–1 W' })
  })
  it('gives visitors the winner', () => {
    expect(seriesOutcome(series)).toMatchObject({ mine: false, result: null, label: 'Team B 3–1' })
  })
  it('calls a level series a tie', () => {
    expect(seriesOutcome({ our_wins: 1, opp_wins: 1 }).label).toBe('Tied 1–1')
  })
})

describe('gameOutcome', () => {
  const game = { our_score: 50, opp_score: 39, our_result: 'W' }
  it('flips score and result for Team B', () => {
    expect(gameOutcome(game, series, 'opp')).toMatchObject({ result: 'L', score: 39, oppScore: 50 })
  })
  it('keeps Team A as stored', () => {
    expect(gameOutcome(game, series, 'our')).toMatchObject({ result: 'W', score: 50, oppScore: 39 })
  })
})

describe('series winner gets the MVP', () => {
  const line = (player_id, pts) => ({ player_id, pts, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, fga: 0, fta: 0 })
  const stats = [
    { player_id: 'a', primary_side: 'our' },
    { player_id: 'b', primary_side: 'opp' },
  ]
  it('picks the MVP from Team B when Team B won', () => {
    const out = computeImpactScores(stats, [line('a', 12), line('b', 10)], winnerSide(series))
    expect(out.find(p => p.is_mvp).player_id).toBe('b')
  })
  it('winnerSide handles ties and empty series', () => {
    expect(winnerSide({ our_wins: 2, opp_wins: 2 })).toBe(null)
    expect(winnerSide(null)).toBe(null)
  })
})
