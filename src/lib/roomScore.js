// Scenario utility, not a recalibrated probability. Missing contract evidence gets no bonus.
export function roomScore(players, weight) {
  return players.map((p, index) => ({...p, index, utility:p.success_probability + weight*p.pressure}))
    .sort((a,b) => b.utility - a.utility || a.index - b.index);
}
