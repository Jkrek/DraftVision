import React from 'react';
import Headshot from './Headshot';
import Jersey from './Jersey';
import SchoolLogo from './SchoolLogo';
import { teamLook } from '../lib/jersey';
import { driveOf, marketText, pct, positionName, rangeText, statusText } from '../lib/board';
import './PlayerStage.css';

/*
 * One player, in his school's color: jersey, name, how far he has to go, and
 * his headshot when ESPN has one. Used on the home page and on his own page.
 *
 * player: { name, team, teamId, id, position, jersey, chance, draftClass,
 *           rank, market, status, line, … } (see fromField / fromBoard)
 */
function Drive({ line, dates, now }) {
  const d = driveOf(line, dates, now);
  if (!d) return null;
  return (
    <div className="stage-drive">
      <p>{d.text}</p>
      <svg viewBox={d.box} preserveAspectRatio="none" aria-hidden="true">
        <path d={d.area} fill="currentColor" opacity=".16" />
        <path d={d.path} fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

export default function PlayerStage({ player: p, dates = [], heading: H = 'h2', note, children, innerRef }) {
  const look = teamLook(p.teamId, p.team);
  const range = rangeText(p);
  const figures = [
    p.chance != null && ['Chance of NFL success', p.chance < 1 ? 'Under 1%' : pct(p.chance)],
    p.rank && [`${p.draftClass} draft board`, `No. ${p.rank}`],
    range && ['Likely pick range', range],
    p.market && [`Kalshi odds, ${p.market.n === 32 ? 'first round' : `top ${p.market.n}`}`, `${p.market.chance < 1 ? 'Under 1' : Math.round(p.market.chance)}%`],
  ].filter(Boolean);
  return (
    <section
      className="stage"
      ref={innerRef}
      aria-live="polite"
      aria-label="Selected player"
      style={{ '--team': `#${look.main}`, '--on': `#${look.text}` }}
    >
      <div className="stage-in" key={p.id || p.name}>
        <Jersey className="stage-jersey" name={p.name} number={p.jersey} position={p.position} teamId={p.teamId} team={p.team} />
        <div className="stage-words">
          <H>{p.name}</H>
          <p className="stage-who">
            <SchoolLogo className="stage-logo" teamId={p.teamId} />
            <span>
              {positionName(p.position)}, {look.school}
              {p.status ? `. ${statusText(p.status)}` : ''}
            </span>
          </p>
          {p.chance != null && <p className="stage-go">{Math.round(100 - p.chance)} yards from the end zone</p>}
          <dl>{figures.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          {p.market && p.rank && <p className="stage-note">{marketText({ ...p, board_rank: p.rank })}</p>}
          {note}
          <Drive line={p.line} dates={dates} now={p.chance} />
          {children && <div className="stage-actions">{children}</div>}
        </div>
        <Headshot id={p.id} className="stage-head" />
      </div>
    </section>
  );
}
