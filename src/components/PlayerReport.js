import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { anonFetch } from '../lib/api';
import { fromBoard, GROUPS, pct, positionGroup, slugOf } from '../lib/board';
import { getPlayerMarkets } from '../lib/edgeData';
import { isPriced, playerRows } from './MarketPanel';
import PlayerField from './PlayerField';
import './PlayerReport.css';

/* Everything under a player's banner: where he stands in his class, what the
   model noticed, how similar players turned out, and what the market says. */

/* True once the element has been on screen. Things run when you can see them. */
function useSeen() {
  const ref = useRef(null);
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (seen || !ref.current) return undefined;
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); o.disconnect(); } }, { threshold: 0.2 });
    o.observe(ref.current);
    return () => o.disconnect();
  }, [seen]);
  return [ref, seen];
}

const groupName = (key) => (GROUPS.find(([k]) => k === key) || [null, 'Players'])[1];
const same = (a, b) => (a.espn_id && b.espn_id ? String(a.espn_id) === String(b.espn_id) : a.name === b.name && a.team === b.team);

/* ── His class ── */
export function standing(rows, me) {
  const at = rows.findIndex((r) => same(r, me));
  return at < 0 ? null : at + 1;
}

function HisClass({ player }) {
  const [ref, seen] = useSeen();
  const navigate = useNavigate();
  const [found, setFound] = useState(null);
  const group = positionGroup((player.position || '').toUpperCase());
  const year = player.draft_class;

  useEffect(() => {
    let alive = true;
    setFound(null);
    if (!year || !group) return undefined;
    anonFetch(`/api/prospects?position=${encodeURIComponent(group)}&draft_class=${year}&sort=success&limit=2000`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && d && Array.isArray(d.prospects)) setFound(d.prospects); })
      .catch(() => {});
    return () => { alive = false; };
  }, [group, year]);

  // The best forty, and always him.
  const marks = useMemo(() => {
    if (!found) return null;
    const top = found.slice(0, 40);
    return (top.some((r) => same(r, player)) ? top : [...top, player]).map(fromBoard);
  }, [found, player]);

  const place = found && standing(found, player);
  if (found && found.length < 2) return null;
  return (
    <section className="pr-class" ref={ref} aria-labelledby="pr-class">
      <div className="pr-wrap">
        <h2 id="pr-class">Against the {year} {groupName(group).toLowerCase()}</h2>
        <p>
          {place ? `He ranks ${place.toLocaleString()} of ${found.length.toLocaleString()}. ` : ''}
          Everyone stands on the yard line that matches his chance of NFL success. He is the one circled.
        </p>
      </div>
      <PlayerField
        players={seen ? marks : null}
        selectedId={player.espn_id}
        onPick={(p) => navigate(`/player/${slugOf(p.name, p.team)}`)}
        label={`The top 40 ${year} ${groupName(group).toLowerCase()} on a field, with ${player.name} circled at the ${Math.round(player.success_probability || 0)} yard line`}
      />
    </section>
  );
}

/* ── What moved him ── */
const PLAIN = {
  'Scout Consensus Rank': 'Where scouts rank him',
  'Not on a Scouting List': 'No scouting list has him',
  'Production Score': 'His stats',
  'Final-Season Production (all positions)': 'His stats this season',
  'Career Production (all positions)': 'His stats across his career',
  'Weight (vs position)': 'His weight for the position',
  'Height (vs position)': 'His height for the position',
  'Recruiting National Rank': 'His rank as a recruit',
  'Recruiting Rating': 'His rating as a recruit',
  'Recruiting Stars': 'His stars as a recruit',
  'Years in College': 'How long he has been in college',
  'College Seasons Played': 'Seasons he has played',
  'Early Declare': 'Whether he can leave early',
  'Team SP+ Rating': 'How good his team is',
  'College Competition Level': 'The level he plays at',
  'Combine Athleticism': 'No combine numbers yet',
  'All-Star Game Invite': 'All-star game invite',
};
export const plainFactor = (f) => PLAIN[f] || (/^Position: /.test(f) ? 'The position he plays' : f.replace(' (vs position)', ' for the position'));

export function strength(v) {
  const a = Math.abs(v);
  return `${v < 0 ? 'Hurts' : 'Helps'}${a >= 1 ? ' a lot' : a >= 0.3 ? '' : ' a little'}`;
}

function WhatMovedHim({ factors }) {
  const [ref, seen] = useSeen();
  const signed = (factors || []).filter((f) => Math.abs(f.contribution) >= 0.05);
  if (!signed.length) return null;
  const unlisted = signed.some((f) => f.feature === 'Not on a Scouting List' && f.contribution < 0);
  const most = Math.max(...signed.map((f) => Math.abs(f.contribution)));
  return (
    <section className={seen ? 'pr-why is-seen' : 'pr-why'} ref={ref} aria-labelledby="pr-why">
      <h2 id="pr-why">What moved him</h2>
      <ul>
        {signed.map((f, i) => (
          <li key={f.feature} className={f.contribution < 0 ? 'is-back' : ''}>
            <span className="pr-why-name">{plainFactor(f.feature)}</span>
            <span className="pr-why-track" aria-hidden="true">
              <i style={{ '--far': `${Math.max(3, (Math.abs(f.contribution) / most) * 50)}%`, transitionDelay: `${i * 70}ms` }} />
            </span>
            <span className="pr-why-word">{strength(f.contribution)}</span>
          </li>
        ))}
      </ul>
      {unlisted && (
        <p>Most players no scouting list mentions are never drafted, whatever their numbers.</p>
      )}
    </section>
  );
}

/* ── Players like him ── */
/* "R1 · 2019 · 4x Pro Bowl" → ["Round 1, 2019", "4x Pro Bowl"] */
export function career(comp) {
  const [round, year, ...rest] = String(comp.outcome || '').split(' · ');
  const drafted = /^R\d/.test(round) && year ? `Round ${round.slice(1)}, ${year}` : [round === 'UDFA' ? 'Undrafted' : round, year].filter(Boolean).join(', ');
  const after = rest.join(', ');
  return [drafted, after ? after[0].toUpperCase() + after.slice(1) : comp.nfl_success ? 'Made it' : 'Did not stick'];
}

function LikeHim({ comps }) {
  if (!comps || !comps.length) return null;
  const made = comps.filter((c) => c.nfl_success).length;
  const count = ['None', 'One', 'Two', 'Three', 'Four', 'Five'][made] || made;
  return (
    <section className="pr-like" aria-labelledby="pr-like">
      <h2 id="pr-like">Players like him</h2>
      <p>The closest matches in past drafts by size, stats and recruiting. {count} of the {['', 'one', 'two', 'three', 'four', 'five'][comps.length] || comps.length} made it.</p>
      <ul>
        {comps.map((c) => {
          const [drafted, after] = career(c);
          return (
            <li key={c.name} className={c.nfl_success ? 'is-hit' : ''}>
              <b>{c.name}</b>
              <span>{drafted}</span>
              <strong>{after}</strong>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ── Kalshi ── */
const ordinal = (n) => { const t = n % 100; return n + (t > 10 && t < 14 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'); };
export function question(q) {
  if (q.kind === 'top_n') return q.n === 32 ? 'Goes in the first round' : `Goes in the top ${q.n}`;
  if (q.kind === 'pick_eq') return `Goes ${ordinal(q.n || 1)}`;
  return q.kind === 'heisman' ? 'Wins the Heisman' : q.label;
}

function Odds({ player }) {
  const [data, setData] = useState(null);
  const [ref, seen] = useSeen();
  useEffect(() => {
    let alive = true;
    setData(null);
    getPlayerMarkets(player.name, player.team).then((d) => { if (alive) setData(d); });
    return () => { alive = false; };
  }, [player.name, player.team]);
  const rows = playerRows(data).filter(({ row }) => row.yes_price_cents != null).slice(0, 4);
  const other = rows.find(({ row }) => row.draft_year != null && Number(row.draft_year) !== Number(player.draft_class));
  return (
    <div className="pr-odds-slot" ref={ref}>
      {rows.length > 0 && (
        <section className={seen ? 'pr-odds is-seen' : 'pr-odds'} aria-labelledby="pr-odds">
          <h2 id="pr-odds">What traders think</h2>
          <p>
            Prices on Kalshi, where people bet on the draft. A price of 32¢ means about a 32% chance.
            {other ? ` These are for the ${other.row.draft_year} draft. We expect him in ${player.draft_class}.` : ''}
          </p>
          <ul>
            {rows.map(({ row, q }) => (
              <li key={row.ticker || q.label}>
                <h3>{row.url ? <a href={row.url} target="_blank" rel="noopener noreferrer">{question(q)}</a> : question(q)}</h3>
                <div className="pr-odds-row"><span>Traders</span><i style={{ '--far': `${row.yes_price_cents}%` }} /><b>{pct(row.yes_price_cents)}</b></div>
                {isPriced(row) && <div className="pr-odds-row is-us"><span>Us</span><i style={{ '--far': `${row.model_prob}%` }} /><b>{pct(row.model_prob)}</b></div>}
              </li>
            ))}
          </ul>
          {data.on_ledger && <Link to="/futures">We score these after the draft</Link>}
        </section>
      )}
    </div>
  );
}

/* ── The basics ── */
export function basics(player, d) {
  const s = (d && d.stats) || {};
  const real = s.physical_is_real;
  return [
    // graded on the curve of 15,000, a B can still be a 1% chance
    player.grade && Number(player.success_probability) >= 5 && ['Grade', player.grade],
    player.draft_grade && [`${player.draft_class || ''} projection`.trim(), player.draft_grade],
    real && s.display_height && ['Height', s.display_height],
    real && s.display_weight && ['Weight', s.display_weight],
    player.class_year && ['Year', { FR: 'Freshman', SO: 'Sophomore', JR: 'Junior', SR: 'Senior', GR: 'Graduate' }[player.class_year] || player.class_year],
    Number(player.games_played) > 0 && ['Games this season', String(Math.round(player.games_played))],
  ].filter(Boolean);
}

export default function PlayerReport({ player }) {
  const [d, setD] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setD(null);
    setFailed(false);
    anonFetch('/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: player.name, position: player.position, team: player.team, espn_id: player.espn_id,
        class_year: player.class_year, draft_class: player.draft_class,
      }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('predict failed'))))
      .then((x) => { if (alive) setD(x); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [player]);

  return (
    <div className="pr">
      <dl className="pr-basics pr-wrap">
        {basics(player, d).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
      </dl>
      <HisClass player={player} />
      <div className="pr-wrap pr-body">
        {!d && !failed && <p role="status">Looking at what moved him…</p>}
        {failed && <p>We could not load the reasons right now. His chance and pick range above still stand.</p>}
        {d && <WhatMovedHim factors={d.top_factors} />}
        {d && <LikeHim comps={d.historical_comps} />}
        <Odds player={player} />
        <a
          className="pr-film"
          href={`https://www.youtube.com/@jkrek/search?query=${encodeURIComponent(player.name || '')}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Look for his film on JK Football
        </a>
      </div>
    </div>
  );
}
