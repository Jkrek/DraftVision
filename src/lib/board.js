/* Words and grouping for the draft board. No React in here. */

const POSITIONS = {
  QB: ['Quarterback', 'QB'], RB: ['Running back', 'RB'], FB: ['Fullback', 'RB'],
  WR: ['Wide receiver', 'WR'], TE: ['Tight end', 'TE'],
  OL: ['Offensive line', 'OL'], OT: ['Offensive tackle', 'OL'], OG: ['Offensive guard', 'OL'],
  G: ['Offensive guard', 'OL'], C: ['Center', 'OL'], IOL: ['Interior line', 'OL'],
  DL: ['Defensive line', 'DL'], DT: ['Defensive tackle', 'DL'], NT: ['Nose tackle', 'DL'],
  DE: ['Defensive end', 'DL'], EDGE: ['Edge rusher', 'DL'],
  LB: ['Linebacker', 'LB'], ILB: ['Inside linebacker', 'LB'], OLB: ['Outside linebacker', 'LB'],
  CB: ['Cornerback', 'DB'], S: ['Safety', 'DB'], FS: ['Free safety', 'DB'],
  SS: ['Strong safety', 'DB'], DB: ['Defensive back', 'DB'],
};

export const GROUPS = [
  ['QB', 'Quarterbacks'], ['RB', 'Running backs'], ['WR', 'Receivers'], ['TE', 'Tight ends'],
  ['OL', 'Offensive line'], ['DL', 'Defensive line'], ['LB', 'Linebackers'], ['DB', 'Secondary'],
];

export const positionName = (pos) => (POSITIONS[pos] || [pos])[0];
export const positionGroup = (pos) => (POSITIONS[pos] || [null, pos])[1];

const TWO_WORD_NICKNAMES = /\s(Crimson Tide|Sun Devils|Red Wolves|Black Knights|Golden Bears|Blue Hens|Blue Devils|Yellow Jackets|Rainbow Warriors|Fighting Illini|Golden Flashes|Ragin' Cajuns|Thundering Herd|Blue Raiders|Golden Gophers|Tar Heels|Mean Green|Fighting Irish|Nittany Lions|Scarlet Knights|Golden Eagles|Horned Frogs|Red Raiders|Green Wave|Golden Hurricane|Demon Deacons|Wolf Pack)$/;

/* "Ohio State Buckeyes" → "Ohio State" */
export function schoolName(team) {
  const t = team || '';
  const cut = t.replace(TWO_WORD_NICKNAMES, '');
  return cut !== t ? cut : t.replace(/\s\S+$/, '') || t;
}

/* "Ellis Robinson IV" → ["Ellis", "Robinson IV"] */
export function splitName(name) {
  const parts = (name || '').split(' ');
  if (parts.length < 2) return ['', name || ''];
  const suffix = /^(Jr\.?|Sr\.?|II|III|IV|V)$/.test(parts[parts.length - 1]) && parts.length > 2 ? 2 : 1;
  return [parts.slice(0, -suffix).join(' '), parts.slice(-suffix).join(' ')];
}

export function rangeText(p) {
  if (p.pick_lo == null || p.pick_lo > 257) return p.may_go_undrafted ? 'Undrafted' : null;
  if (p.may_go_undrafted || p.pick_hi > 257) return `${p.pick_lo} to undrafted`;
  return p.pick_lo === p.pick_hi ? String(p.pick_lo) : `${p.pick_lo} to ${p.pick_hi}`;
}

const STATUS = {
  declared: 'Declared for the draft.',
  returning: 'Going back to school.',
  undecided: 'Has not announced a decision.',
};
export const statusText = (s) => STATUS[s] || '';

/* One sentence on what the price did to his spot. */
export function marketText(p) {
  const m = p.market;
  if (!m) return '';
  const gap = m.chance - m.model_chance;
  const alone = p.model_rank > 100 ? 'outside the top 100' : `at ${p.model_rank}`;
  if (Math.abs(gap) <= 12 || p.model_rank === p.board_rank) {
    return m.chance >= 50 ? 'Traders and the model agree that he goes early.' : 'Traders and the model see him about the same way.';
  }
  return gap > 0
    ? `Traders like him more than the model does. The model alone had him ${alone}.`
    : `Traders doubt he goes that early. The model alone had him ${alone}.`;
}

/* The players in one order, numbered, in bands of ten. */
export function inBands(players, order, size) {
  const key = order === 'jared' ? 'jared_rank' : 'board_rank';
  const list = players
    .filter((p) => p[key] != null)
    .sort((a, b) => a[key] - b[key])
    .slice(0, size)
    .map((p, i) => ({ ...p, slot: i + 1 }));
  const bands = [];
  for (let i = 0; i < list.length; i += 10) bands.push({ yard: i + 10, players: list.slice(i, i + 10) });
  return bands;
}

/* Rows from the two endpoints, in the shape the pages draw. */
export const fromField = (r, teams) => ({
  name: r[0], team: teams[r[1]][0], teamId: teams[r[1]][1], position: r[2], draftClass: r[3],
  chance: r[4], jersey: r[5], id: r[6], line: r[7],
});

export const fromBoard = (p) => ({
  name: p.name, team: p.team, teamId: p.espn_team_id, position: p.position, draftClass: p.draft_class,
  chance: p.success_probability, jersey: p.jersey, id: p.espn_id, rank: p.board_rank, model_rank: p.model_rank,
  jaredRank: p.jared_rank, market: p.market, status: p.status || p.draft_status, slug: p.slug,
  pick_lo: p.pick_lo, pick_hi: p.pick_hi, may_go_undrafted: p.may_go_undrafted,
});

/* "37%", and "<1%" for the thousands who would otherwise round to 0 or 1. */
export const pct = (v) => (Number(v) < 1 ? '<1%' : `${Math.round(Number(v))}%`);

export const slugOf = (name, team) => `${name}-${team}`.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');

/* His weekly line (dv_field.encode) as an SVG path and a sentence, or null
   when he has stayed put. `now` is today's chance, exact where the line is
   rounded. */
export function driveOf(line, dates, now) {
  const at = [...(line || '')].map((c, i) => [i, c === ' ' ? null : (c.charCodeAt(0) - 35) / 0.9]).filter((a) => a[1] != null);
  if (at.length < 3) return null;
  if (now != null) at[at.length - 1][1] = now;
  const vals = at.map((a) => a[1]);
  const lo = Math.max(0, Math.min(...vals) - 6);
  const hi = Math.min(100, Math.max(...vals) + 6);
  const x = (i) => (i / (line.length - 1)) * 740 + 10;
  const y = (v) => 100 - ((v - lo) / (hi - lo)) * 88;
  const path = at.map((a, k) => `${k ? 'L' : 'M'}${x(a[0]).toFixed(1)} ${y(a[1]).toFixed(1)}`).join('');
  const [x0, x1] = [x(at[0][0]), x(at[at.length - 1][0])];
  const moved = Math.round(vals[vals.length - 1] - vals[0]);
  const since = dates[at[0][0]]
    ? new Date(`${dates[at[0][0]]}T12:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric' }) : 'the start of the season';
  return {
    path,
    area: `${path}L${x1.toFixed(1)} 112L${x0.toFixed(1)} 112Z`,
    box: `${(x0 - 2).toFixed(1)} 0 ${(x1 - x0 + 4).toFixed(1)} 112`,
    text: moved === 0 ? `Back where he was on ${since}`
      : `${moved > 0 ? 'Up' : 'Down'} ${Math.abs(moved)} ${Math.abs(moved) === 1 ? 'yard' : 'yards'} since ${since}`,
  };
}
