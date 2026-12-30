import {
  inBands, marketText, positionGroup, pct, rangeText, schoolName, splitName, statusText,
} from './board';
import {
  actionFor, hasPhoto, idForSlug, photoFor, recruitPhoto,
} from './media';
import { NAV_PAGES, sectionFor } from './nav';

test('school names drop the nickname, one word or two', () => {
  expect(schoolName('Ohio State Buckeyes')).toBe('Ohio State');
  expect(schoolName('Notre Dame Fighting Irish')).toBe('Notre Dame');
  expect(schoolName('Texas A&M Aggies')).toBe('Texas A&M');
  expect(schoolName('LSU Tigers')).toBe('LSU');
  expect(schoolName('')).toBe('');
});

test('names split before the last name and keep the suffix', () => {
  expect(splitName('Ellis Robinson IV')).toEqual(['Ellis', 'Robinson IV']);
  expect(splitName('John Henry Daley')).toEqual(['John Henry', 'Daley']);
  expect(splitName('Pelé')).toEqual(['', 'Pelé']);
});

test('a range never names a pick that does not exist', () => {
  expect(rangeText({ pick_lo: 1, pick_hi: 45, may_go_undrafted: false })).toBe('1 to 45');
  expect(rangeText({ pick_lo: 10, pick_hi: 7126 })).toBe('10 to undrafted');
  expect(rangeText({ pick_lo: 5, pick_hi: null, may_go_undrafted: true })).toBe('5 to undrafted');
  expect(rangeText({ pick_lo: 900, pick_hi: null, may_go_undrafted: true })).toBe('Undrafted');
  expect(rangeText({ pick_lo: null, pick_hi: null, may_go_undrafted: false })).toBeNull();
});

test('the market line says which way traders lean', () => {
  const p = (chance, model, rank, board = 8) => (
    { model_rank: rank, board_rank: board, market: { chance, model_chance: model } });
  expect(marketText(p(84, 1, 30))).toMatch(/like him more.*at 30/);
  expect(marketText(p(35, 0, 1031))).toMatch(/outside the top 100/);
  expect(marketText(p(7, 81, 2, 4))).toMatch(/doubt/);
  expect(marketText(p(75, 70, 3, 2))).toMatch(/agree/);
  expect(marketText({ market: null })).toBe('');
  expect(statusText('declared')).toBe('Declared for the draft.');
  expect(statusText(null)).toBe('');
});

test('bands hold ten, number in order, and skip players missing from an order', () => {
  const players = Array.from({ length: 23 }, (_, i) => ({ slug: `p${i}`, board_rank: i + 1, jared_rank: i % 2 ? 30 - i : null }));
  expect(inBands(players, 'board', 40).map((b) => [b.yard, b.players.length])).toEqual([[10, 10], [20, 10], [30, 3]]);
  const jared = inBands(players, 'jared', 40).flatMap((b) => b.players);
  expect(jared.map((p) => p.slot)).toEqual(jared.map((_, i) => i + 1));
  expect(jared[0].slug).toBe('p21');
});

test('photos: ours when we have one, ESPN otherwise', () => {
  expect(hasPhoto('5079629')).toBe(true);
  expect(photoFor('5079629')).toMatch(/images\/players\/5079629\.webp$/);
  expect(photoFor('1')).toMatch(/espncdn/);
  expect(photoFor(null)).toBeNull();
  expect(actionFor('5117455').src).toMatch(/action\/5117455\.webp$/);
  expect(hasPhoto('5117455')).toBe(false);
  expect(actionFor('1')).toBeNull();
  expect(hasPhoto(idForSlug('arch-manning-texas-longhorns'))).toBe(true);
  expect(idForSlug('nobody')).toBeNull();
  expect(recruitPhoto('Kemon Spell')).toMatch(/recruits/);
  expect(positionGroup('EDGE')).toBe('DL');
});

test('every page belongs to the section the menu highlights', () => {
  expect(sectionFor('/').label).toBe('Board');
  expect(sectionFor('/player/arch-manning-texas-longhorns').label).toBe('Board');
  expect(sectionFor('/team-needs/MIA').label).toBe('Depth charts');
  expect(sectionFor('/draft-room').label).toBe('AI Draft Room');
  expect(sectionFor('/futures').label).toBe('Track record');
  expect(sectionFor('/sign-up')).toBeNull();
  NAV_PAGES.forEach((p) => expect(sectionFor(p.to)).not.toBeNull());
});

test('a chance under 1% is never shown as 0% or 1%', () => {
  expect([0.04, 0.99, 1, 49.6].map(pct)).toEqual(['<1%', '<1%', '1%', '50%']);
});
