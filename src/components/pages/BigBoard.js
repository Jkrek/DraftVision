import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { anonFetch } from '../../lib/api';
import PageHero from '../PageHero';
import PlayerRow, { PlayerRows } from '../PlayerRow';
import { actionFor } from '../../lib/media';
import './BigBoard.css';

// Owner-curated big board per draft class. Reads GET /api/big-board?class=YYYY
// ({class, board, rest, missing, updated_at}); when that endpoint is absent
// it degrades to the model ranking from
// /api/prospects?draft_class=YYYY. Owner editing POSTs {class, board:["Name|Team"]}
// with the analytics key (same sessionStorage slot as /insights).

const KEY_STORE = 'dv_analytics_key';
const CLASSES = ['2027', '2028', '2029'];
const PAGE_SIZE = 100;

const GRADE_ORDER = { 'A+': 0, 'A': 1, 'A-': 2, 'B+': 3, 'B': 4, 'B-': 5, 'C+': 6, 'C': 7, 'C-': 8, 'D': 9 };

const keyOf = (p) => `${p.name}|${p.team || ''}`;
const mirrorKey = (year) => `dv_big_board_${year}`;
const myBoardKey = (year) => `dv_my_board_${year}`;

const VIEWS = [
  { id: 'jared', label: 'Jared’s board' },
  { id: 'my', label: 'Your board' },
  { id: 'model', label: 'The model' },
];

// Same default ordering the leaderboard uses — "model ranked".
function modelSort(list) {
  return [...list].sort((a, b) =>
    (GRADE_ORDER[a.grade] ?? 9) - (GRADE_ORDER[b.grade] ?? 9) ||
    (b.success_probability || 0) - (a.success_probability || 0),
  );
}

// "2026-08-18T03:12:00Z" -> "Aug 18"; null on anything unparseable.
function formatDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// Last-saved board mirrored to localStorage (covers post-redeploy resets).
function readMirror(year) {
  try {
    const raw = localStorage.getItem(mirrorKey(year));
    const arr = raw ? JSON.parse(raw) : null;
    return Array.isArray(arr) && arr.length ? arr : null;
  } catch {
    return null;
  }
}

function writeMirror(year, keys) {
  try {
    localStorage.setItem(mirrorKey(year), JSON.stringify(keys));
  } catch {
    /* private mode etc. — mirror is best-effort */
  }
}

// Visitor's personal board — "Name|Team" keys in localStorage, per class.
function readMyBoard(year) {
  try {
    const raw = localStorage.getItem(myBoardKey(year));
    const arr = raw ? JSON.parse(raw) : null;
    return Array.isArray(arr)
      ? arr.filter((k, i) => typeof k === 'string' && arr.indexOf(k) === i)
      : [];
  } catch {
    return [];
  }
}

function writeMyBoard(year, keys) {
  try {
    localStorage.setItem(myBoardKey(year), JSON.stringify(keys));
  } catch {
    /* private mode etc. — best-effort */
  }
}

/* A ranked player being moved around: type a rank, or use the arrows. */
function EditRow({ p, i, count, onRank, onMove, onRemove, from }) {
  return (
    <PlayerRow
      p={p}
      before={(
        <input
          key={`${keyOf(p)}-${i}`}
          className="bb-rank-input"
          type="number"
          min="1"
          max={count}
          defaultValue={i + 1}
          aria-label={`Rank for ${p.name}`}
          onBlur={(e) => onRank(i, e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }}
        />
      )}
      actions={(
        <span className="bb-ctls">
          <button type="button" disabled={i === 0} onClick={() => onMove(i, i - 1)} aria-label={`Move ${p.name} up`}>↑</button>
          <button type="button" disabled={i === count - 1} onClick={() => onMove(i, i + 1)} aria-label={`Move ${p.name} down`}>↓</button>
          <button type="button" onClick={() => onRemove(i)} aria-label={`Remove ${p.name} from ${from}`}>✕</button>
        </span>
      )}
    />
  );
}

/* The rest of the class, to add from. */
function Pool({ year, search, onSearch, results, has, onAdd }) {
  return (
    <>
      <h2 className="bb-pool-title">Add players from {year}</h2>
      <input
        className="bb-search"
        type="search"
        value={search}
        onChange={(e) => onSearch(e.target.value)}
        placeholder="Player, position or school"
        aria-label={`Search the ${year} class`}
      />
      {results.length === 0 ? <p className="bb-state">Nobody matches.</p> : (
        <PlayerRows editing label={`Players in the ${year} class`}>
          {results.map((p) => {
            const on = has(keyOf(p));
            return (
              <PlayerRow
                key={keyOf(p)}
                p={p}
                actions={<button type="button" className="bb-btn" disabled={on} onClick={() => onAdd(p)}>{on ? 'Added' : 'Add'}</button>}
              />
            );
          })}
        </PlayerRows>
      )}
    </>
  );
}

export default function BigBoard() {
  const [classTab, setClassTab] = useState(CLASSES[0]);
  const [view, setView] = useState('jared'); // 'jared' | 'my' | 'model'
  const [data, setData] = useState(null); // {board, rest, missing, updatedAt, fallback}
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reload, setReload] = useState(0);
  const [page, setPage] = useState(0);

  // Editor state — draft === null means "not editing".
  const [draft, setDraft] = useState(null);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [justSaved, setJustSaved] = useState(false); // transient "Saved ✓" confirmation
  const [keyPrompt, setKeyPrompt] = useState({ open: false, restore: false });
  const [keyInput, setKeyInput] = useState('');

  // Visitor's personal board — always-editable, browser-local, no admin key.
  const [myKeys, setMyKeys] = useState(() => readMyBoard(CLASSES[0]));
  const [mySearch, setMySearch] = useState('');

  useEffect(() => {
    setMyKeys(readMyBoard(classTab));
    setMySearch('');
  }, [classTab]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    setPage(0);
    (async () => {
      try {
        const r = await anonFetch(`/api/big-board?class=${classTab}`);
        if (!r.ok) throw new Error('no-board-api');
        const d = await r.json();
        if (!alive) return;
        setData({
          board: Array.isArray(d.board) ? d.board : [],
          rest: Array.isArray(d.rest) ? d.rest : [],
          missing: Array.isArray(d.missing) ? d.missing : [],
          updatedAt: d.updated_at || null,
          fallback: false,
        });
      } catch {
        // Board API unavailable — degrade to the model ranking for the class.
        try {
          const r2 = await anonFetch(`/api/prospects?draft_class=${classTab}&limit=2000`);
          if (!r2.ok) throw new Error('http');
          const d2 = await r2.json();
          if (!alive) return;
          setData({
            board: [],
            rest: modelSort(Array.isArray(d2.prospects) ? d2.prospects : []),
            missing: [],
            updatedAt: null,
            fallback: true,
          });
        } catch {
          if (alive) { setData(null); setError('Failed to load the big board.'); }
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [classTab, reload]);

  const board = useMemo(() => (data ? data.board : []), [data]);
  const rest = useMemo(() => (data ? data.rest : []), [data]);

  // Full class pool (board + rest, deduped) — editor search runs over this.
  const pool = useMemo(() => {
    const seen = new Set();
    const out = [];
    [...board, ...rest].forEach((p) => {
      const k = keyOf(p);
      if (!seen.has(k)) { seen.add(k); out.push(p); }
    });
    return out;
  }, [board, rest]);

  const poolByKey = useMemo(() => {
    const m = new Map();
    pool.forEach((p) => m.set(keyOf(p), p));
    return m;
  }, [pool]);

  // Pure model ordering over the whole class (board + rest merged).
  const modelRanking = useMemo(() => modelSort(pool), [pool]);

  // My-board keys resolved to prospects; keys that don't resolve (e.g. a
  // player left the class pool) still render from the stored "Name|Team".
  const myBoard = useMemo(
    () => myKeys.map((k) => poolByKey.get(k) ||
      { name: k.split('|')[0], team: k.split('|')[1] || '', unresolved: true }),
    [myKeys, poolByKey],
  );
  const myKeySet = useMemo(() => new Set(myKeys), [myKeys]);

  // Top-10 agreement between the visitor's board, Jared's board and the model.
  const compare = useMemo(() => {
    if (myKeys.length === 0) return null;
    const mySet = new Set(myKeys.slice(0, 10));
    const count = (list) =>
      list.slice(0, 10).map(keyOf).filter((k) => mySet.has(k)).length;
    return {
      jared: board.length > 0
        ? { hit: count(board), n: Math.min(10, mySet.size, board.length) }
        : null,
      model: modelRanking.length > 0
        ? { hit: count(modelRanking), n: Math.min(10, mySet.size, modelRanking.length) }
        : null,
    };
  }, [myKeys, board, modelRanking]);

  const editing = draft !== null;
  const draftKeys = useMemo(() => new Set((draft || []).map(keyOf)), [draft]);
  const dirty =
    editing &&
    JSON.stringify(draft.map(keyOf)) !== JSON.stringify(board.map(keyOf));

  const poolResults = useMemo(() => {
    if (!editing) return [];
    const q = search.trim().toLowerCase();
    let list = pool;
    if (q) {
      list = list.filter((p) =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.position || '').toLowerCase().includes(q) ||
        (p.team || '').toLowerCase().includes(q),
      );
    }
    return list.slice(0, 40);
  }, [editing, pool, search]);

  const myPoolResults = useMemo(() => {
    if (view !== 'my' || editing) return [];
    const q = mySearch.trim().toLowerCase();
    let list = pool;
    if (q) {
      list = list.filter((p) =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.position || '').toLowerCase().includes(q) ||
        (p.team || '').toLowerCase().includes(q),
      );
    }
    return list.slice(0, 40);
  }, [view, editing, pool, mySearch]);

  /* ── My-board mutations — persisted to localStorage on every change ── */

  const updateMy = useCallback((fn) => {
    setMyKeys((keys) => {
      const next = fn(keys);
      if (next !== keys) writeMyBoard(classTab, next);
      return next;
    });
  }, [classTab]);

  const myMoveTo = useCallback((from, to) => {
    updateMy((keys) => {
      const bounded = Math.max(0, Math.min(keys.length - 1, to));
      if (bounded === from) return keys;
      const next = [...keys];
      const [k] = next.splice(from, 1);
      next.splice(bounded, 0, k);
      return next;
    });
  }, [updateMy]);

  const myRemoveAt = useCallback((idx) => {
    updateMy((keys) => keys.filter((_, i) => i !== idx));
  }, [updateMy]);

  const myAdd = useCallback((p) => {
    updateMy((keys) => (keys.includes(keyOf(p)) ? keys : [...keys, keyOf(p)]));
  }, [updateMy]);

  const myCommitRank = useCallback((idx, raw) => {
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n) || n === idx + 1) return;
    myMoveTo(idx, n - 1);
  }, [myMoveTo]);

  /* ── Editor entry / key gate ── */

  const beginEdit = useCallback((restoreKeys) => {
    setSaveError(null);
    setSearch('');
    if (restoreKeys) {
      const byKey = new Map();
      pool.forEach((p) => byKey.set(keyOf(p), p));
      setDraft(restoreKeys.map((k) => byKey.get(k)).filter(Boolean));
    } else {
      setDraft(board.map((p) => p));
    }
  }, [pool, board]);

  const requestEdit = useCallback((restore) => {
    if (sessionStorage.getItem(KEY_STORE)) {
      beginEdit(restore ? readMirror(classTab) : null);
    } else {
      setKeyPrompt({ open: true, restore: !!restore });
    }
  }, [beginEdit, classTab]);

  const submitKey = (e) => {
    e.preventDefault();
    const k = keyInput.trim();
    if (!k) return;
    sessionStorage.setItem(KEY_STORE, k);
    const restore = keyPrompt.restore;
    setKeyPrompt({ open: false, restore: false });
    setKeyInput('');
    // If the prompt reopened mid-edit (wrong key on save), keep the draft.
    if (!editing) beginEdit(restore ? readMirror(classTab) : null);
  };

  const discard = useCallback(() => {
    setDraft(null);
    setSearch('');
    setSaveError(null);
  }, []);

  /* ── Draft mutations ── */

  const moveTo = useCallback((from, to) => {
    setDraft((d) => {
      if (!d) return d;
      const bounded = Math.max(0, Math.min(d.length - 1, to));
      if (bounded === from) return d;
      const next = [...d];
      const [row] = next.splice(from, 1);
      next.splice(bounded, 0, row);
      return next;
    });
  }, []);

  const removeAt = useCallback((idx) => {
    setDraft((d) => (d ? d.filter((_, i) => i !== idx) : d));
  }, []);

  const addToBoard = useCallback((p) => {
    setDraft((d) => (d && !d.some((x) => keyOf(x) === keyOf(p)) ? [...d, p] : d));
  }, []);

  const commitRank = useCallback((idx, raw) => {
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n) || n === idx + 1) return;
    moveTo(idx, n - 1);
  }, [moveTo]);

  /* ── Save / export ── */

  const save = async () => {
    if (!draft) return;
    const key = sessionStorage.getItem(KEY_STORE);
    if (!key) { setKeyPrompt({ open: true, restore: false }); return; }
    setSaving(true);
    setSaveError(null);
    const keys = draft.map(keyOf);
    try {
      const r = await fetch('/api/big-board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Analytics-Key': key },
        body: JSON.stringify({ class: Number(classTab), board: keys }),
      });
      if (r.status === 404) {
        // Backend 404s on a bad key so the endpoint can't be probed.
        sessionStorage.removeItem(KEY_STORE);
        setSaveError('That admin key was not accepted — the board was not saved. Enter the key again.');
        setKeyPrompt({ open: true, restore: false });
        return;
      }
      if (!r.ok) throw new Error('http');
      writeMirror(classTab, keys);
      setDraft(null);
      setSearch('');
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 4000);
      setReload((n) => n + 1);
    } catch {
      setSaveError('Could not save the board — the server did not respond. Your edits are still here.');
    } finally {
      setSaving(false);
    }
  };

  const exportBoard = async () => {
    const key = sessionStorage.getItem(KEY_STORE);
    if (!key) { setKeyPrompt({ open: true, restore: false }); return; }
    setSaveError(null);
    try {
      const r = await fetch(`/api/big-board/export?class=${classTab}`, {
        headers: { 'X-Analytics-Key': key },
      });
      if (r.status === 404) {
        sessionStorage.removeItem(KEY_STORE);
        setSaveError('That admin key was not accepted — export refused. Enter the key again.');
        setKeyPrompt({ open: true, restore: false });
        return;
      }
      if (!r.ok) throw new Error('http');
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `big-board-${classTab}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setSaveError('Export failed — could not reach the server.');
    }
  };

  /* ── Class tabs ── */

  const selectClass = useCallback((year) => {
    if (year === classTab) return;
    if (dirty && !window.confirm('Discard unsaved board changes?')) return;
    setDraft(null);
    setSearch('');
    setSaveError(null);
    setKeyPrompt({ open: false, restore: false });
    setClassTab(year);
  }, [classTab, dirty]);

  const selectView = useCallback((v) => {
    if (v === view) return;
    setView(v);
    setPage(0);
  }, [view]);

  const shownRest = useMemo(() => rest.slice(0, (page + 1) * PAGE_SIZE), [rest, page]);
  const hasMore = shownRest.length < rest.length;
  const shownModel = useMemo(
    () => modelRanking.slice(0, (page + 1) * PAGE_SIZE),
    [modelRanking, page],
  );
  const modelHasMore = shownModel.length < modelRanking.length;
  const updatedDate = formatDate(data && data.updatedAt);
  const localMirror = readMirror(classTab);

  return (
    <div className="bb-page">

      <PageHero
        title="Big boards"
        lede="Jared’s order, the model’s order, or build your own."
        photo={{ ...actionFor('5117455'), alt: 'Ty Benefield of LSU holds a finger to his face mask' }}
      >
        <p className="ph-note">
          {loading
            ? 'Loading the board'
            : error
              ? 'The board did not load.'
              : `${board.length} ranked, ${rest.length.toLocaleString()} in the pool${updatedDate ? `, updated ${updatedDate}` : ''}`}
        </p>
      </PageHero>

      <div className="bb-main">

        {/* ── Class tabs ── */}
        <div className="bb-controls">
          <div className="bb-seg" role="group" aria-label="Draft class">
            {CLASSES.map((y) => (
              <button
                key={y}
                type="button"
                className={`bb-seg-btn${classTab === y ? ' active' : ''}`}
                aria-pressed={classTab === y}
                onClick={() => selectClass(y)}
              >
                {y}
              </button>
            ))}
          </div>
          {!editing && (
            <div className="bb-seg" role="group" aria-label="Board view">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  className={`bb-seg-btn${view === v.id ? ' active' : ''}`}
                  aria-pressed={view === v.id}
                  onClick={() => selectView(v.id)}
                >
                  {v.label}
                </button>
              ))}
            </div>
          )}
          {!editing && !loading && !error && view === 'jared' && (
            <button type="button" className="bb-edit-toggle" onClick={() => requestEdit(false)}>
              Edit board
            </button>
          )}
          {justSaved && (
            <span className="bb-saved-note" role="status">Board saved ✓</span>
          )}
        </div>

        {data && data.fallback && (
          <p className="bb-note">
            Jared’s board didn’t load, so this is the model’s order for {classTab}.
          </p>
        )}

        {/* ── Top-10 agreement strip — shown once the visitor has a board ── */}
        {!editing && !loading && !error && compare && (
          <p className="bb-compare">
            Of your top {Math.min(10, myKeys.length)},{' '}
            {[
              compare.jared && <span key="j"><b>{compare.jared.hit}</b> {compare.jared.hit === 1 ? 'is' : 'are'} in Jared’s top 10</span>,
              compare.model && <span key="m"><b>{compare.model.hit}</b> in the model’s</span>,
            ].filter(Boolean).reduce((out, el) => (out.length ? [...out, ' and ', el] : [el]), [])}.
          </p>
        )}

        {/* ── Admin key gate ── */}
        {keyPrompt.open && (
          <form className="bb-gate" onSubmit={submitKey}>
            <span className="bb-gate-label">Admin key</span>
            <input
              type="password"
              className="bb-key-input"
              placeholder="Analytics key"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              autoFocus
              autoComplete="off"
              aria-label="Admin key"
            />
            <button type="submit" className="bb-btn" disabled={!keyInput.trim()}>Unlock</button>
            <button
              type="button"
              className="bb-btn bb-btn-quiet"
              onClick={() => { setKeyPrompt({ open: false, restore: false }); setKeyInput(''); }}
            >
              Cancel
            </button>
          </form>
        )}

        {loading ? (
          <div className="bb-state">Loading the board</div>
        ) : error ? (
          <div className="bb-state">{error}</div>
        ) : editing ? (

          /* ── ── Editor ── ── */
          <>
            <h2>Editing Jared’s {classTab} board</h2>
            {draft.length === 0 ? <p className="bb-state">Nobody is on it yet. Add players below.</p> : (
              <PlayerRows editing label="Jared’s board">
                {draft.map((p, i) => (
                  <EditRow key={keyOf(p)} p={p} i={i} count={draft.length} onRank={commitRank} onMove={moveTo} onRemove={removeAt} from="the board" />
                ))}
              </PlayerRows>
            )}
            <Pool year={classTab} search={search} onSearch={setSearch} results={poolResults} has={(k) => draftKeys.has(k)} onAdd={addToBoard} />

            {/* ── Unsaved-changes bar ── */}
            <div className="bb-savebar">
              <span className="bb-savebar-status">
                {saveError
                  ? <span className="bb-error">{saveError}</span>
                  : dirty ? 'Unsaved changes' : 'No changes yet'}
              </span>
              <div className="bb-savebar-actions">
                <button type="button" className="bb-btn bb-save" onClick={save} disabled={saving || !dirty}>
                  {saving ? 'Saving…' : 'Save'}
                </button>
                <button type="button" className="bb-btn bb-btn-quiet" onClick={discard} disabled={saving}>
                  Discard
                </button>
                <button type="button" className="bb-btn bb-btn-quiet" onClick={exportBoard} disabled={saving}>
                  Export JSON
                </button>
              </div>
            </div>
          </>

        ) : view === 'my' ? (

          /* ── ── Your board: the visitor's own, always editable ── ── */
          <>
            <h2>Your {classTab} board</h2>
            <p className="bb-lede">It saves in this browser as you go. No account needed.</p>
            {myBoard.length === 0 ? <p className="bb-state">Nobody is on it yet. Add your No. 1 below.</p> : (
              <PlayerRows editing label="Your board">
                {myBoard.map((p, i) => (
                  <EditRow key={myKeys[i]} p={p} i={i} count={myBoard.length} onRank={myCommitRank} onMove={myMoveTo} onRemove={myRemoveAt} from="your board" />
                ))}
              </PlayerRows>
            )}
            <Pool year={classTab} search={mySearch} onSearch={setMySearch} results={myPoolResults} has={(k) => myKeySet.has(k)} onAdd={myAdd} />
          </>

        ) : view === 'model' ? (

          /* ── ── The model's order, board and pool together ── ── */
          <>
            <h2>The model’s {classTab} order</h2>
            <p className="bb-lede">Ranked by each player’s chance of NFL success.</p>
            {modelRanking.length === 0 ? <p className="bb-state">Nobody is in this class yet.</p> : (
              <PlayerRows label="The model’s order">
                {shownModel.map((p, i) => <PlayerRow key={keyOf(p)} p={p} rank={i + 1} />)}
              </PlayerRows>
            )}
            {modelHasMore && <button type="button" className="bb-more" onClick={() => setPage((pg) => pg + 1)}>Show 100 more</button>}
          </>

        ) : (

          /* ── ── Jared's board, then everyone else ── ── */
          <>
            <h2>Jared’s {classTab} board</h2>
            {board.length === 0 ? (
              <p className="bb-lede">
                He hasn’t ranked this class yet. This is the model’s order.
                {localMirror && (
                  <button type="button" className="bb-btn" onClick={() => requestEdit(true)}>
                    Restore your saved copy ({localMirror.length} players)
                  </button>
                )}
              </p>
            ) : (
              <>
                <p className="bb-lede">His own top {board.length}, with what the model says about each one.</p>
                <PlayerRows label="Jared’s board" pick="Model’s pick">
                  {board.map((p, i) => <PlayerRow key={keyOf(p)} p={p} rank={i + 1} />)}
                </PlayerRows>
              </>
            )}

            {data && data.missing.length > 0 && (
              <p className="bb-note">Not matched to a player: {data.missing.join(', ')}</p>
            )}

            {board.length > 0 && rest.length > 0 && <h2 className="bb-pool-title">Everyone else, in the model’s order</h2>}
            {rest.length === 0 ? <p className="bb-state">Nobody else is in this class.</p> : (
              <PlayerRows label="Everyone else">
                {shownRest.map((p, i) => <PlayerRow key={keyOf(p)} p={p} rank={board.length + i + 1} />)}
              </PlayerRows>
            )}
            {hasMore && <button type="button" className="bb-more" onClick={() => setPage((pg) => pg + 1)}>Show 100 more</button>}
          </>
        )}
      </div>
    </div>
  );
}
