/* Words and grouping for the draft board. No React in here. */

// Photos with the background removed, keyed by ESPN id. To add one, save it as
// public/images/players/<espn id>.webp and list the id. Everyone else gets his
// ESPN headshot.
const PHOTOS = new Set(['5079629', '5079689', '4870906', '5219834', '5141684', '5197065']);

export const hasPhoto = (id) => PHOTOS.has(String(id));

export function photoFor(id) {
  if (!id) return null;
  return hasPhoto(id)
    ? `${process.env.PUBLIC_URL}/images/players/${id}.webp`
    : `https://a.espncdn.com/i/headshots/college-football/players/full/${id}.png`;
}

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
  if (p.may_go_undrafted) return `${p.pick_lo} to undrafted`;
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
