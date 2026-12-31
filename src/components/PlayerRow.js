import React from 'react';
import { Link } from 'react-router-dom';
import { pct, positionName, slugOf } from '../lib/board';
import { onTurf, teamLook } from '../lib/jersey';
import { useTravel } from '../lib/travel';
import Jersey from './Jersey';
import './PlayerRow.css';

/*
 * One player in a list: rank, jersey, name, how far down the field he is, and
 * the pick we expect. Every ranked list uses it. `p` is a row from
 * /api/prospects or /api/big-board. `before` replaces the rank (a rank input)
 * and `actions` sit on the right, outside the link.
 */
const LAST_PICK = 257;

export function pickText(p) {
  if (p.projected_pick == null) return '–';
  return p.projected_pick > LAST_PICK ? 'Undrafted' : String(p.projected_pick);
}

function trendText(p) {
  const d = Math.round(Number(p.trend && p.trend.delta_prob) || 0);
  return d ? `${d > 0 ? 'Up' : 'Down'} ${Math.abs(d)} this week` : '';
}

export function PlayerRows({ children, pick = 'Projected pick', editing = false, label }) {
  return (
    <div className={editing ? 'prows is-editing' : 'prows'}>
      {!editing && (
        <div className="prow-head" aria-hidden="true">
          <span>Player</span><span>Chance of NFL success</span><span>{pick}</span>
        </div>
      )}
      <ol aria-label={label}>{children}</ol>
    </div>
  );
}

export default function PlayerRow({ p, rank, before, actions, showClass = false }) {
  const look = teamLook(p.espn_team_id, p.team);
  const chance = p.success_probability == null ? null : Number(p.success_probability);
  const editing = Boolean(actions);
  const trend = editing ? '' : trendText(p);
  const to = `/player/${slugOf(p.name, p.team)}`;
  const travel = useTravel(to, { player: p }, (e) => e.currentTarget.querySelector('.prow-jersey'));
  return (
    <li className="prow">
      {before || (rank != null && <span className="prow-rank">{rank}</span>)}
      <Link className="prow-link" to={to} state={{ player: p }} onClick={travel}>
        <Jersey className="prow-jersey" name="" number={p.jersey} position={p.position} look={look} />
        <span className="prow-who">
          <b>{p.name}</b>
          <span>
            {positionName((p.position || '').toUpperCase()) || 'Player'}, {look.school}
            {showClass && p.draft_class ? `, ${p.draft_class} draft` : ''}
          </span>
          {p.data_source && p.data_source !== 'espn_live' && <span>Estimated, with no stats on file</span>}
        </span>
        {!editing && (
          <>
            <span className="prow-drive" aria-hidden="true">
              <i style={{ width: `${chance || 0}%`, background: `#${onTurf(look.main)}` }} />
            </span>
            <span className="prow-chance">
              {chance == null ? '–' : pct(chance)}
              <span className="sr-only"> chance of NFL success. </span>
              {trend && <small>{trend}</small>}
            </span>
            <span className="prow-pick"><span className="sr-only">Projected pick: </span>{pickText(p)}</span>
          </>
        )}
      </Link>
      {actions}
    </li>
  );
}
