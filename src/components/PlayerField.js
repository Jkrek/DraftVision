import { pct } from '../lib/board';
import React, { useEffect, useRef, useState } from 'react';
import FieldView from '../lib/fieldView';
import { teamLook } from '../lib/jersey';
import './PlayerField.css';

/* Mounts the field canvas. Pointer only: everything on it can also be reached
   from the search, the filters and the lockers below. */
export default function PlayerField({ players, selectedId, onPick, label }) {
  const canvas = useRef(null);
  const view = useRef(null);
  const [tip, setTip] = useState(null);

  useEffect(() => {
    const calm = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const v = new FieldView(canvas.current, { calm });
    view.current = v;
    let watcher;
    if (window.ResizeObserver) {
      watcher = new ResizeObserver(() => v.resize());
      watcher.observe(canvas.current);
    }
    if (document.fonts && document.fonts.load) document.fonts.load('800 20px Archivo').then(() => v.still(), () => {});
    return () => { v.destroy(); if (watcher) watcher.disconnect(); view.current = null; };
  }, []);

  useEffect(() => { if (players) view.current.show(players); }, [players]);
  useEffect(() => { view.current.select(selectedId); }, [selectedId, players]);

  const onMove = (e) => {
    const v = view.current;
    const hit = v.at(e);
    if (hit === v.hover) return;
    v.hover = hit;
    v.still();
    setTip(hit && {
      name: hit.p.name,
      sub: `${hit.p.position}, ${teamLook(hit.p.teamId, hit.p.team).school}, ${pct(hit.p.chance)}`,
      left: Math.max(6, Math.min(v.w - 210, hit.x + 16)),
      top: Math.max(6, Math.min(v.h - 62, hit.y - 56)),
    });
  };
  const onLeave = () => { view.current.hover = null; view.current.still(); setTip(null); };
  const onClick = (e) => { const hit = view.current.at(e); if (hit) onPick(hit.p); };

  return (
    <div className="pfield">
      <canvas ref={canvas} role="img" aria-label={label} onPointerMove={onMove} onPointerLeave={onLeave} onClick={onClick} />
      {tip && <div className="pfield-tip" style={{ left: tip.left, top: tip.top }}><b>{tip.name}</b>{tip.sub}</div>}
    </div>
  );
}
