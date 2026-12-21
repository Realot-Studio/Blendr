// Software thumbnails for wardrobe items (front or back view on a little mannequin). Used by the Wardrobe panel and the preview sheet.
import { Batch, box, rasterize, shade } from './geo.js';
import { itemById, defaultColors, SLOTS } from './library.js';
import { paintAtlas, buildGeo, NOMINAL, NOMINAL_NORM, atlasSize, CELL_INDEX } from './shell.js';

const FIG = { head: [0, 0.755, 0.595], torso: [0, 0, 1], armL: [0.75, 0, 0.5], armR: [-0.75, 0, 0.5], legL: [0.25, -1, 0.5], legR: [-0.25, -1, 0.5] }; // centre x, y, scale (part width / torso width)
const HALF = { head: [0.2975, 0.315, 0.2975], torso: [0.5, 0.5, 0.25], armL: [0.25, 0.5, 0.25], armR: [0.25, 0.5, 0.25], legL: [0.25, 0.5, 0.25], legR: [0.25, 0.5, 0.25] };
const CROP = { head: [0, 0.9, 1.65], torso: [0, 0.1, 3.0], legs: [0, -1.1, 3.1], feet: [0, -1.55, 1.9], upper: [0, 0.1, 3.0] };
const cropFor = it => { const s = it.slot; if (['hair', 'hat', 'headphones', 'hairacc', 'face'].includes(s)) return CROP.head; if (s === 'lower') return [0, -0.6, 3.6]; if (s === 'socks') return [0, -1.1, 2.7]; if (s === 'shoes') return CROP.feet; if (s === 'neck') return [0, 0.55, 1.8]; if (s === 'waist') return [0, -0.2, 2.4]; return CROP.torso; };
const place = (b, partKey) => { const [cx, cy, sc] = FIG[partKey], o = new Batch(); const ip = []; for (let i = 0; i < b.p.length; i += 3) ip.push(b.p[i] * sc + cx, b.p[i + 1] * sc + cy, b.p[i + 2] * sc); o.p = ip; o.n = b.n; o.c = b.c; o.i = b.i; return o; };
const skinBody = skin => { const out = []; for (const k of Object.keys(HALF)) { const b = new Batch(); b.add(box(), { pos: FIG[k].slice(0, 2).concat(0), scl: HALF[k], color: skin }); out.push(b); } return out; };
const cache = new Map();
export function renderThumb(item, colors = defaultColors(item), size = 96, { view = null, skin = '#f0c5a5' } = {}) {
  const key = item.id + '|' + colors.join() + '|' + size + '|' + skin + '|' + view; if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d');
  const back = view ? view === 'back' : ['back'].includes(item.slot), [cx, cy, span] = cropFor(item), S = size / span, X = x => size / 2 + ((back ? -x : x) - (back ? -cx : cx)) * S, Y = y => size / 2 - (y - cy) * S;
  const bg = g.createLinearGradient(0, 0, 0, size); bg.addColorStop(0, '#2c3042'); bg.addColorStop(1, '#1c1f2b'); g.fillStyle = bg; g.fillRect(0, 0, size, size);
  const RO = { size, cx: back ? -cx : cx, cy, span, view: back ? 'back' : 'front' };
  const geo = buildGeo(item, colors, NOMINAL_NORM), batches = []; for (const [pk, b] of Object.entries(geo)) if (b && !b.empty) batches.push(place(b, pk)); if (geo.legL && !geo.legR) batches.push(place(geo.legL, 'legR'));
  rasterize(g, batches, { ...RO, facing: 'back' });
  rasterize(g, skinBody(skin), RO);
  if (!back && item.slot !== 'face') { g.fillStyle = '#26262e'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(X(s * 0.105), Y(0.77), S * 0.022, S * 0.03, 0, 0, 6.3); g.fill(); } g.strokeStyle = '#26262e'; g.lineWidth = Math.max(1, S * 0.012); g.beginPath(); g.arc(X(0), Y(0.72), S * 0.07, 0.2, Math.PI - 0.2); g.stroke(); }
  // painted shells
  if (item.shell?.paint) for (const pk of ['legL', 'legR', 'torso', 'armL', 'armR']) {
    const kind = pk.startsWith('arm') ? 'arm' : pk.startsWith('leg') ? 'leg' : 'torso'; if (!item.shell.parts.includes(kind)) continue;
    const dims = { w: NOMINAL[pk].w, h: NOMINAL[pk].h, d: NOMINAL[pk].d }, at = paintAtlas(item, pk, colors, dims), { cw, ch } = atlasSize(dims); if (!at) continue;
    const [col, row] = CELL_INDEX[back ? 'back' : 'front'], [fx, fy, sc] = FIG[pk], k = item.shell.k[kind] || 1.04, w = sc * k, h = (dims.h / NOMINAL.torso.w) * k;
    g.save(); if (back) { g.translate(X(fx), 0); g.scale(-1, 1); g.translate(-X(fx), 0); }
    g.drawImage(at, col * cw, row * ch, cw, ch, X(fx - w / 2), Y(fy + h / 2), w * S, h * S); g.restore();
  }
  // geometry
  rasterize(g, batches, RO);
  cache.set(key, cv); return cv;
}
export const thumbDataUrl = (item, colors, size) => renderThumb(item, colors, size).toDataURL();
