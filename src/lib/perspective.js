// Results from the viewer's point of view.
//
// Every series and game is stored from Team A's side ("our_*"). Teams reshuffle
// each series, so that's only right for whoever was on Team A. These helpers
// flip the numbers for a viewer who played on Team B, and fall back to a
// neutral "who won" view for visitors and anyone who didn't play in it.
//
// side: 'our' | 'opp' | undefined — from useAuth().mySides[series.id]

const teamName = (series, s) =>
  (s === 'our' ? series?.our_team_name : series?.opp_team_name) || (s === 'our' ? 'Team A' : 'Team B')

/**
 * { mine, wins, losses, result: 'W'|'L'|'T'|null, label, winnerName }
 * mine=false → neutral: wins/losses are winner–loser and result is null.
 */
export function seriesOutcome(series, side) {
  const a = series?.our_wins || 0
  const b = series?.opp_wins || 0
  const winner = a > b ? 'our' : b > a ? 'opp' : null
  const winnerName = winner ? teamName(series, winner) : null
  if (side === 'our' || side === 'opp') {
    const wins = side === 'our' ? a : b
    const losses = side === 'our' ? b : a
    const result = wins > losses ? 'W' : wins < losses ? 'L' : 'T'
    return { mine: true, wins, losses, result, label: `${wins}–${losses} ${result}`, winnerName }
  }
  const label = winner ? `${winnerName} ${Math.max(a, b)}–${Math.min(a, b)}` : `Tied ${a}–${b}`
  return { mine: false, wins: Math.max(a, b), losses: Math.min(a, b), result: null, label, winnerName }
}

/**
 * { mine, result: 'W'|'L'|null, score, oppScore, winnerName }
 * Neutral view lists the winning score first.
 */
export function gameOutcome(game, series, side) {
  const ours = game?.our_score ?? 0
  const theirs = game?.opp_score ?? 0
  const ourWon = game?.our_result === 'W'
  const winnerName = teamName(series, ourWon ? 'our' : 'opp')
  if (side === 'our') return { mine: true, result: ourWon ? 'W' : 'L', score: ours, oppScore: theirs, winnerName }
  if (side === 'opp') return { mine: true, result: ourWon ? 'L' : 'W', score: theirs, oppScore: ours, winnerName }
  return { mine: false, result: null, score: Math.max(ours, theirs), oppScore: Math.min(ours, theirs), winnerName }
}
