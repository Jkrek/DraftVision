import React, { useEffect, useMemo, useState } from 'react';
import { anonFetch } from '../../lib/api';
import { GROUPS, positionGroup } from '../../lib/board';
import { image } from '../../lib/media';
import PageHero from '../PageHero';
import PlayerRow, { PlayerRows } from '../PlayerRow';
import './Leaderboard.css';

/* Every graded player in one list. The first page paints fast and the rest of
   the board streams in behind it. */
const PAGE_SIZE   = 100;
const FIRST_PAGE  = 300;
const FETCH_CHUNK = 2000; // server max per request

const SORTS = {
  success: ['Best chance first', (a, b) => (b.success_probability || 0) - (a.success_probability || 0)],
  pick: ['Earliest pick first', (a, b) => (a.draft_class || 9999) - (b.draft_class || 9999)
    || (a.projected_pick || 9999) - (b.projected_pick || 9999)],
  name: ['By name', (a, b) => (a.name || '').localeCompare(b.name || '')],
  team: ['By school', (a, b) => (a.team || '').localeCompare(b.team || '')
    || (b.success_probability || 0) - (a.success_probability || 0)],
};

// "2026-08-14T03:12:00Z" -> "Aug 14"; null on anything unparseable.
function formatBoardDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function Leaderboard() {
  const [prospects, setProspects] = useState([]);
  const [meta, setMeta]           = useState(null);
  const [loading, setLoading]     = useState(true);
  const [streaming, setStreaming] = useState(false);
  const [failed, setFailed]       = useState(false);

  const [group, setGroup]   = useState('');
  const [cls, setCls]       = useState('');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('success');
  const [pages, setPages]   = useState(1);

  // Progressive load: paint fast with a small first page, then stream the
  // rest of the board in the background with offset pagination. Rows are
  // deduped by name+team; client-side sorting keeps order consistent.
  useEffect(() => {
    let cancelled = false;
    const keyOf = (p) => `${(p.name || '').toLowerCase()}|${(p.team || '').toLowerCase()}`;

    async function fetchRemainder(first) {
      const seen = new Set(first.map(keyOf));
      let merged = first;
      let offset = first.length;
      try {
        for (;;) {
          const r = await anonFetch(`/api/prospects?limit=${FETCH_CHUNK}&offset=${offset}`);
          const d = await r.json();
          if (cancelled) return;
          const rows = Array.isArray(d.prospects) ? d.prospects : [];
          if (rows.length === 0) break;
          offset += rows.length;
          const fresh = rows.filter(p => {
            const k = keyOf(p);
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
          if (fresh.length) {
            merged = merged.concat(fresh);
            setProspects(merged);
          }
          if (rows.length < FETCH_CHUNK) break;
        }
      } catch {
        /* keep whatever streamed in — the first page stays usable */
      }
      if (!cancelled) setStreaming(false);
    }

    setLoading(true);
    anonFetch(`/api/prospects?limit=${FIRST_PAGE}`)
      .then(r => r.json())
      .then(data => {
        if (cancelled) return;
        const first = Array.isArray(data.prospects) ? data.prospects : [];
        setProspects(first);
        setMeta(data.meta || null);
        setLoading(false);
        if (first.length >= FIRST_PAGE) {
          setStreaming(true);
          fetchRemainder(first);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
          setLoading(false);
        }
      });
    return () => { cancelled = true; };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return prospects
      .filter((p) => (!group || positionGroup((p.position || '').toUpperCase()) === group)
        && (!cls || String(p.draft_class || '') === cls)
        && (!q || `${p.name} ${p.position} ${p.team}`.toLowerCase().includes(q)))
      .sort(SORTS[sortBy][1]);
  }, [prospects, group, cls, search, sortBy]);

  const classes = useMemo(
    () => [...new Set(prospects.map((p) => p.draft_class).filter(Boolean))].sort(), [prospects]);

  const change = (set) => (e) => { set(e.target.value); setPages(1); };
  const reset = () => { setGroup(''); setCls(''); setSearch(''); setPages(1); };
  const shown = filtered.slice(0, pages * PAGE_SIZE);
  const total = streaming && !group && !cls && !search && meta && meta.total ? meta.total : filtered.length;
  const updated = formatBoardDate(meta && meta.generated_at);

  return (
    <div className="lb-page">
      <PageHero
        title="All players"
        lede="Every college player the model has graded. Nobody edits this order."
        photo={{ src: image('action/ohio-state.webp'), alt: 'Two Ohio State players celebrate a touchdown', focus: '50% 25%' }}
      >
        <p className="ph-note" aria-live="polite">
          {loading ? 'Loading players' : `${total.toLocaleString()} ${total === 1 ? 'player' : 'players'}${updated ? `, updated ${updated}` : ''}`}
        </p>
      </PageHero>

      <div className="lb-main">
        <div className="lb-controls">
          <input type="search" value={search} onChange={change(setSearch)} placeholder="Player or school" aria-label="Search by player or school" />
          <select aria-label="Position" value={group} onChange={change(setGroup)}>
            <option value="">Every position</option>
            {GROUPS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
          <select aria-label="Draft class" value={cls} onChange={change(setCls)}>
            <option value="">Every class</option>
            {classes.map((y) => <option key={y} value={y}>{y} class</option>)}
          </select>
          <select aria-label="Order" value={sortBy} onChange={change(setSortBy)}>
            {Object.entries(SORTS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </div>

        {failed && <p className="lb-state">The players didn’t load. Check your connection and reload the page.</p>}
        {!loading && !failed && shown.length === 0 && (
          <p className="lb-state">
            {streaming ? 'Still loading players. ' : 'Nobody matches. '}
            <button type="button" onClick={reset}>Show everyone</button>
          </p>
        )}
        {shown.length > 0 && (
          <PlayerRows label="Players">
            {shown.map((p, i) => <PlayerRow key={`${p.name}|${p.team}`} p={p} rank={i + 1} showClass={!cls} />)}
          </PlayerRows>
        )}
        {shown.length < filtered.length && (
          <button type="button" className="lb-more" onClick={() => setPages((n) => n + 1)}>Show 100 more</button>
        )}
      </div>
    </div>
  );
}
