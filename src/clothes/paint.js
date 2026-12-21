// Garment painters. Every garment is a SHELL: a slightly inflated copy of a body part wearing a painted 3x2 texture atlas
// (front, back, right, left, top, bottom). A painter draws ONE cell in unit-width coordinates: x 0..1 across the face, y 0..ar
// down it (ar = face height / face width, so 1 unit is the same on both axes). Anything left transparent is cut away (skin shows
// through), which is how sleeves, hems, open jackets, necklines and shorts get their shape.
import { shade } from './geo.js';

const TAU = Math.PI * 2;
const rnd = seed => { let s = (seed | 0) % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

/* ------------------------------------------------------------------ primitives */
export function fabric(g, x, y, w, h, col, { seed = 3, amt = 0.07, rib = 0 } = {}) {
  g.fillStyle = col; g.fillRect(x, y, w, h);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  const r = rnd(seed);
  for (let i = 0; i < 260; i++) { g.fillStyle = r() < 0.5 ? `rgba(255,255,255,${amt})` : `rgba(0,0,0,${amt})`; g.fillRect(x + r() * w, y + r() * h, 0.01 + r() * 0.025, 0.01 + r() * 0.025); }
  if (rib) { g.fillStyle = 'rgba(0,0,0,0.12)'; for (let u = x; u < x + w; u += rib) g.fillRect(u, y, rib * 0.35, h); }
  const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(255,255,255,0.05)'); gr.addColorStop(1, 'rgba(0,0,0,0.10)'); g.fillStyle = gr; g.fillRect(x, y, w, h);
  g.restore();
}
const path = (g, pts, close = true) => { g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); if (close) g.closePath(); };
export const starPath = (g, cx, cy, R, r = R * 0.45, n = 5, rot = -Math.PI / 2) => { g.beginPath(); for (let k = 0; k < n * 2; k++) { const a = rot + (k * Math.PI) / n, rad = k % 2 ? r : R; g[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); } g.closePath(); };
export const heartPath = (g, cx, cy, s) => { g.beginPath(); for (let k = 0; k <= 32; k++) { const t = (k / 32) * TAU, x = 16 * Math.sin(t) ** 3, y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)); g[k ? 'lineTo' : 'moveTo'](cx + (x / 17) * s, cy + (y / 17) * s); } g.closePath(); };
const flower = (g, cx, cy, r, petal, mid) => { g.fillStyle = petal; for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; g.beginPath(); g.arc(cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6, r * 0.55, 0, TAU); g.fill(); } g.fillStyle = mid; g.beginPath(); g.arc(cx, cy, r * 0.38, 0, TAU); g.fill(); };
const cut = (g, fn) => { g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.beginPath(); fn(); g.fill(); g.restore(); };
const line = (g, c, w, ...pts) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; path(g, pts, false); g.stroke(); };
const stitch = (g, c, w, ...pts) => { g.save(); g.setLineDash([w * 2.4, w * 1.6]); line(g, c, w, ...pts); g.restore(); };
const stars = (g, reg, col, n, size, seed) => { const r = rnd(seed); g.fillStyle = col; for (let i = 0; i < n; i++) { starPath(g, reg.x0 + r() * (reg.x1 - reg.x0), reg.y0 + r() * (reg.y1 - reg.y0), size * (0.6 + r() * 0.7)); g.fill(); } };

/* ------------------------------------------------------------------ cell helpers */
// o = { part, kind, cell, ar, pw, c:[c1,c2,c3] }.  pw = cell width relative to a torso front (so painters can keep stripes/prints the same real size everywhere)
const isSide = o => o.cell === 'outer' || o.cell === 'inner';
const clipTo = (g, reg, fn) => { g.save(); g.beginPath(); g.rect(reg.x0, reg.y0, reg.x1 - reg.x0, reg.y1 - reg.y0); g.clip(); fn(); g.restore(); };

/** Generic top: one painter that handles torso + sleeves for every shirt-like garment. */
function shirt(opt, pat) {
  const O = { hem: 1, sleeve: 0.45, top: 0, armTop: 0, neck: 'crew', armhole: 0, straps: null, collar: null, cuff: null, hemTrim: null, rib: 0, ...opt };
  return (g, o) => {
    const [c1, c2] = o.c, ar = o.ar; let reg = null;
    if (o.kind === 'torso') {
      const y0 = O.top * ar, y1 = O.hem * ar;
      if (o.cell === 'top') { if (O.straps) { O.straps.forEach(([a, b]) => fabric(g, a, 0, b - a, ar, c1, { rib: O.rib })); } else if (O.top < 0.05) fabric(g, 0, 0, 1, ar, c1, { rib: O.rib }); return; }
      if (o.cell === 'bottom') { if (O.hem > 0.99) fabric(g, 0, 0, 1, ar, c1, { rib: O.rib }); return; }
      const ay0 = isSide(o) || o.cell === 'inner' ? Math.max(y0, O.armhole * ar) : y0;
      reg = { x0: 0, x1: 1, y0: ay0, y1 };
      fabric(g, 0, ay0, 1, y1 - ay0, c1, { seed: o.cell.length * 7, rib: O.rib });
      if (O.straps && (o.cell === 'front' || o.cell === 'back')) { cut(g, () => { g.beginPath(); g.rect(0, 0, O.straps[0][0], O.armhole * ar || ar * 0.2); g.rect(O.straps[0][1], 0, O.straps[1][0] - O.straps[0][1], O.armhole * ar || ar * 0.2); g.rect(O.straps[1][1], 0, 1 - O.straps[1][1], O.armhole * ar || ar * 0.2); }); }
      if (O.hemTrim) { g.fillStyle = O.hemTrim === true ? c2 : O.hemTrim; g.fillRect(0, y1 - 0.07, 1, 0.07); }
      if (o.cell === 'front' || o.cell === 'back') {
        const back = o.cell === 'back', trim = O.collar ? (O.collar === true ? c2 : O.collar) : null;
        if (O.neck === 'crew') { cut(g, () => { g.beginPath(); g.ellipse(0.5, 0, 0.2, back ? 0.05 : 0.11, 0, 0, TAU); }); if (trim) { g.strokeStyle = trim; g.lineWidth = 0.035; g.beginPath(); g.ellipse(0.5, 0, 0.2, back ? 0.05 : 0.11, 0, 0, Math.PI); g.stroke(); } }
        else if (O.neck === 'v') { cut(g, () => path(g, back ? [[0.3, 0], [0.7, 0], [0.5, 0.07]] : [[0.27, 0], [0.73, 0], [0.5, 0.3]])); if (trim && !back) line(g, trim, 0.035, [0.27, 0], [0.5, 0.3], [0.73, 0]); }
        else if (O.neck === 'scoop') { cut(g, () => { g.beginPath(); g.ellipse(0.5, 0, 0.26, back ? 0.07 : 0.2, 0, 0, TAU); }); }
        else if (O.neck === 'square') { cut(g, () => g.rect(0.22, 0, 0.56, back ? 0.05 : 0.2)); }
      }
    } else if (o.kind === 'arm') {
      if (O.sleeve <= 0) return;
      const y0 = O.armTop * ar, y1 = O.sleeve * ar;
      if (o.cell === 'top') { if (O.armTop < 0.05) fabric(g, 0, 0, 1, ar, c1); return; }
      if (o.cell === 'bottom') { return; }
      reg = { x0: 0, x1: 1, y0, y1 };
      fabric(g, 0, y0, 1, y1 - y0, c1, { seed: 11 + o.cell.length, rib: O.rib });
      if (O.cuff) { g.fillStyle = O.cuff === true ? c2 : O.cuff; g.fillRect(0, y1 - 0.12, 1, 0.12); }
    } else return;
    if (pat && reg) clipTo(g, reg, () => pat(g, o, reg, O));
  };
}

/* patterns ---------------------------------------------------------------------------------- */
const pStarTee = (g, o, r) => { const c2 = o.c[1];
  if (o.kind === 'torso' && o.cell === 'front') { g.fillStyle = c2; starPath(g, 0.5, 0.5, 0.3, 0.13); g.fill(); g.strokeStyle = shade(c2, -0.4); g.lineWidth = 0.012; g.stroke(); }
  if (o.kind === 'arm' && (o.cell === 'outer' || o.cell === 'front')) { g.fillStyle = c2; starPath(g, 0.5, 0.3, 0.18, 0.08); g.fill(); }
  if (o.kind === 'torso' && o.cell === 'back') stars(g, { x0: 0.2, x1: 0.8, y0: 0.2, y1: 0.8 }, c2, 5, 0.06, 4); };
const pStripes = (g, o, r) => { const [, c2] = o.c, p = 0.1 / o.pw; g.fillStyle = c2; for (let y = p * 0.5; y < o.ar; y += p * 2) g.fillRect(0, y, 1, p); };
const pHoodie = (g, o, r, O) => { const [c1, c2] = o.c;
  if (o.kind === 'torso' && o.cell === 'front') { // kangaroo pocket + drawstrings
    g.fillStyle = shade(c1, -0.12); path(g, [[0.15, 0.62], [0.85, 0.62], [0.95, 0.98], [0.05, 0.98]]); g.fill(); line(g, shade(c1, -0.35), 0.014, [0.15, 0.62], [0.85, 0.62], [0.95, 0.98]); line(g, shade(c1, -0.35), 0.014, [0.15, 0.62], [0.05, 0.98]);
    line(g, c2, 0.02, [0.4, 0.05], [0.4, 0.3]); line(g, c2, 0.02, [0.6, 0.05], [0.6, 0.3]); g.fillStyle = c2; g.fillRect(0.385, 0.3, 0.03, 0.05); g.fillRect(0.585, 0.3, 0.03, 0.05);
    g.fillStyle = shade(c1, -0.2); g.fillRect(0, 0.93, 1, 0.07); }
  if (o.kind === 'arm') { g.fillStyle = shade(c1, -0.2); g.fillRect(0, r.y1 - 0.16, 1, 0.16); } };
const pFloral = (g, o, r) => { const [c1, c2, c3] = o.c, rr = rnd(9 + o.cell.length * 3); const n = o.cell === 'top' ? 3 : 14;
  for (let i = 0; i < n; i++) flower(g, rr() * 1, r.y0 + rr() * (r.y1 - r.y0), 0.05 + rr() * 0.03, rr() < 0.5 ? c2 : c3, '#fff3b0'); };
const pJersey = (g, o, r) => { const [c1, c2] = o.c;
  if (o.kind === 'torso' && isSide(o)) { g.fillStyle = c2; g.fillRect(0.3, 0, 0.4, o.ar); }
  if (o.kind === 'torso' && o.cell === 'front') { g.fillStyle = c2; g.font = 'bold 0.48px Arial'; g.textAlign = 'center'; g.fillText('07', 0.5, 0.62); }
  if (o.kind === 'torso' && o.cell === 'back') { g.fillStyle = c2; g.font = 'bold 0.8px Arial'; g.textAlign = 'center'; g.fillText('07', 0.5, 0.75); }
  if (o.kind === 'arm') { g.fillStyle = c2; g.fillRect(0, r.y1 - 0.14, 1, 0.07); } };
const pCorset = (g, o, r) => { const [c1, c2] = o.c;
  if (o.cell === 'front' || o.cell === 'back') { g.strokeStyle = shade(c1, -0.25); g.lineWidth = 0.012; for (let x = 0.12; x < 0.95; x += 0.13) { line(g, shade(c1, -0.22), 0.012, [x, 0.12], [x + (0.5 - x) * 0.06, r.y1 - 0.05]); }
    g.fillStyle = c2; for (let x = 0.0; x < 1; x += 0.05) { g.beginPath(); g.arc(x + 0.025, 0.03, 0.03, 0, Math.PI); g.fill(); } // lace scallops
    if (o.cell === 'front') { line(g, c2, 0.02, [0.5, 0.1], [0.5, r.y1]); for (let y = 0.2; y < r.y1 - 0.05; y += 0.14) { line(g, c2, 0.014, [0.46, y], [0.54, y + 0.05]); line(g, c2, 0.014, [0.54, y], [0.46, y + 0.05]); } } } };
const pBowCrop = (g, o, r) => { const [c1, c2] = o.c; if (o.kind === 'torso' && o.cell === 'front') { g.fillStyle = shade(c1, -0.08); g.fillRect(0, r.y1 - 0.07, 1, 0.07); }
  if (o.kind === 'arm') { g.fillStyle = c2; g.fillRect(0, r.y1 - 0.1, 1, 0.1); for (let x = 0.05; x < 1; x += 0.1) { g.beginPath(); g.arc(x, r.y1, 0.05, 0, Math.PI); g.fill(); } } };
const pButton = (g, o, r) => { const [c1, c2] = o.c;
  if (o.kind === 'torso' && o.cell === 'front') { g.fillStyle = shade(c1, -0.08); g.fillRect(0.46, 0.1, 0.08, o.ar - 0.1); g.fillStyle = c2; for (let y = 0.2; y < o.ar - 0.05; y += 0.2) { g.beginPath(); g.arc(0.5, y, 0.018, 0, TAU); g.fill(); }
    g.fillStyle = '#fff'; path(g, [[0.27, 0], [0.5, 0.17], [0.4, 0.22], [0.2, 0.06]]); g.fill(); path(g, [[0.73, 0], [0.5, 0.17], [0.6, 0.22], [0.8, 0.06]]); g.fill();
    line(g, shade(c1, -0.25), 0.01, [0.27, 0], [0.5, 0.17], [0.73, 0]); }
  if (o.kind === 'arm') { g.fillStyle = shade(c1, -0.1); g.fillRect(0, r.y1 - 0.16, 1, 0.16); } };
const pPlain = (g, o, r) => { if (o.kind === 'arm') { /* nothing */ } };
const pCami = (g, o, r) => { const c2 = o.c[1]; if (o.kind === 'torso' && o.cell === 'front') { g.fillStyle = c2; for (let x = 0.04; x < 1; x += 0.07) { g.beginPath(); g.arc(x, 0.2, 0.04, 0, Math.PI); g.fill(); } } };

/* ------------------------------------------------------------------ outer layers (jackets) */
function jacket(opt) {
  const O = { c1: 0, open: 0.22, lapel: false, pockets: 'flap', zip: false, rib: false, studs: false, sleeve: 0.84, buttons: 0, seams: null, hem: 1, ...opt };
  return (g, o) => {
    const [c1, c2, c3] = o.c, ar = o.ar;
    if (o.kind === 'leg') return;
    if (o.kind === 'torso') {
      if (o.cell === 'top') { fabric(g, 0, 0, 1, ar, c1); return; }
      if (o.cell === 'bottom') { if (O.hem >= 1) fabric(g, 0, 0, 1, ar, c1); return; }
      fabric(g, 0, 0, 1, ar * O.hem, c1, { seed: 21 });
      if (o.cell === 'front') {
        if (O.open) { cut(g, () => path(g, [[0.5 - O.open / 2, 0], [0.5 + O.open / 2, 0], [0.5 + O.open / 2, ar], [0.5 - O.open / 2, ar]])); // open front: lining edge lines
          line(g, c2, 0.025, [0.5 - O.open / 2, 0.02], [0.5 - O.open / 2, ar * O.hem]); line(g, c2, 0.025, [0.5 + O.open / 2, 0.02], [0.5 + O.open / 2, ar * O.hem]); }
        if (O.lapel) { g.fillStyle = shade(c1, 0.12); path(g, [[0.5 - O.open / 2, 0], [0.3, 0], [0.22, 0.12], [0.5 - O.open / 2 - 0.03, 0.44]]); g.fill(); path(g, [[0.5 + O.open / 2, 0], [0.7, 0], [0.78, 0.12], [0.5 + O.open / 2 + 0.03, 0.44]]); g.fill();
          line(g, shade(c1, -0.3), 0.012, [0.5 - O.open / 2 - 0.03, 0.44], [0.22, 0.12], [0.3, 0]); line(g, shade(c1, -0.3), 0.012, [0.5 + O.open / 2 + 0.03, 0.44], [0.78, 0.12], [0.7, 0]); }
        if (O.pockets === 'flap') { for (const x of [0.12, 0.64]) { g.fillStyle = shade(c1, -0.14); g.fillRect(x, ar * 0.7, 0.24, 0.08); line(g, shade(c1, -0.4), 0.01, [x, ar * 0.7 + 0.08], [x + 0.24, ar * 0.7 + 0.08]); } }
        if (O.pockets === 'chest') { for (const x of [0.1, 0.62]) { g.strokeStyle = shade(c1, -0.35); g.lineWidth = 0.012; g.strokeRect(x, 0.22, 0.26, 0.24); g.fillStyle = shade(c1, -0.08); g.fillRect(x, 0.22, 0.26, 0.07); } }
        if (O.buttons) { g.fillStyle = c3 || c2; for (const x of [0.5 - O.open / 2 - 0.04, 0.5 + O.open / 2 + 0.04]) for (let k = 0; k < O.buttons; k++) { g.beginPath(); g.arc(x, 0.5 + k * 0.17, 0.02, 0, TAU); g.fill(); } }
        if (O.zip) { line(g, '#c8c8cc', 0.018, [0.5, 0], [0.5, ar * O.hem]); }
        if (O.zipDiag) { line(g, '#c8c8cc', 0.022, [0.78, 0.38], [0.4, 0.8]); line(g, '#a0a0a8', 0.006, [0.78, 0.38], [0.4, 0.8]); }
        if (O.studs) { g.fillStyle = '#d9d9e2'; for (const [x, y] of [[0.14, 0.04], [0.86, 0.04], [0.1, 0.12], [0.9, 0.12], [0.2, 0.2], [0.8, 0.2]]) { g.beginPath(); g.arc(x, y, 0.012, 0, TAU); g.fill(); } }
        if (O.seams) stitch(g, O.seams, 0.008, [0.1, 0.5], [0.1, ar]) ;
      }
      if (O.rib) { g.fillStyle = c2; g.fillRect(0, ar * O.hem - 0.1, 1, 0.1); }
      if (o.cell === 'back' && O.seams) stitch(g, O.seams, 0.008, [0.1, 0.3], [0.9, 0.3]);
    } else if (o.kind === 'arm') {
      if (o.cell === 'top') { fabric(g, 0, 0, 1, ar, c1); return; }
      if (o.cell === 'bottom') return;
      fabric(g, 0, 0, 1, ar * O.sleeve, c1, { seed: 31 + o.cell.length });
      if (O.rib || O.cuff) { g.fillStyle = c2; g.fillRect(0, ar * O.sleeve - 0.12, 1, 0.12); }
      if (O.studs && o.cell === 'outer') { g.fillStyle = '#d9d9e2'; for (const y of [0.15, 0.3]) { g.beginPath(); g.arc(0.5, y, 0.03, 0, TAU); g.fill(); } }
      if (O.seams) stitch(g, O.seams, 0.012, [0.5, 0], [0.5, ar * O.sleeve]);
    }
  };
}

/* ------------------------------------------------------------------ lower garments */
function pants(opt) {
  const O = { len: 1, waist: 0.8, band: null, pockets: null, stitch: null, cuff: false, fade: false, stripe: null, rip: false, crease: false, hemFray: false, stars: false, cargo: false, ...opt };
  return (g, o) => {
    const [c1, c2, c3] = o.c, ar = o.ar;
    if (o.kind === 'torso') { // waistband + hips
      if (o.cell === 'top') return;
      const y0 = O.waist * ar; if (o.cell === 'bottom') { fabric(g, 0, 0, 1, ar, c1); return; }
      fabric(g, 0, y0, 1, ar - y0, c1, { seed: 41 + o.cell.length });
      if (O.band) { g.fillStyle = O.band === true ? c2 : O.band; g.fillRect(0, y0, 1, 0.07); }
      if (O.stitch) stitch(g, O.stitch, 0.006, [0, y0 + (O.band ? 0.09 : 0.03)], [1, y0 + (O.band ? 0.09 : 0.03)]);
      if (o.cell === 'front' && O.pockets === 'jean') { line(g, O.stitch || shade(c1, -0.3), 0.01, [0.1, y0 + 0.1], [0.25, y0 + 0.22], [0.3, ar]); line(g, O.stitch || shade(c1, -0.3), 0.01, [0.9, y0 + 0.1], [0.75, y0 + 0.22], [0.7, ar]); }
      if (o.cell === 'front' && O.crease) line(g, shade(c1, -0.3), 0.008, [0.5, y0 + 0.07], [0.5, ar]);
      if (o.cell === 'front' && O.stars) stars(g, { x0: 0, x1: 1, y0, y1: ar }, c2, 3, 0.045, 5);
      return;
    }
    if (o.kind === 'leg') {
      if (o.cell === 'top') { fabric(g, 0, 0, 1, ar, c1); return; }
      const y1 = O.len * ar;
      if (o.cell === 'bottom') { if (O.len >= 1) fabric(g, 0, 0, 1, ar, c1); return; }
      fabric(g, 0, 0, 1, y1, c1, { seed: 51 + o.cell.length, amt: O.fade ? 0.1 : 0.06 });
      if (O.fade) { const gr = g.createLinearGradient(0, 0, 0, y1); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(0,0,0,0.1)'); g.fillStyle = gr; g.fillRect(0, 0, 1, y1); }
      if (O.cuff) { g.fillStyle = shade(c1, 0.14); g.fillRect(0, y1 - 0.14, 1, 0.14); line(g, shade(c1, -0.3), 0.008, [0, y1 - 0.14], [1, y1 - 0.14]); }
      if (O.stitch && (o.cell === 'outer' || o.cell === 'inner')) { stitch(g, O.stitch, 0.008, [0.04, 0], [0.04, y1]); stitch(g, O.stitch, 0.008, [0.96, 0], [0.96, y1]); }
      if (O.stitch && o.cell === 'front') stitch(g, O.stitch, 0.008, [0.03, 0], [0.03, y1]);
      if (O.pockets === 'jean' && o.cell === 'back') { g.strokeStyle = O.stitch || shade(c1, -0.3); g.lineWidth = 0.01; path(g, [[0.15, 0.1], [0.85, 0.1], [0.85, 0.3], [0.5, 0.38], [0.15, 0.3]]); g.stroke(); }
      if (O.stripe && (o.cell === 'outer' || o.cell === 'inner')) { g.fillStyle = O.stripe; g.fillRect(0.4, 0, 0.2, y1); }
      if (O.crease && (o.cell === 'front' || o.cell === 'back')) line(g, shade(c1, -0.3), 0.01, [0.5, 0], [0.5, y1]);
      if (O.cargo && o.cell === 'outer') { g.fillStyle = shade(c1, -0.1); g.fillRect(0.12, 0.28 * ar, 0.76, 0.34 * ar); g.fillStyle = shade(c1, 0.08); g.fillRect(0.12, 0.28 * ar, 0.76, 0.07); g.strokeStyle = shade(c1, -0.4); g.lineWidth = 0.01; g.strokeRect(0.12, 0.28 * ar, 0.76, 0.34 * ar); g.fillStyle = c2; g.fillRect(0.46, 0.33 * ar, 0.08, 0.05); }
      if (O.stars && o.cell !== 'bottom') stars(g, { x0: 0, x1: 1, y0: 0, y1: y1 }, c2, o.cell === 'front' ? 5 : 3, 0.07, 8 + o.cell.length);
      if (O.rip && o.cell === 'front') { g.fillStyle = shade(c1, 0.35); g.fillRect(0.2, 0.45 * ar, 0.6, 0.03 * ar); cut(g, () => g.rect(0.22, 0.455 * ar, 0.56, 0.012 * ar)); g.fillStyle = shade(c1, 0.3); g.fillRect(0.3, 0.62 * ar, 0.4, 0.02 * ar); }
      if (O.hemFray) { g.save(); g.fillStyle = shade(c1, 0.4); for (let x = 0; x < 1; x += 0.04) g.fillRect(x, y1 - 0.03, 0.025, 0.03); g.restore(); }
      if (O.elastic) { g.fillStyle = O.elastic; g.fillRect(0, y1 - 0.1, 1, 0.1); }
    }
  };
}

/* ------------------------------------------------------------------ footwear + socks */
function shoe(opt) {
  const O = { h: 0.16, laces: true, star: false, sole: 0.04, toe: true, buckle: false, platform: 0, ...opt };
  return (g, o) => {
    if (o.kind !== 'leg') return;
    const [c1, c2, c3] = o.c, ar = o.ar, y0 = ar - O.h * ar * (ar > 1 ? 1 : 1);
    const yTop = ar * (1 - O.h);
    if (o.cell === 'top') return;
    if (o.cell === 'bottom') { fabric(g, 0, 0, 1, ar, c2, { amt: 0.12 }); return; }
    fabric(g, 0, yTop, 1, ar - yTop, c1, { seed: 61 + o.cell.length });
    g.fillStyle = c2; g.fillRect(0, ar - O.sole * ar * 1.2 - O.platform * ar, 1, O.sole * ar * 1.2 + O.platform * ar);
    g.fillStyle = shade(c2, -0.12); g.fillRect(0, ar - O.sole * ar * 0.4, 1, O.sole * ar * 0.4);
    if (o.cell === 'front') {
      if (O.laces) { for (let k = 0; k < 3; k++) { const y = yTop + 0.06 + k * 0.06 * (O.h * ar / 0.32 > 1 ? 1.4 : 1); line(g, '#fff', 0.015, [0.3, y], [0.7, y + 0.015]); } g.fillStyle = shade(c1, -0.2); g.fillRect(0.46, yTop + 0.02, 0.08, 0.2 * O.h * ar * 3); }
      if (O.toe) { g.fillStyle = shade(c2, 0.0); g.beginPath(); g.ellipse(0.5, ar - O.sole * ar * 1.2 - O.platform * ar, 0.38, 0.07, 0, Math.PI, TAU); g.fill(); }
      if (O.buckle) { g.fillStyle = '#c9ccd6'; g.fillRect(0.2, yTop + 0.12, 0.6, 0.03); g.fillRect(0.2, yTop + 0.26, 0.6, 0.03); }
    }
    if ((o.cell === 'outer' || o.cell === 'inner') && O.star) { g.fillStyle = c3 || '#fff'; starPath(g, 0.5, yTop + O.h * ar * 0.45, 0.17, 0.08); g.fill(); }
    if (O.laces && o.cell === 'back') { g.fillStyle = shade(c1, -0.2); g.fillRect(0.1, yTop, 0.8, 0.05); }
  };
}
function sock(opt) {
  const O = { from: 0.6, stripes: false, frill: false, thigh: false, warmer: false, ...opt };
  return (g, o) => {
    if (o.kind !== 'leg') return;
    const [c1, c2] = o.c, ar = o.ar, y0 = O.from * ar;
    if (o.cell === 'top') { if (O.from < 0.02) fabric(g, 0, 0, 1, ar, c1); return; }
    if (o.cell === 'bottom') { fabric(g, 0, 0, 1, ar, c1); return; }
    fabric(g, 0, y0, 1, ar - y0, c1, { rib: 0.05, amt: 0.04 });
    if (O.stripes) { g.fillStyle = c2; const p = 0.07; for (let y = y0 + p; y < ar; y += p * 2) g.fillRect(0, y, 1, p); }
    g.fillStyle = c2; g.fillRect(0, y0, 1, 0.08);
    if (O.frill) { for (let x = 0.03; x < 1; x += 0.08) { g.beginPath(); g.arc(x, y0 + 0.08, 0.04, 0, Math.PI); g.fill(); } }
    if (O.warmer) { g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 0.01; for (let y = y0 + 0.12; y < ar; y += 0.06) { g.beginPath(); g.moveTo(0, y); g.lineTo(1, y); g.stroke(); } }
  };
}

/* ------------------------------------------------------------------ public */
export const PAINTERS = {
  tee: shirt({ collar: true }, pPlain),
  star_tee: shirt({ collar: false }, pStarTee),
  hoodie: shirt({ sleeve: 0.84, neck: 'crew', rib: 0 }, pHoodie),
  stripe_sweater: shirt({ sleeve: 0.84, collar: true, cuff: true, hemTrim: true, rib: 0 }, pStripes),
  button_shirt: shirt({ sleeve: 0.84, neck: 'v', cuff: false }, pButton),
  jersey: shirt({ sleeve: 0.38, neck: 'v', collar: true }, pJersey),
  bow_crop: shirt({ hem: 0.74, sleeve: 0.3, neck: 'square', hemTrim: false }, pBowCrop),
  floral_corset: shirt({ hem: 0.86, sleeve: 0, top: 0.0, neck: 'square', armhole: 0.22 }, pCorset),
  off_shoulder: shirt({ hem: 0.72, sleeve: 0.82, top: 0.12, armTop: 0.06, neck: 'square', collar: false }, pPlain),
  crop_tank: shirt({ hem: 0.7, sleeve: 0, neck: 'scoop', armhole: 0.2, straps: [[0.15, 0.3], [0.7, 0.85]], hemTrim: false }, pPlain),
  crop_hoodie: shirt({ hem: 0.74, sleeve: 0.84, neck: 'crew' }, pHoodie),
  cami: shirt({ hem: 0.9, sleeve: 0, neck: 'scoop', armhole: 0.18, straps: [[0.17, 0.27], [0.73, 0.83]] }, pCami),
  floral_top: shirt({ hem: 0.86, sleeve: 0.3, neck: 'square' }, pFloral),
  blazer: jacket({ open: 0.2, lapel: true, pockets: 'flap', buttons: 2, cuff: true }),
  cardigan: jacket({ open: 0.14, pockets: null, buttons: 5, hem: 0.95, rib: true }),
  denim_jacket: jacket({ open: 0.14, pockets: 'chest', seams: '#e8c17a', buttons: 0, hem: 0.93, rib: false }),
  bomber: jacket({ open: 0.0, zip: true, rib: true, pockets: null, hem: 0.95 }),
  leather_jacket: jacket({ open: 0.2, lapel: true, zipDiag: true, studs: true, pockets: null, hem: 0.93 }),
  jeans: pants({ waist: 0.78, band: false, stitch: '#e6b84c', pockets: 'jean', fade: true, cuff: true }),
  baggy_black: pants({ waist: 0.76, stitch: '#555a66', pockets: 'jean', cuff: false, rip: true }),
  cargo: pants({ waist: 0.78, stitch: '#9c8d62', cargo: true, band: true }),
  slacks: pants({ waist: 0.78, band: true, crease: true }),
  denim_shorts: pants({ len: 0.5, waist: 0.78, stitch: '#e6b84c', pockets: 'jean', fade: true, hemFray: true }),
  athletic_shorts: pants({ len: 0.52, waist: 0.78, band: true, stripe: '#fff', elastic: false }),
  leggings: pants({ waist: 0.8, band: true }),
  star_jeans: pants({ waist: 0.78, stars: true, pockets: 'jean', stitch: '#aab0c0' }),
  joggers: pants({ waist: 0.78, band: true, cuff: true, stitch: false }),
  mini_skirt: pants({ len: 0, waist: 0.8, band: true }),
  pleated_skirt: pants({ len: 0, waist: 0.8, band: true }),
  sneakers: shoe({ h: 0.14, star: false }),
  high_tops: shoe({ h: 0.26, star: true }),
  boots: shoe({ h: 0.42, laces: false, buckle: true, sole: 0.05 }),
  platforms: shoe({ h: 0.2, laces: false, platform: 0.04, sole: 0.05 }),
  ankle_socks: sock({ from: 0.76 }),
  knee_socks: sock({ from: 0.45, stripes: true }),
  thigh_highs: sock({ from: 0.12, frill: true }),
  leg_warmers: sock({ from: 0.4, warmer: true }),
};
