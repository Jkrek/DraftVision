import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import TeamNeeds, { nameParts, squeeze } from './TeamNeeds';

const deal = (status, ends) => ({ status, ends, apy: 12.5, guaranteed: 1, cap_next: null, signed: 2024 });
const spot = (unit, pos, slot, name, number, contract) => ({ unit, pos, slot, players: [{ name, number, contract }] });
const pick = { slot_p10: 1, slot_p50: 1, slot_p90: 1 };
const team = {
  team: 'MIA', name: 'Miami Dolphins', front: '4-3', color: '008e97', alt: 'fc4c02', starters: 22, starters_expiring: 1,
  chart_updated: '2026-12-29', draft: { record: '1-14', picks: [pick] },
  groups: [{ group: 'QB', label: 'Quarterback', expiring: 1, next: 0, starters: 1 }],
  spots: [spot('offense', 'QB', 1, 'Pat Passer', '9', deal('expiring', 2026)), spot('defense', 'FS', 1, 'Sam Safety', null, deal('signed', 2029))],
};

test('a team lines up in jerseys and a tap opens the contract', async () => {
  global.fetch = jest.fn((url) => Promise.resolve({
    ok: true, status: 200,
    json: async () => (String(url).endsWith('/MIA') ? { season: 2026, draft_year: 2027, team, fits: [] }
      : { season: 2026, draft_year: 2027, teams: [{ team: 'MIA', name: 'Miami Dolphins', draft: { picks: [pick] } }] }),
  }));
  render(
    <MemoryRouter initialEntries={['/team-needs']}>
      <Routes><Route path="/team-needs" element={<TeamNeeds />} /></Routes>
    </MemoryRouter>,
  );
  // no team in the address: it opens on whoever picks first
  expect(await screen.findByRole('heading', { name: 'Miami Dolphins depth chart' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Draft for the Dolphins' }).getAttribute('href')).toBe('/mock-draft?team=Miami%20Dolphins');
  const qb = screen.getByRole('button', { name: 'Pat Passer, QB. Ends after 2026.' });
  expect(qb.textContent).toContain('9');
  expect(screen.getByRole('button', { name: /Sam Safety/ }).textContent).toContain('FS'); // no number on file
  fireEvent.click(qb);
  expect(screen.getByRole('status').textContent).toContain('$12.5M');
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.queryByText('$12.5M')).toBeNull();
});

test('a surname stays whole and on one line', () => {
  expect(nameParts('Marvin Harrison Jr.')).toEqual(['Marvin', 'Harrison', 'Jr.']);
  expect(nameParts('Amon-Ra St. Brown')).toEqual(['Amon-Ra', 'St. Brown', '']);
  expect(nameParts('John Michael Schmitz Jr.')).toEqual(['John Michael', 'Schmitz', 'Jr.']);
  expect(nameParts('Prince')).toEqual(['', 'Prince', '']);
  expect(['Paul', 'Jackson', 'Savaiinaea', 'Schlottmann', 'Smith-Njigba'].map(squeeze)).toEqual(['', '', 'is-tight', 'is-tighter', 'is-tighter']);
});
