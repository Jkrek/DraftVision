import { basics, career, plainFactor, question, standing, strength } from './PlayerReport';

test('a past player reads as words, not codes', () => {
  expect(career({ outcome: 'R1 · 2019 · 4x Pro Bowl', nfl_success: 1 })).toEqual(['Round 1, 2019', '4x Pro Bowl']);
  expect(career({ outcome: 'R6 · 2022', nfl_success: 0 })).toEqual(['Round 6, 2022', 'Did not stick']);
  expect(career({ outcome: 'R4 · 2013 · did not stick', nfl_success: 0 })[1]).toBe('Did not stick');
  expect(career({ outcome: 'UDFA · 2004', nfl_success: 0 })[0]).toBe('Undrafted, 2004');
  expect(career({ outcome: '3x Super Bowl MVP', nfl_success: 1 })).toEqual(['3x Super Bowl MVP', 'Made it']);
});

test('factors are named plainly and sized in words', () => {
  expect(plainFactor('Weight (vs position)')).toBe('His weight for the position');
  expect(plainFactor('Bench Press (vs position)')).toBe('Bench Press for the position');
  expect(plainFactor('Position: DB')).toBe('The position he plays');
  expect([2.9, 0.4, 0.1, -1.2, -0.1].map(strength)).toEqual(['Helps a lot', 'Helps', 'Helps a little', 'Hurts a lot', 'Hurts a little']);
});

test('market questions read as sentences', () => {
  expect(question({ kind: 'top_n', n: 5 })).toBe('Goes in the top 5');
  expect(question({ kind: 'top_n', n: 32 })).toBe('Goes in the first round');
  expect([1, 2, 3, 4, 11, 22].map((n) => question({ kind: 'pick_eq', n }))).toEqual(['Goes 1st', 'Goes 2nd', 'Goes 3rd', 'Goes 4th', 'Goes 11th', 'Goes 22nd']);
});

test('his place in the class goes by ESPN id, not by name', () => {
  const rows = [{ espn_id: 1, name: 'A' }, { espn_id: 2, name: 'B' }, { espn_id: 3, name: 'B' }];
  expect(standing(rows, { espn_id: '3', name: 'B' })).toBe(3);
  expect(standing(rows, { espn_id: '9', name: 'B' })).toBeNull();
});

test('an estimated height is left out', () => {
  const p = { grade: 'A', success_probability: 40, draft_grade: '1st Round', draft_class: 2027, games_played: 0 };
  expect(basics(p, { stats: { physical_is_real: false, display_height: "6' 0\"" } }).map(([k]) => k)).toEqual(['Grade', '2027 projection']);
});
