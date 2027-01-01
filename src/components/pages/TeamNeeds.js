import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { anonFetch } from '../../lib/api';
import { nflLogoUrl } from '../nflTeams';
import Icon from '../Icon';
import Jersey from '../Jersey';
import { nflLook, paint } from './simulator/nfl';
import { playerSlug } from '../../lib/edgeData';
import { schoolName } from '../../lib/board';
import './TeamNeeds.css';

/*
 * Depth charts — one NFL team at a time, lined up in its own jerseys, every
 * player tagged with the last season on his contract. The band on top carries
 * the team's projected first-round slot from the season simulation.
 *
 * Colour is never the only signal: every tag carries its year ('26).
 */

const STATUS_LABEL = {
  expiring: (season) => `Ends after ${season}`,
  next: (season) => `Ends after ${season + 1}`,
  signed: (season) => `Signed through ${season + 2} or later`,
  unknown: () => 'No contract on file',
};
const STATUS_ORDER = ['expiring', 'next', 'signed', 'unknown'];

// Rows are listed the way they sit on the field. Defence faces the offence,
// so its rows read right-to-left (RCB lines up across from the left WR).
// `edge` pushes a spot out to the sideline. The wide offence is a grid of
// [position, column, row] so the slot receiver can stand off the line, in the
// gap between the tight end and the outside receiver.
const LAYOUT = {
  wide: {
    defense: {
      '4-3': [
        ['FS', 'SS'],
        ['SLB', 'MLB', 'WLB', 'NB'],
        [{ k: 'RCB', edge: 'left' }, 'RDE', 'RDT', 'LDT', 'LDE', { k: 'LCB', edge: 'right' }],
      ],
      '3-4': [
        ['FS', 'SS'],
        ['SLB', 'RILB', 'LILB', 'WLB', 'NB'],
        [{ k: 'RCB', edge: 'left' }, 'RDE', 'NT', 'LDE', { k: 'LCB', edge: 'right' }],
      ],
    },
    offense: {
      cols: 9,
      cells: [
        ['WR-L', 1, 1], ['LT', 2, 1], ['LG', 3, 1], ['C', 4, 1], ['RG', 5, 1], ['RT', 6, 1], ['TE', 7, 1], ['WR-R', 9, 1],
        ['QB', 4, 2], ['WR-S', 8, 2],
        ['FB', 3, 3], ['RB', 4, 3],
      ],
    },
  },
  // Phones and tablets fit five across. Both units share one grid of ten half-columns,
  // each player two wide, so the quarterback and the back stay behind the
  // center and a row of four sits centered under a row of five.
  narrow: {
    defense: {
      '4-3': {
        cols: 10,
        cells: [
          ['RCB', 1, 1], ['FS', 4, 1], ['SS', 6, 1], ['LCB', 9, 1],
          ['SLB', 2, 2], ['MLB', 4, 2], ['WLB', 6, 2], ['NB', 8, 2],
          ['RDE', 2, 3], ['RDT', 4, 3], ['LDT', 6, 3], ['LDE', 8, 3],
        ],
      },
      '3-4': {
        cols: 10,
        cells: [
          ['RCB', 1, 1], ['FS', 4, 1], ['SS', 6, 1], ['LCB', 9, 1],
          ['SLB', 1, 2], ['RILB', 3, 2], ['LILB', 5, 2], ['WLB', 7, 2], ['NB', 9, 2],
          ['RDE', 3, 3], ['NT', 5, 3], ['LDE', 7, 3],
        ],
      },
    },
    offense: {
      cols: 10,
      cells: [
        ['LT', 1, 1], ['LG', 3, 1], ['C', 5, 1], ['RG', 7, 1], ['RT', 9, 1],
        ['WR-L', 1, 2], ['WR-S', 3, 2], ['QB', 5, 2], ['TE', 7, 2], ['WR-R', 9, 2],
        ['FB', 3, 3], ['RB', 5, 3],
      ],
    },
    specialists: { cols: 10, cells: [['PK', 3, 1], ['P', 5, 1], ['LS', 7, 1]] },
  },
};
const SPECIALISTS = ['PK', 'P', 'LS'];
const POS_LABEL = { 'WR-L': 'WR', 'WR-R': 'WR', 'WR-S': 'SLOT', PK: 'K' };

const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;
const PARTICLE = /^(st\.?|van|von|de|del|della|di|da|dos|la|le|el)$/i;
/* "Marvin Harrison Jr." → ["Marvin", "Harrison", "Jr."]; "John Michael
   Schmitz" → ["John Michael", "Schmitz", ""]; "St. Brown" stays together. */
export function nameParts(name) {
  const parts = (name || '').trim().split(/\s+/);
  const suffix = parts.length > 2 && SUFFIX.test(parts[parts.length - 1]) ? parts.pop() : '';
  let at = parts.length - 1;
  while (at > 1 && PARTICLE.test(parts[at - 1])) at -= 1;
  return [parts.slice(0, at).join(' '), parts.slice(at).join(' '), suffix];
}
const lastName = (name) => nameParts(name)[1];

/* How much to narrow a surname's letters so it stays on one line. A name that
   wrapped pushed its tag below everyone else's in the row. */
export function squeeze(text) {
  const wide = [...text].reduce((t, c) => t + (/[mwMW]/.test(c) ? 1.45 : /[iljtfrI.\-' ]/.test(c) ? 0.6 : /[A-Z]/.test(c) ? 1.2 : 1), 0);
  return wide > 13.5 ? 'is-longest' : wide > 11.4 ? 'is-tightest' : wide > 9.6 ? 'is-tighter' : wide > 7.6 ? 'is-tight' : '';
}

const yr = (ends) => (ends ? `’${String(ends).slice(-2)}` : '—');
const money = (m) => (m == null ? '—' : m >= 1 ? `$${m.toFixed(1)}M` : `$${Math.round(m * 1000)}K`);

function useNarrow(query = '(max-width: 760px)') {
  const get = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia(query).matches;
  const [narrow, setNarrow] = useState(get);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(query);
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return narrow;
}

// Index the team's spots by the key the layout uses. The three receivers
// share one position code and differ only by formation slot: lowest slot is
// the left receiver, next the right, the last one the slot receiver.
function indexSpots(spots) {
  const by = {};
  const wrs = [];
  (spots || []).forEach((s) => {
    if (s.unit === 'offense' && s.pos === 'WR') wrs.push(s);
    else by[s.pos] = s;
  });
  wrs.sort((a, b) => a.slot - b.slot);
  ['WR-L', 'WR-R', 'WR-S'].forEach((k, i) => { if (wrs[i]) by[k] = wrs[i]; });
  return by;
}

function Spot({ k, spot, edge, style, narrow, season, look, selected, onSelect }) {
  if (!spot) return null;
  const [starter, ...rest] = spot.players;
  const backups = rest.slice(0, narrow ? 1 : 2);
  const label = POS_LABEL[k] || k;
  const [first, last, suffix] = nameParts(starter.name);
  const shown = narrow || !suffix ? last : `${last} ${suffix}`; // the card has his full name
  const describe = (p) => `${p.name}, ${label}. ${STATUS_LABEL[p.contract.status](season)}.`;
  const isSel = (p) => selected && selected.name === p.name && selected.pos === label;
  return (
    <div className={`tn-spot${edge ? ` tn-edge-${edge}` : ''}`} style={style}>
      <span className="tn-pos">{label}</span>
      <button
        type="button"
        className={`tn-starter tn-s-${starter.contract.status}${isSel(starter) ? ' tn-selected' : ''}`}
        onClick={() => onSelect({ ...starter, pos: label, depth: 1 })}
        aria-label={describe(starter)}
        aria-pressed={Boolean(isSel(starter))}
      >
        <Jersey className="tn-jersey" name="" number={starter.number} position={label} look={look} />
        <span className="tn-name">
          {!narrow && <small>{first || '\u00a0'} </small>}
          <b className={squeeze(shown)}>{shown}</b>
        </span>
        <span className="tn-yr">{yr(starter.contract.ends)}</span>
      </button>
      {backups.map((p, i) => (
        <button
          type="button"
          key={p.name}
          className={`tn-backup tn-s-${p.contract.status}${isSel(p) ? ' tn-selected' : ''}`}
          onClick={() => onSelect({ ...p, pos: label, depth: i + 2 })}
          aria-label={describe(p)}
          aria-pressed={Boolean(isSel(p))}
        >
          <span className="tn-tick" aria-hidden="true" />
          <span className={`tn-name ${squeeze(lastName(p.name))}`}>{lastName(p.name)}</span>
          <span className="tn-yr">{yr(p.contract.ends)}</span>
        </button>
      ))}
    </div>
  );
}

function Rows({ rows, by, ...rest }) {
  return rows.map((row, i) => (
    <div className="tn-row" key={i}>
      {row.map((cell) => {
        const k = typeof cell === 'string' ? cell : cell.k;
        return <Spot key={k} k={k} spot={by[k]} edge={cell.edge} {...rest} />;
      })}
    </div>
  ));
}

function Grid({ grid, by, ...rest }) {
  const span = grid.cols === 10 ? ' / span 2' : '';
  return (
    <div className="tn-grid" style={{ gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))` }}>
      {grid.cells.map(([k, col, row]) => (
        <Spot key={k} k={k} spot={by[k]} style={{ gridColumn: `${col}${span}`, gridRow: row }} {...rest} />
      ))}
    </div>
  );
}

const Lineup = ({ of, ...rest }) => (Array.isArray(of) ? <Rows rows={of} {...rest} /> : <Grid grid={of} {...rest} />);

const nick = (name) => (name || '').split(' ').pop();
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

// The first-round picks a team holds once trades are applied. Data built
// before trades were tracked has no `picks`: fall back to the team's own slot.
function picksOf(d) {
  if (!d) return [];
  return d.picks || [{ slot_p10: d.slot_p10, slot_p50: d.slot_p50, slot_p90: d.slot_p90, p_top5: d.p_top5, p_top10: d.p_top10, own: true }];
}

function PickStat({ d, names }) {
  const picks = picksOf(d);
  const name = (abbr) => nick(names[abbr]) || abbr;
  const acquired = (d.acquired_from || []).map(name);
  const sent = (d.sent_to || []).map((t) => (
    t.mode === 'own' ? name(t.team) : `${name(t.team)} (the ${t.mode} of its two picks)`
  ));
  const range = (p) => (p.slot_p10 === p.slot_p90 ? `No. ${p.slot_p10}` : `${p.slot_p10} to ${p.slot_p90}`);
  const only = picks.length === 1 ? picks[0] : null;
  return (
    <div className="tn-stat">
      <b>{picks.length ? picks.map((p) => p.slot_p50).join(' and ') : 'None'}</b>
      <span>Projected first-round pick{picks.length > 1 ? 's' : ''}</span>
      <small>
        {only && `Likely ${range(only)}`}
        {picks.length > 1 && `Likely ${list(picks.map(range))}`}
        {!picks.length && `Its own pick projects at No. ${d.slot_p50}`}
        {acquired.length > 0 && `. One from the ${list(acquired)}`}
        {sent.length > 0 && `. Traded to the ${list(sent)}`}
      </small>
    </div>
  );
}

function reason(r, season) {
  const n = r.expiring || r.next;
  const year = r.expiring ? season : season + 1;
  return `${n} of ${r.starters} ${r.group_label.toLowerCase()} starter${r.starters > 1 ? 's' : ''} signed only through ${year}`;
}

function Fits({ fits, season, draftYear }) {
  if (!fits || !fits.length) return null;
  return (
    <section className="tn-fits" aria-label="Prospects in range">
      <h2>Who could they draft?</h2>
      <p className="tn-fits-lede">
        {draftYear} prospects our board has inside each pick’s likely range, at a position where a
        starter’s contract is running out. It’s where two lists overlap, not a predicted pick.
      </p>
      <div className="tn-fits-cols">
        {fits.map((f, i) => (
          <div className="tn-fit" key={i}>
            <div className="tn-fit-head">
              Pick No. {f.slot_p50}
              {f.slot_p10 !== f.slot_p90 && <span>Likely {f.slot_p10} to {f.slot_p90}</span>}
            </div>
            {f.prospects.length ? (
              <ol className="tn-fit-list">
                {f.prospects.map((r) => (
                  <li key={`${r.name}-${r.college}`}>
                    <span className="tn-fit-rank" title="Projected pick on the model board">{r.projected_pick}</span>
                    <span className="tn-fit-body">
                      <Link to={`/player/${playerSlug(r.name, r.college)}`}>{r.name}</Link>
                      <span className="tn-fit-meta">{r.position}, {schoolName(r.college)}</span>
                      <span className="tn-fit-why">{reason(r, season)}</span>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="tn-fit-none">No prospect at a position of need projects in this range.</p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/* His contract, docked to the bottom of the screen while the chart is up. */
function PlayerCard({ player, season, onClose }) {
  if (!player) return null;
  const c = player.contract;
  const known = c.status !== 'unknown';
  return (
    <div className={`tn-card tn-s-${c.status}`} role="status">
      <div className="tn-card-head">
        <span className="tn-card-name">{player.name}</span>
        <span className="tn-card-pos">{player.pos}, {player.depth === 1 ? 'starter' : `No. ${player.depth} on the chart`}</span>
        <button type="button" className="tn-card-close" onClick={onClose} aria-label="Close"><Icon name="times" /></button>
      </div>
      {known ? (
        <dl className="tn-card-facts">
          <div><dt>Last season under contract</dt><dd>{c.ends}</dd></div>
          <div><dt>Average per year</dt><dd>{money(c.apy)}</dd></div>
          <div><dt>Guaranteed</dt><dd>{money(c.guaranteed)}</dd></div>
          <div><dt>{season + 1} cap charge</dt><dd>{c.cap_next ? money(c.cap_next) : '—'}</dd></div>
          <div><dt>Signed</dt><dd>{c.signed || '—'}{c.rookie_deal ? ', rookie deal' : ''}</dd></div>
        </dl>
      ) : (
        <p className="tn-card-note">No active contract was found for this player in the OverTheCap data.</p>
      )}
      {c.otc && (
        <a className="tn-card-link" href={c.otc} target="_blank" rel="noreferrer">Full contract on OverTheCap</a>
      )}
    </div>
  );
}

export default function TeamNeeds() {
  const { team: teamParam } = useParams();
  const narrow = useNarrow(); // phone: surnames only, one backup
  const compact = useNarrow('(max-width: 1100px)'); // too narrow for nine across
  const [index, setIndex] = useState(null);
  const [detail, setDetail] = useState(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState(null);
  const here = useRef(null);

  useEffect(() => {
    let alive = true;
    anonFetch('/api/team-needs')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { if (alive) setIndex(d); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);

  // No team in the URL: open on the team projected to pick first.
  const abbr = (teamParam || (index && index.teams[0] && index.teams[0].team) || '').toUpperCase();

  useEffect(() => {
    if (!abbr) return undefined;
    let alive = true;
    setSelected(null);
    anonFetch(`/api/team-needs/${abbr}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { if (alive) setDetail(d); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [abbr]);

  // The strip of teams scrolls sideways when it doesn't fit; keep his in view.
  useEffect(() => {
    const el = here.current;
    if (el && el.parentNode) el.parentNode.scrollLeft = el.offsetLeft - el.parentNode.clientWidth / 2;
  }, [abbr, index]);

  const team = detail && detail.team && detail.team.team === abbr ? detail.team : null;
  const season = (detail && detail.season) || (index && index.season) || new Date().getFullYear();
  const by = useMemo(() => indexSpots(team && team.spots), [team]);
  const layout = compact ? LAYOUT.narrow : LAYOUT.wide;
  const openings = team ? team.groups.filter((g) => g.expiring > 0).slice(0, 3) : [];
  const d = team && team.draft;
  const names = useMemo(
    () => Object.fromEntries(((index && index.teams) || []).map((t) => [t.team, t.name])),
    [index],
  );
  const firstPick = (t) => { const p = picksOf(t.draft)[0]; return p ? p.slot_p50 : null; };
  const look = nflLook(team && team.color, team && team.alt);
  const spotProps = { narrow, season, look, selected, onSelect: setSelected };

  return (
    <div className="tn-page">
      {index && (
        <nav className="tn-picker" aria-label={`Teams, by first pick in the ${index.draft_year} draft`}>
          <div className="tn-picker-strip">
            {index.teams.map((t) => (
              <Link
                key={t.team}
                to={`/team-needs/${t.team}`}
                ref={t.team === abbr ? here : null}
                className="tn-pick"
                aria-current={t.team === abbr ? 'page' : undefined}
                aria-label={firstPick(t) ? `${t.name}, projected pick ${firstPick(t)}` : `${t.name}, no first-round pick`}
                title={t.name}
              >
                <img src={nflLogoUrl(t.name, '500-dark')} alt="" width="30" height="30" />
                <span>{firstPick(t) || '–'}</span>
              </Link>
            ))}
          </div>
        </nav>
      )}

      {failed && !index && (
        <p className="tn-error">The depth charts didn’t load. Try again in a minute.</p>
      )}
      {!team && !failed && <div className="tn-loading" role="status">Loading depth chart</div>}

      {team && (
        <>
          <header className="tn-band" style={paint(look)}>
            <img className="tn-band-logo" src={nflLogoUrl(team.name)} alt="" />
            <div className="tn-band-words">
              <h1>{team.name} depth chart</h1>
              <p>{d ? `${d.record} this season. ` : ''}Every tag is the last season on a player’s contract.</p>
              <Link className="tn-band-go" to={`/mock-draft?team=${encodeURIComponent(team.name)}`}>Draft for the {nick(team.name)}</Link>
            </div>
            <div className="tn-stats">
              {d && <PickStat d={d} names={names} />}
              <div className="tn-stat">
                <b>{team.starters_expiring} of {team.starters}</b>
                <span>Starters out of contract after {season}</span>
                <small>
                  {openings.length
                    ? `Most at ${list(openings.map((g) => g.label.toLowerCase()))}`
                    : 'Every starter is signed past this season'}
                </small>
              </div>
            </div>
          </header>

          <section className="tn-field" aria-label={`${team.name} depth chart`}>
            <ul className="tn-legend" aria-label="What the tags mean">
              {STATUS_ORDER.map((s) => (
                <li key={s} className={`tn-s-${s}`}>
                  <span className="tn-yr">{{ expiring: yr(season), next: yr(season + 1), signed: `${yr(season + 2)}+`, unknown: '—' }[s]}</span>
                  {STATUS_LABEL[s](season)}
                </li>
              ))}
            </ul>
            <div className="tn-unit tn-unit-def">
              <h2>Defense <small>base {team.front}</small></h2>
              <Lineup of={layout.defense[team.front] || layout.defense['4-3']} by={by} {...spotProps} />
            </div>
            <div className="tn-los" aria-hidden="true" />
            <div className="tn-unit tn-unit-off">
              <h2>Offense</h2>
              <Lineup of={layout.offense} by={by} {...spotProps} />
            </div>
            <div className="tn-unit tn-specialists" aria-label="Specialists">
              <h2>Specialists</h2>
              <Lineup of={layout.specialists || [SPECIALISTS]} by={by} {...spotProps} />
            </div>
            <PlayerCard player={selected} season={season} onClose={() => setSelected(null)} />
          </section>

          <div className="tn-main">
            <Fits fits={detail.fits} season={season} draftYear={detail.draft_year} />

            <p className="tn-foot">
              “Ends after {season}” means {season} is the last season the current contract pays the player.
              It does not mean he will leave: team options, franchise tags and re-signings are not modelled.
              Draft slots come from 20,000 simulated seasons
              {detail.draft_through_week ? ` (through week ${detail.draft_through_week})` : ''}.
              {detail.trades_source ? (
                <>
                  {' '}First-round trades are applied as listed on{' '}
                  <a href={detail.trades_source} target="_blank" rel="noreferrer">Wikipedia</a>
                  {detail.trades_as_of ? ` on ${detail.trades_as_of}` : ''}; pick protections are not.
                </>
              ) : ' Traded picks are not applied.'}{' '}
              Depth chart updated {team.chart_updated}. Depth charts from ESPN and contracts from{' '}
              <a href="https://overthecap.com" target="_blank" rel="noreferrer">OverTheCap</a>, both via{' '}
              <a href="https://github.com/nflverse/nflverse-data" target="_blank" rel="noreferrer">nflverse</a> (CC-BY 4.0).
            </p>
          </div>
        </>
      )}
    </div>
  );
}
