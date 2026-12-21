import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { anonFetch } from '../lib/api';
import { getPlayerMarkets, getSpotlight } from '../lib/edgeData';
import { topFiveRow } from './MarketPanel';
import './HeroSection.css';

/* Static fallback so the "Live model output" card never looks broken. */
const FALLBACK_PLAYER = {
  name: 'Caden Story',
  pos: 'DL',
  team: 'Clemson',
  prob: 90.5,
  factors: [
    { label: 'Production score', value: '95.5' },
    { label: 'Conference tier', value: '1 of 10' },
    { label: 'Combine speed', value: '54' },
    { label: 'Projection', value: 'Top 50 Pick' },
  ],
};

/* Stat band — filled from /api/model-info so the numbers can never drift
   from what production actually runs (they did: v3/16/9,033 vs v5/31/15k). */
const STATS_FALLBACK = [
  { value: '—', label: 'FBS prospects' },
  { value: '—', label: 'Model heads' },
  { value: '—', label: 'Engineered features' },
  { value: 'Live', label: 'ESPN + CFBD data' },
];
function statsFrom(info) {
  if (!info || !info.ok) return STATS_FALLBACK;
  return [
    { value: (info.board_rows || 0).toLocaleString(), label: 'FBS prospects' },
    { value: String((info.heads || []).length || '—'), label: 'Model heads' },
    { value: String(info.features_n || '—'), label: 'Engineered features' },
    { value: 'Live', label: 'ESPN + CFBD data' },
  ];
}

/* Map an /api/prospects row (name, position, team, success_probability,
   production_score, conference_tier, combine_speed_score, draft_grade)
   into the shape the card renders. */
function toHeroPlayer(p) {
  if (!p || typeof p !== 'object' || !p.name) return null;
  const prob = p.success_probability ?? p.probability;
  if (typeof prob !== 'number') return null;

  const factors = [];
  if (p.production_score != null) {
    factors.push({ label: 'Production score', value: Number(p.production_score).toFixed(1) });
  }
  if (p.conference_tier != null) {
    factors.push({ label: 'Conference tier', value: `${p.conference_tier} of 10` });
  }
  if (p.combine_speed_score != null) {
    factors.push({ label: 'Combine speed', value: String(p.combine_speed_score) });
  }
  if (p.draft_grade) {
    factors.push({ label: 'Projection', value: p.draft_grade });
  }

  return {
    name: p.name,
    pos: p.position || '',
    team: p.team || '',
    prob,
    factors: factors.length ? factors.slice(0, 4) : FALLBACK_PLAYER.factors,
  };
}

/* The featured player's priced top-5 row from the home band's spotlight
   payload (name + team match), or null. Saves the per-player request when
   the hero player is already one of the three largest gaps. */
const normKey = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function spotlightTopFive(spot, name, team) {
  const rows = [spot.headline, ...(Array.isArray(spot.rows) ? spot.rows : [])];
  return rows.find((r) => r && !r.match_ambiguous
    && r.market != null && r.model != null
    && r.question && r.question.kind === 'top_n' && Number(r.question.n) === 5
    && normKey(r.player) === normKey(name) && normKey(r.team) === normKey(team)) || null;
}

/* '2019–20' from holdout.years — the two classes the model never trained on.
   (This line used to pair the held-out AUC with the count of rolling-CV
   folds, 'across 6 drafts': two different tests in one phrase.) */
function heldOutYears(info) {
  const ys = (info && info.holdout && Array.isArray(info.holdout.years) ? info.holdout.years : [])
    .map(Number).filter(Number.isFinite).sort((x, y) => x - y);
  if (!ys.length) return '2019–20';
  if (ys.length === 1) return String(ys[0]);
  const first = ys[0];
  const last = ys[ys.length - 1];
  return Math.floor(first / 100) === Math.floor(last / 100)
    ? `${first}–${String(last).slice(2)}` : `${first}–${last}`;
}

/* Gates for the background-video enhancement: big screens, motion OK,
   and no data-saver / slow connection. The Ken-Burns photo is always the
   base layer, so failing any gate simply means "photo only". */
function videoGatesPass() {
  if (typeof window === 'undefined') return false;
  if (window.innerWidth < 900) return false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const conn = navigator.connection;
  if (conn) {
    if (conn.saveData === true) return false;
    const et = conn.effectiveType;
    if (et === 'slow-2g' || et === '2g' || et === '3g') return false;
  }
  return true;
}

function safePlay(video) {
  const p = video.play();
  if (p && typeof p.catch === 'function') p.catch(() => { /* autoplay blocked — poster/photo stays */ });
}

function HeroSection() {
  const [player, setPlayer] = useState(FALLBACK_PLAYER);
  const [info, setInfo] = useState(null); // /api/model-info provenance stamp
  useEffect(() => {
    let alive = true;
    anonFetch('/api/model-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive && j && j.ok) setInfo(j); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  // 5th card factor: the featured player's Kalshi top-5 price vs the model,
  // appended under 'Projection' only when a priced, unambiguous top-5 row
  // exists for him. Order of operations: never before the featured player
  // resolves; the spotlight (the home band's own request, shared cache) is
  // read first — if it already carries the player no second request is made,
  // and while it is warming the per-player call is skipped entirely.
  const [marketFactor, setMarketFactor] = useState(null);
  useEffect(() => {
    if (player === FALLBACK_PLAYER || !player.name || !player.team) return undefined;
    let alive = true;
    setMarketFactor(null);
    getSpotlight(3)
      .then((spot) => {
        if (!alive || !spot || spot.state !== 'ok') return null;
        const hit = spotlightTopFive(spot, player.name, player.team);
        if (hit) return { market: hit.market, model: hit.model };
        return getPlayerMarkets(player.name, player.team).then((d) => {
          const row = topFiveRow(d);
          return row ? { market: row.yes_price_cents, model: row.model_prob } : null;
        });
      })
      .then((m) => {
        if (!alive || !m) return;
        setMarketFactor({
          label: 'Top-5 market · Kalshi',
          value: `${Math.round(m.market)}¢ vs ${Math.round(m.model)}% model`,
        });
      });
    return () => { alive = false; };
  }, [player]);
  const factors = marketFactor ? [...player.factors, marketFactor] : player.factors;
  const [showVideo, setShowVideo] = useState(false); // mount <video> at all
  const [videoReady, setVideoReady] = useState(false); // 'canplay' fired → fade in
  const heroRef = useRef(null);
  const videoRef = useRef(null);

  /* Defer the video decision until after window load + an idle slice, so it
     never competes with first paint or data fetches. */
  useEffect(() => {
    let cancelled = false;
    let idleId = null;
    let timerId = null;

    const decide = () => {
      if (!cancelled && videoGatesPass()) setShowVideo(true);
    };
    const whenIdle = () => {
      if (cancelled) return;
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(decide, { timeout: 3000 });
      } else {
        timerId = setTimeout(decide, 1200);
      }
    };

    if (document.readyState === 'complete') {
      whenIdle();
    } else {
      window.addEventListener('load', whenIdle, { once: true });
    }

    return () => {
      cancelled = true;
      window.removeEventListener('load', whenIdle);
      if (idleId != null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
      if (timerId != null) clearTimeout(timerId);
    };
  }, []);

  /* Once the element exists, set src (never present in initial HTML),
     and fade it in over the photo when it can actually play. */
  useEffect(() => {
    if (!showVideo) return undefined;
    const v = videoRef.current;
    if (!v) return undefined;

    const onCanPlay = () => {
      setVideoReady(true);
      safePlay(v);
    };
    v.addEventListener('canplay', onCanPlay, { once: true });
    v.src = process.env.PUBLIC_URL + '/videos/hero-bg.mp4';
    v.load();

    return () => v.removeEventListener('canplay', onCanPlay);
  }, [showVideo]);

  /* Pause when the hero scrolls out of view; resume on re-entry. */
  useEffect(() => {
    if (!videoReady) return undefined;
    const host = heroRef.current;
    const v = videoRef.current;
    if (!host || !v || typeof IntersectionObserver !== 'function') return undefined;

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) safePlay(v);
        else v.pause();
      },
      { threshold: 0.05 }
    );
    io.observe(host);
    return () => io.disconnect();
  }, [videoReady]);

  useEffect(() => {
    let cancelled = false;
    // Feature the household name, not whoever tops the raw model board —
    // the hero card is a storefront. Fall back to the board's #1, then to
    // the static card.
    (async () => {
      try {
        const r = await anonFetch('/api/prospects?q=arch%20manning&limit=5');
        if (r.ok) {
          const data = await r.json();
          const hit = (data?.prospects || []).find(
            (p) => p.name === 'Arch Manning' && /texas/i.test(p.team || '')
          );
          const mapped = toHeroPlayer(hit);
          if (mapped && !cancelled) { setPlayer(mapped); return; }
        }
      } catch { /* fall through */ }
      try {
        const r = await anonFetch('/api/prospects?limit=2');
        const data = await r.json();
        const list = Array.isArray(data?.prospects) ? data.prospects : [];
        const mapped = toHeroPlayer(list[0]);
        if (mapped && !cancelled) setPlayer(mapped);
      } catch { /* keep the static fallback */ }
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <section className={videoReady ? 'hero has-video' : 'hero'} ref={heroRef}>
      <div className="hero-media" aria-hidden="true">
        <img
          src={process.env.PUBLIC_URL + '/images/CFB Content/action-1.jpg'}
          alt=""
          fetchpriority="high"
          decoding="async"
        />
        {showVideo && (
          <video
            ref={videoRef}
            className={videoReady ? 'hero-video is-ready' : 'hero-video'}
            muted
            loop
            playsInline
            preload="none"
            poster={process.env.PUBLIC_URL + '/videos/hero-poster.jpg'}
            tabIndex={-1}
          />
        )}
      </div>
      <div className="hero-tint" aria-hidden="true" />
      <div className="hero-scrim-v" aria-hidden="true" />
      <div className="hero-scrim-h" aria-hidden="true" />

      <div className="hero-inner">
        <div className="hero-copy">
          <div className="hero-eyebrow">
            <span className="hero-eyebrow-dot" aria-hidden="true" />
            <span className="hero-eyebrow-text">Machine-learned draft intelligence</span>
          </div>
          <h1 className="hero-title">
            Draft<span className="hero-title-accent">Vision</span>
          </h1>
          <div className="hero-divider" aria-hidden="true" />
          <p className="hero-lede">
            A multi-head ensemble scores every FBS prospect on production,
            athleticism, recruiting pedigree, scout consensus and competition
            level — then tells you what the number is made of, and how often
            it has been right.
          </p>
          <p className="hero-meta">
            {info && info.ok
              ? `${(info.board_rows || 0).toLocaleString()} college prospects · ${(info.heads || []).length} model heads · AUC ${Number(info.holdout?.success_auc || 0).toFixed(2)} on the held-out ${heldOutYears(info)} drafts · refreshed ${info.board_generated_at ? new Date(info.board_generated_at).toLocaleDateString() : 'weekly'}`
              : 'College prospects · high-school recruits · live ESPN and CFBD data'}
          </p>
          <div className="hero-ctas">
            <Link to="/predict" className="dv-cta">Run a prediction</Link>
            <Link to="/leaderboard" className="dv-cta dv-cta-ghost">Browse the board</Link>
          </div>
        </div>

        <div className="hero-cardwrap">
          <div className="hero-card">
            <div className="hero-card-head">
              <span className="hero-card-kicker">Live model output</span>
              <span className="hero-card-version">{info && info.ok ? `${info.model_version} · ${info.git_sha}` : 'ensemble'}</span>
            </div>
            <div className="hero-card-name">{player.name}</div>
            <div className="hero-card-meta">
              {player.pos} · {player.team}
            </div>
            <div className="hero-card-prob">
              <span className="hero-card-prob-num">{player.prob.toFixed(1)}</span>
              <span className="hero-card-prob-label">% success probability</span>
            </div>
            <div className="hero-card-track" aria-hidden="true">
              <div
                className="hero-card-fill"
                style={{ width: `${Math.min(100, Math.max(0, player.prob))}%` }}
              />
            </div>
            {factors.map((f) => (
              <div className="hero-card-factor" key={f.label}>
                <span className="hero-card-factor-label">{f.label}</span>
                <span className="hero-card-factor-value">{f.value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="hero-stats">
          {statsFrom(info).map((s) => (
            <div className="hero-stat" key={s.label}>
              <div className="hero-stat-value">{s.value}</div>
              <div className="hero-stat-label">{s.label}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default HeroSection;
