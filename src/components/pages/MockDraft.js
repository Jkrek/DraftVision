import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { anonFetch } from '../../lib/api';
import PageHero from '../PageHero';
import Headshot from '../Headshot';
import Jersey from '../Jersey';
import SchoolLogo from '../SchoolLogo';
import { actionFor } from '../../lib/media';
import { positionName, schoolName } from '../../lib/board';
import './MockDraft.css';
import { nflLogoUrl } from '../nflTeams';
import MockRow from './simulator/MockRow';
import ImportMock from './simulator/ImportMock';
import PickWall from './simulator/PickWall';
import Reveal, { DepthChart } from './simulator/Reveal';
import Shortlist from './simulator/Shortlist';
import { nick, paint, teamLookup } from './simulator/nfl';
import { dressPicks, landedText, rookieChart } from './simulator/rookie';
import {
  DRAFT_ORDER_2027,
  tradedSlots,
  teamNeeds,
  playerFit,
  topPicks,
  skipToUser,
  upcomingPicks,
  NEED_HIGH,
  NEED_SOME,
  pickGrade,
  gradeLetter,
  DEFAULT_SETTINGS,
  CONTROL_ALL,
  POS_TABS,
  posGroup,
  buildPool,
  buildPoolFromBoard,
  createDraft,
  advanceCpu,
  commitPick,
  isDone,
  isUserOnClock,
  currentTeam,
  currentPickNumber,
  pickTeam,
  tradeDownOffers,
  tradeUpOffers,
  executeTrade,
} from './simulator/draftEngine';

/* v2: picks carry delta/tag/via, results carry orderLen — old v1 saves
   are simply ignored rather than loaded into the new shape. */
const STORE_KEY = 'dv_mock_sim_v3';
const SCHEMA_V = 3;

/* Draft classes: rows carry draft_class = the player's FIRST eligible draft
   (2027 = current seniors + juniors, 2028 = sophomores, 2029 = freshmen). */
const DRAFT_YEARS = [2027, 2028, 2029];


const fmtProb = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? `${Math.round(n)}%` : '—';
};

function newSeed() {
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

/* ── localStorage persistence (last completed sim) ───────────────────── */

function loadSaved() {
  try {
    const data = JSON.parse(localStorage.getItem(STORE_KEY));
    return data &&
      data.v === SCHEMA_V &&
      Array.isArray(data.picks) &&
      data.picks.length
      ? data
      : null;
  } catch {
    return null;
  }
}

function slimPicks(picks) {
  return picks.map((pk) => ({
    pick: pk.pick,
    round: pk.round,
    team: pk.team,
    delta: Number.isFinite(pk.delta) ? pk.delta : null,
    tag: pk.tag || null,
    via: pk.via || null,
    needGroup: pk.needGroup || null,
    need: Number.isFinite(pk.need) ? pk.need : 0,
    player: {
      name: pk.player.name,
      position: pk.player.position,
      team: pk.player.team,
      grade: pk.player.grade,
      success_probability: pk.player.success_probability,
      espn_team_id: pk.player.espn_team_id,
      espn_id: pk.player.espn_id,
      jersey: pk.player.jersey,
    },
  }));
}

/* Plaintext export: "round.pick team player pos school grade" lines. */
function draftText(picks, orderLen) {
  const len = orderLen || 32;
  return picks
    .map((pk) => {
      const inRound = pk.pick - (pk.round - 1) * len;
      return [
        `${pk.round}.${String(inRound).padStart(2, '0')}`,
        pk.team,
        pk.player.name,
        pk.player.position || '',
        pk.player.team || '',
        pk.player.grade || '',
      ]
        .filter(Boolean)
        .join(' ');
    })
    .join('\n');
}

async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    return true;
  } catch {
    return false;
  }
}

function persistResult(result) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(result));
  } catch {
    /* private mode etc. — the sim still works, it just won't persist */
  }
}

/* ─────────────────────────────────────────────────────────────────────── */

/* Players sent beyond the ranked board: three rounds never reach this far. */
const DEEP = 500;

export default function MockDraft() {
  // phase: 'prompt' (saved sim found) | 'setup' | 'live' | 'done'
  // ?team=Miami Dolphins (from a depth chart) opens with that team chosen
  const [params] = useSearchParams();
  const asked = DRAFT_ORDER_2027.includes(params.get('team')) ? params.get('team') : null;
  const [phase, setPhase] = useState(() => (!asked && loadSaved() ? 'prompt' : 'setup'));
  const [saved] = useState(loadSaved);

  // player pool — null while loading, [] on failure
  const [poolRows, setPoolRows] = useState(null);
  // true when the pool came from the owner-curated '27 big board
  const [boardPowered, setBoardPowered] = useState(false);

  // clipboard feedback — 'draft' | 'haul' | null
  const [copied, setCopied] = useState(null);

  // setup
  const [draftYear, setDraftYear]   = useState(2027);
  // Default to the full 3-round experience: a 1-round default ended drafts
  // after the user's first pick and read as "the simulator broke".
  const [rounds, setRounds]         = useState(3);
  const [userTeam, setUserTeam]     = useState(asked);
  const [controlAll, setControlAll] = useState(false);
  const [order, setOrder]           = useState(() => DRAFT_ORDER_2027.slice());
  // How CPU teams draft: 0..10 each (see DEFAULT_SETTINGS in the engine).
  const [cpuNeed, setCpuNeed]   = useState(DEFAULT_SETTINGS.need);
  const [cpuChaos, setCpuChaos] = useState(DEFAULT_SETTINGS.chaos);
  // Simulated round-one order + picks already traded (null until loaded, or
  // if the endpoint is unavailable: the built-in order is used instead).
  const [projected, setProjected]   = useState(null);
  const orderTouched = useRef(false);

  useEffect(() => {
    let alive = true;
    anonFetch('/api/draft-order')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d || !Array.isArray(d.first_round) || d.first_round.length !== 32) return;
        const holders = {};
        d.first_round.forEach((p) => { if (p.team !== p.from) holders[p.from] = p.team; });
        setProjected({ order: d.first_round.map((p) => p.from), holders, year: d.draft_year, week: d.through_week });
        if (!orderTouched.current) setOrder(d.first_round.map((p) => p.from));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  // Team needs (contracts running out, by position group) for every team.
  const [needsData, setNeedsData] = useState(null);
  useEffect(() => {
    let alive = true;
    anonFetch('/api/draft-needs')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && d && d.teams) setNeedsData(d); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  // NFL colors, numbers in use and depth charts, for the jerseys.
  const [nfl, setNfl] = useState(null);
  useEffect(() => {
    let alive = true;
    anonFetch('/api/mock-teams')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && d && d.teams) setNfl(d); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  // Needs describe this season's rosters: apply them only to the next draft.
  const needs = needsData && needsData.draft_year === draftYear ? needsData : null;

  // Traded picks belong to one draft: apply them only to that class.
  const holders = projected && projected.year === draftYear ? projected.holders : null;

  // live sim
  const [sim, setSim]         = useState(null);
  const [simming, setSimming] = useState(null); // null | 'user' | 'end'
  const [search, setSearch]   = useState('');
  const [posFilter, setPosFilter] = useState('ALL');
  const [history, setHistory] = useState([]);  // sims before each pick you made
  const [reveal, setReveal]   = useState(null); // number of your pick being shown

  // completed result being displayed (from a finished sim or localStorage)
  const [view, setView] = useState(null);

  /* ── Player pool for the selected class: that year's big board when it
     exists (owner order first, model-ranked rest after), else the
     server-filtered eligible class board-sorted. ── */
  useEffect(() => {
    let alive = true;
    setPoolRows(null);
    setBoardPowered(false);
    (async () => {
      try {
        const r = await anonFetch(`/api/big-board?class=${draftYear}&rest=${DEEP}`);
        if (r.ok) {
          const data = await r.json();
          if (data && Array.isArray(data.board) && data.board.length) {
            // An owner board can still list a player who went back to school.
            const eligible = data.board.filter((p) => p.draft_status !== 'returning' || p.draft_class === draftYear);
            const pool = buildPoolFromBoard(eligible, data.rest);
            if (pool.length && alive) {
              setPoolRows(pool);
              setBoardPowered(true);
              return;
            }
          }
        }
      } catch {
        /* 404 / network — fall back to the model board */
      }
      try {
        const r = await anonFetch(`/api/prospects?draft_class=${draftYear}&limit=${DEEP}`);
        const data = await r.json();
        if (alive) setPoolRows(buildPool(data.prospects, draftYear));
      } catch {
        if (alive) setPoolRows([]);
      }
    })();
    return () => { alive = false; };
  }, [draftYear]);

  /* ── Start / restart ── */
  const startDraft = useCallback((cfg) => {
    if (!poolRows || poolRows.length === 0) return;
    const team = cfg.userTeam;
    const ord = cfg.order || DRAFT_ORDER_2027;
    const s = createDraft({
      order: ord,
      rounds: cfg.rounds,
      userTeam: team,
      pool: poolRows,
      seed: newSeed(),
      ...tradedSlots(ord, holders),
      needs,
      settings: cfg.settings || { need: cpuNeed, chaos: cpuChaos },
    });
    setSim(s);
    setView(null);
    setHistory([]);
    setReveal(null);
    setSearch('');
    setPosFilter('ALL');
    setPhase('live');
    window.scrollTo(0, 0);
    // CPU teams run until the user is on the clock; in control-every-pick
    // mode the user is on the clock immediately.
    setSimming(team === CONTROL_ALL ? null : 'user');
  }, [poolRows, holders, needs, cpuNeed, cpuChaos]);

  /* ── Sim loop: one CPU pick per tick while "simming" ── */
  useEffect(() => {
    if (!simming || !sim) return undefined;
    if (isDone(sim) || (simming === 'user' && isUserOnClock(sim))) {
      setSimming(null);
      return undefined;
    }
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const delay = reduced ? 10 : simming === 'end' ? 60 : 170;
    const t = setTimeout(() => setSim((s) => (s ? advanceCpu(s) : s)), delay);
    return () => clearTimeout(t);
  }, [simming, sim]);

  /* ── Completion: freeze the result + persist ── */
  useEffect(() => {
    if (phase !== 'live' || !sim || !isDone(sim) || reveal) return;
    const result = {
      v: SCHEMA_V,
      year: draftYear,
      rounds: sim.rounds,
      userTeam: sim.userTeam,
      orderLen: sim.order.length,
      completedAt: new Date().toISOString(),
      picks: slimPicks(sim.picks),
    };
    setView(result);
    persistResult(result);
    setSimming(null);
    setPhase('done');
    window.scrollTo(0, 0);
  }, [sim, phase, draftYear, reveal]);

  /* ── User pick ── */
  const draftPlayer = useCallback((poolIdx) => {
    if (!sim || reveal || !isUserOnClock(sim)) return;
    setHistory((h) => h.concat(sim));
    setSim(commitPick(sim, poolIdx));
    setSearch('');
    setPosFilter('ALL');
    // One team: stop and show him in his new jersey. All 32: straight on.
    if (sim.userTeam !== CONTROL_ALL) setReveal(currentPickNumber(sim));
  }, [sim, reveal]);

  const undo = useCallback(() => {
    if (!history.length) return;
    setSim(history[history.length - 1]);
    setHistory(history.slice(0, -1));
    setReveal(null);
    setSimming(null);
  }, [history]);

  /* ── Team context for whoever is on the clock ── */
  const ctxTeam = sim && !isDone(sim) ? currentTeam(sim) : null;
  const needsLeft = useMemo(
    () => (sim && ctxTeam ? teamNeeds(sim, ctxTeam) : {}),
    [sim, ctxTeam]
  );
  // Chips: every group the team started with a real need at, biggest first.
  // A group it has since drafted shows as addressed instead of vanishing.
  const needChips = useMemo(() => {
    const base = sim && sim.needs && ctxTeam && sim.needs.teams[ctxTeam];
    if (!base) return [];
    return Object.keys(base.groups)
      .map((g) => ({ group: g, base: base.groups[g], left: needsLeft[g] || 0 }))
      .filter((c) => c.base.need >= NEED_SOME)
      .sort((a, b) => b.left - a.left || b.base.need - a.base.need)
      .slice(0, 6);
  }, [sim, ctxTeam, needsLeft]);

  /* ── Available players for the on-the-clock panel ── */
  const available = useMemo(() => {
    if (!sim) return [];
    let list = sim.pool.map((p, i) => ({
      p,
      i,
      fit: ctxTeam ? playerFit(sim, ctxTeam, p, needsLeft) : { group: null, need: 0 },
    }));
    if (posFilter === 'NEEDS') {
      list = list.filter((x) => x.fit.need >= NEED_SOME);
    } else if (posFilter.startsWith('need:')) {
      const g = posFilter.slice(5);
      const table = (sim.needs && sim.needs.positions) || {};
      list = list.filter((x) => (table[(x.p.position || '').toUpperCase()] || []).includes(g));
    } else if (posFilter !== 'ALL') {
      list = list.filter((x) => posGroup(x.p.position) === posFilter);
    }
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(
        (x) =>
          (x.p.name || '').toLowerCase().includes(q) ||
          (x.p.team || '').toLowerCase().includes(q)
      );
    }
    return list.slice(0, 40);
  }, [sim, posFilter, search, ctxTeam, needsLeft]);

  /* ── Board data (live sim or a stored result) ── */
  const boardPicks = useMemo(
    () => (sim ? sim.picks : view ? view.picks : []),
    [sim, view]
  );
  const boardUserTeam = sim ? sim.userTeam : view ? view.userTeam : null;

  const rounds32 = sim ? sim.order.length : (view && view.orderLen) || 32;
  // One list of slots per round: every slot while drafting, picks when done.
  const walls = useMemo(() => {
    const out = [];
    const put = (pick, team, pk) => {
      const r = Math.ceil(pick / rounds32);
      if (!out[r - 1]) out[r - 1] = { round: r, slots: [] };
      out[r - 1].slots.push({ pick, team, pk });
    };
    if (sim && phase === 'live') {
      for (let n = 1; n <= sim.totalPicks; n++) put(n, pickTeam(sim, n), sim.picks[n - 1]);
    } else {
      boardPicks.forEach((pk) => put(pk.pick, pk.team, pk));
    }
    return out.filter(Boolean);
  }, [sim, phase, boardPicks, rounds32]);
  const dressed = useMemo(() => dressPicks(boardPicks, nfl && nfl.teams), [boardPicks, nfl]);

  const haul = useMemo(() => {
    if (!boardUserTeam || boardUserTeam === CONTROL_ALL) return [];
    return boardPicks.filter((pk) => pk.team === boardUserTeam);
  }, [boardPicks, boardUserTeam]);

  const haulNeeds = useMemo(
    () => [...new Set(haul.filter((pk) => pk.need >= NEED_SOME && pk.needGroup).map((pk) => pk.needGroup))],
    [haul]
  );

  // Your team's depth chart next season with your picks on it. The charts are
  // this season's, so only the next draft can use them.
  const season = nfl && nfl.season;
  const chartYear = phase === 'done' && view ? view.year || 2027 : draftYear;
  const chart = useMemo(() => {
    const team = nfl && haul.length && chartYear === season + 1 && nfl.teams[haul[0].team];
    return team && team.spots.length ? rookieChart(team, haul, season) : null;
  }, [nfl, haul, chartYear, season]);

  const onClock = sim && phase === 'live' && !simming && !reveal && isUserOnClock(sim);
  const clockTeam = sim && !isDone(sim) ? currentTeam(sim) : null;
  const pickNo = sim ? currentPickNumber(sim) : 0;

  const short = useMemo(() => (onClock ? topPicks(sim, 5) : []), [onClock, sim]);
  const keys = useRef(null);
  keys.current = onClock ? short : null;
  useEffect(() => {
    const onKey = (e) => {
      if (!keys.current || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const hit = keys.current[Number(e.key) - 1];
      if (hit) draftPlayer(hit.index);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [draftPlayer]);
  const laterPicks = useMemo(
    () => (onClock ? upcomingPicks(sim, clockTeam).slice(1, 5) : []),
    [onClock, sim, clockTeam]
  );
  const needLabel = (g) => (sim && sim.needs && sim.needs.labels[g]) || g;
  const needWhy = (c) => {
    const n = c.base.expiring || c.base.next;
    const yr = c.base.expiring ? sim.needs.season : sim.needs.season + 1;
    return `${needLabel(c.group)}: ${n} of ${c.base.starters} starter${c.base.starters > 1 ? 's' : ''} signed only through ${yr}`
      + (c.left < c.base.need ? '. You already drafted one' : '');
  };

  /* ── Trades ── */
  const downOffers = useMemo(
    () => (onClock ? tradeDownOffers(sim) : []),
    [onClock, sim]
  );
  const upOffers = useMemo(
    () =>
      sim && phase === 'live' && !simming && !onClock && !isDone(sim)
        ? tradeUpOffers(sim)
        : [],
    [sim, phase, simming, onClock]
  );

  const acceptOffer = useCallback((offer) => {
    setSim((s) => (s ? executeTrade(s, offer) : s));
    // trading down surrenders the current pick — resume toward the next one
    if (offer.dir === 'down') setSimming('user');
  }, []);

  /* ── Overall haul grade — the end-of-draft reveal (mean pick score) ── */
  const haulGrade = useMemo(() => {
    const scores = haul.map((pk) => pickGrade(pk)).filter(Boolean).map((g) => g.score);
    if (scores.length === 0) return null;
    return gradeLetter(scores.reduce((s, d) => s + d, 0) / scores.length);
  }, [haul]);

  const revealed = reveal && sim ? sim.picks[reveal - 1] : null;
  const closeReveal = () => {
    setReveal(null);
    if (sim && !isDone(sim)) setSimming('user');
  };
  /* All 32: the pick that lasted longest past his rank, and the earliest. */
  const extremes = useMemo(() => {
    if (boardUserTeam !== CONTROL_ALL) return null;
    const ranked = boardPicks.filter((pk) => Number.isFinite(pk.delta)).sort((a, b) => b.delta - a.delta);
    if (!ranked.length) return null;
    const [best, early] = [ranked[0], ranked[ranked.length - 1]];
    return { best: best.delta > 0 ? best : null, early: early.delta < 0 ? early : null };
  }, [boardPicks, boardUserTeam]);

  /* ── Setup preview: what the chosen team brings to the draft ── */
  const preview = useMemo(() => {
    if (controlAll || !userTeam) return null;
    const { slots } = tradedSlots(order, holders);
    const first = order.map((t, i) => ((slots[i + 1] || t) === userTeam ? i + 1 : 0)).filter(Boolean);
    const own = order.indexOf(userTeam) + 1;
    const later = [];
    for (let r = 2; r <= rounds; r++) later.push(own + order.length * (r - 1));
    const base = needs && needs.teams[userTeam];
    const chips = base
      ? Object.keys(base.groups)
        .map((g) => ({ group: g, need: base.groups[g].need }))
        .filter((c) => c.need >= NEED_SOME)
        .sort((a, b) => b.need - a.need)
        .slice(0, 6)
      : [];
    return { first, later, chips };
  }, [controlAll, userTeam, order, holders, rounds, needs]);
  const needWord = cpuNeed <= 2 ? 'best available' : cpuNeed <= 7 ? 'balanced' : 'need first';
  const chaosWord = cpuChaos === 0 ? 'no surprises' : cpuChaos <= 4 ? 'some surprises' : 'chaotic';

  /* ── Plaintext exports ── */
  const exportOrderLen = sim
    ? sim.order.length
    : (view && view.orderLen) || DRAFT_ORDER_2027.length;

  const copyPicks = useCallback(
    async (picks, which) => {
      const ok = await copyToClipboard(draftText(picks, exportOrderLen));
      if (ok) {
        setCopied(which);
        setTimeout(() => setCopied(null), 1800);
      }
    },
    [exportOrderLen]
  );

  const moveTeam = useCallback((i, dir) => {
    orderTouched.current = true;
    setOrder((o) => {
      const j = i + dir;
      if (j < 0 || j >= o.length) return o;
      const next = o.slice();
      const tmp = next[i];
      next[i] = next[j];
      next[j] = tmp;
      return next;
    });
  }, []);

  const canStart = poolRows && poolRows.length > 0 && (controlAll || userTeam);

  const fmtSlots = (nums) => nums.map((n) => `pick ${n}`).join(' and ');

  const renderOffer = (offer) => (
    <div className="mock-trade" key={`${offer.dir}-${offer.team}-${offer.userGets[0]}`}>
      <img src={nflLogoUrl(offer.team, 500)} alt="" loading="lazy" />
      <p>
        <b>{nick(offer.team)}</b>
        <span>You send {fmtSlots(offer.userGives)}. You get {fmtSlots(offer.userGets)}.</span>
      </p>
      <span className="mock-trade-value">{offer.give.toLocaleString()} points for {offer.get.toLocaleString()}</span>
      <button type="button" className="mock-btn" disabled={!offer.fair} onClick={() => acceptOffer(offer)}>
        {offer.fair ? 'Accept' : 'They say no'}
      </button>
    </div>
  );

  const live = phase === 'live' && sim;
  const every = boardUserTeam === CONTROL_ALL;
  const mine = live && !every ? sim.userTeam : null;
  const bandTeam = live ? mine || clockTeam || sim.picks[sim.picks.length - 1].team : null;
  const round = live ? Math.ceil(Math.min(pickNo, sim.totalPicks) / rounds32) : 0;
  const wait = mine && !onClock ? (upcomingPicks(sim, mine)[0] || 0) - pickNo : 0;
  const headline = !live ? ''
    : onClock && mine ? `${nick(mine)}, you’re on the clock`
      : every ? `${nick(clockTeam)} on the clock`
        : wait > 0 ? `${wait} ${wait === 1 ? 'pick' : 'picks'} until the ${nick(mine)}` : `The ${nick(mine)} are done picking`;
  const restart = () => startDraft({ order: sim.order, rounds: sim.rounds, userTeam: sim.userTeam, settings: sim.settings });

  const wallOf = ({ round: r, slots }) => (
    <section key={r} className="wall-round" aria-label={`Round ${r}`}>
      <h2>Round {r}</h2>
      <PickWall
        slots={slots}
        dressed={dressed}
        teams={nfl && nfl.teams}
        userTeam={every ? null : boardUserTeam}
        now={live && !isDone(sim) ? pickNo : null}
      />
    </section>
  );

  return (
    <div className="mock-page">

      {!live && phase !== 'done' && (
        <PageHero
          title="Mock draft"
          lede={`Run the ${draftYear} draft. Take one team and build its class, or make all 32 picks yourself.`}
          photo={{ ...actionFor('5159175'), alt: 'Malachi Toney of Miami shouts to the crowd' }}
        >
          {boardPowered && <p className="ph-note">Players are ranked on Jared’s {draftYear} board.</p>}
        </PageHero>
      )}

      {/* ── A finished mock is waiting ── */}
      {phase === 'prompt' && saved && (
        <div className="mock-inner mock-resume">
          <h2>Your last mock is saved</h2>
          <p>
            {saved.rounds} {saved.rounds === 1 ? 'round' : 'rounds'} of the {saved.year || 2027} draft
            {saved.userTeam && saved.userTeam !== CONTROL_ALL ? ` as the ${nick(saved.userTeam)}` : ', every pick yours'}
            {saved.completedAt && `, finished ${new Date(saved.completedAt).toLocaleDateString()}`}.
          </p>
          <div className="mock-actions">
            <button type="button" className="mock-btn is-main" onClick={() => setPhase('setup')}>Start a new draft</button>
            <button type="button" className="mock-btn" onClick={() => { setView(saved); setPhase('done'); }}>Open the last one</button>
          </div>
        </div>
      )}

      {/* ── Setup ── */}
      {phase === 'setup' && (
        <div className="mock-inner mock-setup">
          <div className="mock-modes" role="group" aria-label="How do you want to draft?">
            <button type="button" aria-pressed={!controlAll} onClick={() => setControlAll(false)}>
              <b>Draft for one team</b>
              <span>The other 31 pick for their own needs. See each of your picks in his new jersey and on your depth chart.</span>
            </button>
            <button type="button" aria-pressed={controlAll} onClick={() => setControlAll(true)}>
              <b>Make every pick</b>
              <span>Five names per team, one tap each. Fill the wall with 32 jerseys.</span>
            </button>
          </div>

          <div className="mock-options">
            <fieldset>
              <legend>Draft</legend>
              {DRAFT_YEARS.map((y) => (
                <button key={y} type="button" aria-pressed={draftYear === y} onClick={() => setDraftYear(y)}>{y}</button>
              ))}
            </fieldset>
            <fieldset>
              <legend>Rounds</legend>
              {[1, 2, 3].map((r) => (
                <button key={r} type="button" aria-pressed={rounds === r} onClick={() => setRounds(r)}>{r}</button>
              ))}
            </fieldset>
          </div>

          {!controlAll && (
            <>
              <h2>Pick your team</h2>
              <div className="mock-teams">
                {order.slice().sort((a, b) => nick(a).localeCompare(nick(b))).map((t) => (
                  <button
                    key={t}
                    type="button"
                    style={paint(teamLookup(nfl && nfl.teams, t))}
                    aria-pressed={userTeam === t}
                    aria-label={t}
                    onClick={() => setUserTeam(t)}
                  >
                    <img src={nflLogoUrl(t, 500)} alt="" loading="lazy" />
                    <span>{nick(t)}</span>
                  </button>
                ))}
              </div>
            </>
          )}

          <details className="mock-tune">
            <summary>How the other teams draft: {needWord}, {chaosWord}</summary>
            <div className="mock-dials">
              <label>
                Draft for need
                <input type="range" min="0" max="10" step="1" value={cpuNeed} onChange={(e) => setCpuNeed(Number(e.target.value))} aria-valuetext={needWord} />
                <span><span>Best available</span><span>Need first</span></span>
              </label>
              <label>
                Surprises
                <input type="range" min="0" max="10" step="1" value={cpuChaos} onChange={(e) => setCpuChaos(Number(e.target.value))} aria-valuetext={chaosWord} />
                <span><span>By the board</span><span>Chaos</span></span>
              </label>
            </div>
          </details>
          <details className="mock-tune">
            <summary>
              Draft order: {projected ? `simulated from the season so far${projected.week ? `, through week ${projected.week}` : ''}` : 'projected'}
            </summary>
            <ol className="mock-order">
              {order.map((t, i) => (
                <li key={t}>
                  <b>{i + 1}</b>
                  <img src={nflLogoUrl(t, 500)} alt="" loading="lazy" />
                  <span>
                    {t}
                    {holders && holders[t] && <small>Pick held by the {nick(holders[t])}</small>}
                  </span>
                  <button type="button" aria-label={`Move ${t} up`} disabled={i === 0} onClick={() => moveTeam(i, -1)}>↑</button>
                  <button type="button" aria-label={`Move ${t} down`} disabled={i === order.length - 1} onClick={() => moveTeam(i, 1)}>↓</button>
                </li>
              ))}
            </ol>
            <button
              type="button"
              className="mock-btn"
              onClick={() => {
                orderTouched.current = false;
                setOrder((projected ? projected.order : DRAFT_ORDER_2027).slice());
              }}
            >
              Reset order
            </button>
          </details>

          <div className="mock-start" style={userTeam && !controlAll ? paint(teamLookup(nfl && nfl.teams, userTeam)) : undefined}>
            {preview ? (
              <div className="mock-start-team">
                <img src={nflLogoUrl(userTeam, 500)} alt="" />
                <div>
                  <b>{userTeam}</b>
                  <span>
                    {preview.first.length ? `Picks ${preview.first.concat(preview.later).join(', ')}` : `No first-round pick. ${preview.later.length ? `Picks ${preview.later.join(', ')}` : 'Add a round to draft for them'}`}
                    {preview.chips.length > 0 && `. Needs: ${preview.chips.slice(0, 4).map((c) => c.group).join(', ')}`}
                  </span>
                </div>
              </div>
            ) : (
              <p>{controlAll ? `You make all ${rounds * 32} picks. Undo any time.` : 'Pick a team to start.'}</p>
            )}
            <button
              type="button"
              className="mock-btn on-team"
              disabled={!canStart}
              onClick={() => startDraft({ order, rounds, userTeam: controlAll ? CONTROL_ALL : userTeam })}
            >
              {poolRows === null ? 'Loading players' : 'Start the draft'}
            </button>
          </div>
          {poolRows && poolRows.length === 0 && <p className="mock-error" role="alert">The player list did not load. Refresh to try again.</p>}
        </div>
      )}

      {/* ── Your pick, in his new jersey ── */}
      {live && revealed && (
        <Reveal
          key={revealed.pick}
          pk={revealed}
          worn={dressed[revealed.pick]}
          look={teamLookup(nfl && nfl.teams, revealed.team)}
          chart={chart}
          season={season}
          label={revealed.needGroup && needLabel(revealed.needGroup)}
          onNext={closeReveal}
          nextLabel={isDone(sim) ? 'See your class' : 'Back to the draft'}
        />
      )}

      {/* ── On the clock ── */}
      {live && !revealed && (
        <>
          <section className="clock" style={paint(teamLookup(nfl && nfl.teams, bandTeam))}>
            <div className="clock-in">
              <img key={bandTeam} src={nflLogoUrl(bandTeam, 500)} alt="" />
              <div className="clock-words">
                <h1 aria-live="polite">{headline}</h1>
                <p>
                  Round {round}, pick {Math.min(pickNo, sim.totalPicks)} of {sim.totalPicks}
                  {mine && laterPicks.length > 0 && `. You also have ${laterPicks.join(', ')}`}
                </p>
                {onClock && needChips.length > 0 && (
                  <div className="clock-needs">
                    <span>Needs</span>
                    {needChips.map((c) => {
                      const key = `need:${c.group}`;
                      return (
                        <button
                          key={c.group}
                          type="button"
                          className={c.left < NEED_SOME ? 'is-met' : c.left >= NEED_HIGH ? 'is-top' : undefined}
                          aria-pressed={posFilter === key}
                          title={needWhy(c)}
                          aria-label={`${needWhy(c)}. Show ${needLabel(c.group).toLowerCase()} prospects.`}
                          onClick={() => setPosFilter((f) => (f === key ? 'ALL' : key))}
                        >
                          {c.group}
                        </button>
                      );
                    })}
                    {mine && sim.needs.teams[clockTeam] && (
                      <a href={`/team-needs/${sim.needs.teams[clockTeam].abbr}`} target="_blank" rel="noreferrer">Full depth chart</a>
                    )}
                  </div>
                )}
              </div>
              <div className="clock-actions">
                {mine && !onClock && !isDone(sim) && (
                  <button type="button" className="is-main" onClick={() => { setSimming(null); setSim(skipToUser(sim)); }}>Skip to my pick</button>
                )}
                {simming
                  ? <button type="button" onClick={() => setSimming(null)}>Pause</button>
                  : mine && !onClock && <button type="button" onClick={() => setSimming('user')}>Resume</button>}
                {history.length > 0 && <button type="button" onClick={undo}>Undo {every ? '' : 'my last pick'}</button>}
                {!simming && <button type="button" onClick={() => setSimming('end')}>Finish it for me</button>}
                <button type="button" onClick={restart}>Restart</button>
              </div>
            </div>
          </section>

          <div className="mock-wide">
            {walls[round - 1] && wallOf(walls[round - 1])}
          </div>

          {onClock && (
            <div className="mock-wide mock-choose">
              <div className="mock-choose-top">
                <h2>{mine ? 'Who are you taking?' : `Who goes to the ${nick(clockTeam)}?`}</h2>
                <p>The model’s five best fits. Tap one, or press 1 to 5.</p>
              </div>
              <Shortlist picks={short} onDraft={draftPlayer} />
              {downOffers.length > 0 && (
                <details className="mock-tune">
                  <summary>Trade down from pick {pickNo}</summary>
                  <div className="mock-trades">{downOffers.map(renderOffer)}</div>
                </details>
              )}
              <div className="mock-find">
                <h3>Everyone available</h3>
                <input
                  type="search"
                  aria-label="Search players or schools"
                  placeholder="Player or school"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <div className="mock-filters">
                  {(needChips.length ? ['ALL', 'NEEDS'].concat(POS_TABS.slice(1)) : POS_TABS).map((t) => (
                    <button key={t} type="button" aria-pressed={posFilter === t} onClick={() => setPosFilter(t)}>
                      {t === 'NEEDS' ? 'Needs' : t === 'ALL' ? 'All' : t}
                    </button>
                  ))}
                </div>
              </div>
              <ul className="mock-list">
                {available.map(({ p, i, fit }) => (
                  <li key={`${p.name}-${p.team}`}>
                    <button type="button" onClick={() => draftPlayer(i)} aria-label={`Draft ${p.name}, ${p.position}, ${schoolName(p.team)}`}>
                      <b className="mock-rank">{p.boardRank}</b>
                      <Jersey className="mock-mini" name={p.name} number={p.jersey} position={p.position} teamId={p.espn_team_id} team={p.team} />
                      <Headshot id={p.espn_id} className="mock-face" fallback={<span className="mock-face" />} lazy />
                      <span className="mock-who">
                        <b>{p.name}</b>
                        <span><SchoolLogo teamId={p.espn_team_id} lazy />{p.position}, {schoolName(p.team)}</span>
                      </span>
                      <span className="mock-fit">{fit.need >= NEED_HIGH ? 'Top need' : fit.need >= NEED_SOME ? 'Need' : ''}</span>
                      <span className="mock-chance"><b>{fmtProb(p.success_probability)}</b> NFL success</span>
                      <span className="mock-take">Draft</span>
                    </button>
                  </li>
                ))}
              </ul>
              {available.length === 0 && <p className="mock-none">No one left matches that. Clear the search or pick another position.</p>}
            </div>
          )}

          {upOffers.length > 0 && (
            <div className="mock-wide">
              <details className="mock-tune" open>
                <summary>Trade up: {upOffers.length} {upOffers.length === 1 ? 'pick' : 'picks'} ahead of yours</summary>
                <div className="mock-trades">{upOffers.map(renderOffer)}</div>
              </details>
            </div>
          )}

          {round > 1 && (
            <div className="mock-wide">{walls.slice(0, round - 1).reverse().map(wallOf)}</div>
          )}
        </>
      )}

      {/* ── Results ── */}
      {phase === 'done' && view && (
        <>
          <section className="result" style={every ? undefined : paint(teamLookup(nfl && nfl.teams, boardUserTeam))}>
            <div className="result-in">
              <div className="result-top">
                {!every && <img src={nflLogoUrl(boardUserTeam, 500)} alt="" />}
                <div>
                  <h1>{every ? `You made all ${view.picks.length} picks` : `Your ${nick(boardUserTeam)} class`}</h1>
                  <p>
                    {every
                      ? [extremes && extremes.best && `Best value: ${extremes.best.player.name} to the ${nick(extremes.best.team)}, ${extremes.best.delta} picks after his rank.`,
                        extremes && extremes.early && `Biggest reach: ${extremes.early.player.name} to the ${nick(extremes.early.team)}, ${-extremes.early.delta} picks early.`].filter(Boolean).join(' ')
                      : `${haul.length} ${haul.length === 1 ? 'pick' : 'picks'}.${haulNeeds.length ? ` Needs filled: ${haulNeeds.join(', ')}.` : ''}`}
                  </p>
                </div>
                {haulGrade && (
                  <p className="result-grade" title="Average pick score: value against the board plus fit with team needs"><b>{haulGrade}</b> Draft grade</p>
                )}
              </div>
              {!every && (
                <ol className="result-class">
                  {haul.map((pk) => {
                    const g = pickGrade(pk);
                    return (
                      <li key={pk.pick}>
                        <Jersey name={pk.player.name} number={dressed[pk.pick] && dressed[pk.pick].number} position={pk.player.position} look={teamLookup(nfl && nfl.teams, pk.team)} />
                        <b>{pk.player.name}</b>
                        <span>Pick {pk.pick}. {positionName(pk.player.position)}, {schoolName(pk.player.team)}{g ? `. Grade ${g.letter}` : ''}</span>
                        {chart && chart.landed[pk.pick] && <span>{landedText(chart.landed[pk.pick], season)}</span>}
                      </li>
                    );
                  })}
                </ol>
              )}
              <div className="mock-actions">
                <button
                  type="button"
                  className="mock-btn on-team"
                  disabled={!poolRows || poolRows.length === 0}
                  onClick={() => startDraft({ order: sim ? sim.order : order, rounds: view.rounds, userTeam: view.userTeam })}
                >
                  Run it back
                </button>
                <button type="button" className="mock-btn" onClick={() => { setSim(null); setView(null); setPhase('setup'); }}>New draft</button>
                <button type="button" className="mock-btn" onClick={() => copyPicks(every ? view.picks : haul, 'haul')}>
                  {copied === 'haul' ? 'Copied' : every ? 'Copy the draft' : 'Copy my class'}
                </button>
                {!every && (
                  <button type="button" className="mock-btn" onClick={() => copyPicks(view.picks, 'draft')}>
                    {copied === 'draft' ? 'Copied' : 'Copy every pick'}
                  </button>
                )}
              </div>
            </div>
          </section>

          {chart && (
            <div className="mock-wide mock-depth">
              <h2>Your {season + 1} depth chart</h2>
              <p>The positions you drafted. Struck-through players have contracts that end after this season.</p>
              <div className="mock-depth-groups">
                {[...new Set(haul.map((pk) => pk.needGroup))].filter(Boolean).map((g) => (
                  <section key={g}>
                    <h3>{(needsData && needsData.labels[g]) || g}</h3>
                    <DepthChart spots={chart.spots.filter((s) => s.group === g)} season={season} />
                  </section>
                ))}
              </div>
            </div>
          )}

          <div className="mock-wide">{walls.map(wallOf)}</div>

          <div className="mock-wide">
            <details className="mock-tune">
              <summary>Every pick as a list</summary>
              <div className="mock-board">
                {boardPicks.map((pk) => (
                  <MockRow
                    key={pk.pick}
                    pick={pk.pick}
                    name={pk.player.name}
                    school={pk.player.team}
                    nflTeam={pk.team}
                    position={pk.player.position}
                    grade={pk.player.grade}
                    tag={pk.tag}
                    via={pk.via}
                    needGroup={pk.need >= NEED_SOME ? pk.needGroup : null}
                    highlight={!every && pk.team === boardUserTeam}
                  />
                ))}
              </div>
            </details>
          </div>
        </>
      )}

      {!live && <div className="mock-inner"><ImportMock /></div>}
    </div>
  );
}
