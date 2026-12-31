/* The field: every player as a mark at the yard line that equals his chance of
   NFL success. A plain canvas renderer; PlayerField.js mounts it.

   Under midfield a player is a speck in the crowd. Past it he gets a disc in
   his school's color with his number on it. */
import { contrast, onTurf, teamLook } from './jersey';
import { splitName } from './board';

const RUN_MS = 1500;
const NARROW = 700;
const FONT = 'Archivo, sans-serif';

const spread = (i, s) => (((Math.sin(i * 127.1 + s * 311.7) * 43758.5453) % 1) + 1) % 1;
const looks = new Map();
function lookOf(p) {
  if (!looks.has(p.teamId)) {
    const l = teamLook(p.teamId, p.team);
    looks.set(p.teamId, { main: `#${l.main}`, speck: `#${onTurf(l.main)}`, ink: contrast(l.main, 'ffffff') >= 2.6 ? '#fff' : '#111' });
  }
  return looks.get(p.teamId);
}

export default class FieldView {
  constructor(canvas, { calm = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.calm = calm;
    this.marks = [];
    this.selected = null;
    this.hover = null;
    this.frame = 0;
    this.start = -Infinity;
    this.resize();
  }

  destroy() { cancelAnimationFrame(this.frame); }

  resize() {
    const box = this.canvas.getBoundingClientRect();
    if (!box.width || (box.width === this.w && box.height === this.h)) return false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = box.width;
    this.h = box.height;
    this.canvas.width = this.w * dpr;
    this.canvas.height = this.h * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.place();
    this.marks.forEach((m) => { m.ox = m.gx; m.oy = m.gy; });
    this.still();
    return true;
  }

  zone() { return Math.max(24, this.w * 0.055); }

  yard(n) { return this.zone() + ((this.w - 2 * this.zone()) * n) / 100; }

  /* Show these players. Ones already out there run from where they stand;
     new ones come from their own goal line. */
  show(players) {
    const before = new Map(this.marks.map((m) => [m.p, m]));
    this.marks = players.map((p) => ({ p, look: lookOf(p), was: before.get(p) }));
    this.place();
    this.marks.forEach((m) => {
      m.ox = m.was ? m.was.x : this.zone();
      m.oy = m.was ? m.was.y : m.gy;
      m.was = null;
    });
    this.start = performance.now();
    cancelAnimationFrame(this.frame);
    if (this.calm) this.still();
    else this.frame = requestAnimationFrame((t) => this.draw(t));
  }

  select(id) { this.selected = id; this.still(); }

  still() {
    if (performance.now() - this.start < RUN_MS && !this.calm) return; // the run repaints anyway
    this.draw(Infinity);
  }

  place() {
    const narrow = this.w < NARROW;
    const few = this.marks.length < 400;
    const discs = [];
    const yardWide = (this.w - 2 * this.zone()) / 100;
    this.marks.forEach((m, i) => {
      const s = m.p.chance;
      const h = spread(i, s);
      m.few = few;
      m.disc = s >= 50 || (few && i < 46);
      if (m.disc) m.r = narrow ? 7 : s >= 60 ? 15 : 12;
      else if (s >= 40) m.r = narrow ? 2.4 : 4;
      else if (s >= 30) m.r = narrow ? 1.7 : 2.6;
      else m.r = few ? 3.4 : narrow ? 1.1 : 1.5;
      m.gx = this.yard(s) + (m.disc ? 0 : (((h * 7919) % 1) - 0.5) * yardWide);
      m.gy = 12 + h * (this.h - 24);
      if (!m.disc) return;
      // Try a few spots across the field and take the one with most room.
      let best = -1;
      const lane = this.h - 2 * m.r - (narrow ? 64 : 96);
      for (let k = 0; k < 26; k += 1) {
        const y = m.r + 22 + ((h + k * 0.381966) % 1) * lane;
        const room = discs.reduce((d, o) => Math.min(d, Math.hypot((o.gx - m.gx) * (narrow ? 1 : 0.55), o.gy - y)), 999);
        if (room > best) { best = room; m.gy = y; }
      }
      discs.push(m);
    });
  }

  turf() {
    const { ctx: x, w, h } = this;
    const z = this.zone();
    const narrow = w < NARROW;
    x.globalAlpha = 1;
    x.fillStyle = '#191b20';
    x.fillRect(0, 0, w, h);
    x.fillStyle = '#1e2127';
    for (let i = 0; i < 10; i += 2) x.fillRect(this.yard(i * 10), 0, this.yard(10) - this.yard(0), h);
    x.fillStyle = '#ae1015';
    x.fillRect(0, 0, z, h);
    x.fillRect(w - z, 0, z, h);
    x.fillStyle = '#f4f4f2';
    for (let i = 0; i <= 100; i += 5) {
      x.globalAlpha = i % 50 ? (i % 10 ? 0.16 : 0.34) : 0.6;
      x.fillRect(this.yard(i) - 1, 0, i % 100 ? 2 : 5, h);
    }
    if (!narrow) {
      x.globalAlpha = 0.45;
      for (let i = 1; i < 100; i += 1) [0, h * 0.36, h * 0.64, h - 9].forEach((y) => x.fillRect(this.yard(i), y, 1, 9));
    }
    x.globalAlpha = 0.85;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = `800 ${narrow ? 18 : 38}px ${FONT}`;
    for (let i = 10; i < 100; i += narrow ? 20 : 10) x.fillText(i > 50 ? 100 - i : i, this.yard(i), h - (narrow ? 22 : 38));
    if (narrow) x.fillText(50, this.yard(50), h - 22);
    x.save();
    x.globalAlpha = 1;
    x.translate(w - z / 2, h / 2);
    x.rotate(Math.PI / 2);
    x.font = `900 ${Math.min(z * 0.7, 58)}px ${FONT}`;
    x.fillText('N F L', 0, 0);
    x.restore();
  }

  draw(now) {
    const { ctx: x, marks } = this;
    const k = Math.min(1, (now - this.start) / RUN_MS);
    this.turf();
    marks.forEach((m) => {
      const q = Math.max(0, Math.min(1, k * 1.5 - (1 - m.p.chance / 100) * 0.5));
      const ease = 1 - (1 - q) ** 3;
      m.x = m.ox + (m.gx - m.ox) * ease;
      m.y = m.oy + (m.gy - m.oy) * ease;
    });
    for (let i = marks.length - 1; i >= 0; i -= 1) {
      const m = marks[i];
      if (m.disc) continue; // eslint-disable-line no-continue
      x.globalAlpha = m.p.chance >= 30 ? 1 : m.few ? 0.95 : 0.72;
      x.fillStyle = m.look.speck;
      x.fillRect(m.x - m.r, m.y - m.r, m.r * 2, m.r * 2);
    }
    x.globalAlpha = 1;
    const discs = marks.filter((m) => m.disc);
    for (let i = discs.length - 1; i >= 0; i -= 1) this.disc(discs[i]);
    if (k > 0.9) this.names(discs);
    marks.forEach((m) => {
      if (m !== this.hover && (!this.selected || m.p.id !== this.selected)) return;
      x.strokeStyle = '#fff';
      x.lineWidth = 3;
      x.beginPath();
      x.arc(m.x, m.y, Math.max(m.r, 5) + 4, 0, 7);
      x.stroke();
    });
    if (k < 1) this.frame = requestAnimationFrame((t) => this.draw(t));
  }

  disc(m) {
    const x = this.ctx;
    x.fillStyle = m.look.main;
    x.beginPath();
    x.arc(m.x, m.y, m.r, 0, 7);
    x.fill();
    x.strokeStyle = m.look.speck;
    x.lineWidth = 1.5;
    x.stroke();
    if (m.r < 10 || !m.p.jersey) return;
    x.fillStyle = m.look.ink;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = `800 ${m.r > 13 ? 16 : 13}px ${FONT}`;
    x.fillText(m.p.jersey, m.x, m.y + 0.5);
  }

  /* Last names for the leaders, wherever one fits without touching anything. */
  names(discs) {
    const x = this.ctx;
    const narrow = this.w < NARROW;
    const size = narrow ? 12 : 15;
    const taken = [];
    x.font = `750 ${size}px ${FONT}`;
    x.textAlign = 'center';
    x.textBaseline = 'top';
    x.fillStyle = '#fff';
    // the circled player is always named, and clear of his ring
    const chosen = (m) => Boolean(this.selected) && m.p.id === this.selected;
    for (const m of [...discs].sort((a, b) => chosen(b) - chosen(a))) { // eslint-disable-line no-restricted-syntax
      if (taken.length >= (narrow ? 6 : 17)) return;
      const text = splitName(m.p.name)[1];
      const w = x.measureText(text).width;
      const top = m.y + m.r + (chosen(m) ? 8 : 3);
      const mid = Math.max(w / 2 + 4, Math.min(this.w - w / 2 - 4, m.x));
      const [l, t, r, b] = [mid - w / 2, top, mid + w / 2, top + 2 + size];
      const hits = taken.some((o) => l < o[2] + 4 && r + 4 > o[0] && t < o[3] && b > o[1])
        || discs.some((o) => o !== m && o.x + o.r > l && o.x - o.r < r && o.y + o.r > t && o.y - o.r < b);
      if (!hits || chosen(m)) {
        taken.push([l, t, r, b]);
        x.fillText(text, mid, t);
      }
    }
  }

  /* The mark under a pointer event, or null. */
  at(e) {
    const box = this.canvas.getBoundingClientRect();
    const [px, py] = [e.clientX - box.left, e.clientY - box.top];
    let near = e.pointerType === 'touch' ? 26 : 16;
    let hit = null;
    this.marks.forEach((m) => {
      const d = Math.hypot(m.x - px, m.y - py) - (m.disc ? m.r : 0);
      if (d < near) { near = d; hit = m; }
    });
    return hit;
  }
}
