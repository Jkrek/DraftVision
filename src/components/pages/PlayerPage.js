import { setDescription } from '../PageMeta';
import React, { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { anonFetch } from '../../lib/api';
import { playerRows, gapOf, isPriced } from '../MarketPanel';
import { getPlayerMarkets } from '../../lib/edgeData';
import PlayerStage from '../PlayerStage';
import PlayerReport from '../PlayerReport';
import { fromBoard } from '../../lib/board';
import './PlayerPage.css';

// ── Shared slug helper ───────────────────────────────────────────────────
// `${name}-${team}` lowercased, spaces→'-', strip non-alphanumerics-except-
// dash. The list pages (Leaderboard / College Stars) inline this exact
// expression in their name-cell links — keep the encoding identical.
export function playerSlug(name, team) {
  return `${name}-${team}`
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
}

// The slug is lossy (punctuation stripped), so we can't just un-dash it.
// Query /api/prospects with a few progressively looser guesses pulled from
// the slug's tokens, then exact-match rows by re-encoding name+team.
async function resolveFromSlug(slug) {
  const tokens = slug.split('-').filter(Boolean);
  const longest = [...tokens].sort((a, b) => b.length - a.length)[0];
  const attempts = [
    tokens.length >= 2 ? [`${tokens[0]} ${tokens[1]}`, 20] : null, // "first last"
    tokens.length >= 2 ? [tokens[1], 20] : null,                   // surname
    tokens[0] ? [tokens[0], 20] : null,                            // first name
    longest ? [longest, 20] : null,                                // most selective token
    // Last resort — punctuated names ("Que'Sean") lose characters in the slug
    // and stop substring-matching. The slug's LAST token is a team word (teams
    // are punctuation-free), so a wide query on it always contains the player.
    tokens.length ? [tokens[tokens.length - 1], 2000] : null,
  ];
  const seen = new Set();
  for (const attempt of attempts) {
    if (!attempt) continue;
    const [q, limit] = attempt;
    const key = `${q}|${limit}`;
    if (seen.has(key)) continue;
    seen.add(key);
    try {
      const r = await anonFetch(`/api/prospects?q=${encodeURIComponent(q)}&limit=${limit}`);
      if (!r.ok) continue;
      const d = await r.json();
      const rows = Array.isArray(d.prospects) ? d.prospects : [];
      const hit = rows.find((p) => playerSlug(p.name || '', p.team || '') === slug);
      if (hit) return hit;
    } catch {
      /* try the next guess */
    }
  }
  return null;
}

/* The list he was clicked in already had his whole row. */
const handedOver = (state, slug) => {
  const p = state && state.player;
  return p && 'pick_lo' in p && 'data_source' in p && playerSlug(p.name || '', p.team || '') === slug ? p : null;
};

export default function PlayerPage() {
  const { slug } = useParams();
  const { state } = useLocation();
  const given = handedOver(state, slug);

  const [player, setPlayer] = useState(given);
  const [status, setStatus] = useState(given ? 'ready' : 'loading'); // loading | ready | notfound
  const [boardRank, setBoardRank] = useState(null);
  const [marketNote, setMarketNote] = useState(null);
  const [drive, setDrive] = useState({ dates: [], line: '' }); // his chance, week by week

  useEffect(() => {
    let cancelled = false;
    setBoardRank(null);
    setMarketNote(null);
    setPlayer(given);
    setStatus(given ? 'ready' : 'loading');
    if (given) return undefined;
    resolveFromSlug(slug || '').then((hit) => {
      if (cancelled) return;
      setPlayer(hit);
      setStatus(hit ? 'ready' : 'notfound');
    });
    return () => { cancelled = true; };
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setDrive({ dates: [], line: '' });
    if (!player || !player.espn_id) return undefined;
    let alive = true;
    anonFetch(`/api/field/line?espn_id=${encodeURIComponent(player.espn_id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && d) setDrive(d); })
      .catch(() => {});
    return () => { alive = false; };
  }, [player]);

  // Tab title and description: the player's own, so a shared link, a history
  // entry and a search result all name him (the server sends the same text
  // for the first response — dv_pages.py).
  useEffect(() => {
    if (status === 'notfound') {
      document.title = 'Player not found · DraftVision';
      return;
    }
    if (status !== 'ready' || !player) return;
    const who = [player.position, player.team].filter(Boolean).join(' · ');
    document.title = `${player.name} draft projection${who ? ` — ${who}` : ''} · DraftVision`;
    const facts = [
      player.grade ? `model grade ${player.grade}` : null,
      typeof player.success_probability === 'number'
        ? `${player.success_probability.toFixed(1)}% NFL success probability` : null,
      player.draft_grade ? `projection: ${player.draft_grade}` : null,
    ].filter(Boolean);
    setDescription(`${player.name}${who ? `, ${who}` : ''}${facts.length ? `: ${facts.join(', ')}.` : '.'} Graded weekly by the DraftVision model.`);
  }, [status, player]);

  // Big-board rank — only when the player is on the owner board for their class.
  useEffect(() => {
    if (!player) return;
    const cls = Number(player.draft_class);
    if (!Number.isFinite(cls) || !cls) return;
    let cancelled = false;
    anonFetch(`/api/big-board?class=${cls}&rest=0`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('no board'))))
      .then((d) => {
        if (cancelled) return;
        const board = Array.isArray(d.board) ? d.board : [];
        const me = `${(player.name || '').toLowerCase()}|${(player.team || '').toLowerCase()}`;
        const idx = board.findIndex(
          (p) => `${(p.name || '').toLowerCase()}|${(p.team || '').toLowerCase()}` === me,
        );
        if (idx >= 0) setBoardRank(idx + 1);
      })
      .catch(() => { /* no owner board for this class — chip simply absent */ });
    return () => { cancelled = true; };
  }, [player]);

  // One line in the banner when a market prices him. The numbers are below.
  useEffect(() => {
    if (!player) return undefined;
    let cancelled = false;
    getPlayerMarkets(player.name, player.team).then((d) => {
      if (cancelled) return;
      const rows = playerRows(d);
      const top5 = rows.find(({ row, q }) => q.kind === 'top_n' && q.n === 5 && isPriced(row));
      const gap = top5 ? gapOf(top5.row) : null;
      const apart = top5 && gap != null && (top5.row.disagreement != null
        ? Boolean(top5.row.disagreement)
        : Boolean(top5.row.ledger_eligible) && Math.abs(gap) >= 10);
      if (apart) setMarketNote(gap > 0 ? 'We like him more than traders do.' : 'Traders like him more than we do.');
    });
    return () => { cancelled = true; };
  }, [player]);

  if (status === 'loading') {
    return (
      <div className="pp-page">
        <div className="pp-state">
          <div className="pp-shimmer pp-shimmer-title" />
          <div className="pp-shimmer pp-shimmer-line" />
          <div className="pp-shimmer pp-shimmer-line short" />
        </div>
      </div>
    );
  }

  if (status === 'notfound') {
    return (
      <div className="pp-page">
        <div className="pp-state">
                    <h1 className="pp-nf-title">We can’t find him</h1>
          <p className="pp-nf-body">
            Nobody on the board matches this link. He may have changed schools since it was shared.
          </p>
          <Link className="pp-outline-btn" to="/leaderboard">See all players</Link>
        </div>
      </div>
    );
  }

  const isEst = player.data_source && player.data_source !== 'espn_live';

  return (
    <div className="pp-page">

      <PlayerStage
        heading="h1"
        player={{ ...fromBoard(player), line: drive.line }}
        dates={drive.dates}
        note={(isEst || boardRank != null || marketNote) && (
          <p className="stage-note">
            {[boardRank != null && `No. ${boardRank} on Jared’s ${player.draft_class} board.`, isEst && 'Estimated from his position and school: he has no verified stats yet.'].filter(Boolean).join(' ')}
            {marketNote && ` ${marketNote}`}
          </p>
        )}
      >
        <Link className="stage-main" to={`/compare?a=${slug}`}>Compare him</Link>
        <Link to="/mock-draft">Draft him</Link>
      </PlayerStage>

      <PlayerReport player={player} />
    </div>
  );
}
