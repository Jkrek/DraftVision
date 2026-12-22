import React from 'react';
import Headshot from '../../Headshot';
import Jersey from '../../Jersey';
import SchoolLogo from '../../SchoolLogo';
import { schoolName } from '../../../lib/board';
import { NEED_HIGH, NEED_SOME } from './draftEngine';

/* The model's five best picks for the team on the clock. One tap drafts;
   keys 1 to 5 do the same (handled by the page). */
export default function Shortlist({ picks, onDraft }) {
  return (
    <ol className="short">
      {picks.map(({ index, player: p, fit }, i) => (
        <li key={`${p.name}-${p.team}`}>
          <button type="button" className="short-card" onClick={() => onDraft(index)} aria-label={`Draft ${p.name}, ${p.position}, ${schoolName(p.team)}`}>
            <span className="short-key" aria-hidden="true">{i + 1}</span>
            <span className="short-art">
              <Jersey name={p.name} number={p.jersey} position={p.position} teamId={p.espn_team_id} team={p.team} />
              <Headshot id={p.espn_id} className="short-face" />
            </span>
            <b>{p.name}</b>
            <span className="short-line">
              <SchoolLogo teamId={p.espn_team_id} />
              {p.position}, {schoolName(p.team)}
            </span>
            <span className="short-line">
              No. {p.boardRank} on the board
              {fit.need >= NEED_SOME && <em>{fit.need >= NEED_HIGH ? 'Top need' : 'Need'}</em>}
            </span>
            <span className="short-go">{i === 0 ? 'Draft the model’s pick' : 'Draft'}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
