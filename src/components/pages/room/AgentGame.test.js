import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { anonFetch } from '../../../lib/api';
import AgentGame, { careerText } from './AgentGame';

jest.mock('../../../lib/api', () => ({ anonFetch: jest.fn() }));

const four = (f) => [0, 1, 2, 3].map(f);
const looks = Object.fromEntries(['history', 'testing', 'final_season', 'career', 'recruiting', 'background'].map((k) => [k, four((i) => [[`${k} fact`, `${k} ${i}`]])]));
const hidden = (id) => ({ id, players: four((i) => ({ position: 'WR', rank: 60 + i })), looks });
const answer = (id) => ({
  id,
  year: 2013,
  players: four((i) => ({ name: `Real Name${i}`, school: 'Texas', teamId: '251', hit: i === 1, pick: 60 + i, proBowls: 0, started: i })),
  agents: {
    agent: { pick: 0, why: 'Option A looked best', looked: ['history'], scouts: [] },
    one_shot: { pick: 1, why: 'w', looked: [], scouts: [] },
    panel: { pick: 2, why: 'w', looked: [], scouts: [['Historian', 1]] },
    rank: { pick: 0 },
    history: { pick: 0 },
  },
});
const index = { model: 'm', opener: 'first', cases: ['first', 'second'], scores: { agent: 65.5, one_shot: 55.7, panel: 55.3, rank: 55.7, history: 63.5 } };

beforeEach(() => {
  localStorage.clear();
  anonFetch.mockImplementation(async (path) => {
    const rest = path.replace('/api/agent-game', '');
    const id = rest.split('/')[1];
    return { ok: true, json: async () => (!rest ? index : rest.endsWith('/answer') ? answer(id) : hidden(id)) };
  });
});

test('three lookups at most, then a pick unmasks everyone and is scored', async () => {
  await act(async () => { render(<AgentGame />); });
  expect(screen.queryByText(/Real Name/)).toBeNull(); // nothing gives them away
  for (const name of ['Similar past picks', 'Combine', 'Last season']) fireEvent.click(screen.getByRole('button', { name }));
  expect(screen.getByText('testing 2')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Recruiting' }).disabled).toBe(true);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Draft B' })); });
  expect(screen.getByRole('heading', { name: 'Real Name1 made it. You beat 3 of 4.' })).toBeTruthy();
  expect(screen.getByText('Option A looked best')).toBeTruthy();
  expect(screen.getByText('Historian said B.')).toBeTruthy();
  expect(screen.getByRole('row', { name: /^You 1 of 1/ })).toBeTruthy();
  expect(screen.getByRole('row', { name: /^The agent 0 of 1/ })).toBeTruthy();
});

test('the next four are new, with the lookups closed again', async () => {
  await act(async () => { render(<AgentGame />); });
  fireEvent.click(screen.getByRole('button', { name: 'Combine' }));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Draft A' })); });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Next four' })); });
  expect(anonFetch).toHaveBeenLastCalledWith('/api/agent-game/second');
  expect(screen.queryByText('testing 2')).toBeNull();
  expect(screen.getByRole('heading', { name: 'After 1 pick' })).toBeTruthy();
});

test('a failed load can be retried', async () => {
  anonFetch.mockImplementationOnce(async () => ({ ok: false, status: 500 }));
  await act(async () => { render(<AgentGame />); });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })); });
  expect(screen.getByRole('button', { name: 'Draft A' })).toBeTruthy();
});

test('careers read as sentences', () => {
  expect(careerText({ proBowls: 1, started: 1, pick: 1 })).toBe('1 Pro Bowl. Started 1 season. Drafted 1st.');
  expect(careerText({ proBowls: 0, started: 0, pick: 112 })).toBe('Never a full-season starter. Drafted 112th.');
  expect(careerText({ proBowls: 0, started: 3, pick: null })).toBe('Started 3 seasons.');
});
