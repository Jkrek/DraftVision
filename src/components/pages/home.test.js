import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Home from './home';

const player = (i, extra = {}) => ({
  board_rank: i, model_rank: i, jared_rank: null, name: `Player Number${i}`, position: i % 2 ? 'QB' : 'WR',
  team: 'Ohio State Buckeyes', espn_id: String(i), slug: `player-number${i}`, success_probability: 50.4,
  pick_lo: 1, pick_hi: 20, may_go_undrafted: false, status: null, market: null, ...extra,
});
const board = {
  class: 2027,
  market: { state: 'ok', priced: 1 },
  players: [
    player(1, { market: { n: 5, chance: 84, model_chance: 90, bid: 80, ask: 88 } }),
    ...Array.from({ length: 11 }, (_, i) => player(i + 2)),
  ],
};
const respond = (ok, body) => { global.fetch = jest.fn(() => Promise.resolve({ ok, status: ok ? 200 : 500, json: async () => body })); };
const show = () => render(<MemoryRouter><Home /></MemoryRouter>);

test('the top player starts in the end zone and a card swaps him', async () => {
  respond(true, board);
  show();
  expect(await screen.findByRole('heading', { name: 'Player Number1' })).toBeTruthy();
  expect(screen.getByText('84%')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Number12/ }));
  expect(screen.getByRole('heading', { name: 'Player Number12' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Read the full report' }).getAttribute('href')).toBe('/player/player-number12');
  // nobody on this board is in Jared's order, so the switch is not offered
  expect(screen.queryByRole('button', { name: /Jared/ })).toBeNull();
});

test('a failed load says so and can be retried', async () => {
  respond(false, {});
  show();
  const again = await screen.findByRole('button', { name: 'Try again' });
  respond(true, board);
  fireEvent.click(again);
  expect(await screen.findByRole('heading', { name: 'Player Number1' })).toBeTruthy();
});
