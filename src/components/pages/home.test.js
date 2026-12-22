import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Home from './home';

const row = (i, extra = {}) => ({
  board_rank: i, model_rank: i, jared_rank: null, name: `Player Number${i}`, position: i % 2 ? 'QB' : 'WR', draft_class: 2027,
  team: i === 1 ? 'Ohio State Buckeyes' : 'Texas Longhorns', espn_team_id: i === 1 ? '194' : '251', espn_id: String(i), jersey: String(i),
  slug: `player-number${i}`, success_probability: 90 - i, pick_lo: 1, pick_hi: 20, may_go_undrafted: false, status: null, market: null, ...extra,
});
const board = {
  class: 2027,
  market: { state: 'ok', priced: 1 },
  players: [row(1, { market: { n: 5, chance: 84, model_chance: 90, bid: 80, ask: 88 } }), ...Array.from({ length: 11 }, (_, i) => row(i + 2))],
};
const field = {
  dates: ['2026-08-01', '2026-12-01'],
  teams: [['Ohio State Buckeyes', '194'], ['Texas Longhorns', '251']],
  players: board.players.map((p, i) => [p.name, i ? 1 : 0, p.position, 2027, p.success_probability, p.jersey, p.espn_id, '']),
};

const serve = (ok) => {
  global.fetch = jest.fn((url) => Promise.resolve({
    ok, status: ok ? 200 : 500, json: async () => (String(url).includes('/api/field') ? field : board),
  }));
};
const show = () => render(<MemoryRouter><Home /></MemoryRouter>);

beforeEach(() => {
  // jsdom has no canvas: hand back one that accepts every call.
  HTMLCanvasElement.prototype.getContext = () => new Proxy({ measureText: () => ({ width: 10 }) }, {
    get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; },
  });
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
});

test('the top player has the stage and a locker swaps him', async () => {
  serve(true);
  show();
  expect(await screen.findByRole('heading', { name: 'Player Number1' })).toBeTruthy();
  expect(await screen.findByText('84%')).toBeTruthy();
  const lockers = await screen.findByRole('region', { name: '2027 draft board' });
  fireEvent.click(within(lockers).getByRole('button', { name: /Number12/ }));
  expect(screen.getByRole('heading', { name: 'Player Number12' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Read the full report' }).getAttribute('href')).toMatch(/^\/player\/player-number12/);
  // nobody on this board is in Jared's order, so the switch is not offered
  expect(screen.queryByRole('button', { name: /Jared/ })).toBeNull();
});

test('a failed load says so and can be retried', async () => {
  serve(false);
  show();
  const again = await screen.findByRole('button', { name: 'Try again' });
  serve(true);
  fireEvent.click(again);
  expect(await screen.findByRole('heading', { name: 'Player Number1' })).toBeTruthy();
});
