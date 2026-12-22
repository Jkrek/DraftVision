/* What happens to a player once a team drafts him: his NFL number, and where
   he lands on next season's depth chart. Pure; data is /api/mock-teams. */

/* NFL numbering rules by position. */
const span = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const SKILL = [...span(0, 49), ...span(80, 89)];
const LINE = span(50, 79);
const FRONT = [...LINE, ...span(90, 99)];
const BACKER = [...span(0, 59), ...span(90, 99)];
const RULES = {
  QB: span(0, 19), RB: SKILL, FB: SKILL, WR: SKILL, TE: SKILL,
  OL: LINE, OT: LINE, OG: LINE, T: LINE, G: LINE, C: LINE, IOL: LINE,
  DL: FRONT, DT: FRONT, NT: FRONT, DE: FRONT,
  EDGE: BACKER, LB: BACKER, ILB: BACKER, OLB: BACKER, MLB: BACKER,
  CB: span(0, 49), S: span(0, 49), FS: span(0, 49), SS: span(0, 49), DB: span(0, 49),
  K: [...span(0, 49), ...span(90, 99)], PK: [...span(0, 49), ...span(90, 99)], P: [...span(0, 49), ...span(90, 99)],
};

/* His college number when the rules allow it and nobody has it; otherwise the
   next free one that ends in the same digit, then the next free one at all.
   `taken` maps number -> who wears it. Returns { number, holder }: holder is
   who kept him out of his own number, or null. */
export function rookieNumber(player, taken = {}) {
  const allowed = RULES[(player.position || '').toUpperCase()] || span(0, 99);
  const want = player.jersey == null || player.jersey === '' ? null : Number(player.jersey);
  const free = allowed.filter((n) => !taken[n]);
  if (!free.length) return { number: want, holder: null };
  if (want !== null && free.includes(want)) return { number: want, holder: null };
  const same = want === null ? [] : free.filter((n) => n % 10 === want % 10);
  let pool = same.length ? same : free;
  // Tight ends who change go to the 80s when they can.
  if (player.position === 'TE' && pool.some((n) => n >= 80)) pool = pool.filter((n) => n >= 80);
  const near = want === null ? 0 : want;
  const number = pool.reduce((a, b) => (Math.abs(b - near) < Math.abs(a - near) ? b : a));
  return { number, holder: (want !== null && allowed.includes(want) && taken[want]) || null };
}

/* Depth-chart spots a rookie is never slotted into unless he plays them. */
const PACKAGE = { FB: true, NB: true };

const lastSeason = (p, season) => p.ends != null && p.ends <= season;

/* Fold a team's picks onto its depth chart. Each rookie goes to the spot in
   his position group whose starter's contract ends first (the cheaper starter
   on a tie). He starts when that contract is up after this season; otherwise
   he sits second. Returns { spots, landed }: landed maps pick number ->
   { pos, starts, over, until } with `over` the man he replaces or backs up. */
export function rookieChart(team, picks, season) {
  const spots = ((team && team.spots) || []).map((s) => ({ ...s, players: s.players.slice() }));
  const landed = {};
  for (const pk of picks) {
    const pos = (pk.player.position || '').toUpperCase();
    const open = spots.filter((s) => s.group === pk.needGroup && (!PACKAGE[s.pos] || s.pos === pos)
      && !(s.players[0] || {}).rookie);
    const exact = open.filter((s) => s.pos === pos);
    const from = exact.length ? exact : open;
    if (!from.length) {
      // Every starter there is already a rookie: he backs one of them up.
      const full = spots.find((s) => s.group === pk.needGroup && !PACKAGE[s.pos]);
      if (!full) continue;
      full.players.splice(1, 0, { name: pk.player.name, rookie: pk.pick, id: pk.player.espn_id });
      landed[pk.pick] = { pos: full.pos, starts: false, over: full.players[0].name, until: null };
      continue;
    }
    const key = (s) => [s.players[0].ends == null ? 9999 : s.players[0].ends, s.players[0].apy || 0];
    const spot = from.reduce((a, b) => {
      const [x, y] = [key(a), key(b)];
      return y[0] < x[0] || (y[0] === x[0] && y[1] < x[1]) ? b : a;
    });
    const starter = spot.players[0];
    const starts = lastSeason(starter, season);
    spot.players.splice(starts ? 0 : 1, 0, { name: pk.player.name, rookie: pk.pick, id: pk.player.espn_id });
    landed[pk.pick] = { pos: spot.pos, starts, over: starter.name, until: starter.ends };
  }
  return { spots, landed };
}

/* One sentence for the reveal. */
export function landedText(at, season) {
  if (!at) return null;
  if (at.starts) return `${at.over}’s contract ends after this season, so the job is open.`;
  if (at.until == null) return `He starts out behind ${at.over}.`;
  if (at.until === season + 1) return `He sits behind ${at.over} for a year. That contract ends after ${at.until}.`;
  return `He starts out behind ${at.over}, who is signed through ${at.until}.`;
}

/* Every pick's NFL number, in draft order, so two rookies on one team never
   share one. Map of pick number -> { number, holder }. */
export function dressPicks(picks, teams) {
  const taken = {};
  const out = {};
  for (const pk of picks) {
    if (!taken[pk.team]) taken[pk.team] = { ...((teams && teams[pk.team]) || {}).numbers };
    const worn = rookieNumber(pk.player, taken[pk.team]);
    if (worn.number !== null) taken[pk.team][worn.number] = pk.player.name;
    out[pk.pick] = worn;
  }
  return out;
}

export function numberText(player, worn, nick) {
  if (!worn || worn.number === null || player.jersey == null || player.jersey === '') return null;
  if (worn.number === Number(player.jersey)) return `He keeps No. ${worn.number}.`;
  if (worn.holder) return `${worn.holder} already wears No. ${player.jersey} for the ${nick}, so he takes ${worn.number}.`;
  return `NFL rules do not allow No. ${player.jersey} at his position, so he takes ${worn.number}.`;
}
