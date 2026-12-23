// Wardrobe catalogue: every item the avatar can wear.
//  - garments (upper, outer, lower, shoes, socks) = painted shells (see paint.js) + optional geometry extras (hoods, bows, skirts, soles)
//  - accessories (hair, hat, headphones, hairacc, face, neck, back, waist) = pure geometry in the part's normalised frame
// Normalised frame: x right, y up, z front, origin = centre of the body part's bounding box, 1 unit = that part's WIDTH.
import { Batch, sphere, cyl, cone, box, arc, prism, starOutline, heartOutline, tube, clip, band } from './geo.js';
import { PAINTERS } from './paint.js';

const TAU = Math.PI * 2, PI = Math.PI;
const S = sphere(14, 10), S8 = sphere(8, 6), CY = cyl(1, 1, 16), CN = cone(10), CN3 = cone(3), BX = box(), STAR = prism(starOutline(1, 0.45), 0.2), HEART = prism(heartOutline(1), 0.2);
const BOW = prism([[0, 0.1], [0.45, 0.4], [0.58, 0], [0.45, -0.4], [0, -0.1], [-0.45, -0.4], [-0.58, 0], [-0.45, 0.4]], 0.12);
const B = () => new Batch();
const ring = (b, col, c, rx, rz, y, h, n = 6, k = 0) => b.add(band(1, 1, 40, n), { pos: [c[0], y, c[1]], scl: [rx, h, rz], color: col, k });
const bow = (b, pos, s, col, knot, rot = [0, 0, 0]) => { b.add(BOW, { pos, scl: [s, s, s], color: col, rot }); b.add(S8, { pos, scl: [s * 0.14, s * 0.14, s * 0.16], color: knot || col, k: -0.15, rot }); };
const spike = (b, col, [x, y, z], len, w, tilt = 0.35, k = 0) => { const l = Math.hypot(x, z) || 1; b.add(CN, { pos: [x, y + len * 0.7, z], scl: [w, len, w], rot: [(z / l) * tilt, 0, -(x / l) * tilt], color: col, k }); };

/* ------------------------------------------------------------------ HAIR (head frame) */
/** Superellipse dome (exponent 4 from top to bottom, round seen from above), from the crown down to height cos(rim). */
function dome(seg, rings, rim) {
  const p = [], n = [], i = [], low = Math.cos(rim), phMax = Math.acos(Math.sign(low) * low * low);
  for (let r = 0; r <= rings; r++) {
    const ph = (r / rings) * phMax, rho = Math.sqrt(Math.max(0, Math.sin(ph))), y = Math.sign(Math.cos(ph)) * Math.sqrt(Math.abs(Math.cos(ph)));
    for (let s = 0; s <= seg; s++) { const th = (s / seg) * TAU, c = Math.cos(th), sn = Math.sin(th); p.push(rho * c, y, rho * sn); const nn = [rho ** 3 * c, y ** 3, rho ** 3 * sn], l = Math.hypot(...nn) || 1; n.push(nn[0] / l, nn[1] / l, nn[2] / l); }
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) { const a = r * (seg + 1) + s, b = a + seg + 1; i.push(a, b, a + 1, a + 1, b, b + 1); }
  return { p, n, i };
}
function cap(b, col, o, { r = 0.6, y = 0.02, rim = 0.6 * PI, front = 0.42, k = 0, d = 1 } = {}) {
  const top = o.dims.head.h / 2;
  const g = clip(dome(28, 16, rim), ([x, yy, z]) => !(z > 0.22 && yy < front));
  b.add(g, { pos: [0, y, 0], scl: [r, Math.max(r * 0.95, top + 0.07 - y), r * d], color: col, k, ck: 0.12 });
}
function bangs(b, col, o, { y = 0.3, z = 0.5, n = 5, w = 0.2, len = 0.2, k = 0.05, side = 0 }) {
  for (let i = 0; i < n; i++) { const t = n === 1 ? 0 : i / (n - 1) - 0.5, x = t * 0.9; b.add(S8, { pos: [x + side * 0.05, y - Math.abs(t) * 0.06, z - Math.abs(t) * 0.08], scl: [w * 0.55, len, 0.07], rot: [0.25, 0, -t * 0.55 + side * 0.2], color: col, k: k + (i % 2) * 0.06, ck: 0.1 }); }
}
function sideBlocks(b, col, o, { y = -0.05, h = 0.3, len = 0.42, k = 0 } = {}) { for (const s of [-1, 1]) b.add(S8, { pos: [s * 0.5, y, 0], scl: [0.08, h, len], color: col, k, ck: 0.1 }); }
const wavyLock = (b, col, x, z, y0, y1, amp, r, ph = 0, k = 0) => { const pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14, y = y0 + (y1 - y0) * t; pts.push([x + Math.sin(t * 7 + ph) * amp * 0.5, y, z + Math.sin(t * 7 + ph + 1) * amp]); } b.add(tube(pts, t => r * (1 - 0.45 * t), 6), { color: col, k }); };

const HAIR = [
  ['hair_spiky', 'Spiky Hair', 'm', [['Hair', '#2b2118'], ['Tips', '#6b4a2f']], (o, [c1, c2]) => { const b = B(); cap(b, c1, o, { r: 0.58, front: 0.5 }); sideBlocks(b, c1, o, { h: 0.22, len: 0.35 });
    [[0, 0.5, 0.1], [0.26, 0.48, 0.12], [-0.26, 0.48, 0.12], [0.34, 0.4, -0.1], [-0.34, 0.4, -0.1], [0.14, 0.52, -0.22], [-0.14, 0.52, -0.22], [0, 0.46, -0.36], [0.4, 0.28, 0.14], [-0.4, 0.28, 0.14]].forEach(([x, y, z], i) => spike(b, i % 3 ? c1 : c2, [x, y, z], 0.3 + (i % 2) * 0.08, 0.15, 0.55, 0.04)); return { head: b }; }],
  ['hair_emo', 'Emo Swoop', 'm', [['Hair', '#17151a'], ['Streak', '#7a3cff']], (o, [c1, c2]) => { const b = B(); cap(b, c1, o, { r: 0.6, front: 0.62 }); sideBlocks(b, c1, o, { h: 0.26, len: 0.42 });
    b.add(S, { pos: [-0.06, 0.34, 0.47], scl: [0.56, 0.13, 0.11], rot: [0.2, 0, 0.42], color: c1, k: 0.04, ck: 0.1 });
    b.add(S, { pos: [-0.3, 0.14, 0.5], scl: [0.13, 0.4, 0.07], rot: [0.12, 0, -0.18], color: c1, k: 0.02, ck: 0.1 });
    b.add(S, { pos: [-0.38, 0.08, 0.5], scl: [0.05, 0.3, 0.05], rot: [0.12, 0, -0.1], color: c2, k: 0.0 });
    b.add(S, { pos: [0.34, 0.4, 0.46], scl: [0.22, 0.1, 0.08], rot: [0.2, 0, -0.4], color: c1, k: 0.05 });
    [[0.2, 0.52, -0.3], [-0.2, 0.5, -0.3], [0, 0.5, -0.42], [0.34, 0.4, -0.3], [-0.34, 0.4, -0.3]].forEach((p, i) => spike(b, c1, p, 0.26, 0.12, 0.75, 0.03));
    b.add(S, { pos: [0, -0.18, -0.5], scl: [0.46, 0.32, 0.1], color: c1 }); return { head: b }; }],
  ['hair_buzz', 'Buzz Cut', 'm', [['Hair', '#3a2b1d']], (o, [c1]) => { const b = B(); cap(b, c1, o, { r: 0.545, y: 0.0, front: 0.62, rim: 0.56 * PI }); return { head: b }; }],
  ['hair_mohawk', 'Mohawk', 'u', [['Hair', '#e03a8c'], ['Sides', '#1a1a1f']], (o, [c1, c2]) => { const b = B(); cap(b, c2, o, { r: 0.545, front: 0.62, rim: 0.55 * PI });
    for (let i = 0; i < 9; i++) { const z = 0.4 - i * 0.1; b.add(CN, { pos: [0, 0.52 + 0.14 - Math.abs(z) * 0.1, z], scl: [0.075, 0.28 - Math.abs(z) * 0.1, 0.1], rot: [0, 0, 0], color: c1, k: (i % 2) * 0.08 }); b.add(S8, { pos: [0, 0.52, z], scl: [0.1, 0.1, 0.1], color: c1 }); } return { head: b }; }],
  ['hair_afro', 'Afro', 'u', [['Hair', '#241a14']], (o, [c1]) => { const b = B(); const g = clip(sphere(22, 16), ([x, y, z]) => !(z > 0.45 && y < 0.62)); b.add(g, { pos: [0, 0.16, -0.06], scl: [0.8, 0.74, 0.78], color: c1, ck: 0.18 }); return { head: b }; }],
  ['hair_long', 'Long Straight + Bangs', 'f', [['Hair', '#1b1418'], ['Tips', '#d94f9a']], (o, [c1, c2]) => { const b = B(); cap(b, c1, o, { r: 0.6, front: 0.52 }); bangs(b, c1, o, { y: 0.3, z: 0.5, n: 6, w: 0.24, len: 0.2 });
    b.add(S, { pos: [0, -0.42, -0.14], scl: [0.6, 0.92, 0.38], color: c1, ck: 0.1 }); b.add(S, { pos: [0, -0.98, -0.14], scl: [0.52, 0.12, 0.3], color: c2 });
    for (const s of [-1, 1]) { b.add(S, { pos: [s * 0.5, -0.32, 0.04], scl: [0.1, 0.7, 0.4], color: c1, ck: 0.1 }); b.add(S, { pos: [s * 0.45, -0.34, 0.45], scl: [0.07, 0.6, 0.07], rot: [0, 0, s * 0.03], color: c1, k: 0.05 }); b.add(S, { pos: [s * 0.45, -0.95, 0.45], scl: [0.06, 0.08, 0.06], color: c2 }); }
    return { head: b }; }],
  ['hair_wavy', 'Long Wavy', 'f', [['Hair', '#7b4a2a'], ['Highlights', '#c98a54']], (o, [c1, c2]) => { const b = B(); cap(b, c1, o, { r: 0.6, front: 0.5 }); bangs(b, c1, o, { y: 0.31, z: 0.5, n: 5, w: 0.26, len: 0.19, side: 1 });
    b.add(S, { pos: [0, -0.3, -0.14], scl: [0.6, 0.7, 0.38], color: c1, ck: 0.1 });
    for (let i = 0; i < 7; i++) wavyLock(b, i % 2 ? c1 : c2, -0.45 + i * 0.15, -0.36, -0.2, -1.0 - (i % 3) * 0.06, 0.07, 0.1, i, i % 2 ? 0 : 0.05);
    for (const s of [-1, 1]) { wavyLock(b, c1, s * 0.52, 0.12, 0.05, -0.95, 0.07, 0.1, s * 2); wavyLock(b, c2, s * 0.47, 0.4, 0.2, -0.8, 0.06, 0.06, s * 3, 0.05); }
    return { head: b }; }],
  ['hair_bob', 'Bob Cut', 'f', [['Hair', '#e8c27a'], ['Ends', '#d89a4a']], (o, [c1, c2]) => { const b = B(); cap(b, c1, o, { r: 0.6, front: 0.5 }); bangs(b, c1, o, { y: 0.3, z: 0.5, n: 7, w: 0.2, len: 0.17 });
    b.add(S, { pos: [0, -0.16, -0.14], scl: [0.62, 0.5, 0.4], color: c1, ck: 0.1 }); for (const s of [-1, 1]) { b.add(S, { pos: [s * 0.52, -0.1, 0.04], scl: [0.11, 0.42, 0.44], color: c1, ck: 0.1 }); b.add(S, { pos: [s * 0.52, -0.46, 0.04], scl: [0.1, 0.08, 0.4], color: c2 }); }
    b.add(S, { pos: [0, -0.58, -0.14], scl: [0.55, 0.08, 0.36], color: c2 }); return { head: b }; }],
  ['hair_pigtails', 'Pigtails', 'f', [['Hair', '#f3d34a'], ['Ties', '#ff5fa2']], (o, [c1, c2]) => { const b = B(); cap(b, c1, o, { r: 0.6, front: 0.5 }); bangs(b, c1, o, { y: 0.3, z: 0.5, n: 6, w: 0.24, len: 0.2 }); sideBlocks(b, c1, o, { h: 0.3, len: 0.4 });
    for (const s of [-1, 1]) { b.add(tube([[s * 0.52, 0.18, -0.02], [s * 0.74, 0.0, 0.0], [s * 0.82, -0.35, 0.02], [s * 0.74, -0.72, 0.06], [s * 0.66, -0.98, 0.08]], t => 0.13 * (1 - 0.55 * t) + 0.02, 8), { color: c1, ck: 0.1 }); b.add(S, { pos: [s * 0.55, 0.15, 0], scl: [0.11, 0.11, 0.11], color: c2 }); bow(b, [s * 0.62, 0.2, 0.1], 0.2, c2, c2, [0, s * 0.4, s * 0.3]); }
    return { head: b }; }],
  ['hair_bun', 'Top Bun', 'f', [['Hair', '#3a2418'], ['Scrunchie', '#ff9fc7']], (o, [c1, c2]) => { const b = B(); cap(b, c1, o, { r: 0.6, front: 0.52 }); bangs(b, c1, o, { y: 0.3, z: 0.5, n: 6, w: 0.22, len: 0.18 }); sideBlocks(b, c1, o, { h: 0.26, len: 0.4 });
    b.add(S, { pos: [0, 0.74, -0.05], scl: [0.26, 0.24, 0.26], color: c1, ck: 0.15 }); b.add(arc(0.2, 0.05, 0, TAU, 20, 8), { pos: [0, 0.56, -0.05], rot: [PI / 2, 0, 0], scl: [1, 1, 1], color: c2 }); return { head: b }; }],
  ['hair_twinbuns', 'Twin Buns', 'f', [['Hair', '#e6e6ee'], ['Ribbons', '#6a7bff']], (o, [c1, c2]) => { const b = B(); cap(b, c1, o, { r: 0.6, front: 0.52 }); bangs(b, c1, o, { y: 0.3, z: 0.5, n: 6, w: 0.22, len: 0.19 }); sideBlocks(b, c1, o, { h: 0.28, len: 0.4 });
    for (const s of [-1, 1]) { b.add(S, { pos: [s * 0.34, 0.68, -0.02], scl: [0.2, 0.2, 0.2], color: c1, ck: 0.15 }); b.add(arc(0.14, 0.04, 0, TAU, 16, 6), { pos: [s * 0.34, 0.54, -0.02], rot: [PI / 2, 0, 0], color: c2 }); }
    b.add(S, { pos: [0, -0.22, -0.2], scl: [0.46, 0.5, 0.3], color: c1, ck: 0.1 }); return { head: b }; }],
  ['hair_ponytail', 'High Ponytail', 'u', [['Hair', '#5a2a1c'], ['Tie', '#ffd24a']], (o, [c1, c2]) => { const b = B(); cap(b, c1, o, { r: 0.6, front: 0.5 }); bangs(b, c1, o, { y: 0.3, z: 0.5, n: 6, w: 0.22, len: 0.18 }); sideBlocks(b, c1, o, { h: 0.28, len: 0.4 });
    b.add(tube([[0, 0.42, -0.5], [0, 0.4, -0.78], [0, 0.0, -0.9], [0, -0.45, -0.86], [0, -0.85, -0.74]], t => 0.17 * (1 - 0.6 * t) + 0.03, 8), { color: c1, ck: 0.1 }); b.add(S, { pos: [0, 0.42, -0.52], scl: [0.11, 0.11, 0.11], color: c2 }); return { head: b }; }],
];

/* ------------------------------------------------------------------ HATS (head frame) */
const HATS = [
  ['crown', 'Gold Crown', 'u', [['Gold', '#f5c542'], ['Gems', '#e0245e']], (o, [c1, c2]) => { const b = B(), t = o.dims.head.h / 2 - 0.06; b.add(band(0.5, 0.55, 28, 3), { pos: [0, t + 0.1, 0], scl: [1, 0.12, 1], color: c1, k: 0.0 });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.add(CN, { pos: [Math.sin(a) * 0.5, t + 0.32, Math.cos(a) * 0.5], scl: [0.1, 0.17, 0.1], color: c1, k: 0.08 }); b.add(S8, { pos: [Math.sin(a) * 0.5, t + 0.5, Math.cos(a) * 0.5], scl: [0.04, 0.04, 0.04], color: c2 }); }
    for (let i = 0; i < 3; i++) b.add(S8, { pos: [(i - 1) * 0.2, t + 0.1, 0.55 - Math.abs(i - 1) * 0.04], scl: [0.045, 0.045, 0.03], color: i === 1 ? c2 : '#59d8ff' }); return { head: b }; }],
  ['tiara', 'Heart Tiara', 'f', [['Metal', '#f6d9ee'], ['Heart', '#ff5fa2']], (o, [c1, c2]) => { const b = B(), t = o.dims.head.h / 2; b.add(arc(0.58, 0.025, 0.12 * PI, 0.88 * PI, 28, 6), { pos: [0, t - 0.5, 0.2], color: c1, k: 0.08, rot: [-0.2, 0, 0] });
    b.add(HEART, { pos: [0, t + 0.12, 0.28], scl: [0.17, 0.17, 0.4], color: c2, rot: [-0.2, 0, 0] }); for (const s of [-1, 1]) { b.add(S8, { pos: [s * 0.3, t + 0.04, 0.34], scl: [0.04, 0.04, 0.04], color: c2 }); b.add(S8, { pos: [s * 0.46, t - 0.11, 0.2], scl: [0.03, 0.03, 0.03], color: c2 }); } return { head: b }; }],
  ['beanie', 'Beanie', 'u', [['Beanie', '#c0392b'], ['Pom', '#f2f2f2']], (o, [c1, c2]) => { const b = B(), t = o.dims.head.h / 2; const g = clip(sphere(20, 12, 0.56 * PI), ([x, y, z]) => !(z > 0.3 && y < 0.2));
    b.add(g, { pos: [0, t - 0.5 + 0.26, -0.02], scl: [0.6, 0.5, 0.6], color: c1, ck: 0.1 }); b.add(S, { pos: [0, t + 0.3, 0], scl: [0.14, 0.14, 0.14], color: c2, ck: 0.1 });
    b.add(clip(band(1, 1, 36, 3), ([x, y, z]) => !(z > 0.7 && false)), { pos: [0, t - 0.2, -0.02], scl: [0.61, 0.11, 0.61], color: shade2(c1, -0.15), ck: 0.05 }); return { head: b }; }],
  ['cap', 'Baseball Cap', 'u', [['Cap', '#2a6df4'], ['Brim', '#f2f2f2']], (o, [c1, c2]) => { const b = B(), t = o.dims.head.h / 2; b.add(clip(sphere(20, 10, 0.53 * PI), ([x, y, z]) => !(z > 0.45 && y < 0.1)), { pos: [0, t - 0.34, -0.02], scl: [0.6, 0.52, 0.62], color: c1, ck: 0.06 });
    b.add(CY, { pos: [0, t - 0.17, 0.6], scl: [0.46, 0.025, 0.4], rot: [0.1, 0, 0], color: c2 }); b.add(S8, { pos: [0, t + 0.16, 0], scl: [0.05, 0.05, 0.05], color: c2 }); return { head: b }; }],
  ['cat_ears', 'Cat Ears', 'f', [['Band', '#1d1d24'], ['Inner', '#ff8ab8']], (o, [c1, c2]) => { const b = B(), t = o.dims.head.h / 2; b.add(arc(0.56, 0.028, 0.08 * PI, 0.92 * PI, 24, 6), { pos: [0, t - 0.56, 0], color: c1 });
    for (const s of [-1, 1]) { b.add(CN3, { pos: [s * 0.34, t + 0.14, -0.02], scl: [0.17, 0.17, 0.07], rot: [0, 0, -s * 0.28], color: c1 }); b.add(CN3, { pos: [s * 0.34, t + 0.12, 0.03], scl: [0.11, 0.12, 0.04], rot: [0, 0, -s * 0.28], color: c2 }); } return { head: b }; }],
  ['bunny_ears', 'Bunny Ears', 'f', [['Fur', '#f4f1f5'], ['Inner', '#ffb3cf']], (o, [c1, c2]) => { const b = B(), t = o.dims.head.h / 2; b.add(arc(0.55, 0.025, 0.12 * PI, 0.88 * PI, 20, 6), { pos: [0, t - 0.56, 0], color: c2 });
    for (const s of [-1, 1]) { b.add(S, { pos: [s * 0.22, t + 0.42, -0.02], scl: [0.1, 0.46, 0.05], rot: [0, 0, -s * 0.12], color: c1, ck: 0.05 }); b.add(S, { pos: [s * 0.22, t + 0.4, 0.02], scl: [0.055, 0.36, 0.03], rot: [0, 0, -s * 0.12], color: c2 }); } return { head: b }; }],
  ['halo', 'Angel Halo', 'u', [['Glow', '#ffe27a']], (o, [c1]) => { const b = B(), t = o.dims.head.h / 2; b.add(arc(0.3, 0.032, 0, TAU, 28, 8), { pos: [0, t + 0.34, -0.02], rot: [PI / 2 - 0.12, 0, 0], color: c1, k: 0.2 }); return { head: b }; }],
  ['bucket', 'Bucket Hat', 'u', [['Hat', '#d8c8a2'], ['Band', '#2d3a2e']], (o, [c1, c2]) => { const b = B(), t = o.dims.head.h / 2; b.add(band(0.56, 0.62, 32, 2.6), { pos: [0, t - 0.08, -0.01], scl: [1, 0.2, 1], color: c1, ck: 0.1 });
    b.add(CY, { pos: [0, t + 0.12, -0.01], scl: [0.56, 0.015, 0.56], color: c1, ck: 0.1 }); b.add(band(0.62, 0.9, 36, 2.4), { pos: [0, t - 0.27, 0.0], scl: [1, 0.07, 1], color: c1, ck: 0.1 }); b.add(band(0.6, 0.6, 32, 2.6), { pos: [0, t - 0.2, -0.01], scl: [1.0, 0.05, 1.0], color: c2 }); return { head: b }; }],
  ['top_hat', 'Top Hat', 'm', [['Hat', '#17171d'], ['Ribbon', '#b0263c']], (o, [c1, c2]) => { const b = B(), t = o.dims.head.h / 2; b.add(CY, { pos: [0, t + 0.38, 0], scl: [0.4, 0.4, 0.4], color: c1, k: 0.0 }); b.add(CY, { pos: [0, t - 0.01, 0], scl: [0.7, 0.025, 0.7], color: c1, k: 0.0 }); b.add(band(0.405, 0.405, 28, 2), { pos: [0, t + 0.1, 0], scl: [1, 0.07, 1], color: c2 }); return { head: b }; }],
  ['bow_band', 'Bow Headband', 'f', [['Band', '#ff9fc7'], ['Bow', '#ffffff']], (o, [c1, c2]) => { const b = B(), t = o.dims.head.h / 2; b.add(arc(0.56, 0.028, 0.06 * PI, 0.94 * PI, 24, 6), { pos: [0, t - 0.56, 0], color: c1 }); bow(b, [0.18, t + 0.07, 0.3], 0.34, c2, c1, [-0.5, 0, 0.1]); return { head: b }; }],
  ['horns', 'Devil Horns', 'u', [['Horns', '#c01818']], (o, [c1]) => { const b = B(), t = o.dims.head.h / 2; for (const s of [-1, 1]) { b.add(tube([[s * 0.28, t - 0.04, 0.08], [s * 0.34, t + 0.14, 0.08], [s * 0.3, t + 0.3, 0.04]], t2 => 0.075 * (1 - t2 * 0.92) + 0.006, 8), { color: c1, k: 0.05 }); } return { head: b }; }],
  ['witch_hat', 'Witch Hat', 'f', [['Hat', '#2c1d4a'], ['Band', '#f0b020']], (o, [c1, c2]) => { const b = B(), t = o.dims.head.h / 2; b.add(CY, { pos: [0, t - 0.02, 0], scl: [0.82, 0.02, 0.82], color: c1 }); b.add(cone(14), { pos: [0, t + 0.4, 0], scl: [0.44, 0.42, 0.44], color: c1, rot: [0, 0, -0.08] });
    b.add(band(0.42, 0.44, 28, 2), { pos: [0, t + 0.1, 0], scl: [1, 0.06, 1], color: c2 }); b.add(STAR, { pos: [0, t + 0.1, 0.46], scl: [0.07, 0.07, 0.1], color: '#ffe27a' }); return { head: b }; }],
];
function shade2(hex, k) { const n = parseInt(hex.replace('#', ''), 16), f = v => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k)))); return '#' + [n >> 16 & 255, n >> 8 & 255, n & 255].map(f).map(v => v.toString(16).padStart(2, '0')).join(''); }

/* ------------------------------------------------------------------ HEADPHONES, HAIR ACCESSORIES, FACE */
const hp = (o, [c1, c2], cat) => { const b = B(); b.add(arc(0.6, 0.04, 0, PI, 28, 8), { pos: [0, -0.04, 0], color: c1 });
  for (const s of [-1, 1]) { b.add(CY, { pos: [s * 0.6, -0.04, 0], scl: [0.22, 0.07, 0.22], rot: [0, 0, PI / 2], color: c1, k: 0.0 }); b.add(CY, { pos: [s * 0.65, -0.04, 0], scl: [0.15, 0.03, 0.15], rot: [0, 0, PI / 2], color: c2, k: 0.1 }); b.add(CY, { pos: [s * 0.55, -0.04, 0], scl: [0.19, 0.05, 0.19], rot: [0, 0, PI / 2], color: '#2b2b33' });
    if (cat) { b.add(CN3, { pos: [s * 0.36, 0.64, 0], scl: [0.17, 0.17, 0.07], rot: [0, 0, -s * 0.28], color: c1 }); b.add(CN3, { pos: [s * 0.36, 0.62, 0.05], scl: [0.1, 0.1, 0.03], rot: [0, 0, -s * 0.28], color: c2 }); } } return { head: b }; };
const HEADPHONES = [
  ['headphones', 'Over-ear Headphones', 'u', [['Body', '#23232b'], ['Accent', '#47d6ff']], (o, c) => hp(o, c, false)],
  ['cat_headphones', 'Cat Headphones', 'f', [['Body', '#f4f4f8'], ['Accent', '#ff7ab6']], (o, c) => hp(o, c, true)],
];
const HAIRACC = [
  ['star_clips', 'Star Clips', 'u', [['Star', '#ffd84a'], ['Star 2', '#ff7ab6']], (o, [c1, c2]) => { const b = B(); for (const [s, c] of [[-1, c1], [1, c2]]) b.add(STAR, { pos: [s * 0.36, 0.42, 0.45], scl: [0.12, 0.12, 0.1], rot: [0, 0, s * 0.3], color: c, k: 0.05 }); return { head: b }; }],
  ['heart_clips', 'Heart Clips', 'f', [['Hearts', '#ff5fa2']], (o, [c1]) => { const b = B(); for (const s of [-1, 1]) { b.add(HEART, { pos: [s * 0.38, 0.4, 0.46], scl: [0.11, 0.11, 0.1], rot: [0, 0, s * 0.25], color: c1, k: 0.05 }); b.add(HEART, { pos: [s * 0.3, 0.46, 0.49], scl: [0.07, 0.07, 0.08], rot: [0, 0, s * 0.25], color: '#ffd0e4' }); } return { head: b }; }],
  ['x_clips', 'X Hairpins', 'u', [['Pins', '#e8e8f0']], (o, [c1]) => { const b = B(); for (const s of [-1, 1]) for (const a of [0.7, -0.7]) b.add(BX, { pos: [s * 0.4, 0.36, 0.5], scl: [0.1, 0.02, 0.02], rot: [0, 0, a], color: c1 }); return { head: b }; }],
  ['flower_clip', 'Ear Flower', 'f', [['Petals', '#ff8fb8'], ['Center', '#ffe27a']], (o, [c1, c2]) => { const b = B(); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; b.add(S8, { pos: [0.5 + 0.0, 0.2 + Math.sin(a) * 0.1, 0.1 + Math.cos(a) * 0.1], scl: [0.04, 0.075, 0.075], color: c1, k: (i % 2) * 0.1 }); } b.add(S8, { pos: [0.54, 0.2, 0.1], scl: [0.05, 0.05, 0.05], color: c2 }); return { head: b }; }],
  ['side_bow', 'Hair Bow', 'f', [['Bow', '#ff6fa8'], ['Knot', '#ffffff']], (o, [c1, c2]) => { const b = B(); bow(b, [0.34, 0.5, 0.3], 0.3, c1, c2, [-0.45, 0, 0.25]); return { head: b }; }],
];
const FZ = o => o.dims.head.d / 2 + 0.035, EY = 0.04;
const lensRing = (b, x, z, r, col, pts = 22) => { const p = []; for (let i = 0; i <= pts; i++) { const a = (i / pts) * TAU; p.push([x + Math.cos(a) * r, EY + Math.sin(a) * r, z]); } b.add(tube(p, 0.014, 5), { color: col }); };
const temples = (b, z, col, y = EY) => { for (const s of [-1, 1]) b.add(tube([[s * 0.34, y, z], [s * 0.5, y, z - 0.02], [s * 0.52, y, -0.2]], 0.012, 4), { color: col }); };
const FACE = [
  ['glasses_round', 'Round Glasses', 'u', [['Frame', '#2a2a30']], (o, [c1]) => { const b = B(), z = FZ(o); for (const s of [-1, 1]) lensRing(b, s * 0.21, z, 0.14, c1); b.add(BX, { pos: [0, EY + 0.03, z], scl: [0.04, 0.012, 0.012], color: c1 }); temples(b, z, c1); return { head: b }; }],
  ['glasses_square', 'Square Glasses', 'u', [['Frame', '#d94f3a']], (o, [c1]) => { const b = B(), z = FZ(o); for (const s of [-1, 1]) { const x = s * 0.21; for (const [dx, dy, w, h] of [[0, 0.12, 0.15, 0.014], [0, -0.1, 0.15, 0.014], [-0.15, 0.01, 0.014, 0.11], [0.15, 0.01, 0.014, 0.11]]) b.add(BX, { pos: [x + dx, EY + dy, z], scl: [w, h, 0.014], color: c1 }); } b.add(BX, { pos: [0, EY + 0.08, z], scl: [0.05, 0.014, 0.014], color: c1 }); temples(b, z, c1); return { head: b }; }],
  ['shades', 'Sunglasses', 'u', [['Frame', '#141418'], ['Lens', '#2b2f4a']], (o, [c1, c2]) => { const b = B(), z = FZ(o); for (const s of [-1, 1]) { b.add(BX, { pos: [s * 0.21, EY, z + 0.005], scl: [0.16, 0.115, 0.016], color: c2, k: 0.0 }); b.add(BX, { pos: [s * 0.21 - s * 0.06, EY + 0.04, z + 0.02], scl: [0.04, 0.02, 0.004], color: '#8aa0ff', k: 0.3 }); for (const [dx, dy, w, h] of [[0, 0.12, 0.17, 0.014], [0, -0.115, 0.17, 0.014], [-0.17, 0, 0.014, 0.12], [0.17, 0, 0.014, 0.12]]) b.add(BX, { pos: [s * 0.21 + dx, EY + dy, z + 0.005], scl: [w, h, 0.018], color: c1 }); }
    b.add(BX, { pos: [0, EY + 0.08, z], scl: [0.05, 0.02, 0.016], color: c1 }); temples(b, z, c1); return { head: b }; }],
  ['glasses_heart', 'Heart Glasses', 'f', [['Frame', '#ff4f9a']], (o, [c1]) => { const b = B(), z = FZ(o); for (const s of [-1, 1]) { const p = heartOutline(0.3, 28).map(([x, y]) => [s * 0.21 + x, EY + y * 0.95 + 0.0, z]); p.push(p[0]); b.add(tube(p, 0.014, 5), { color: c1 }); } b.add(BX, { pos: [0, EY + 0.06, z], scl: [0.04, 0.012, 0.012], color: c1 }); temples(b, z, c1); return { head: b }; }],
  ['mask', 'Face Mask', 'u', [['Mask', '#e8f1f7'], ['Loops', '#c5d5e0']], (o, [c1, c2]) => { const b = B(), z = FZ(o) - 0.005; b.add(clip(band(1, 1, 40, 4), ([x, y, zz]) => zz > 0.05), { pos: [0, -0.26, 0], scl: [0.522, 0.17, z + 0.012], color: c1, ck: 0.03 });
    for (const y of [-0.2, -0.27, -0.34]) b.add(BX, { pos: [0, y, z + 0.015], scl: [0.4, 0.004, 0.006], color: shade2(c1, -0.12) });
    for (const s of [-1, 1]) b.add(tube([[s * 0.5, -0.2, 0.3], [s * 0.54, -0.05, 0.05], [s * 0.54, 0.0, -0.2]], 0.008, 4), { color: c2 }); return { head: b }; }],
];

/* ------------------------------------------------------------------ NECK / BACK / WAIST (torso frame: width 1, h ~1, d ~0.5) */
const neckU = (o, drop = 0.36, w = 0.28, n = 18) => { const t = o.dims.torso.h / 2, zf = o.dims.torso.d / 2 + 0.03, pts = [];
  for (let i = 0; i <= 8; i++) { const a = PI * (i / 8); pts.push([w * Math.cos(a), t - 0.02, -0.13 * Math.sin(a)]); } // back arc: right -> left behind the neck
  for (let i = 0; i <= n; i++) { const u = -1 + 2 * (i / n), e = 1 - u * u; pts.push([w * u, t - 0.02 - drop * e, Math.min(zf, 0.02 + (zf - 0.02) * Math.sqrt(Math.max(0, e)))]); } // front U: left -> right
  return pts; };
const NECK = [
  ['chain_cross', 'Chain + Cross', 'm', [['Chain', '#cfd3de'], ['Cross', '#e8e8f0']], (o, [c1, c2]) => { const b = B(), t = o.dims.torso.h / 2, zf = o.dims.torso.d / 2 + 0.035; b.add(tube(neckU(o, 0.36), 0.011, 5), { color: c1, k: 0.05 });
    b.add(BX, { pos: [0, t - 0.46, zf], scl: [0.014, 0.075, 0.012], color: c2 }); b.add(BX, { pos: [0, t - 0.43, zf], scl: [0.045, 0.014, 0.012], color: c2 }); return { torso: b }; }],
  ['layered', 'Layered Chains', 'u', [['Gold', '#f2c14e'], ['Charm', '#ffe9a8']], (o, [c1, c2]) => { const b = B(), t = o.dims.torso.h / 2, zf = o.dims.torso.d / 2 + 0.035; b.add(tube(neckU(o, 0.2, 0.26), 0.01, 5), { color: c1 }); b.add(tube(neckU(o, 0.36, 0.29), 0.011, 5), { color: c1, k: 0.08 }); b.add(tube(neckU(o, 0.5, 0.31), 0.012, 5), { color: c1, k: -0.05 });
    b.add(STAR, { pos: [0, t - 0.57, zf], scl: [0.04, 0.04, 0.03], color: c2 }); return { torso: b }; }],
  ['choker', 'Heart Choker', 'f', [['Band', '#16161c'], ['Charm', '#ff5fa2']], (o, [c1, c2]) => { const b = B(), t = o.dims.torso.h / 2; ring(b, c1, [0, -0.02], 0.3, 0.22, t - 0.02, 0.028, 3);
    b.add(HEART, { pos: [0, t - 0.085, 0.225], scl: [0.05, 0.05, 0.03], color: c2 }); b.add(S8, { pos: [0, t - 0.03, 0.225], scl: [0.015, 0.015, 0.015], color: '#e0e0e8' }); return { torso: b }; }],
  ['scarf', 'Scarf', 'u', [['Scarf', '#c43b3b'], ['Stripe', '#f2f2f2']], (o, [c1, c2]) => { const b = B(), t = o.dims.torso.h / 2, zf = o.dims.torso.d / 2; ring(b, c1, [0, -0.01], 0.33, 0.26, t - 0.03, 0.1, 3, 0.02); ring(b, c2, [0, -0.01], 0.335, 0.265, t - 0.03, 0.02, 3);
    b.add(S, { pos: [0.2, t - 0.1, 0.24], scl: [0.1, 0.1, 0.07], color: c1 }); b.add(BX, { pos: [0.24, t - 0.38, zf + 0.04], scl: [0.075, 0.27, 0.025], rot: [0, 0, -0.05], color: c1, ck: 0.05 }); b.add(BX, { pos: [0.245, t - 0.46, zf + 0.06], scl: [0.075, 0.02, 0.026], rot: [0, 0, -0.05], color: c2 }); b.add(BX, { pos: [0.245, t - 0.56, zf + 0.06], scl: [0.075, 0.02, 0.026], rot: [0, 0, -0.05], color: c2 }); return { torso: b }; }],
  ['bow_tie', 'Bow Tie', 'm', [['Tie', '#1a1a24'], ['Knot', '#b0263c']], (o, [c1, c2]) => { const b = B(), t = o.dims.torso.h / 2; bow(b, [0, t - 0.06, o.dims.torso.d / 2 + 0.02], 0.24, c1, c2); return { torso: b }; }],
  ['pearls', 'Pearl Necklace', 'f', [['Pearls', '#f6efe6'], ['Clasp', '#f2c14e']], (o, [c1, c2]) => { const b = B(); const p = neckU(o, 0.3, 0.27, 20); for (const q of p) b.add(S8, { pos: q, scl: [0.024, 0.024, 0.024], color: c1, k: 0.1 }); b.add(S8, { pos: p[p.length - 11], scl: [0.04, 0.04, 0.04], color: c2 }); return { torso: b }; }],
  ['heart_pendant', 'Heart Pendant', 'f', [['Chain', '#e9d6a0'], ['Heart', '#ff4f8a']], (o, [c1, c2]) => { const b = B(), t = o.dims.torso.h / 2, zf = o.dims.torso.d / 2 + 0.035; b.add(tube(neckU(o, 0.3), 0.009, 5), { color: c1 }); b.add(HEART, { pos: [0, t - 0.4, zf], scl: [0.055, 0.055, 0.03], color: c2, k: 0.1 }); return { torso: b }; }],
];
/** Cape cloth: hangs down from (0,0,0), flares from 0.72 to 1.26 wide, with soft folds. inset moves it toward the body (lining). */
function capeSheet(inset, cols = 24, rows = 16) {
  const p = [], n = [], i = [], at = (u, v) => [u * (0.36 + 0.27 * v), -1.35 * v, inset - 0.02 + u * u * 0.035 * (1 - v) - (0.022 + 0.022 * Math.sin(u * 9)) * v];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const u = c / cols * 2 - 1, v = r / rows, P = at(u, v), a = at(u + 0.01, v), d = at(u, v + 0.01), du = a.map((x, k) => x - P[k]), dv = d.map((x, k) => x - P[k]);
    const nn = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]], l = Math.hypot(...nn) || 1;
    p.push(...P); n.push(nn[0] / l, nn[1] / l, nn[2] / l);
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = r * (cols + 1) + c, b = a + cols + 1; i.push(a, b, a + 1, a + 1, b, b + 1); }
  return { p, n, i };
}
const BACK = [
  ['backpack', 'Backpack', 'u', [['Bag', '#3a6ea5'], ['Trim', '#f2f2f2']], (o, [c1, c2]) => { const b = B(), t = o.dims.torso.h / 2, zb = -o.dims.torso.d / 2; b.add(box(), { pos: [0, 0.0, zb - 0.16], scl: [0.36, 0.4, 0.15], color: c1, ck: 0.05 }); b.add(box(), { pos: [0, -0.12, zb - 0.33], scl: [0.28, 0.16, 0.04], color: c2, k: -0.05 }); b.add(BX, { pos: [0, 0.2, zb - 0.33], scl: [0.2, 0.012, 0.012], color: c2 }); b.add(S8, { pos: [0, 0.4, zb - 0.16], scl: [0.07, 0.03, 0.05], color: c2 });
    for (const s of [-1, 1]) b.add(tube([[s * 0.22, 0.3, zb - 0.02], [s * 0.26, t + 0.03, -0.02], [s * 0.27, t - 0.06, 0.12], [s * 0.26, t - 0.4, zb + 0.5 + 0.02], [s * 0.26, -0.3, zb + 0.4]], 0.028, 5), { color: shade2(c1, -0.25) }); return { torso: b }; }],
  ['crossbody', 'Crossbody Bag', 'f', [['Bag', '#d78fb0'], ['Strap', '#ffffff']], (o, [c1, c2]) => { const b = B(), t = o.dims.torso.h / 2, zf = o.dims.torso.d / 2, zb = -zf; b.add(tube([[0.3, t + 0.0, 0.0], [0.28, t - 0.12, zf + 0.025], [0.0, -0.05, zf + 0.04], [-0.3, -0.25, zf + 0.04], [-0.52, -0.34, 0.1], [-0.4, 0.1, zb - 0.03], [0.0, 0.35, zb - 0.03], [0.3, t, -0.02]], 0.024, 5), { color: c2 });
    b.add(box(), { pos: [-0.56, -0.36, 0.06], scl: [0.07, 0.11, 0.17], color: c1, ck: 0.04 }); b.add(S8, { pos: [-0.64, -0.34, 0.06], scl: [0.015, 0.03, 0.03], color: '#f2c14e' }); return { torso: b }; }],
  ['angel_wings', 'Angel Wings', 'u', [['Feathers', '#f6f6fb'], ['Tips', '#bfd8ff']], (o, [c1, c2]) => { const b = B(), zb = -o.dims.torso.d / 2 - 0.05;
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const len = 0.95 - i * 0.07, a = 0.5 + i * 0.16; b.add(S, { pos: [s * (0.2 + i * 0.13 + 0.12), 0.34 - i * 0.07 + len * 0.1, zb - 0.1 - i * 0.012], scl: [0.07, len * 0.5, 0.025], rot: [0, 0, -s * (a * 0.5)], color: i > 3 ? c2 : c1, k: i * 0.015, ck: 0.05 }); }
    for (const s of [-1, 1]) b.add(S, { pos: [s * 0.2, 0.3, zb - 0.05], scl: [0.14, 0.22, 0.05], rot: [0, 0, -s * 0.3], color: c1 }); return { torso: b }; }],
  ['cape', 'Hero Cape', 'u', [['Cape', '#c4262e'], ['Clasp', '#f2c14e']], (o, [c1, c2]) => { const b = B(), t = o.dims.torso.h / 2, zb = -o.dims.torso.d / 2, zf = -zb;
    // hangs from the neck behind the back, swung 25° away from the body around the neck line
    const neck = [0, t - 0.02, zb - 0.015], swing = [25 * PI / 180, 0, 0];
    b.add(capeSheet(0), { pos: neck, rot: swing, color: c1, ck: 0.05 }); b.add(capeSheet(0.012), { pos: neck, rot: swing, color: shade2(c1, -0.35) });
    for (const s of [-1, 1]) { b.add(tube([[s * 0.34, t - 0.02, zb - 0.02], [s * 0.37, t + 0.015, 0], [s * 0.26, t - 0.01, zf + 0.02]], 0.035, 6), { color: c1 }); b.add(S8, { pos: [s * 0.26, t - 0.02, zf + 0.04], scl: [0.045, 0.045, 0.03], color: c2 }); }
    b.add(tube([[-0.26, t - 0.02, zf + 0.04], [0, t - 0.09, zf + 0.05], [0.26, t - 0.02, zf + 0.04]], 0.009, 4), { color: c2 }); return { torso: b }; }],
  ['cat_tail', 'Cat Tail', 'u', [['Fur', '#2a2a32'], ['Tip', '#ff8ab8']], (o, [c1, c2]) => { const b = B(), zb = -o.dims.torso.d / 2; b.add(tube([[0, -0.4, zb], [0, -0.45, zb - 0.28], [0.06, -0.2, zb - 0.45], [0.14, 0.12, zb - 0.42], [0.2, 0.36, zb - 0.3]], t => 0.05 * (1 - 0.2 * t) + 0.01, 8), { color: c1, ck: 0.06 }); b.add(S8, { pos: [0.2, 0.37, zb - 0.3], scl: [0.06, 0.06, 0.06], color: c2 }); return { torso: b }; }],
];
const WAIST = [
  ['belt', 'Belt', 'u', [['Belt', '#1b1b20'], ['Buckle', '#e0b64a']], (o, [c1, c2]) => { const b = B(), y = -o.dims.torso.h / 2 + 0.16, zf = o.dims.torso.d / 2 + 0.05; ring(b, c1, [0, 0], 0.535, 0.285, y, 0.035, 16); b.add(BX, { pos: [0, y, zf + 0.005], scl: [0.06, 0.05, 0.014], color: c2, k: 0.1 }); b.add(BX, { pos: [0, y, zf + 0.012], scl: [0.04, 0.03, 0.012], color: c1 }); return { torso: b }; }],
  ['chain_belt', 'Chain Belt', 'u', [['Chain', '#c9cdd8'], ['Ring', '#e8e8f0']], (o, [c1, c2]) => { const b = B(), y = -o.dims.torso.h / 2 + 0.15, zf = o.dims.torso.d / 2 + 0.05; ring(b, c1, [0, 0], 0.535, 0.285, y, 0.014, 16); ring(b, c1, [0, 0], 0.535, 0.285, y - 0.04, 0.01, 16);
    b.add(tube([[0.32, y, zf], [0.42, y - 0.2, zf + 0.02], [0.52, y - 0.38, 0.14], [0.55, y - 0.5, 0.1]], 0.01, 4), { color: c1 }); b.add(arc(0.035, 0.008, 0, TAU, 12, 4), { pos: [0.0, y - 0.04, zf + 0.01], color: c2 }); b.add(S8, { pos: [0.55, y - 0.52, 0.1], scl: [0.025, 0.025, 0.025], color: c2 }); return { torso: b }; }],
];

/* ------------------------------------------------------------------ GARMENT geometry extras */
const hoodGeo = (o, [c1, c2]) => { const b = B(), t = o.dims.torso.h / 2; b.add(S, { pos: [0, t - 0.03, -0.2], scl: [0.36, 0.15, 0.27], color: shade2(c1, -0.08), ck: 0.04 }); b.add(S, { pos: [0, t - 0.02, -0.02], scl: [0.34, 0.07, 0.25], color: shade2(c1, -0.2) }); return { torso: b }; };
const collarGeo = (o, [c1, c2]) => { const b = B(), t = o.dims.torso.h / 2; ring(b, c2, [0, -0.01], 0.3, 0.23, t - 0.02, 0.06, 3); return { torso: b }; };
const sole = (extra = 0, toe = '#fff') => (o, [c1, c2]) => { const b = B(), y = -o.dims.leg.h / 2; // leg frame: sole box + toe cap
  b.add(BX, { pos: [0, y + 0.03 + extra * 0.5, 0.16], scl: [0.55, 0.045 + extra * 0.5, 0.72], color: c2, ck: 0.03 }); b.add(S, { pos: [0, y + 0.16 + extra, 0.5], scl: [0.46, 0.15, 0.3], color: c1, k: -0.02, ck: 0.04 }); b.add(S8, { pos: [0, y + 0.1 + extra, 0.66], scl: [0.3, 0.07, 0.12], color: toe, k: 0.0 }); return { legL: b, legR: b }; };
const skirtGeo = (tiers, pleat) => (o, [c1, c2, c3]) => { const b = B(), y0 = -o.dims.torso.h / 2 + 0.2; // waist at lower torso
  if (pleat) { const w = (t, r) => 1 + 0.05 * r * Math.sin(t * TAU * 30); b.add(band(0.55, 0.7, 72, 3, w, 6), { pos: [0, y0 - 0.2, 0], scl: [1, 0.2, 0.5 + 0.0], color: c1, ck: 0.05 }); b.add(band(0.7, 0.7, 72, 3, w, 2), { pos: [0, y0 - 0.41, 0], scl: [1, 0.012, 0.5], color: c2 }); }
  else for (let i = 0; i < tiers; i++) { const top = y0 - i * 0.14, rr = 0.56 + i * 0.07, fr = (t, r) => 1 + 0.07 * r * Math.sin(t * TAU * (18 + i * 4)); b.add(band(rr, rr + 0.1, 64, 3, fr, 5), { pos: [0, top - 0.13, 0], scl: [1, 0.15, 0.5], color: i % 2 ? shade2(c1, 0.1) : c1, ck: 0.04 }); }
  if (!pleat) b.add(band(0.56 + (tiers - 1) * 0.07 + 0.09, 0.56 + (tiers - 1) * 0.07 + 0.09, 64, 3, (t, r) => 1 + 0.05 * Math.sin(t * TAU * 30), 2), { pos: [0, y0 - (tiers - 1) * 0.12 - 0.19, 0], scl: [1, 0.012, 0.5], color: c2 });
  if (!pleat) bow(b, [0.36, y0 + 0.02, 0.3], 0.2, c2, c2, [0, 0.4, 0.2]);
  return { torso: b }; };
const bowTopGeo = (o, [c1, c2]) => { const b = B(), t = o.dims.torso.h / 2; bow(b, [0, t - 0.2, o.dims.torso.d / 2 + 0.07], 0.34, c2, c2); return { torso: b }; };

/* ------------------------------------------------------------------ catalogue assembly */
export const SLOTS = [
  { id: 'hair', name: 'Hair', group: 'Head', part: 'head' }, { id: 'hat', name: 'Headwear', group: 'Head', part: 'head' }, { id: 'headphones', name: 'Headphones', group: 'Head', part: 'head' },
  { id: 'hairacc', name: 'Hair Accessories', group: 'Head', part: 'head' }, { id: 'face', name: 'Eyewear & Mask', group: 'Head', part: 'head' },
  { id: 'upper', name: 'Upper Wear', group: 'Clothes', part: 'torso' }, { id: 'outer', name: 'Jackets & Outer', group: 'Clothes', part: 'torso' },
  { id: 'lower', name: 'Lower Wear', group: 'Clothes', part: 'legs' }, { id: 'socks', name: 'Socks & Legwear', group: 'Clothes', part: 'legs' }, { id: 'shoes', name: 'Shoes', group: 'Clothes', part: 'legs' },
  { id: 'neck', name: 'Necklaces & Scarves', group: 'Accessories', part: 'torso' }, { id: 'back', name: 'Back & Wings', group: 'Accessories', part: 'torso' }, { id: 'waist', name: 'Belts', group: 'Accessories', part: 'torso' },
];
export const GROUPS = ['Head', 'Clothes', 'Accessories'];

// garment: [id, name, gender, colors, painter key (= id), shell config, geometry builder]
// shell: parts that get a painted shell + inflation per kind
const SH = (parts, k) => ({ parts, k });
const GARMENTS = [
  // upper
  ['upper', 'tee', 'Basic Tee', 'u', [['Shirt', '#f1f1f4'], ['Trim', '#2b2b33']], SH(['torso', 'arm'], { torso: 1.045, arm: 1.07 })],
  ['upper', 'star_tee', 'Star Tee', 'm', [['Shirt', '#17171c'], ['Star', '#f4f4f8']], SH(['torso', 'arm'], { torso: 1.045, arm: 1.07 })],
  ['upper', 'hoodie', 'Hoodie', 'u', [['Hoodie', '#8a8d96'], ['Strings', '#ececf2']], SH(['torso', 'arm'], { torso: 1.055, arm: 1.085 }), hoodGeo],
  ['upper', 'stripe_sweater', 'Stripe Sweater', 'u', [['Base', '#2f7d5b'], ['Stripe', '#f1efe3']], SH(['torso', 'arm'], { torso: 1.05, arm: 1.08 })],
  ['upper', 'button_shirt', 'Button Shirt', 'm', [['Shirt', '#dfe8f6'], ['Buttons', '#aeb7c8']], SH(['torso', 'arm'], { torso: 1.045, arm: 1.07 })],
  ['upper', 'jersey', 'Sport Jersey', 'm', [['Jersey', '#d03a3a'], ['Trim', '#f4f4f4']], SH(['torso', 'arm'], { torso: 1.045, arm: 1.07 })],
  ['upper', 'bow_crop', 'Bow Crop Top', 'f', [['Top', '#ffc3da'], ['Bow', '#ffffff']], SH(['torso', 'arm'], { torso: 1.045, arm: 1.07 }), bowTopGeo],
  ['upper', 'floral_corset', 'Floral Corset', 'f', [['Corset', '#2a2630'], ['Lace', '#f2e8f5']], SH(['torso'], { torso: 1.045 })],
  ['upper', 'off_shoulder', 'Off-Shoulder Crop', 'f', [['Top', '#f5f0e6'], ['Trim', '#d8cdb8']], SH(['torso', 'arm'], { torso: 1.045, arm: 1.07 })],
  ['upper', 'crop_tank', 'Crop Tank', 'f', [['Tank', '#e8e8ee'], ['Trim', '#222']], SH(['torso'], { torso: 1.04 })],
  ['upper', 'crop_hoodie', 'Crop Hoodie', 'f', [['Hoodie', '#e78fb7'], ['Strings', '#ffffff']], SH(['torso', 'arm'], { torso: 1.055, arm: 1.085 }), hoodGeo],
  ['upper', 'cami', 'Lace Cami', 'f', [['Cami', '#f6dce8'], ['Lace', '#ffffff']], SH(['torso'], { torso: 1.04 })],
  ['upper', 'floral_top', 'Floral Blouse', 'f', [['Base', '#fff3e8'], ['Flower', '#f08aa8'], ['Flower 2', '#8fb7ef']], SH(['torso', 'arm'], { torso: 1.045, arm: 1.07 })],
  // outer
  ['outer', 'blazer', 'Blazer', 'u', [['Blazer', '#2a2b32'], ['Lining', '#b0263c'], ['Buttons', '#cfd2dc']], SH(['torso', 'arm'], { torso: 1.1, arm: 1.12 })],
  ['outer', 'cardigan', 'Knit Cardigan', 'f', [['Knit', '#f4b6cf'], ['Trim', '#ffffff'], ['Buttons', '#fff1f6']], SH(['torso', 'arm'], { torso: 1.1, arm: 1.12 })],
  ['outer', 'denim_jacket', 'Denim Jacket', 'u', [['Denim', '#4f76ad'], ['Trim', '#e2b25a']], SH(['torso', 'arm'], { torso: 1.1, arm: 1.12 }), collarGeo],
  ['outer', 'bomber', 'Bomber Jacket', 'm', [['Jacket', '#3c4a36'], ['Rib', '#1c211b']], SH(['torso', 'arm'], { torso: 1.1, arm: 1.12 }), collarGeo],
  ['outer', 'leather_jacket', 'Leather Jacket', 'u', [['Leather', '#15151a'], ['Trim', '#2c2c36']], SH(['torso', 'arm'], { torso: 1.1, arm: 1.12 }), collarGeo],
  // lower
  ['lower', 'jeans', 'Jeans', 'u', [['Denim', '#4c73ab'], ['Thread', '#e6b84c']], SH(['torso', 'leg'], { torso: 1.035, leg: 1.055 })],
  ['lower', 'baggy_black', 'Baggy Black Jeans', 'm', [['Denim', '#1b1c22'], ['Thread', '#5a5f6c']], SH(['torso', 'leg'], { torso: 1.04, leg: 1.12 })],
  ['lower', 'cargo', 'Cargo Pants', 'm', [['Cargo', '#8c8664'], ['Pocket', '#b9b28a']], SH(['torso', 'leg'], { torso: 1.04, leg: 1.1 })],
  ['lower', 'slacks', 'Slacks', 'm', [['Slacks', '#3b3f4c'], ['Belt', '#1b1b20']], SH(['torso', 'leg'], { torso: 1.035, leg: 1.05 })],
  ['lower', 'denim_shorts', 'Denim Shorts', 'u', [['Denim', '#5b85bb'], ['Thread', '#f0c66a']], SH(['torso', 'leg'], { torso: 1.035, leg: 1.06 })],
  ['lower', 'athletic_shorts', 'Athletic Shorts', 'm', [['Shorts', '#232a3d'], ['Waist', '#f4f4f4']], SH(['torso', 'leg'], { torso: 1.035, leg: 1.09 })],
  ['lower', 'leggings', 'Leggings', 'f', [['Leggings', '#1a1a22'], ['Waist', '#2a2a34']], SH(['torso', 'leg'], { torso: 1.03, leg: 1.03 })],
  ['lower', 'star_jeans', 'Star Jeans', 'u', [['Denim', '#6e7480'], ['Stars', '#f2f2f6']], SH(['torso', 'leg'], { torso: 1.035, leg: 1.06 })],
  ['lower', 'joggers', 'Joggers', 'u', [['Joggers', '#58595f'], ['Cuff', '#3e3f44']], SH(['torso', 'leg'], { torso: 1.035, leg: 1.09 })],
  ['lower', 'mini_skirt', 'Ruffle Mini Skirt', 'f', [['Skirt', '#ffc3da'], ['Trim', '#ffffff']], SH(['torso'], { torso: 1.035 }), skirtGeo(3, false)],
  ['lower', 'pleated_skirt', 'Pleated Skirt', 'f', [['Skirt', '#3b4a7a'], ['Trim', '#f1f1f4']], SH(['torso'], { torso: 1.035 }), skirtGeo(0, true)],
  // socks / shoes
  ['socks', 'ankle_socks', 'Ankle Socks', 'u', [['Socks', '#f4f4f8'], ['Trim', '#c43b3b']], SH(['leg'], { leg: 1.025 })],
  ['socks', 'knee_socks', 'Striped Knee Socks', 'u', [['Socks', '#f4f4f8'], ['Stripe', '#e8517f']], SH(['leg'], { leg: 1.03 })],
  ['socks', 'thigh_highs', 'Thigh Highs', 'f', [['Socks', '#26232e'], ['Frill', '#ffc3da']], SH(['leg'], { leg: 1.03 })],
  ['socks', 'leg_warmers', 'Leg Warmers', 'f', [['Warmers', '#f4b6cf'], ['Top', '#ffffff']], SH(['leg'], { leg: 1.075 })],
  ['shoes', 'sneakers', 'Sneakers', 'u', [['Upper', '#f4f4f8'], ['Sole', '#2a2a32']], SH(['leg'], { leg: 1.085 }), sole(0, '#ffffff')],
  ['shoes', 'high_tops', 'High-Tops', 'u', [['Upper', '#1a1a20'], ['Sole', '#f4f4f8'], ['Patch', '#ffffff']], SH(['leg'], { leg: 1.09 }), sole(0, '#f4f4f8')],
  ['shoes', 'boots', 'Combat Boots', 'u', [['Boots', '#17171c'], ['Sole', '#3a3a44']], SH(['leg'], { leg: 1.1 }), sole(0.03, '#17171c')],
  ['shoes', 'platforms', 'Platform Shoes', 'f', [['Upper', '#ffb6d0'], ['Sole', '#ffffff']], SH(['leg'], { leg: 1.09 }), sole(0.1, '#ffffff')],
];

export const ITEMS = [];
const add = (slot, id, name, gender, colors, build, shell) => ITEMS.push({ slot, id, name, gender, colors, build, shell });
[[HAIR, 'hair'], [HATS, 'hat'], [HEADPHONES, 'headphones'], [HAIRACC, 'hairacc'], [FACE, 'face'], [NECK, 'neck'], [BACK, 'back'], [WAIST, 'waist']].forEach(([list, slot]) => list.forEach(([id, name, g, cols, fn]) => add(slot, id, name, g, cols, fn, null)));
GARMENTS.forEach(([slot, id, name, g, cols, shell, geo]) => add(slot, id, name, g, cols, geo || null, { ...shell, paint: PAINTERS[id] }));
const byItem = new Map(ITEMS.map(i => [i.id, i]));
export const itemById = id => byItem.get(id) || null;
export const itemsOf = (slot, gender = 'all') => ITEMS.filter(i => i.slot === slot && (gender === 'all' || i.gender === 'u' || i.gender === gender));
export const defaultColors = it => it.colors.map(c => c[1]);
export const slotOf = id => SLOTS.find(s => s.id === id);

export const SKINS = [['Porcelain', '#f8dccb'], ['Fair', '#f0c5a5'], ['Light', '#e2ab84'], ['Tan', '#c68a5c'], ['Brown', '#9a6240'], ['Deep', '#6b4129'], ['Roblox Yellow', '#f4c542'], ['Grey', '#aeb2ba'], ['Mint', '#9fe3c7'], ['Lilac', '#c9b3f0']];

/* ------------------------------------------------------------------ outfits: slot -> [itemId, ...colour overrides] */
export const OUTFITS = [
  { id: 'dark_star_boy', name: 'Dark Star Boy', gender: 'm', skin: '#f0c5a5', slots: { hair: ['hair_emo'], upper: ['star_tee'], lower: ['baggy_black'], shoes: ['high_tops'], neck: ['chain_cross'], waist: ['chain_belt'], face: ['glasses_round', '#2a2a30'] } },
  { id: 'coquette_pink', name: 'Coquette Pink', gender: 'f', skin: '#f8dccb', slots: { hair: ['hair_long', '#e9b4d0', '#ff8fbf'], hat: ['bow_band'], upper: ['bow_crop'], lower: ['mini_skirt'], socks: ['thigh_highs', '#f6e9f0', '#ffc3da'], shoes: ['platforms'], neck: ['heart_pendant'], hairacc: ['heart_clips'] } },
  { id: 'casual_blazer', name: 'Casual Blazer', gender: 'm', skin: '#e2ab84', slots: { hair: ['hair_spiky', '#2b2118', '#4a3524'], upper: ['tee'], outer: ['blazer'], lower: ['slacks'], shoes: ['sneakers'], waist: ['belt'] } },
  { id: 'denim_corset', name: 'Denim & Corset', gender: 'f', skin: '#f0c5a5', slots: { hair: ['hair_wavy'], upper: ['floral_corset'], outer: ['denim_jacket'], lower: ['jeans'], shoes: ['boots'], neck: ['choker'], waist: ['belt', '#4a2c1a'] } },
  { id: 'grey_hoodie_star', name: 'Grey Hoodie + Star Jeans', gender: 'm', skin: '#c68a5c', slots: { hair: ['hair_buzz'], upper: ['hoodie'], lower: ['star_jeans'], shoes: ['sneakers', '#f4f4f8', '#2a2a32'], headphones: ['headphones'] } },
  { id: 'emo_girl', name: 'Emo Girl', gender: 'f', skin: '#f8dccb', slots: { hair: ['hair_long', '#14121a', '#8a3cff'], upper: ['crop_tank', '#1a1a22', '#ff4f9a'], lower: ['pleated_skirt', '#1c1c24', '#ff4f9a'], socks: ['knee_socks', '#1a1a22', '#ff4f9a'], shoes: ['boots'], neck: ['choker'], waist: ['chain_belt'], hairacc: ['x_clips'] } },
  { id: 'varsity_sport', name: 'Sporty', gender: 'm', skin: '#9a6240', slots: { hair: ['hair_afro'], upper: ['jersey'], lower: ['athletic_shorts'], socks: ['ankle_socks'], shoes: ['sneakers'], hat: ['cap'] } },
  { id: 'cozy_winter', name: 'Cozy Winter', gender: 'f', skin: '#e2ab84', slots: { hair: ['hair_pigtails', '#7b4a2a', '#e8517f'], hat: ['beanie'], upper: ['stripe_sweater', '#c9556a', '#f6efe6'], outer: ['cardigan', '#f6efe6', '#c9556a', '#f6efe6'], lower: ['leggings'], shoes: ['boots', '#4a2c1a', '#2a1a10'], neck: ['scarf'] } },
  { id: 'street_king', name: 'Street King', gender: 'm', skin: '#6b4129', slots: { hair: ['hair_mohawk'], upper: ['tee', '#e8e8ee'], outer: ['leather_jacket'], lower: ['cargo'], shoes: ['boots'], face: ['shades'], neck: ['layered'], hat: [] } },
  { id: 'angel_cutie', name: 'Angel Cutie', gender: 'f', skin: '#f8dccb', slots: { hair: ['hair_twinbuns'], hat: ['halo'], upper: ['cami'], lower: ['pleated_skirt', '#f6f6fb', '#ffc3da'], socks: ['knee_socks', '#f6f6fb', '#bfd8ff'], shoes: ['sneakers'], back: ['angel_wings'], neck: ['pearls'] } },
  { id: 'hero', name: 'Caped Hero', gender: 'm', skin: '#f0c5a5', slots: { hair: ['hair_spiky', '#16110c', '#3a2b1d'], upper: ['jersey', '#2a5ed6', '#f4f4f4'], lower: ['athletic_shorts', '#2a5ed6', '#f4f4f4'], back: ['cape'], face: ['mask'], shoes: ['boots', '#c4262e', '#17171c'], waist: ['belt', '#c4262e', '#f2c14e'] } },
  { id: 'witchy', name: 'Little Witch', gender: 'f', skin: '#e2ab84', slots: { hair: ['hair_bob', '#1c1428', '#3a2a5a'], hat: ['witch_hat'], upper: ['off_shoulder', '#2c1d4a', '#5a3a8a'], lower: ['mini_skirt', '#2c1d4a', '#f0b020'], socks: ['knee_socks', '#26232e', '#8a3cff'], shoes: ['platforms', '#17171c', '#f4f4f8'], back: ['cat_tail'] } },
];
export const outfitById = id => OUTFITS.find(o => o.id === id) || null;
