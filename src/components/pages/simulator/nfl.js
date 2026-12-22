/* NFL team names and colors for the mock draft. Colors are /api/mock-teams. */
import { lookOf } from '../../../lib/jersey';

/* "San Francisco 49ers" → "49ers". */
export const nick = (t) => (t || '').split(' ').pop();

const cache = {};
export function nflLook(color, alt) {
  const key = `${color}-${alt}`;
  if (!cache[key]) cache[key] = color ? lookOf(color, alt) : lookOf('3a3f47', 'c9ced6');
  return cache[key];
}
export const teamLookup = (teams, name) => {
  const t = (teams && teams[name]) || {};
  return nflLook(t.color, t.alt);
};
export const paint = (look) => ({ '--team': `#${look.main}`, '--on': `#${look.text}`, '--trim': `#${look.trim}` });
