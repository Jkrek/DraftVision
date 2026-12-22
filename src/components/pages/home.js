import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { anonFetch } from '../../lib/api';
import {
  GROUPS, inBands, marketText, positionGroup, positionName, rangeText, schoolName, splitName, statusText,
} from '../../lib/board';
import { actionFor, hasPhoto, image } from '../../lib/media';
import PlayerPhoto from '../PlayerPhoto';
import './home.css';

/*
 * Home — the draft board, drawn as a football field.
 *
 * The end zone holds one player; every band of turf below it is ten picks.
 * Order comes from /api/board (the model, adjusted by Kalshi prices).
 */

const YARDS = 40;            // players on the field
const CLASSES = ['2027', '2028', '2029'];
const RETRY_MS = 8000;       // live prices load in the background after a restart
const PHONE = '(max-width: 760px)';

function usePhone() {
  const query = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(PHONE) : null;
  const [phone, setPhone] = useState(Boolean(query && query.matches));
  useEffect(() => {
    if (!query || !query.addEventListener) return undefined;
    const on = (e) => setPhone(e.matches);
    query.addEventListener('change', on);
    return () => query.removeEventListener('change', on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return phone;
}

function useBoard(year) {
  const [state, setState] = useState({ status: 'loading', board: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    let timer;
    let tries = 0;
    const load = () => {
      anonFetch(`/api/board?class=${year}&limit=${YARDS}`, { signal: ctrl.signal })
        .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
        .then((board) => {
          setState({ status: 'ready', board });
          tries += 1;
          // Last week's prices, or none, show at once; ask again for live ones.
          if (board.market && ['warming', 'error'].includes(board.market.state) && tries < 5) timer = setTimeout(load, RETRY_MS);
        })
        .catch((e) => {
          if (e.name !== 'AbortError') setState((s) => (s.board ? s : { status: 'error', board: null }));
        });
    };
    setState({ status: 'loading', board: null });
    load();
    return () => { ctrl.abort(); clearTimeout(timer); };
  }, [year, attempt]);

  return { ...state, retry: () => setAttempt((n) => n + 1) };
}

function Figure({ label, children }) {
  return <div className="ez-figure"><dt>{label}</dt><dd>{children}</dd></div>;
}

function EndZone({ player, innerRef }) {
  const range = rangeText(player);
  const m = player.market;
  return (
    <section className="ez" aria-live="polite" aria-label="Selected player" ref={innerRef}>
      <div className="ez-inner">
        <div className="ez-words">
          <h2>{player.name}</h2>
          <p className="ez-who">
            {positionName(player.position)}, {schoolName(player.team)}
            {player.status ? `. ${statusText(player.status)}` : ''}
          </p>
          <dl>
            {player.success_probability != null && (
              <Figure label="Chance of NFL success">{Math.round(player.success_probability)}%</Figure>
            )}
            {range && <Figure label="Likely pick range">{range}</Figure>}
            {m && (
              <Figure label={`Kalshi odds, ${m.n === 32 ? 'first round' : `top ${m.n}`}`}>
                {m.chance < 1 ? 'Under 1' : Math.round(m.chance)}%
              </Figure>
            )}
          </dl>
          {m && <p className="ez-why">{marketText(player)}</p>}
          <Link className="ez-report" to={`/player/${player.slug}`}>Read the full report</Link>
        </div>
        <div className="ez-side">
          <PlayerPhoto
            id={player.espn_id}
            name={player.name}
            className="ez-photo"
            fallback={<span className="ez-numeral" aria-hidden="true">{player.slot}</span>}
          />
        </div>
      </div>
    </section>
  );
}

/* On a wide screen a card picks who stands in the end zone. On a phone the
   list is long and the end zone is off screen, so it opens the report. */
function Card({ player, selected, out, phone, onPick }) {
  const [first, last] = splitName(player.name);
  const where = `${player.position}, ${schoolName(player.team)}`;
  const inside = (
    <>
      <span className="card-slot">{player.slot}</span>
      <span className="card-who">
        <span className="card-first">{first} </span>
        <span className={last.length > 13 ? 'card-last card-last-long' : 'card-last'}>{last}</span>
        <span className="card-where">{where}</span>
      </span>
      {phone && player.success_probability != null && (
        <span className="card-pct">{Math.round(player.success_probability)}%</span>
      )}
    </>
  );
  const className = `pick${out ? ' is-out' : ''}`;
  if (phone) return <Link className={className} to={`/player/${player.slug}`}>{inside}</Link>;
  return (
    <button type="button" className={className} aria-pressed={selected} onClick={() => onPick(player)}>
      {inside}
    </button>
  );
}

function Sideline({ yard }) {
  return (
    <div className="side" aria-hidden="true">
      <i /><i /><i /><i />
      <b>{yard}</b>
    </div>
  );
}

function Field({ bands, selected, group, phone, onPick }) {
  return bands.map((b) => (
    <section className="band" key={b.yard} aria-label={`Picks ${b.yard - 9} to ${b.yard - 10 + b.players.length}`}>
      <div className="band-inner">
        <Sideline yard={b.yard} />
        <div className="band-cards">
          {b.players.map((p) => (
            <Card
              key={p.slug}
              player={p}
              phone={phone}
              selected={selected != null && p.slug === selected.slug}
              out={Boolean(group) && positionGroup(p.position) !== group}
              onPick={onPick}
            />
          ))}
        </div>
        <Sideline yard={b.yard} />
      </div>
    </section>
  ));
}

function EmptyField() {
  return (
    <div role="status">
      <span className="sr-only">Loading the board</span>
      <div className="ez ez-empty" />
      {[10, 20].map((yard) => (
        <div className="band" key={yard}>
          <div className="band-inner">
            <Sideline yard={yard} />
            <div className="band-cards">{Array.from({ length: 10 }, (_, i) => <span className="pick pick-empty" key={i} />)}</div>
            <Sideline yard={yard} />
          </div>
        </div>
      ))}
    </div>
  );
}

function caption(order, market) {
  if (order === 'jared') return 'The order Jared would take them. Every yard line is ten picks.';
  if (market && market.priced > 0) return 'Our model, adjusted by what Kalshi traders are paying. Every yard line is ten picks.';
  return 'The order our model has them in. Every yard line is ten picks.';
}

export default function Home() {
  const [year, setYear] = useState(CLASSES[0]);
  const [order, setOrder] = useState('board');
  const [group, setGroup] = useState('');
  const [picked, setPicked] = useState(null);
  const { status, board, retry } = useBoard(year);
  const phone = usePhone();
  const navigate = useNavigate();
  const zone = useRef(null);

  const players = useMemo(() => (board ? board.players : []), [board]);
  const hasJared = players.some((p) => p.jared_rank != null);
  const shown = order === 'jared' && !hasJared ? 'board' : order;
  const bands = useMemo(() => inBands(players, shown, YARDS), [players, shown]);
  const all = useMemo(() => bands.flatMap((b) => b.players), [bands]);
  // Opens on the best player we have a full photo of.
  const selected = all.find((p) => p.slug === picked) || all.find((p) => hasPhoto(p.espn_id)) || all[0];

  const onYear = (e) => {
    if (e.target.value === 'recruits') navigate('/hs-prospects');
    else { setYear(e.target.value); setPicked(null); }
  };

  const onPick = useCallback((p) => {
    setPicked(p.slug);
    const el = zone.current;
    if (!el || !el.scrollIntoView) return;
    const box = el.getBoundingClientRect();
    if (box.bottom < 260) {
      const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
    }
  }, []);

  return (
    <div className="home">
      <div className="home-top">
        <div>
          <h1>{year} draft board</h1>
          <p>{status === 'ready' ? caption(shown, board.market) : 'Every yard line is ten picks.'}</p>
        </div>
        <div className="home-controls">
          <select aria-label="Draft class" value={year} onChange={onYear}>
            {CLASSES.map((c) => <option key={c} value={c}>{c} class</option>)}
            <option value="recruits">High school recruits</option>
          </select>
          {!phone && (
            <select aria-label="Position" value={group} onChange={(e) => setGroup(e.target.value)}>
              <option value="">Every position</option>
              {GROUPS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
          )}
          {hasJared && (
            <div className="home-order" role="group" aria-label="Whose order">
              <button type="button" aria-pressed={shown === 'board'} onClick={() => setOrder('board')}>
                {board.market && board.market.priced > 0 ? 'Model + market' : 'Model'}
              </button>
              <button type="button" aria-pressed={shown === 'jared'} onClick={() => setOrder('jared')}>{phone ? 'Jared’s' : 'Jared’s order'}</button>
            </div>
          )}
        </div>
        {phone && (
          <div className="home-chips" role="group" aria-label="Position">
            <button type="button" aria-pressed={!group} onClick={() => setGroup('')}>Everyone</button>
            {GROUPS.map(([v, label]) => (
              <button type="button" key={v} aria-label={label} aria-pressed={group === v} onClick={() => setGroup(v)}>{v}</button>
            ))}
          </div>
        )}
      </div>

      {status === 'loading' && <EmptyField />}
      {status === 'error' && (
        <div className="home-error" role="alert">
          <h2>The board didn’t load</h2>
          <p>Check your connection, then try again.</p>
          <button type="button" className="btn-primary" onClick={retry}>Try again</button>
        </div>
      )}
      {status === 'ready' && selected && (
        <>
          {!(phone && group) && <EndZone player={selected} innerRef={zone} />}
          <Field bands={bands} selected={selected} group={group} phone={phone} onPick={onPick} />
        </>
      )}
      {status === 'ready' && !selected && (
        <div className="home-error"><h2>No {year} players graded yet</h2><p>The board fills in as the class gets on the field.</p></div>
      )}

      {status === 'ready' && (
        <nav className="tiles" aria-label="More to look at">
          {year !== '2028' && (
            <button type="button" className="tile" onClick={() => { onYear({ target: { value: '2028' } }); window.scrollTo(0, 0); }}>
              <img src={actionFor('5141629').src} alt="" loading="lazy" style={{ objectPosition: '50% 15%' }} />
              <b>The 2028 class</b><span>Dante Moore, Keelon Russell and the rest who went back to school</span>
            </button>
          )}
          <Link className="tile" to="/hs-prospects">
            <img src={image('action/kemon-spell.webp')} alt="" loading="lazy" style={{ objectPosition: '50% 20%' }} />
            <b>Recruits</b><span>Kemon Spell and the next high school classes</span>
          </Link>
          <Link className="tile" to="/services">
            <img src={actionFor('5146735').src} alt="" loading="lazy" style={{ objectPosition: '45% 20%' }} />
            <b>College stars</b><span>Charlie Becker and the rest of the board in photos</span>
          </Link>
          {year === '2028' && (
            <Link className="tile" to="/mock-draft">
              <img src={actionFor('5159175').src} alt="" loading="lazy" style={{ objectPosition: '50% 25%' }} />
              <b>Mock draft</b><span>Run draft night yourself</span>
            </Link>
          )}
        </nav>
      )}

      {status === 'ready' && (
        <div className="home-more">
          <p>NFL success means a Pro Bowl, three seasons as a starter, or similar career value.</p>
          <p>
            <Link to="/leaderboard">See every player</Link>
            <Link to="/backtest">How often it has been right</Link>
          </p>
        </div>
      )}
    </div>
  );
}
