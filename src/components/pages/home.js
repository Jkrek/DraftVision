import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { anonFetch } from '../../lib/api';
import {
  GROUPS, fromBoard, fromField, positionGroup, slugOf,
} from '../../lib/board';
import { lookOf, teamLook } from '../../lib/jersey';
import { actionFor, image } from '../../lib/media';
import { NFL_TEAMS } from '../nflTeams';
import Headshot from '../Headshot';
import Jersey from '../Jersey';
import PlayerField from '../PlayerField';
import PlayerStage from '../PlayerStage';
import SchoolLogo from '../SchoolLogo';
import './home.css';

/*
 * Home. Five things, top to bottom:
 *   the field      every player at his chance of NFL success (/api/field)
 *   the stage      one of them, in his school's color
 *   the doors      the AI Draft Room and the NFL depth charts
 *   the lockers    the draft board in order (/api/board)
 *   who goes first a guessing game against the board
 */
const CLASSES = ['2027', '2028', '2029'];
const FIRST = 24;
const RETRY_MS = 8000;

const calm = () => Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

function useJson(url, again) {
  const [state, setState] = useState({ url: null, data: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    let timer;
    let tries = 0;
    const load = () => anonFetch(url, { signal: ctrl.signal })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((data) => {
        setState({ url, data, failed: false });
        tries += 1;
        if (again && again(data) && tries < 5) timer = setTimeout(load, RETRY_MS);
      })
      .catch((e) => { if (e.name !== 'AbortError') setState((s) => (s.url === url && s.data ? s : { url, data: null, failed: true })); });
    load();
    return () => { ctrl.abort(); clearTimeout(timer); };
  }, [url, attempt, again]);
  // Data for the previous url is not this url's data.
  return { data: state.url === url ? state.data : null, failed: state.url === url && state.failed, retry: () => setAttempt((n) => n + 1) };
}

// Live Kalshi prices load behind the saved ones after a restart.
const pricesPending = (d) => Boolean(d.market && ['warming', 'error'].includes(d.market.state));

function headline(shown, total, filtered) {
  const past = shown.filter((p) => p.chance >= 50).length;
  if (!filtered) return `Only ${past} of ${total.toLocaleString()} players have crossed midfield`;
  return `${past || 'None'} of ${shown.length.toLocaleString()} ${past === 1 ? 'has' : 'have'} crossed midfield`;
}

function Locker({ player: p, slot, selected, onPick }) {
  const look = teamLook(p.teamId, p.team);
  return (
    <button type="button" className="locker" aria-pressed={selected} onClick={() => onPick(p)}>
      <span className="locker-plate">
        <b>{slot}</b>
        <span>{p.name}</span>
        <Headshot id={p.id} className="locker-face" lazy />
      </span>
      <Jersey className="locker-jersey" name={p.name} number={p.jersey} position={p.position} teamId={p.teamId} team={p.team} />
      <span className="locker-foot"><SchoolLogo teamId={p.teamId} lazy />{p.position}, {look.school}</span>
    </button>
  );
}

/* The two things to do here besides read the board. */
const BLANK = lookOf('2e323a', '6f757f');
function Doors() {
  return (
    <div className="doors">
      <section className="door door-ai" aria-labelledby="door-ai">
        <div className="door-jerseys" aria-hidden="true">
          {['A', 'B', 'C', 'D'].map((l) => <Jersey key={l} name="" number={l} look={BLANK} />)}
        </div>
        <h2 id="door-ai">Can you beat the AI?</h2>
        <p>Four real prospects from a past draft, names hidden. Our AI agents have made their picks. Make yours.</p>
        <Link className="door-go" to="/draft-room">Play a round</Link>
      </section>
      <section className="door door-teams" aria-labelledby="door-teams">
        <h2 id="door-teams">Who does your team need?</h2>
        <p>Pick a team to see its depth chart and whose contract is running out.</p>
        <ul>
          {NFL_TEAMS.map((t) => (
            <li key={t.chart}>
              <Link to={`/team-needs/${t.chart}`} aria-label={`${t.name} depth chart`} title={t.name}>
                <img src={t.logo} alt="" loading="lazy" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/* Two players from the top 40; tap who you think goes first. */
function WhoGoesFirst({ board }) {
  const pool = useMemo(() => board.filter((p) => p.rank <= 40), [board]);
  const deal = useCallback((opening) => {
    let a = opening ? 3 : Math.floor(Math.random() * (pool.length - 3));
    let b = opening ? 7 : a + 2 + Math.floor(Math.random() * 8);
    if (!pool[a]) a = 0;
    if (!pool[b]) b = pool.length - 1;
    const pair = [pool[a], pool[b]];
    return !opening && Math.random() < 0.5 ? pair.reverse() : pair;
  }, [pool]);
  const [pair, setPair] = useState(() => deal(true));
  const [guess, setGuess] = useState(null);
  const [score, setScore] = useState([0, 0]);
  const first = pair[0].rank < pair[1].rank ? pair[0] : pair[1];
  const next = () => { setPair(deal(false)); setGuess(null); };
  const choose = (p) => {
    if (guess) { next(); return; }
    setGuess(p);
    setScore(([won, played]) => [won + (p === first ? 1 : 0), played + 1]);
  };
  return (
    <section className="versus" aria-labelledby="versus-title">
      <div className="versus-top">
        <h2 id="versus-title">Who goes first?</h2>
        <p aria-live="polite">
          {guess
            ? `${guess === first ? 'The board agrees with you.' : `The board has ${first.name} first.`} You’ve matched it ${score[0]} of ${score[1]}.`
            : 'Pick the one you think gets drafted higher.'}
          {guess && <button type="button" className="btn-primary" onClick={next}>Next two</button>}
        </p>
      </div>
      {pair.map((p) => {
        const look = teamLook(p.teamId, p.team);
        return (
          <button
            type="button"
            key={p.id || p.name}
            className={guess && p !== first ? 'versus-side is-second' : 'versus-side'}
            style={{ background: `#${look.main}`, color: `#${look.text}` }}
            onClick={() => choose(p)}
          >
            <span className="versus-art">
              <Jersey name={p.name} number={p.jersey} position={p.position} teamId={p.teamId} team={p.team} />
              <Headshot id={p.id} className="versus-face" lazy />
            </span>
            <b>{p.name}</b>
            <span>{p.position}, {look.school}</span>
            <span className="versus-answer">{guess ? `No. ${p.rank} on the board` : ''}</span>
          </button>
        );
      })}
    </section>
  );
}

export default function Home() {
  const navigate = useNavigate();
  const [cls, setCls] = useState('');
  const [group, setGroup] = useState('');
  const [school, setSchool] = useState('');
  const [order, setOrder] = useState('board');
  const [shown, setShown] = useState(FIRST);
  const [picked, setPicked] = useState(null);
  const stage = useRef(null);

  const year = cls || CLASSES[0];
  const field = useJson('/api/field');
  const boardReq = useJson(`/api/board?class=${year}&limit=100`, pricesPending);

  const everyone = useMemo(
    () => (field.data ? field.data.players.map((r) => fromField(r, field.data.teams)) : null), [field.data]);
  const byId = useMemo(() => new Map((everyone || []).filter((p) => p.id).map((p) => [p.id, p])), [everyone]);
  const board = useMemo(() => (boardReq.data
    ? boardReq.data.players.map((p) => ({ ...fromBoard(p), draftClass: boardReq.data.class })) : null), [boardReq.data]);
  const schools = useMemo(() => {
    const names = new Map((everyone || []).map((p) => [p.teamId, teamLook(p.teamId, p.team).school]));
    return [...names].sort((a, b) => a[1].localeCompare(b[1]));
  }, [everyone]);

  const fits = useCallback((p) => (!group || positionGroup(p.position) === group) && (!school || p.teamId === school), [group, school]);
  const onField = useMemo(
    () => everyone && everyone.filter((p) => fits(p) && (!cls || p.draftClass === Number(cls))), [everyone, fits, cls]);

  const hasJared = Boolean(board && board.some((p) => p.jaredRank));
  const key = order === 'jared' && hasJared ? 'jaredRank' : 'rank';
  const lockers = useMemo(() => (board || [])
    .filter((p) => p[key] && (key === 'jaredRank' || p.rank <= 100))
    .sort((a, b) => a[key] - b[key])
    .map((p, i) => ({ p, slot: i + 1 }))
    .filter(({ p }) => fits(p)), [board, key, fits]);

  // The stage shows the pick, else the best player the filters leave.
  const lead = (lockers[0] && lockers[0].p) || (onField && onField[0]) || null;
  const current = picked || lead;
  const player = current && { ...(byId.get(current.id) || {}), ...current, line: (byId.get(current.id) || {}).line };

  const pick = useCallback((p, scroll = true) => {
    const known = (board || []).find((b) => b.id && b.id === p.id);
    setPicked(known || p);
    const el = stage.current;
    if (!scroll || !el || !el.scrollIntoView) return;
    const box = el.getBoundingClientRect();
    if (box.top < 60 || box.top > window.innerHeight - 260) el.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
  }, [board]);

  const change = (set) => (e) => {
    if (e.target.value === 'recruits') { navigate('/hs-prospects'); return; }
    set(e.target.value);
    setPicked(null);
    setShown(FIRST);
  };
  const step = (d) => {
    const list = lockers.length ? lockers.map((l) => l.p) : onField;
    const at = list.findIndex((p) => p.id === player.id);
    pick(list[(at < 0 ? 0 : at + d + list.length) % list.length], false);
  };

  const priced = boardReq.data && boardReq.data.market && boardReq.data.market.priced > 0;
  const filtered = Boolean(cls || group || school);

  return (
    <div className="home">
      <div className="home-top">
        <div>
          <h1>{onField ? headline(onField, everyone.length, filtered) : 'How far is every player from the NFL?'}</h1>
          <p>A player’s yard line is his chance of NFL success. Pick anyone to see him up close.</p>
        </div>
        <div className="home-controls">
          <select aria-label="Draft class" value={cls} onChange={change(setCls)}>
            <option value="">Every class</option>
            {CLASSES.map((c) => <option key={c} value={c}>{c} class</option>)}
            <option value="recruits">High school recruits</option>
          </select>
          <select aria-label="Position" value={group} onChange={change(setGroup)}>
            <option value="">Every position</option>
            {GROUPS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
          <select aria-label="School" value={school} onChange={change(setSchool)}>
            <option value="">Every school</option>
            {schools.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
      </div>

      <PlayerField
        players={onField}
        selectedId={player && player.id}
        onPick={pick}
        label="A football field with every player standing at his chance of NFL success"
      />

      {player && (
        <PlayerStage player={player} dates={(field.data && field.data.dates) || []} innerRef={stage}>
          <Link className="stage-main" to={`/player/${player.slug || slugOf(player.name, player.team)}`}>Read the full report</Link>
          <button type="button" onClick={() => step(-1)}>Previous</button>
          <button type="button" onClick={() => step(1)}>Next player</button>
        </PlayerStage>
      )}
      {!player && !field.failed && !boardReq.failed && <div className="stage stage-empty" role="status"><span className="sr-only">Loading players</span></div>}

      {field.failed && boardReq.failed && (
        <div className="home-error" role="alert">
          <h2>The board didn’t load</h2>
          <p>Check your connection, then try again.</p>
          <button type="button" className="btn-primary" onClick={() => { field.retry(); boardReq.retry(); }}>Try again</button>
        </div>
      )}

      <Doors />

      {board && (
        <section className="lockers" aria-labelledby="lockers-title">
          <div className="lockers-top">
            <div>
              <h2 id="lockers-title">{year} draft board</h2>
              <p>
                {key === 'jaredRank' ? 'The order Jared would take them.'
                  : `In the order we expect them to be picked. Our model${priced ? ', adjusted by what Kalshi traders are paying' : ''}.`}
              </p>
            </div>
            {hasJared && (
              <div className="home-order" role="group" aria-label="Whose order">
                <button type="button" aria-pressed={key === 'rank'} onClick={() => setOrder('board')}>{priced ? 'Model + market' : 'Model'}</button>
                <button type="button" aria-pressed={key === 'jaredRank'} onClick={() => setOrder('jared')}>Jared’s order</button>
              </div>
            )}
          </div>
          {lockers.length > 0 ? (
            <div className="room">
              {lockers.slice(0, shown).map(({ p, slot }) => (
                <Locker key={p.slug} player={p} slot={slot} selected={Boolean(player && p.id === player.id)} onPick={pick} />
              ))}
            </div>
          ) : <p>Nobody from this group is in the top 100.</p>}
          {lockers.length > shown && (
            <button type="button" className="btn-outline" onClick={() => setShown((n) => n + FIRST)}>Open more lockers</button>
          )}
        </section>
      )}

      {board && board.length > 12 && <WhoGoesFirst key={year} board={board} />}

      <section className="banner" style={{ backgroundImage: `url(${actionFor('5159175').src})` }}>
        <div>
          <h2>You’re on the clock</h2>
          <p>Run the {year} draft for your team, pick by pick.</p>
          <Link className="btn-primary" to="/mock-draft">Start a mock draft</Link>
        </div>
      </section>

      <nav className="tiles" aria-label="More to look at">
        <Link className="tile" to="/hs-prospects">
          <img src={image('action/kemon-spell.webp')} alt="" loading="lazy" style={{ objectPosition: '50% 20%' }} />
          <b>Recruits</b><span>The next high school classes</span>
        </Link>
        <Link className="tile" to="/backtest">
          <img src={image('action/ohio-state.webp')} alt="" loading="lazy" style={{ objectPosition: '50% 20%' }} />
          <b>Track record</b><span>How often the model has been right</span>
        </Link>
        <Link className="tile" to="/leaderboard">
          <img src={actionFor('5117455').src} alt="" loading="lazy" style={{ objectPosition: '45% 20%' }} />
          <b>All players</b><span>The full list, sortable</span>
        </Link>
      </nav>
      <p className="home-more">NFL success means a Pro Bowl, three seasons as a starter, or similar career value.</p>
    </div>
  );
}
