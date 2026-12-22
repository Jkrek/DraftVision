/* School names and colors, and the arithmetic that keeps type readable on them. */
import TEAMS from './teams.json';
import { schoolName } from './board';

const DEFAULT = ['3a3f47', 'c9ced6'];

const rgb = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (a) => a.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const luminance = (h) => {
  const [r, g, b] = rgb(h).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (hi + 0.05) / (lo + 0.05);
}
export const mix = (a, b, k) => hex(rgb(a).map((v, i) => v * (1 - k) + rgb(b)[i] * k));

/* The color, lightened until it can be seen on the charcoal field. */
export function onTurf(color) {
  let c = color;
  for (let k = 0.08; contrast(c, '191b20') < 3.6 && k <= 1; k += 0.08) c = mix(color, 'ffffff', k);
  return c;
}

/* Everything a page needs to dress a player: hex without '#'. */
export function teamLook(teamId, teamName) {
  const t = TEAMS[teamId] || [];
  const main = t[1] || DEFAULT[0];
  const second = t[2] || (t[1] ? 'ffffff' : DEFAULT[1]);
  const number = contrast(main, 'ffffff') >= 2.6 ? 'ffffff' : (contrast(main, second) >= 3 ? second : '111111');
  const trim = contrast(main, second) >= 1.5 ? second : number;
  return {
    school: t[0] || schoolName(teamName),
    main,
    number,
    trim,
    outline: trim === number ? mix(main, '000000', 0.35) : trim,
    text: contrast(main, 'ffffff') >= 3.4 ? 'ffffff' : '111111',
  };
}

export const logoFor = (teamId) => (
  teamId ? `https://a.espncdn.com/i/teamlogos/ncaa/500/${teamId}.png` : null);
