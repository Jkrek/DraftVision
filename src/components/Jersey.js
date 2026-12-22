import React, { useId } from 'react';
import { teamLook } from '../lib/jersey';
import { splitName } from '../lib/board';

const SHAPE = 'M74 14Q100 24 126 14L150 21Q176 27 186 48Q195 70 198 98L164 110L158 92Q155 160 162 216Q100 228 38 216Q45 160 42 92L36 110L2 98Q5 70 14 48Q24 27 50 21Z';

/* His jersey: school colors, name and number. Every player has one, so this
   is a player's picture everywhere; photos are for banners. A player with no
   number on file gets his position instead. `look` dresses him in another
   team's colors (the mock draft's NFL jerseys). */
export default function Jersey({ name, number, position, teamId, team, look: given, className }) {
  const clip = useId();
  const look = given || teamLook(teamId, team);
  const plate = splitName(name)[1].toUpperCase();
  const back = String(number === 0 ? 0 : number || position || '');
  const long = back.length > 1;
  return (
    <svg className={className} viewBox="0 0 200 228" aria-hidden="true" focusable="false">
      <clipPath id={clip}><path d={SHAPE} /></clipPath>
      <path d={SHAPE} fill={`#${look.main}`} />
      <g clipPath={`url(#${clip})`} fill="none">
        <path d="M-4 78Q20 80 42 92M-4 92Q18 94 40 106M204 78Q180 80 158 92M204 92Q182 94 160 106" stroke={`#${look.trim}`} strokeWidth="7" />
        <path d="M0 0H30Q50 60 44 110Q50 170 44 228H0ZM200 0H176Q160 60 160 110Q154 170 160 228H200Z" fill="#000" opacity=".15" />
        <path d="M52 128Q70 170 56 228H72Q84 178 52 128ZM150 126Q132 172 142 228H128Q120 176 150 126Z" fill="#000" opacity=".13" />
        <path d="M50 21Q34 40 42 92M150 21Q166 40 158 92M52 24Q100 44 148 24" stroke="#000" strokeOpacity=".25" strokeWidth="2" />
        <path d="M20 44Q34 30 58 27Q40 42 34 66Z" fill="#fff" opacity=".16" />
        <path d="M70 10Q100 34 130 10" stroke={`#${look.trim}`} strokeWidth="8" />
      </g>
      <path d={SHAPE} fill="none" stroke="#fff" strokeOpacity=".3" strokeWidth="1.5" />
      <text
        x="100"
        y="64"
        textAnchor="middle"
        fill={`#${look.number}`}
        style={{ font: '800 17px Archivo, sans-serif', letterSpacing: '.5px' }}
        {...(plate.length > 8 ? { textLength: Math.min(106, plate.length * 10), lengthAdjust: 'spacingAndGlyphs' } : {})}
      >
        {plate}
      </text>
      <text
        x="100"
        y={long ? 163 : 168}
        textAnchor="middle"
        fill={`#${look.number}`}
        stroke={`#${look.outline}`}
        strokeWidth="7"
        strokeLinejoin="round"
        style={{
          font: `900 ${back.length > 2 ? 56 : long ? 102 : 114}px Archivo, sans-serif`,
          fontStretch: long ? '72%' : '90%',
          paintOrder: 'stroke',
        }}
      >
        {back}
      </text>
    </svg>
  );
}
