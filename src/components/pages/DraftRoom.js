import React, {useEffect, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import {anonFetch} from '../../lib/api';
import {panelAvailable, runPanel} from '../../lib/localPanel';
import {roomScore} from '../../lib/roomScore';
import AgentGame from './room/AgentGame';
import PlayerArt from '../PlayerArt';
import {teamLook} from '../../lib/jersey';
import './DraftRoom.css';

function Vote({entry, players}) {
  const challenged = entry.challenge !== undefined;
  const player = players[challenged ? entry.challenge : entry.vote];
  return <li><div><b>{entry.role}</b><small>{entry.sources.join(' · ')}</small></div>
    <span>{challenged ? 'Questions ' : ''}{player.name}</span></li>;
}

function Dossier({room, available}) {
  const [local,setLocal] = useState(null);
  const [status,setStatus] = useState('');
  const [running,setRunning] = useState(false);
  const ref = useRef(null);
  useEffect(() => () => ref.current?.abort(), []);
  const {players,analysis} = room;
  const panel = local || analysis.panel;
  const [weight,setWeight] = useState(0);
  const order = roomScore(players,weight);
  const lead = order[0];
  const look = teamLook(lead.espn_team_id, lead.college);
  const baseline = players[room.baseline];
  const alternative = order[1];
  const run = async () => {
    const ctrl = new AbortController();
    ref.current = ctrl;
    const timer = setTimeout(()=>ctrl.abort(),90000);
    setRunning(true);
    try {
      const result = await runPanel(room.case, setStatus, ctrl.signal);
      if (!ctrl.signal.aborted) {setLocal(result); setStatus('');}
    } catch {setStatus('Local panel stopped. The original results remain available.');}
    finally {clearTimeout(timer); setRunning(false);}
  };
  return <>
    <div className="dr-source">{room.snapshot ? 'Saved example' : 'Board'} · {room.board_date?.slice(0,10)} · {room.model} · {local ? 'On-device panel' : panel ? 'Recorded Qwen panel' : 'Model ranking only'}</div>
    <article className="dr-feature" style={{background:`#${look.main}`,color:`#${look.text}`}}>
      <div><div className="dr-kicker">{room.name} • PICK {room.pick} • {weight ? 'YOUR SCENARIO' : 'MODEL LEADER'}</div>
        <h2>{lead.name}</h2>
        <p>{lead.college} · {lead.position} · Projected #{lead.projected_pick}</p>
        <Link to={lead.page}>View current scouting report ↗</Link></div>
      <PlayerArt plain className="dr-art" player={{...lead, id: lead.espn_id, team: lead.college}}/>
      <div className="dr-pct">{lead.success_probability}%<small>Model starter probability</small></div>
    </article>
    <section className="dr-slider">
      <label htmlFor="bonus">Contract priority · up to {weight} points</label>
      <input id="bonus" type="range" min="0" max="25" value={weight} onChange={e=>setWeight(Number(e.target.value))}/>
      <p aria-live="polite">{lead.name} leads {alternative.name} by {(lead.utility-alternative.utility).toFixed(1)} scenario points. Add the bonus in proportion to expiring starter contracts, with half credit for next season. This leaves model probabilities and panel votes unchanged.</p>
    </section>
    <div className="dr-grid">
      <section><h3>Decision comparison</h3>
        <dl><dt>Highest starter probability</dt><dd>{baseline.name}</dd>
          {analysis.single && <><dt>Single Qwen scout</dt><dd>{players[analysis.single.choice].name}</dd></>}
          {panel && <><dt>{local ? 'On-device panel' : 'Qwen panel'}</dt><dd>{players[panel.choice].name}</dd></>}</dl>
        <p>{lead.fit ? lead.fit.label + ' has ' + lead.fit.contract_ends_this_season + ' of ' + lead.fit.starters + ' starter contracts ending this season.' : 'No mapped contract group.'} Contract timing does not guarantee a vacancy.</p>
        <p><b>Alternative</b> · {alternative.name} has a {alternative.success_probability}% starter projection at {alternative.position}. {lead.pick_range && 'The projected pick range for ' + lead.name + ' is ' + lead.pick_range.lo + '–' + lead.pick_range.hi + '.'}</p>
      </section>
      <section><h3>Scouting panel</h3>
        {panel ? <><ul>{panel.trace.map(t=><Vote key={t.role} entry={t} players={players}/>)}</ul>
        <small>{panel.calls} model decisions · {panel.tokens ? panel.tokens+' tokens · ' : ''}{(panel.ms/1000).toFixed(1)}s {local ? 'on device' : 'in the recorded run'}</small></> :
        <p>No recorded vote matches this board and pick. Use a saved example or run the panel on a supported device.</p>}
        {room.order_check && <details open><summary>Order check · {Object.keys(room.order_check.panel).length} different picks</summary>
          <p>Same four names in four cyclic orders. Recorded Qwen panel picks across those runs</p>
          {Object.entries(room.order_check.panel).map(([name,n])=><p key={name}>{name} · {n}/4</p>)}
        </details>}
        <p>Experimental votes. In 12 anonymous historical groups, the panel took the first listed player every time. <a href="https://github.com/Jkrek/DraftVision/blob/main/docs/DRAFT_ROOM.md">Read the audit</a></p>
        {available && <button disabled={running} onClick={run}>Run on device</button>}
        {running && <button onClick={()=>ref.current?.abort()}>Stop</button>}
        <p role="status">{status}</p>
      </section>
    </div>
    <section className="dr-data"><h3>Shortlist evidence</h3>
      <div className="dr-table"><table><thead><tr><th>Prospect</th><th>Pos</th><th>Projected</th><th>Starter</th><th>Production</th><th>Contracts ending</th><th>Past successes</th></tr></thead>
      <tbody>{players.map(p=><tr key={p.player_id}><td><Link to={p.page}>{p.name}</Link></td><td>{p.position}</td>
        <td>#{p.projected_pick}</td><td>{p.success_probability}%</td><td>{p.production_score ?? '—'}</td>
        <td>{p.fit ? p.fit.contract_ends_this_season + ' / ' + p.fit.starters : '—'}</td>
        <td>{p.cohort.successes === null ? 'Too few' : p.cohort.successes + ' / ' + p.cohort.n}</td></tr>)}</tbody></table></div>
      <p>We assume earlier projected picks are gone. Of the first 50 verified projections, we take the next three plus one candidate with contract pressure. The slot is hypothetical. Past outcomes use the same position and consensus rank within 15 of the projected pick, 2010–20. No verified combine scores are available here.</p>
      <details><summary>Inspect sources and assumptions</summary>
      {Object.entries(room.case.records).map(([name,text])=><p key={name}><b>{name}</b> · {text}</p>)}
      <pre>{JSON.stringify(room.sources,null,2)}</pre></details>
    </section>
  </>;
}

/* The older tool: this year's board for one team and pick. */
export function BoardRoom() {
  const [teams,setTeams] = useState({NO:'New Orleans Saints',CIN:'Cincinnati Bengals'});
  const [team,setTeam] = useState('NO');
  const [pick,setPick] = useState(7);
  const [room,setRoom] = useState(null);
  const [error,setError] = useState('');
  const [available,setAvailable] = useState(false);
  const pending = useRef(null);
  function load(abbr,slot,snapshot=false) {
    pending.current?.abort();
    const ctrl = new AbortController();
    pending.current = ctrl;
    setTeam(abbr); setPick(slot); setError(''); setRoom(null);
    const query = new URLSearchParams({team:abbr,pick:slot,snapshot:snapshot?'1':'0'});
    anonFetch('/api/draft-room?'+query,{signal:ctrl.signal}).then(async r=>{
      if (!r.ok) throw Error();
      const data=await r.json();
      if (!ctrl.signal.aborted) setRoom(data);
    }).catch(()=>{if (!ctrl.signal.aborted) setError('Unable to load that scenario. Try another pick.');});
  }
  useEffect(()=>{
    load('NO',7,true);
    panelAvailable().then(setAvailable);
    anonFetch('/api/draft-room/teams').then(r=>r.json()).then(d=>{if(d.teams)setTeams(d.teams);}).catch(()=>{});
    return ()=>pending.current?.abort();
  },[]);
  return <div className="dr-room">
    <form onSubmit={e=>{e.preventDefault();load(team,pick);}}>
      <label>Franchise<select value={team} onChange={e=>setTeam(e.target.value)}>{Object.entries(teams).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <label>Pick<input type="number" min="1" max="32" required value={pick} onChange={e=>setPick(e.target.value)}/></label>
      <button>Use current board</button>
    </form>
    <div className="dr-examples">Panel replays <button onClick={()=>load('NO',7,true)}>Saints #7</button> <button onClick={()=>load('CIN',12,true)}>Bengals #12</button></div>
    {room ? <Dossier room={room} available={available}/> : <p role="status">{error || 'Reading board…'}</p>}
  </div>;
}

export default function DraftRoom() {
  const [open,setOpen] = useState(false);
  return <>
    <AgentGame/>
    <details className="dr-more" onToggle={e=>setOpen(e.currentTarget.open)}>
      <summary>Put a team on the clock with this year’s board</summary>
      {open && <BoardRoom/>}
    </details>
  </>;
}
