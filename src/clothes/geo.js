// Tiny procedural-mesh toolkit (no Babylon): generators build unit shapes, a Batch transforms + colours + merges them.
// Everything is authored in a NORMALISED part frame (x right, y up, z front; 1 unit = the part's width) and mapped onto
// the real body part later, so the same item fits any proportions. Also contains a software rasteriser for thumbnails.
const TAU = Math.PI * 2;
const hexRgb = h => { h = String(h || '#fff').replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16) || 0; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
export const shade = (hex, k) => { const c = hexRgb(hex).map(v => Math.max(0, Math.min(1, k >= 0 ? v + (1 - v) * k : v * (1 + k)))); return '#' + c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join(''); };

/* ---------------- generators: {p, n, i, uv?} ---------------- */
export function sphere(seg = 12, rings = 8, phiMax = Math.PI) {
  const p = [], n = [], i = [];
  for (let r = 0; r <= rings; r++) { const ph = (r / rings) * phiMax; for (let s = 0; s <= seg; s++) { const th = (s / seg) * TAU, x = Math.sin(ph) * Math.cos(th), y = Math.cos(ph), z = Math.sin(ph) * Math.sin(th); p.push(x, y, z); n.push(x, y, z); } }
  for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) { const a = r * (seg + 1) + s, b = a + seg + 1; i.push(a, b, a + 1, a + 1, b, b + 1); }
  return { p, n, i };
}
export function cyl(rt = 1, rb = 1, seg = 12, cap = true) { // height 2 (y -1..1)
  const p = [], n = [], i = [], sl = (rb - rt) / 2;
  for (let r = 0; r < 2; r++) for (let s = 0; s <= seg; s++) { const th = (s / seg) * TAU, c = Math.cos(th), sn = Math.sin(th), rad = r ? rb : rt, l = Math.hypot(1, sl); p.push(c * rad, r ? -1 : 1, sn * rad); n.push(c / l, sl / l, sn / l); }
  for (let s = 0; s < seg; s++) { const a = s, b = s + seg + 1; i.push(a, b, a + 1, a + 1, b, b + 1); }
  if (cap) for (const [y, rad, ny] of [[1, rt, 1], [-1, rb, -1]]) { if (rad <= 0) continue; const c0 = p.length / 3; p.push(0, y, 0); n.push(0, ny, 0); for (let s = 0; s <= seg; s++) { const th = (s / seg) * TAU; p.push(Math.cos(th) * rad, y, Math.sin(th) * rad); n.push(0, ny, 0); } for (let s = 0; s < seg; s++) i.push(c0, c0 + 1 + s, c0 + 2 + s); }
  return { p, n, i };
}
export const cone = (seg = 8) => cyl(0, 1, seg);
export function box(cells) { // half extents 1; cells = {front,back,right,left,top,bottom: [u0,v0,u1,v1]} optional uv rects
  const F = { front: [[0, 0, 1], [1, 0, 0], [0, 1, 0]], back: [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], right: [[1, 0, 0], [0, 0, -1], [0, 1, 0]], left: [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], top: [[0, 1, 0], [1, 0, 0], [0, 0, -1]], bottom: [[0, -1, 0], [1, 0, 0], [0, 0, 1]] };
  const p = [], n = [], i = [], uv = [];
  for (const [name, [nm, u, v]] of Object.entries(F)) { const c0 = p.length / 3, r = cells?.[name] || [0, 0, 1, 1];
    [[-1, -1, r[0], r[1]], [1, -1, r[2], r[1]], [1, 1, r[2], r[3]], [-1, 1, r[0], r[3]]].forEach(([a, b, tu, tv]) => { p.push(nm[0] + u[0] * a + v[0] * b, nm[1] + u[1] * a + v[1] * b, nm[2] + u[2] * a + v[2] * b); n.push(...nm); uv.push(tu, tv); });
    i.push(c0, c0 + 1, c0 + 2, c0, c0 + 2, c0 + 3); }
  return { p, n, i, uv };
}
export function arc(R = 1, r = 0.1, a0 = 0, a1 = TAU, seg = 24, tube = 8) { // torus segment in the XY plane
  const p = [], n = [], i = [];
  for (let s = 0; s <= seg; s++) { const a = a0 + (a1 - a0) * (s / seg), ca = Math.cos(a), sa = Math.sin(a); for (let t = 0; t <= tube; t++) { const b = (t / tube) * TAU, cb = Math.cos(b), sb = Math.sin(b); p.push((R + r * cb) * ca, (R + r * cb) * sa, r * sb); n.push(cb * ca, cb * sa, sb); } }
  for (let s = 0; s < seg; s++) for (let t = 0; t < tube; t++) { const a = s * (tube + 1) + t, b = a + tube + 1; i.push(a, b, a + 1, a + 1, b, b + 1); }
  return { p, n, i };
}
export function prism(outline, th = 0.5) { // star-shaped outline in XY, extruded along z
  const p = [], n = [], i = [], N = outline.length;
  for (const z of [th, -th]) { const c0 = p.length / 3; p.push(0, 0, z); n.push(0, 0, Math.sign(z)); outline.forEach(([x, y]) => { p.push(x, y, z); n.push(0, 0, Math.sign(z)); }); for (let k = 0; k < N; k++) { const a = c0 + 1 + k, b = c0 + 1 + ((k + 1) % N); if (z > 0) i.push(c0, a, b); else i.push(c0, b, a); } }
  for (let k = 0; k < N; k++) { const [x0, y0] = outline[k], [x1, y1] = outline[(k + 1) % N], dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = dy / l, ny = -dx / l, c0 = p.length / 3;
    p.push(x0, y0, th, x1, y1, th, x1, y1, -th, x0, y0, -th); for (let q = 0; q < 4; q++) n.push(nx, ny, 0); i.push(c0, c0 + 1, c0 + 2, c0, c0 + 2, c0 + 3); }
  return { p, n, i };
}
export const starOutline = (R = 1, r = 0.45, n = 5) => Array.from({ length: n * 2 }, (_, k) => { const a = -Math.PI / 2 + (k * Math.PI) / n, rad = k % 2 ? r : R; return [Math.cos(a) * rad, Math.sin(a) * rad]; });
export const heartOutline = (s = 1, N = 28) => Array.from({ length: N }, (_, k) => { const t = (k / N) * TAU, x = 16 * Math.sin(t) ** 3, y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t); return [(x / 17) * s, (y / 17) * s + s * 0.05]; });
/** Tapered tube along a polyline; radii = number | (t)=>r. */
export function tube(pts, radii = 0.05, seg = 6) {
  const p = [], n = [], i = [], L = pts.length, rad = typeof radii === 'function' ? radii : () => radii;
  for (let k = 0; k < L; k++) {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(L - 1, k + 1)]; let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const tl = Math.hypot(...t) || 1; t = t.map(v => v / tl);
    let up = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let u = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]]; const ul = Math.hypot(...u) || 1; u = u.map(v => v / ul);
    const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]], r = rad(k / (L - 1));
    for (let s = 0; s <= seg; s++) { const th = (s / seg) * TAU, c = Math.cos(th), sn = Math.sin(th), nx = u[0] * c + w[0] * sn, ny = u[1] * c + w[1] * sn, nz = u[2] * c + w[2] * sn; p.push(pts[k][0] + nx * r, pts[k][1] + ny * r, pts[k][2] + nz * r); n.push(nx, ny, nz); }
  }
  for (let k = 0; k < L - 1; k++) for (let s = 0; s < seg; s++) { const a = k * (seg + 1) + s, b = a + seg + 1; i.push(a, b, a + 1, a + 1, b, b + 1); }
  // end caps
  for (const [k, sgn] of [[0, -1], [L - 1, 1]]) { const c0 = p.length / 3, base = k * (seg + 1); p.push(...pts[k]); n.push(0, 0, 0); for (let s = 0; s <= seg; s++) { p.push(p[(base + s) * 3], p[(base + s) * 3 + 1], p[(base + s) * 3 + 2]); n.push(n[(base + s) * 3], n[(base + s) * 3 + 1], n[(base + s) * 3 + 2]); } for (let s = 0; s < seg; s++) i.push(c0, c0 + 1 + s, c0 + 2 + s); }
  return { p, n, i };
}

/* ---------------- Batch: transform, colour and merge ---------------- */
function rotate(v, [rx, ry, rz]) { // z, then x, then y
  let [x, y, z] = v, c = Math.cos(rz), s = Math.sin(rz); [x, y] = [x * c - y * s, x * s + y * c];
  c = Math.cos(rx); s = Math.sin(rx); [y, z] = [y * c - z * s, y * s + z * c];
  c = Math.cos(ry); s = Math.sin(ry); [x, z] = [x * c + z * s, -x * s + z * c]; return [x, y, z];
}
export class Batch {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; this.uv = []; }
  /** g: generator output; scl is per-axis radius/half-size. */
  add(g, { pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1], color = '#ffffff', k = 0, ck = 0 } = {}) {
    if (typeof scl === 'number') scl = [scl, scl, scl];
    const base = this.p.length / 3, rgb = hexRgb(shade(color, k)), N = g.p.length / 3;
    for (let q = 0; q < N; q++) {
      const v = rotate([g.p[q * 3] * scl[0], g.p[q * 3 + 1] * scl[1], g.p[q * 3 + 2] * scl[2]], rot);
      this.p.push(v[0] + pos[0], v[1] + pos[1], v[2] + pos[2]);
      let nn = rotate([g.n[q * 3] / scl[0], g.n[q * 3 + 1] / scl[1], g.n[q * 3 + 2] / scl[2]], rot); const l = Math.hypot(...nn) || 1; this.n.push(nn[0] / l, nn[1] / l, nn[2] / l);
      const sh = ck ? 1 + ck * (Math.sin(q * 12.9898) * 0.5) : 1; this.c.push(rgb[0] * sh, rgb[1] * sh, rgb[2] * sh, 1);
      this.uv.push(g.uv ? g.uv[q * 2] : 0, g.uv ? g.uv[q * 2 + 1] : 0);
    }
    for (const ix of g.i) this.i.push(base + ix);
    return this;
  }
  get empty() { return !this.p.length; }
}

/* ---------------- software rasteriser for thumbnails (front view) ---------------- */
export function rasterize(ctx, batches, { size = 96, cx = 0, cy = 0, span = 1.6, light = [-0.4, 0.6, 0.7], bg = null, view = 'front', cull = true, facing = 'front' } = {}) {
  if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, size, size); }
  const tris = [], L = (() => { const l = Math.hypot(...light); return light.map(v => v / l); })();
  for (const b of batches) { const P = b.p, N = b.n, C = b.c;
    for (let k = 0; k < b.i.length; k += 3) { const ia = b.i[k], ib = b.i[k + 1], ic = b.i[k + 2]; const v = [ia, ib, ic].map(q => view === 'back' ? [-P[q * 3], P[q * 3 + 1], -P[q * 3 + 2]] : [P[q * 3], P[q * 3 + 1], P[q * 3 + 2]]);
      const nz = (N[ia * 3 + 2] + N[ib * 3 + 2] + N[ic * 3 + 2]) / 3 * (view === 'back' ? -1 : 1); const nx = (N[ia * 3] + N[ib * 3] + N[ic * 3]) / 3, ny = (N[ia * 3 + 1] + N[ib * 3 + 1] + N[ic * 3 + 1]) / 3;
      const isBack = nz < -0.04; if (cull && facing === 'front' && isBack) continue; if (facing === 'back' && !isBack) continue;
      const sg = facing === 'back' ? -1 : 1, lam = (facing === 'back' ? 0.7 : 1) * Math.max(0.28, Math.min(1.15, 0.5 + 0.55 * sg * ((view === 'back' ? -nx : nx) * L[0] + ny * L[1] + nz * L[2])));
      tris.push({ v, z: (v[0][2] + v[1][2] + v[2][2]) / 3, col: [C[ia * 4] * lam, C[ia * 4 + 1] * lam, C[ia * 4 + 2] * lam] }); } }
  tris.sort((a, b) => a.z - b.z); const S = size / span;
  for (const t of tris) { ctx.beginPath(); t.v.forEach(([x, y], q) => ctx[q ? 'lineTo' : 'moveTo'](size / 2 + (x - cx) * S, size / 2 - (y - cy) * S)); ctx.closePath();
    const c = `rgb(${Math.min(255, t.col[0] * 255) | 0},${Math.min(255, t.col[1] * 255) | 0},${Math.min(255, t.col[2] * 255) | 0})`; ctx.fillStyle = c; ctx.strokeStyle = c; ctx.lineWidth = 0.6; ctx.fill(); ctx.stroke(); }
}

/* ---------------- extras ---------------- */
/** Keep only triangles whose centroid satisfies pred([x,y,z]) (generator -> generator). */
export function clip(g, pred) {
  const p = g.p, i = [];
  for (let k = 0; k < g.i.length; k += 3) { const [a, b, c] = [g.i[k], g.i[k + 1], g.i[k + 2]];
    const m = [0, 1, 2].map(q => (p[a * 3 + q] + p[b * 3 + q] + p[c * 3 + q]) / 3); if (pred(m)) i.push(a, b, c); }
  return { ...g, i };
}
/** Boxy/round band (open tube, height 2, radii at top/bottom 1-ish): superellipse exponent n (2 = ellipse, 6+ = boxy). Optional wobble(t,y)=>radius scale for pleats/frills. */
export function band(rt = 1, rb = 1, seg = 40, n = 6, wob = null, rows = 2) {
  const p = [], nn = [], i = [], e = 2 / n, sl = (rb - rt) / 2;
  for (let r = 0; r < rows; r++) { const y = 1 - 2 * (r / (rows - 1)), rad = rt + (rb - rt) * (r / (rows - 1));
    for (let s = 0; s <= seg; s++) { const t = s / seg, th = t * TAU, c = Math.cos(th), sn = Math.sin(th);
      const x = Math.sign(c) * Math.abs(c) ** e, z = Math.sign(sn) * Math.abs(sn) ** e, w = wob ? wob(t, r / (rows - 1)) : 1;
      p.push(x * rad * w, y, z * rad * w);
      const gx = Math.sign(c) * Math.abs(c) ** (2 - e), gz = Math.sign(sn) * Math.abs(sn) ** (2 - e), l = Math.hypot(gx, gz, sl) || 1; nn.push(gx / l, sl / l, gz / l); } }
  for (let r = 0; r < rows - 1; r++) for (let s = 0; s < seg; s++) { const a = r * (seg + 1) + s, b = a + seg + 1; i.push(a, b, a + 1, a + 1, b, b + 1); }
  return { p, n: nn, i };
}
export const bowShape = () => { // simple bow: two wings + knot as one prism outline (XY)
  const o = []; const wing = (sx) => [[0, 0.0], [sx * 0.95, 0.55], [sx * 1.0, -0.55]]; const L = wing(-1), R = wing(1);
  return [...L, [0, 0], ...R, [0, 0]].slice(0, 7);
};
