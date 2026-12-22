import React from 'react';
import Jersey from '../../Jersey';
import { splitName } from '../../../lib/board';
import { nflLogoUrl } from '../../nflTeams';
import { nflLook, nick } from './nfl';

/* One pick of the round: the team's logo until it picks, then the player in
   that team's jersey. */
const Slot = React.memo(function Slot({ pick, team, pk, number, color, alt, mine, now }) {
  const label = pk
    ? `Pick ${pick}: ${pk.player.name}, ${pk.player.position}, to the ${nick(team)}`
    : `Pick ${pick}: ${nick(team)}`;
  return (
    <li className={`wall-slot${pk ? ' is-in' : ''}${mine ? ' is-mine' : ''}${now ? ' is-now' : ''}`} aria-label={label} title={label}>
      <span className="wall-no" aria-hidden="true">{pick}</span>
      {pk
        ? <Jersey className="wall-jersey" name={pk.player.name} number={number} position={pk.player.position} look={nflLook(color, alt)} />
        : <img className="wall-logo" src={nflLogoUrl(team, 500)} alt="" />}
      <span className="wall-name" aria-hidden="true">{pk ? splitName(pk.player.name)[1] : nick(team)}</span>
    </li>
  );
});

/* slots: [{ pick, team, pk? }] for one round. */
export default function PickWall({ slots, dressed, teams, userTeam, now }) {
  return (
    <ol className="wall">
      {slots.map(({ pick, team, pk }) => {
        const t = (teams && teams[team]) || {};
        return (
          <Slot
            key={pick}
            pick={pick}
            team={team}
            pk={pk}
            number={pk && dressed[pick] ? dressed[pick].number : null}
            color={t.color}
            alt={t.alt}
            mine={team === userTeam}
            now={pick === now}
          />
        );
      })}
    </ol>
  );
}
