/* Player photos. One table, used by every page that shows a player.

   cutout  public/images/players/<id>.webp   background removed; stands on the goal line
   action  public/images/action/<id>.webp    the full photo

   To add a player: save the file(s) under his ESPN id and add a line here.
   Anyone not listed gets his ESPN headshot. */
const BASE = `${process.env.PUBLIC_URL || ''}/images`;

const PLAYERS = {
  5079720: { slug: 'jeremiah-smith-ohio-state-buckeyes', cutout: true, action: true, focus: '82% 40%' },
  5079629: { slug: 'leonard-moore-notre-dame-fighting-irish', cutout: true, action: true, focus: '50% 12%' },
  5079689: { slug: 'colin-simmons-texas-longhorns', cutout: true, action: true },
  4870906: { slug: 'arch-manning-texas-longhorns', cutout: true, action: true, focus: '45% 20%' },
  5219834: { slug: 'drew-mestemaker-oklahoma-state-cowboys', cutout: true, action: true, focus: '50% 20%' },
  5141684: { slug: 'austin-simmons-missouri-tigers', cutout: true, action: true, focus: '50% 15%' },
  5197065: { slug: 'ahmad-hardy-missouri-tigers', cutout: true, action: true, focus: '50% 30%' },
  5146735: { slug: 'charlie-becker-indiana-hoosiers', cutout: true, action: true },
  5117455: { slug: 'ty-benefield-lsu-tigers', action: true, focus: '40% 30%' },
  5079709: { slug: 'dylan-stewart-south-carolina-gamecocks', cutout: true, action: true, focus: '50% 25%' },
  4870921: { slug: 'dante-moore-oregon-ducks', cutout: true, action: true, focus: '45% 25%' },
  5141629: { slug: 'keelon-russell-alabama-crimson-tide', cutout: true, action: true, focus: '50% 20%' },
  5177084: { slug: 'kamario-taylor-mississippi-state-bulldogs', cutout: true, action: true, focus: '50% 25%' },
  5159175: { slug: 'malachi-toney-miami-hurricanes', action: true, focus: '50% 25%' },
  5158949: { slug: 'lamar-brown-lsu-tigers', cutout: true, action: true },
};

const BY_SLUG = Object.fromEntries(Object.entries(PLAYERS).map(([id, p]) => [p.slug, id]));

const RECRUITS = {
  'Kemon Spell': 'kemon-spell',
  'David Gabriel Georges': 'david-gabriel-georges',
};

export const image = (path) => `${BASE}/${path}`;
export const idForSlug = (slug) => BY_SLUG[slug] || null;

export const hasPhoto = (id) => Boolean(PLAYERS[id] && PLAYERS[id].cutout);

/* Cutout if we have one, else the ESPN headshot. */
export function photoFor(id) {
  if (!id) return null;
  return hasPhoto(id)
    ? image(`players/${id}.webp`)
    : `https://a.espncdn.com/i/headshots/college-football/players/full/${id}.png`;
}

/* The full photo as { src, focus }, or null. */
export function actionFor(id) {
  const p = PLAYERS[id];
  return p && p.action ? { src: image(`action/${id}.webp`), focus: p.focus || '50% 30%' } : null;
}

export const recruitPhoto = (name) => (RECRUITS[name] ? image(`recruits/${RECRUITS[name]}.webp`) : null);
export const FEATURED_RECRUITS = Object.keys(RECRUITS);
