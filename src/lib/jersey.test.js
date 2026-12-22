import { contrast, lookOf, onTurf, teamLook } from './jersey';
import TEAMS from './teams.json';
import { driveOf } from './board';

test('every school has a readable number, words and field dot', () => {
  for (const id of Object.keys(TEAMS)) {
    const look = teamLook(id);
    expect(contrast(look.main, look.number)).toBeGreaterThanOrEqual(2.6);
    expect(contrast(look.main, look.text)).toBeGreaterThanOrEqual(3.4);
    expect(contrast(onTurf(look.main), '191b20')).toBeGreaterThanOrEqual(3.6);
  }
});

test('an unknown school still gets a jersey, and NFL colors use the same rules', () => {
  expect(teamLook(null, 'Nowhere Tigers')).toMatchObject({ school: 'Nowhere', number: 'ffffff' });
  expect(lookOf('000000', 'd3bc8d')).toMatchObject({ number: 'ffffff', trim: 'd3bc8d' });
});

test('a season line becomes a sentence, and too short a one does not', () => {
  const dates = ['2026-08-15', '2026-09-15', '2026-10-15'];
  const at = (v) => String.fromCharCode(Math.round(v * 0.9) + 35);
  expect(driveOf(at(50) + at(55) + at(60), dates, 62).text).toBe('Up 12 yards since August 15');
  expect(driveOf(at(50) + at(55), dates, 62)).toBeNull();
});
