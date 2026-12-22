import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { anonFetch } from '../../lib/api';
import { actionFor, image } from '../../lib/media';
import { schoolName } from '../../lib/board';
import PageHero from '../PageHero';
import PlayerArt from '../PlayerArt';
import './services.css';

/* College stars — the board as a wall of players in their own colors. */
const CLASSES = ['2027', '2028', '2029'];
const STEP = 24;

function Star({ player: p }) {
  return (
    <Link className="star" to={`/player/${p.slug}`}>
      <PlayerArt player={p} className="star-art" lazy />
      <span className="star-words">
        <b>{p.name}</b>
        <span>{p.position}, {schoolName(p.team)}</span>
        <span>No. {p.board_rank}{p.success_probability != null ? `, ${Math.round(p.success_probability)}% to succeed` : ''}</span>
      </span>
    </Link>
  );
}

export default function CollegeStars() {
  const [year, setYear] = useState(CLASSES[0]);
  const [players, setPlayers] = useState(null);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(STEP);

  useEffect(() => {
    const ctrl = new AbortController();
    setPlayers(null); setFailed(false); setShown(STEP);
    anonFetch(`/api/board?class=${year}&limit=96`, { signal: ctrl.signal })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d) => setPlayers(d.players.filter((p) => p.board_rank <= 96)))
      .catch((e) => { if (e.name !== 'AbortError') setFailed(true); });
    return () => ctrl.abort();
  }, [year]);

  return (
    <div className="stars-page">
      <PageHero
        title="College stars"
        lede="The 96 best players in each class. Pick anyone to read his report."
        photo={{ src: image('action/5079720.webp'), alt: 'Jeremiah Smith of Ohio State runs past a defender', focus: actionFor('5079720').focus }}
      />
      <div className="stars-main">
        <div className="stars-classes" role="group" aria-label="Draft class">
          {CLASSES.map((c) => (
            <button type="button" key={c} aria-pressed={c === year} onClick={() => setYear(c)}>{c}</button>
          ))}
        </div>
        {failed && <p role="alert">The players didn’t load. Refresh the page to try again.</p>}
        {!failed && !players && <p role="status">Loading players…</p>}
        {players && (
          <>
            <div className="stars-wall">{players.slice(0, shown).map((p) => <Star key={p.slug} player={p} />)}</div>
            {shown < players.length && (
              <button type="button" className="btn-outline" onClick={() => setShown((n) => n + STEP)}>Show more</button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
