import React, { useEffect, useRef } from 'react';
import Headshot from '../../Headshot';
import Jersey from '../../Jersey';
import SchoolLogo from '../../SchoolLogo';
import { positionName, schoolName } from '../../../lib/board';
import { pickGrade } from './draftEngine';
import { landedText, numberText } from './rookie';
import { nick, paint } from './nfl';

const POS = { LCB: 'CB', RCB: 'CB', NB: 'Nickel', LDE: 'DE', RDE: 'DE', LDT: 'DT', RDT: 'DT', LILB: 'ILB', RILB: 'ILB', WLB: 'OLB', SLB: 'OLB' };

/* The depth chart at his position, next season. A contract that ends before
   then is struck through; the rookies are in the team's color. */
export function DepthChart({ spots, season }) {
  return (
    <div className="depth">
      {spots.map((s, i) => (
        <div className="depth-spot" key={`${s.pos}-${i}`}>
          <b>{POS[s.pos] || s.pos}</b>
          <ol>
            {s.players.map((p) => {
              const gone = !p.rookie && p.ends != null && p.ends <= season;
              return (
                <li key={p.name} className={p.rookie ? 'is-rookie' : gone ? 'is-gone' : undefined}>
                  <span>{p.name}</span>
                  <small>{p.rookie ? `Pick ${p.rookie}` : gone ? 'Contract ends' : p.ends ? `Through ${p.ends}` : 'Contract unknown'}</small>
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}

function gradeText(pk, label) {
  const d = pk.delta;
  const value = d > 3 ? `He was still there ${d} picks after his board rank.`
    : d < -3 ? `That is ${-d} picks ahead of his board rank.` : 'That is right about where the board has him.';
  return `${value}${pk.need >= 0.4 && label ? ` ${label} was a need.` : ''}`;
}

/* Your pick, in his new colors. */
export default function Reveal({ pk, worn, look, chart, season, label, onNext, nextLabel }) {
  const next = useRef(null);
  useEffect(() => {
    window.scrollTo(0, 0); // he is the first thing on the page
    if (next.current) next.current.focus({ preventScroll: true });
  }, [pk.pick]);
  const p = pk.player;
  const team = nick(pk.team);
  const grade = pickGrade(pk);
  const at = chart && chart.landed[pk.pick];
  const spots = chart ? chart.spots.filter((s) => s.group === pk.needGroup) : [];
  return (
    <section className="reveal" style={paint(look)} aria-labelledby="reveal-name">
      <div className={`reveal-in${at ? '' : ' no-chart'}`}>
        <div className="reveal-art">
          <Headshot id={p.espn_id} className="reveal-face" />
          <Jersey className="reveal-jersey" name={p.name} number={worn && worn.number} position={p.position} look={look} />
        </div>
        <div className="reveal-words">
          <p className="reveal-call">With pick {pk.pick}, the {pk.team} select</p>
          <h2 id="reveal-name">{p.name}</h2>
          <p className="reveal-who">
            <SchoolLogo teamId={p.espn_team_id} />
            {positionName(p.position)}, {schoolName(p.team)}
          </p>
          {grade && (
            <p className="reveal-grade">
              <b>{grade.letter}</b>
              <span>{gradeText(pk, label)}</span>
            </p>
          )}
          {numberText(p, worn, team) && <p className="reveal-number">{numberText(p, worn, team)}</p>}
          <button ref={next} type="button" className="mock-btn on-team" onClick={onNext}>{nextLabel}</button>
        </div>
        {at && (
          <div className="reveal-depth">
            <h3>Where he fits in {season + 1}</h3>
            <p>{landedText(at, season)}</p>
            <DepthChart spots={spots} season={season} />
          </div>
        )}
      </div>
    </section>
  );
}
