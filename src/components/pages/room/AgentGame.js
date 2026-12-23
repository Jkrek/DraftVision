import React, { useCallback, useEffect, useRef, useState } from 'react';
import { anonFetch } from '../../../lib/api';
import { positionName } from '../../../lib/board';
import { lookOf, teamLook } from '../../../lib/jersey';
import Jersey from '../../Jersey';
import SchoolLogo from '../../SchoolLogo';
import './AgentGame.css';

/*
 * You vs. the agents. Four real prospects from a past draft with their names
 * hidden, under the agent's own rules: position and rank to start, three
 * lookups, one pick. Then everyone is unmasked. The agents' picks are
 * recordings (dv_game.py); playing never calls a model.
 */
const LETTERS = 'ABCD';
const MAX_LOOKS = 3;
const LOOKS = [
  ['history', 'Similar past picks'], ['testing', 'Combine'], ['final_season', 'Last season'],
  ['career', 'College career'], ['recruiting', 'Recruiting'], ['background', 'Size, age and team'],
];
const LOOK_WORD = Object.fromEntries(LOOKS.map(([k, v]) => [k, v.toLowerCase()]));
const PLAYERS = [
  ['agent', 'The agent', 'Chooses what to look up'],
  ['one_shot', 'One answer', 'Reads everything at once'],
  ['panel', 'The panel', 'Three scouts and a manager'],
  ['history', 'The simple rule', 'No AI. Takes the position and rank that worked out most often'],
];
const BLANK = lookOf('2e323a', '6f757f');
const SAVE = 'dv_agent_game_v1';

function readSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE));
    if (s && Array.isArray(s.seen) && s.wins) return s;
  } catch { /* private mode, or nothing saved */ }
  return { seen: [], wins: {} };
}
function writeSave(s) {
  try { localStorage.setItem(SAVE, JSON.stringify(s)); } catch { /* the game still works */ }
}

/* The opener first, then anything not yet played. */
function nextCase(index, seen) {
  if (!seen.includes(index.opener)) return index.opener;
  const left = index.cases.filter((id) => !seen.includes(id));
  const from = left.length ? left : index.cases;
  return from[Math.floor(Math.random() * from.length)];
}

export function careerText(p) {
  const started = p.started === 0 ? 'Never a full-season starter' : `Started ${p.started} ${p.started === 1 ? 'season' : 'seasons'}`;
  const bowls = p.proBowls ? `${p.proBowls} Pro ${p.proBowls === 1 ? 'Bowl' : 'Bowls'}. ` : '';
  return `${bowls}${started}.${p.pick ? ` Drafted ${p.pick}${['th', 'st', 'nd', 'rd'][(p.pick % 100 > 10 && p.pick % 100 < 14) ? 0 : p.pick % 10] || 'th'}.` : ''}`;
}

function Prospect({ i, player, looks, opened, who, picked, onPick }) {
  const look = who ? teamLook(who.teamId, who.school) : BLANK;
  const style = who ? { '--team': `#${look.main}`, '--on': `#${look.text}` } : undefined;
  return (
    <li className={`mystery${who ? ` is-known ${who.hit ? 'is-hit' : 'is-miss'}` : ''}${picked ? ' is-picked' : ''}`} style={style}>
      <div className="mystery-art" key={who ? 'known' : 'hidden'}>
        <Jersey name={who ? who.name : ''} number={who ? null : LETTERS[i]} position={player.position} look={look} />
      </div>
      {who && <span className="mystery-letter" aria-hidden="true">{LETTERS[i]}</span>}
      <div className="mystery-words">
        {who ? (
          <>
            <h3>{who.name}</h3>
            <p className="mystery-school"><SchoolLogo teamId={who.teamId} />{player.position}, {who.school}</p>
            <p className="mystery-result"><b>{who.hit ? 'Made it' : 'Missed'}</b> {careerText(who)}</p>
          </>
        ) : (
          <>
            <h3>Player {LETTERS[i]}</h3>
            <p>{positionName(player.position)}, ranked No. {player.rank}</p>
            <button type="button" className="mystery-pick" onClick={() => onPick(i)}>Draft {LETTERS[i]}</button>
          </>
        )}
        {picked && <p className="mystery-yours">Your pick</p>}
      </div>
      {opened.map((k) => (
        <dl key={k} aria-label={LOOK_WORD[k]}>
          {looks[k][i].length === 0 && <div><dt>{LOOKS.find((l) => l[0] === k)[1]}</dt><dd>Nothing on file</dd></div>}
          {looks[k][i].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      ))}
    </li>
  );
}

function AgentPick({ name, what, run, answer, player }) {
  const who = answer.players[run.pick];
  const look = teamLook(who.teamId, who.school);
  return (
    <li className={who.hit ? 'is-hit' : 'is-miss'}>
      <Jersey name={who.name} position={player.position} look={look} />
      <div>
        <h3>{name}</h3>
        <p className="agents-what">{what}</p>
        <p className="agents-pick"><b>{who.hit ? 'Hit' : 'Miss'}</b> Took {LETTERS[run.pick]}, {who.name}</p>
        {run.looked && run.looked.length > 0 && <p>Looked up: {run.looked.map((k) => LOOK_WORD[k]).join(', ')}</p>}
        {run.scouts && run.scouts.length > 0 && <p>{run.scouts.map(([w, c]) => `${w} said ${LETTERS[c]}`).join('. ')}.</p>}
        {run.why && <blockquote>{run.why}</blockquote>}
      </div>
    </li>
  );
}

export default function AgentGame() {
  const [index, setIndex] = useState(null);
  const [round, setRound] = useState(null);       // the case being played
  const [opened, setOpened] = useState([]);
  const [pick, setPick] = useState(null);
  const [answer, setAnswer] = useState(null);
  const [record, setRecord] = useState(readSave);
  const [failed, setFailed] = useState(false);
  const result = useRef(null);
  const top = useRef(null);

  const get = useCallback(async (path) => {
    const r = await anonFetch(`/api/agent-game${path}`);
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }, []);
  const deal = useCallback(async (idx, seen) => {
    setFailed(false);
    try {
      const next = await get(`/${nextCase(idx, seen)}`);
      setOpened([]); setPick(null); setAnswer(null); setRound(next);
    } catch { setFailed(true); }
  }, [get]);
  const begin = useCallback(async () => {
    setFailed(false);
    try {
      const idx = await get('');
      setIndex(idx);
      await deal(idx, readSave().seen);
    } catch { setFailed(true); }
  }, [get, deal]);
  useEffect(() => { begin(); }, [begin]);

  const draft = async (i) => {
    if (pick !== null) return;
    setPick(i);
    try {
      const a = await get(`/${round.id}/answer`);
      const wins = { ...record.wins };
      const add = (k, hit) => { wins[k] = (wins[k] || 0) + (hit ? 1 : 0); };
      add('you', a.players[i].hit);
      PLAYERS.forEach(([k]) => add(k, a.players[a.agents[k].pick].hit));
      const next = { seen: record.seen.concat(round.id), wins };
      setAnswer(a); setRecord(next); writeSave(next);
      setTimeout(() => result.current && result.current.focus({ preventScroll: true }), 0);
    } catch { setPick(null); setFailed(true); }
  };
  const again = async () => {
    await deal(index, record.seen);
    if (top.current && top.current.scrollIntoView) top.current.scrollIntoView({ block: 'start' });
  };

  const played = record.seen.length;
  const left = MAX_LOOKS - opened.length;
  const yours = answer && answer.players[pick];
  const beaten = answer ? PLAYERS.filter(([k]) => !answer.players[answer.agents[k].pick].hit).length : 0;

  return (
    <div className="game">
      <header className="game-top">
        <h1>Out-draft the agents</h1>
        <p>Four real prospects from a past NFL draft, names hidden, with their rank from before the draft. Pick one who made it. Then see who they were and what our AI agents did with the same facts.</p>
      </header>

      {failed && (
        <p className="game-failed" role="alert">
          That didn’t load. <button type="button" onClick={() => (index ? deal(index, record.seen) : begin())}>Try again</button>
        </p>
      )}
      {!round && !failed && <p className="game-wait" role="status">Dealing the first four</p>}

      {round && (
        <section className="game-round" ref={top} aria-label="This pick">
          <div className="game-bar">
            {!answer ? (
              <>
                <h2>{left === 0 ? 'No lookups left. Make your pick' : `${['', 'One lookup', 'Two lookups', 'Three lookups'][left]}${left < MAX_LOOKS ? ' left' : ''}, then pick`}</h2>
                <div className="game-looks">
                  {LOOKS.map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={opened.includes(k)}
                      disabled={!opened.includes(k) && left === 0}
                      onClick={() => setOpened((o) => (o.includes(k) || o.length >= MAX_LOOKS ? o : o.concat(k)))}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <h2 ref={result} tabIndex={-1}>
                  {yours.hit
                    ? `${yours.name} made it.${beaten ? ` You beat ${beaten === PLAYERS.length ? 'everyone' : `${beaten} of ${PLAYERS.length}`}.` : ' So did every other pick.'}`
                    : `${yours.name} didn’t make it.${beaten === PLAYERS.length ? ' Nobody got this one.' : ''}`}
                </h2>
                <button type="button" className="game-next" onClick={again}>Next four</button>
              </>
            )}
          </div>
          <ol className="mysteries">
            {round.players.map((p, i) => (
              <Prospect key={`${round.id}-${i}`} i={i} player={p} looks={round.looks} opened={opened} who={answer && answer.players[i]} picked={pick === i} onPick={draft} />
            ))}
          </ol>
          {answer && <p className="game-note">From the {answer.year} draft. “Made it” means a Pro Bowl, three seasons as a starter, or 30 career Approximate Value, so more than one can be right.</p>}
        </section>
      )}

      {answer && (
        <section className="agents" aria-labelledby="agents-title">
          <h2 id="agents-title">What the agents did</h2>
          <ol>
            {PLAYERS.map(([k, name, what]) => <AgentPick key={k} name={name} what={what} run={answer.agents[k]} answer={answer} player={round.players[answer.agents[k].pick]} />)}
          </ol>
        </section>
      )}

      {index && (
        <section className="tally" aria-labelledby="tally-title">
          <div>
            <h2 id="tally-title">{played ? `After ${played} ${played === 1 ? 'pick' : 'picks'}` : 'Your record starts with this pick'}</h2>
            <p>Over all {index.cases.length} drafts, the agent that chooses its own lookups beat the panel and the single answer. It mostly found the simple rule on its own.</p>
            <p><a href="https://github.com/Jkrek/agentic-draft-room#results">How we tested them</a></p>
          </div>
          <table>
            <thead><tr><th scope="col">Who</th><th scope="col">Against you</th><th scope="col">All {index.cases.length}</th></tr></thead>
            <tbody>
              <tr className="is-you"><th scope="row">You</th><td>{played ? `${record.wins.you || 0} of ${played}` : '–'}</td><td>–</td></tr>
              {PLAYERS.map(([k, name]) => (
                <tr key={k}>
                  <th scope="row">{name}</th>
                  <td>{played ? `${record.wins[k] || 0} of ${played}` : '–'}</td>
                  <td><span className="tally-bar" style={{ width: `${index.scores[k]}%` }} aria-hidden="true" />{index.scores[k].toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
