import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PlayerRow, { PlayerRows, pickText } from './PlayerRow';

const p = {
  name: 'Ellis Robinson IV', team: 'Georgia Bulldogs', espn_team_id: '61', position: 'CB', jersey: '1', draft_class: 2027,
  success_probability: 72.3, projected_pick: 8, data_source: 'espn_live', trend: { delta_prob: 3.2 },
};
const show = (row) => render(<MemoryRouter><PlayerRows label="Players">{row}</PlayerRows></MemoryRouter>);

test('a row says who he is, his chance, his pick, and links to his page', () => {
  show(<PlayerRow p={p} rank={8} showClass />);
  const link = screen.getByRole('link');
  expect(link.getAttribute('href')).toBe('/player/ellis-robinson-iv-georgia-bulldogs');
  expect(link.textContent).toMatch(/Cornerback, Georgia, 2027 draft/);
  expect(link.textContent).toMatch(/72%.*Up 3 this week.*Projected pick: 8/);
  expect(link.textContent).not.toMatch(/Estimated/);
});

test('late picks read as undrafted and missing stats are admitted', () => {
  expect([pickText({ projected_pick: 257 }), pickText({ projected_pick: 258 }), pickText({})]).toEqual(['257', 'Undrafted', '–']);
  show(<PlayerRow p={{ ...p, data_source: 'roster_hint', trend: null }} rank={1} />);
  expect(screen.getByRole('link').textContent).toMatch(/Estimated, with no stats on file/);
});
