// Graph editor: value-vs-frame curves for the selected object's tracks; drag keys, pick per-key interpolation.
import { app, bus } from '../core/app.js';
import { $, el, select as sel } from '../core/dom.js';
import { tracksOf, evaluateValue, markDirty, go } from '../anim/tracks.js';
import { INTERPS } from '../anim/easing.js';

let cv, ctx, shown = false, drag = null, pick = null;
const COL = ['#ff5a5a', '#5aff7a', '#5a9aff', '#ffcf5a', '#c75aff', '#5affe8', '#ff8f5a'];
const M = 36;

export function openGraph() {
  const wrap = $('#graphwrap'); shown = !shown; wrap.hidden = !shown; if (!shown) return;
  if (!cv) {
    cv = el('canvas', { style: { width: '100%', height: 'calc(100% - 28px)', display: 'block' } });
    const bar = el('div', { class: 'gbar' }, el('b', { text: 'Graph editor' }),
      sel(INTERPS.map(k => [k, k]), 'smooth', v => { if (pick) { pick.k.i = v; markDirty(); go(app.frame); draw(); } }),
      el('button', { text: 'Close', onclick: () => openGraph() }));
    wrap.append(bar, cv); ctx = cv.getContext('2d');
    cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); const h = hitKey(e); if (h) { drag = h; pick = h; } draw(); };
    cv.onpointermove = e => { if (!drag) return; const { f, v } = fromPx(e); drag.k.f = Math.max(0, Math.round(f)); drag.k.v = v; drag.t.k.sort((a, b) => a.f - b.f); markDirty(); go(app.frame); draw(); };
    cv.onpointerup = () => (drag = null);
    bus.on('keys', draw); bus.on('selection', draw); bus.on('frame', draw);
  }
  draw();
}
let view = { lo: 0, hi: 1 };
function data() { const n = app.selected; return n ? tracksOf(n.metadata.id) : []; }
const fromPx = e => { const r = cv.getBoundingClientRect(); return { f: app.start + (e.clientX - r.left - M) / (r.width - M - 8) * (app.end - app.start), v: view.hi - (e.clientY - r.top - 8) / (r.height - 16) * (view.hi - view.lo) }; };
const toPx = (f, v) => [M + (f - app.start) / Math.max(1, app.end - app.start) * (cv.clientWidth - M - 8), 8 + (view.hi - v) / Math.max(1e-6, view.hi - view.lo) * (cv.clientHeight - 16)];
function hitKey(e) { const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; for (const t of data()) for (const k of t.k) { const [px, py] = toPx(k.f, k.v); if (Math.hypot(px - x, py - y) < 8) return { t, k }; } return null; }
function draw() {
  if (!shown || !cv) return; const w = cv.clientWidth, h = cv.clientHeight; cv.width = w; cv.height = h;
  ctx.fillStyle = '#14161b'; ctx.fillRect(0, 0, w, h);
  const ts = data(); let lo = Infinity, hi = -Infinity; ts.forEach(t => t.k.forEach(k => { lo = Math.min(lo, k.v); hi = Math.max(hi, k.v); }));
  if (!ts.length) { ctx.fillStyle = '#8b92a3'; ctx.fillText('Select an animated object', 20, 30); return; }
  if (hi - lo < 1e-3) { lo -= 1; hi += 1; } const pad = (hi - lo) * 0.1; view = { lo: lo - pad, hi: hi + pad };
  ctx.strokeStyle = '#2d313b'; for (let i = 0; i <= 4; i++) { const v = view.lo + (view.hi - view.lo) * i / 4, [, y] = toPx(0, v); ctx.beginPath(); ctx.moveTo(M, y); ctx.lineTo(w, y); ctx.stroke(); ctx.fillStyle = '#8b92a3'; ctx.fillText(v.toFixed(2), 2, y - 2); }
  ts.forEach((t, i) => {
    ctx.strokeStyle = COL[i % COL.length]; ctx.beginPath();
    for (let f = app.start; f <= app.end; f += Math.max(0.25, (app.end - app.start) / 400)) { const [x, y] = toPx(f, evaluateValue(t, f)); f === app.start ? ctx.moveTo(x, y) : ctx.lineTo(x, y); } ctx.stroke();
    ctx.fillStyle = COL[i % COL.length]; ctx.fillText(t.path, M + 6 + i * 90, h - 6);
    t.k.forEach(k => { const [x, y] = toPx(k.f, k.v); ctx.fillRect(x - 3, y - 3, 6, 6); if (pick?.k === k) { ctx.strokeStyle = '#fff'; ctx.strokeRect(x - 5, y - 5, 10, 10); } });
  });
  const [px] = toPx(app.frame, 0); ctx.strokeStyle = '#ff4d4d'; ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
}
