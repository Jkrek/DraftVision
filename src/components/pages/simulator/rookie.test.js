import { rookieNumber, rookieChart, landedText, dressPicks, numberText } from './rookie';

const pick = (n, name, position, needGroup) => ({ pick: n, needGroup, player: { name, position } });
const man = (name, ends, apy = 1) => ({ name, ends, apy });

test('a rookie keeps his college number when it is free and legal', () => {
  expect(rookieNumber({ position: 'WR', jersey: '4' }, { 7: 'X' })).toEqual({ number: 4, holder: null });
  expect(rookieNumber({ position: 'QB', jersey: 0 }, {})).toEqual({ number: 0, holder: null });
});

test('a taken number moves to the nearest free one with the same last digit', () => {
  expect(rookieNumber({ position: 'WR', jersey: '4' }, { 4: 'Olave', 14: 'Z' })).toEqual({ number: 24, holder: 'Olave' });
});

test('a number his NFL position cannot wear changes without naming a holder', () => {
  // A guard cannot wear 8; the holder of 8 is not why.
  expect(rookieNumber({ position: 'OG', jersey: '8' }, { 8: 'QB1' })).toEqual({ number: 58, holder: null });
  expect(rookieNumber({ position: 'CB', jersey: null }, { 0: 'A' }).number).toBe(1);
});

test('a rookie starts where the contract is up and sits where it is not', () => {
  const team = { spots: [
    { pos: 'LT', group: 'OT', players: [man('Old', 2028, 20), man('Sub', 2026)] },
    { pos: 'RT', group: 'OT', players: [man('Leaving', 2026, 9)] },
    { pos: 'QB', group: 'QB', players: [man('Passer', 2027, 40)] },
  ] };
  const { spots, landed } = rookieChart(team, [pick(1, 'A', 'OT', 'OT'), pick(33, 'B', 'QB', 'QB'), pick(65, 'C', 'OL', 'OT')], 2026);
  expect(landed[1]).toEqual({ pos: 'RT', starts: true, over: 'Leaving', until: 2026 });
  expect(landed[33]).toMatchObject({ pos: 'QB', starts: false, over: 'Passer' });
  expect(landed[65]).toMatchObject({ pos: 'LT', starts: false, over: 'Old' }); // RT already has a rookie
  expect(spots[1].players.map((p) => p.name)).toEqual(['A', 'Leaving']);
  expect(team.spots[1].players).toHaveLength(1); // input untouched
  expect(landedText(landed[33], 2026)).toMatch(/behind Passer for a year/);
  expect(landedText(landed[1], 2026)).toMatch(/job is open/);
});

test('an exact position beats the group, and package spots are not starting jobs', () => {
  const team = { spots: [
    { pos: 'LG', group: 'IOL', players: [man('Guard', 2026)] },
    { pos: 'C', group: 'IOL', players: [man('Center', 2029)] },
    { pos: 'NB', group: 'CB', players: [man('Nickel', 2026)] },
    { pos: 'LCB', group: 'CB', players: [man('Corner', 2028)] },
  ] };
  const { landed } = rookieChart(team, [pick(1, 'A', 'C', 'IOL'), pick(2, 'B', 'CB', 'CB'), pick(3, 'K', 'PK', null)], 2026);
  expect(landed[1].pos).toBe('C');
  expect(landed[2].pos).toBe('LCB');
  expect(landed[3]).toBeUndefined();
});

test('two rookies on one team never share a number', () => {
  const teams = { Saints: { numbers: { 4: 'Olave' } } };
  const p = (n, jersey) => ({ pick: n, team: 'Saints', player: { name: `P${n}`, position: 'WR', jersey } });
  const worn = dressPicks([p(1, '1'), p(33, '1'), p(65, '4')], teams);
  expect([worn[1].number, worn[33].number, worn[65].number]).toEqual([1, 11, 14]);
  expect(numberText({ jersey: '4' }, worn[65], 'Saints')).toMatch(/Olave already wears No. 4/);
  expect(teams.Saints.numbers).toEqual({ 4: 'Olave' });
});
