import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MockDraft from './MockDraft';
import { DRAFT_ORDER_2027 } from './simulator/draftEngine';

const board = Array.from({ length: 120 }, (_, i) => ({
  name: `Player Number${i + 1}`, position: ['QB', 'WR', 'CB', 'OT'][i % 4], team: 'Texas Longhorns', espn_id: String(i + 1), espn_team_id: '251',
  jersey: String(i % 40), grade: 'A', success_probability: 95 - i / 2, draft_class: 2027,
}));
const groups = { QB: { need: 1, expiring: 1, next: 0, starters: 1, names: [] } };
const teams = (value) => Object.fromEntries(DRAFT_ORDER_2027.map((t) => [t, value]));
const DATA = {
  '/api/big-board': { board: board.slice(0, 40), rest: board.slice(40) },
  '/api/draft-needs': {
    season: 2026, draft_year: 2027, labels: { QB: 'Quarterback' }, positions: { QB: ['QB'], WR: ['WR'], CB: ['CB'], OT: ['OT'] }, teams: teams({ abbr: 'X', groups }),
  },
  '/api/mock-teams': {
    season: 2026,
    teams: teams({
      color: '002a5c', alt: 'b0b7bc', numbers: { 0: 'Old Zero' }, spots: [{ pos: 'QB', group: 'QB', players: [{ name: 'Veteran', ends: 2026, apy: 5 }] }],
    }),
  },
};

beforeEach(() => {
  localStorage.clear();
  window.scrollTo = () => {};
  global.fetch = jest.fn((url) => {
    const key = Object.keys(DATA).find((k) => String(url).includes(k));
    return Promise.resolve({ ok: Boolean(key), status: key ? 200 : 503, json: async () => DATA[key] });
  });
});

async function setup() {
  await act(async () => { render(<MemoryRouter><MockDraft /></MemoryRouter>); });
}

test('one team: the pick arrives in his jersey and on the depth chart', async () => {
  await setup();
  fireEvent.click(screen.getByRole('button', { name: DRAFT_ORDER_2027[0] })); // first overall
  fireEvent.click(screen.getByRole('button', { name: 'Start the draft' }));
  expect(await screen.findByText(/you’re on the clock/)).toBeTruthy();
  fireEvent.click(screen.getAllByRole('button', { name: 'Draft Player Number1, QB, Texas' })[0]);
  expect(screen.getByRole('heading', { name: 'Player Number1' })).toBeTruthy();
  expect(screen.getByText(/Old Zero already wears No. 0 .* so he takes 10/)).toBeTruthy();
  expect(screen.getByText(/Veteran’s contract ends after this season/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Back to the draft' }));
  expect(screen.getByLabelText(/^Pick 1: Player Number1, QB/)).toBeTruthy();
});

test('every pick: number keys draft, undo takes it back, and the wall ends full', async () => {
  await setup();
  fireEvent.click(screen.getByRole('button', { name: /Make every pick/ }));
  fireEvent.click(screen.getByRole('button', { name: '1' }));
  fireEvent.click(screen.getByRole('button', { name: 'Start the draft' }));
  fireEvent.keyDown(window, { key: '2' });
  expect(screen.getByText(/pick 2 of 32/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Undo/ }));
  expect(screen.getByText(/pick 1 of 32/)).toBeTruthy();
  for (let i = 0; i < 32; i += 1) fireEvent.keyDown(window, { key: '1' });
  expect(await screen.findByRole('heading', { name: 'You made all 32 picks' })).toBeTruthy();
  expect(screen.getAllByLabelText(/^Pick \d+: Player/)).toHaveLength(32);
});
