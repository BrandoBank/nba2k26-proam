/**
 * Impact engine — Next Up Series
 *
 * Every player gets IMP/G: their average per-game impact across the series.
 *
 *   game impact = PTS − 1.10 × (FGA + 0.44 × FTA)
 *               + 0.5 AST + 0.4 REB + 0.75 STL + 0.6 BLK − 1.0 TOV
 *
 * A game the player graded out of counts as −6 — or the box score, if that's
 * even worse. The AI keeps piling up stats after a grade-out, so the line can't
 * be trusted to help, but a grade-out never makes a bad game look better.
 * One −6 drags the average down hard enough that ELITE is out of reach.
 *
 * Tiers come from IMP/G (cutoffs fitted to the commissioner's hand ratings):
 *   ELITE ≥ +5.25 · STRONG ≥ +2.25 · SOLID ≥ −2 · below that G TIER
 * Small samples: a player who missed games can't be ELITE (capped at STRONG);
 * a one-game player in a longer series is SOLID. A SOLID at ≤ +1.5 is flagged
 * CLOSE CALL.
 *
 * MVP: the best IMP/G on the team that won the series. A tied series has no MVP.
 */

export const WEIGHTS = { fga: 1.10, fta: 0.44, ast: 0.5, reb: 0.4, stl: 0.75, blk: 0.6, tov: 1.0 }
export const GRADE_OUT_IMPACT = -6
export const CUTOFFS = { ELITE: 5.25, STRONG: 2.25, SOLID: -2 }
export const CLOSE_CALL = 1.5

const round1 = n => Math.round(n * 10) / 10

/** Impact of one game_stats row. */
export function gameImpact(r) {
  const w = WEIGHTS
  const box = (r.pts || 0) - w.fga * ((r.fga || 0) + w.fta * (r.fta || 0))
    + w.ast * (r.ast || 0) + w.reb * (r.reb || 0) + w.stl * (r.stl || 0)
    + w.blk * (r.blk || 0) - w.tov * (r.tov || 0)
  return r.graded_out ? Math.min(GRADE_OUT_IMPACT, box) : box
}

/** Which side won the series: 'our', 'opp', or null for a tie / no games. */
export function winnerSide(series) {
  const a = series?.our_wins || 0, b = series?.opp_wins || 0
  return a > b ? 'our' : b > a ? 'opp' : null
}

/** Columns the engine needs from game_stats. */
export const GAME_STAT_COLS = 'game_id,player_id,pts,reb,ast,stl,blk,tov,fga,fta,graded_out'

function tierFor(impG, gp, maxGP) {
  let tier = impG >= CUTOFFS.ELITE ? 'ELITE' : impG >= CUTOFFS.STRONG ? 'STRONG' : impG >= CUTOFFS.SOLID ? 'SOLID' : 'G_TIER'
  if (tier === 'ELITE' && gp < maxGP) tier = 'STRONG'
  return tier
}

/**
 * playerStats: rows from series_player_stats (one per player in the series).
 * gameRows:    game_stats rows for the series, with GAME_STAT_COLS.
 * winner:      winnerSide(series).
 */
export function computeImpactScores(playerStats, gameRows = [], winner = null) {
  if (!playerStats || playerStats.length === 0) return []

  const byPlayer = {}
  for (const r of gameRows || []) (byPlayer[r.player_id] ||= []).push(r)

  const players = playerStats.map(p => {
    const games = byPlayer[p.player_id] || []
    const gp = games.length || p.gp || 0
    const total = games.reduce((n, r) => n + gameImpact(r), 0)
    return {
      ...p,
      gp,
      graded_out_games: games.filter(r => r.graded_out).length,
      imp_raw: gp > 0 ? total / gp : 0,
    }
  })
  const maxGP = Math.max(...players.map(p => p.gp))

  for (const p of players) {
    p.imp_g = round1(p.imp_raw)
    p.impact_score = p.imp_g
    p.graded_out = p.graded_out_games > 0
    p.tier = maxGP > 1 && p.gp === 1 && !p.graded_out ? 'SOLID' : tierFor(p.imp_g, p.gp, maxGP)
  }

  players.sort((a, b) => b.imp_raw - a.imp_raw)

  const seen = {}
  for (const p of players) p.rank_in_tier = (seen[p.tier] = (seen[p.tier] || 0) + 1)

  // MVP: best IMP/G on the winning team (exact value, so rounding can't tie);
  // none for a tied series. players is already sorted best-first.
  const mvp = winner ? players.find(p => p.primary_side === winner) : null
  for (const p of players) p.is_mvp = p === mvp

  for (const p of players) {
    const tags = []
    if (p.graded_out) tags.push('GRADED OUT')
    if (p.is_swing) tags.push('SWING')
    if (maxGP > 0 && p.gp < maxGP) tags.push(`GP:${p.gp}`)
    if (p.tier === 'SOLID' && p.imp_g <= CLOSE_CALL) tags.push('CLOSE CALL')
    p.tags = tags
  }

  for (const p of players) {
    const notes = []
    const sign = p.imp_g > 0 ? '+' : ''
    notes.push(`${sign}${p.imp_g} impact per game`)
    if (p.graded_out) notes.push(`graded out of ${p.graded_out_games} game${p.graded_out_games > 1 ? 's' : ''} (counted as ${GRADE_OUT_IMPACT})`)
    else if ((p.fg_pct || 0) >= 55 && (p.total_fga || 0) > 5) notes.push(`${(p.fg_pct).toFixed(1)}% shooting`)
    else if ((p.fg_pct || 0) <= 35 && (p.total_fga || 0) > 5) notes.push(`struggled at ${(p.fg_pct || 0).toFixed(1)}% from the field`)
    else if ((p.apg || 0) >= 6) notes.push(`${p.apg} APG`)
    if (p.gp < maxGP) notes.push(`${p.gp} of ${maxGP} games`)
    p.impact_note_prompt = notes.join(', ') + '.'
  }

  return players
}

// Tier label helpers for UI use
// SOLID is stored in DB; displayed as ROLE PLAYER in the UI
export const TIER_LABELS = {
  ELITE: 'ELITE',
  STRONG: 'STRONG',
  SOLID: 'ROLE PLAYER',
  G_TIER: 'G TIER',
}

export const tierLabel = (tier) => TIER_LABELS[tier] ?? tier

/** IMP/G for display: +6.2, 0.0, −1.4 */
export const fmtImpact = (n) => {
  const v = Number(n || 0)
  return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1)
}

export const TIER_ORDER = ['ELITE', 'STRONG', 'SOLID', 'G_TIER']
