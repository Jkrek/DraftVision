import React from 'react';
import Headshot from './Headshot';
import Jersey from './Jersey';
import { teamLook } from '../lib/jersey';
import './PlayerArt.css';

/* A player's picture anywhere on the site: his jersey, with his ESPN headshot
   in front of it when there is one, on his school's color. Works for all
   15,000, which a photo never will. */
export default function PlayerArt({ player: p, className = '', plain = false, lazy = false }) {
  const teamId = p.teamId || p.espn_team_id;
  const look = teamLook(teamId, p.team);
  return (
    <span className={`art ${className}`} style={plain ? undefined : { background: `#${look.main}` }}>
      <Jersey name={p.name} number={p.jersey} position={p.position} teamId={teamId} team={p.team} />
      <Headshot id={p.id || p.espn_id} className="art-face" lazy={lazy} />
    </span>
  );
}
