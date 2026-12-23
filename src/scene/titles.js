// Title cards: Babylon planes with a DynamicTexture, parented to a camera. A card is a box given in % of the frame
// (x, y = centre, w, h = size), so it can be any shape and re-fits itself when the lens or export resolution changes.
// Text wraps inside the box; fit 'shrink' never lets it overflow, 'fill' also grows it, 'none' keeps the font size.
// (Dialogue captions live on the timeline: see src/captions.)
import { MeshBuilder, StandardMaterial, DynamicTexture, Mesh, VertexBuffer } from 'babylon';
import { app, fail } from '../core/app.js';
import { tag, uniqueName, emitHierarchy, byId, allEditorNodes, kindOf } from './registry.js';
import { addKey } from '../anim/tracks.js';
import { select } from './selection.js';

const LEGACY = { w: 1400, h: 660 };
export function defaultCard(o = {}) { return { text: 'Title', subtitle: '', color: '#ffffff', background: '#101522', bgOpacity: 0.85, font: 'Arial', fontSize: 76, subSize: 30, align: 'center', fit: 'shrink', ...o }; }

const wrapLines = (c, text, maxW) => String(text).split('\n').flatMap(par => {
  const out = ['']; for (const word of par.split(' ')) { const next = out.at(-1) ? out.at(-1) + ' ' + word : word; if (out.at(-1) && c.measureText(next).width > maxW) out.push(word); else out[out.length - 1] = next; }
  return out;
});

export function drawCard(mesh) {
  const cfg = mesh.metadata.title, t = mesh.material.diffuseTexture, c = t.getContext(), { width: W, height: H } = t.getSize();
  c.clearRect(0, 0, W, H);
  if (cfg.bgOpacity > 0) { c.globalAlpha = cfg.bgOpacity; c.fillStyle = cfg.background; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
  c.textBaseline = 'middle'; c.textAlign = cfg.align;
  const pad = Math.min(W, H) * 0.06, maxW = W - pad * 2, maxH = H - pad * 2, x = cfg.align === 'left' ? pad : cfg.align === 'right' ? W - pad : W / 2;
  // font sizes are written against a 660 px tall card; custom boxes scale them with the frame instead
  const unit = cfg.w ? Math.min(app.res[0], app.res[1]) / 1080 * (W / Math.max(1, app.res[0] * cfg.w / 100)) : 1;
  let k = unit, lines, lh, total;
  const measure = () => {
    c.font = `700 ${cfg.fontSize * k}px "${cfg.font}", sans-serif`; lines = wrapLines(c, cfg.text, maxW); lh = cfg.fontSize * k * 1.15; total = lines.length * lh + (cfg.subtitle ? cfg.subSize * k * 1.6 : 0);
    const widest = Math.max(...lines.map(l => c.measureText(l).width));
    return widest <= maxW && total <= maxH;
  };
  if (cfg.fit === 'fill') { let lo = unit * 0.05, hi = unit * 40; for (let i = 0; i < 22; i++) { k = (lo + hi) / 2; measure() ? (lo = k) : (hi = k); } k = lo; measure(); }
  else for (let i = 0; i < 60 && !measure() && cfg.fit !== 'none'; i++) k *= 0.93;
  c.fillStyle = cfg.color; c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 12;
  lines.forEach((l, i) => c.fillText(l, x, H / 2 - total / 2 + lh / 2 + i * lh));
  if (cfg.subtitle) { c.shadowBlur = 0; c.font = `400 ${cfg.subSize * k}px "${cfg.font}", sans-serif`; c.globalAlpha = 0.85; c.fillText(cfg.subtitle, x, H / 2 + total / 2 - cfg.subSize * k * 0.6, maxW); c.globalAlpha = 1; }
  t.update(true);
}

function setTexture(m, width, height) {
  const mat = m.material, old = mat.diffuseTexture;
  if (old) { const s = old.getSize(); if (s.width === width && s.height === height) return false; old.dispose(); }
  const tex = new DynamicTexture(m.name + ' tex', { width, height }, app.scene, true); tex.hasAlpha = true;
  mat.diffuseTexture = tex; mat.emissiveTexture = tex; mat.opacityTexture = tex; return true;
}

/** Re-fit a card to its box and repaint it if anything changed (cheap when nothing did). */
export function layoutCard(m) {
  const cfg = m.metadata.title, camNode = m.parent, cam = camNode?.metadata?.camera;
  if (!m.__unit) { // a duplicated card: give it its own geometry and texture
    if (cfg.w) { m.makeGeometryUnique(); m.__unit = Float32Array.of(-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0); m.setVerticesData(VertexBuffer.PositionKind, m.__unit.slice(), true); }
    else m.__unit = new Float32Array(0);
    m.material.diffuseTexture = null; setTexture(m, LEGACY.w, LEGACY.h);
  }
  let sig = JSON.stringify(cfg);
  if (cfg.w && cam) sig += `|${cam.fov}|${app.res}|${m.position.z}`;
  if (m.__sig === sig) return;
  m.__sig = sig;
  if (cfg.w && cam) {
    const d = Math.max(0.2, -m.position.z), vh = 2 * d * Math.tan(cam.fov / 2), vw = vh * (app.res[0] / app.res[1]);
    const w = vw * cfg.w / 100, h = vh * cfg.h / 100, ox = (cfg.x - 50) / 100 * vw, oy = (50 - cfg.y) / 100 * vh;
    // geometry carries the size and offset, so the node's own position / scale stay free for animation
    m.updateVerticesData(VertexBuffer.PositionKind, m.__unit.map((v, i) => (i % 3 === 0 ? v * w + ox : i % 3 === 1 ? v * h + oy : v)));
    m.refreshBoundingInfo();
    const px = app.res[0] * cfg.w / 100, py = app.res[1] * cfg.h / 100, q = Math.min(2048 / Math.max(px, py), Math.max(1, 512 / Math.max(px, py)));
    setTexture(m, Math.max(16, Math.round(px * q)), Math.max(16, Math.round(py * q)));
  }
  drawCard(m);
}

function makeCard(name, cfg, width) {
  const h = width * LEGACY.h / LEGACY.w;
  const m = MeshBuilder.CreatePlane(uniqueName(name), { width: cfg.w ? 1 : width, height: cfg.w ? 1 : h, sideOrientation: Mesh.FRONTSIDE, updatable: true }, app.scene);
  m.__unit = Float32Array.from(m.getVerticesData(VertexBuffer.PositionKind));
  const mat = new StandardMaterial(m.name + ' mat', app.scene);
  mat.disableLighting = true; mat.backFaceCulling = false; mat.disableDepthWrite = true; m.material = mat; setTexture(m, LEGACY.w, LEGACY.h); mat.useAlphaFromDiffuseTexture = true;
  m.renderingGroupId = 2; m.alwaysSelectAsActiveMesh = true;
  tag(m, 'title', { title: cfg, width, order: app.counter }); m.isPickable = true; drawCard(m); return m;
}

export const cardBox = m => { const c = m.metadata.title; return c.w ? { x: c.x, y: c.y, width: c.w, height: c.h } : null; };
export function setCardBox(m, { x, y, width, height, fit, fontSize } = {}) {
  if (kindOf(m) !== 'title') fail('Select a title card first.');
  const c = m.metadata.title;
  if (!c.w) { c.x = 50; c.y = 50; c.w = 80; c.h = 30; m.position.x = 0; m.position.y = 0; m.scaling.set(1, 1, 1); } // convert an older fixed-size card
  const num = (v, lo, hi) => { const n = Number(v); if (!Number.isFinite(n)) fail('Box values must be numbers (percent of the frame).'); return +Math.min(hi, Math.max(lo, n)).toFixed(2); };
  if (x != null) c.x = num(x, -50, 150); if (y != null) c.y = num(y, -50, 150); if (width != null) c.w = num(width, 2, 200); if (height != null) c.h = num(height, 2, 200);
  if (fit != null) { if (!['shrink', 'fill', 'none'].includes(fit)) fail('fit must be shrink, fill or none'); c.fit = fit; }
  if (fontSize != null) c.fontSize = num(fontSize, 1, 800);
  layoutCard(m); return { ...cardBox(m), fit: c.fit, fontSize: c.fontSize };
}

function fadeKeys(m, s, e, fade) {
  fade = Math.max(1, fade | 0); const id = m.metadata.id;
  addKey(id, '', 'visibility', Math.max(0, s - 1), 0, 'linear'); addKey(id, '', 'visibility', s + fade, 1, 'smooth');
  addKey(id, '', 'visibility', e - fade, 1, 'linear'); addKey(id, '', 'visibility', e, 0, 'smooth');
}

export function addTitle(o = {}) {
  const camNode = o.camera ? byId(o.camera) : app.activeCam; if (!camNode?.metadata?.camera) fail('Add a camera first (titles attach to a camera)');
  const full = o.fullscreen !== false;
  const cfg = defaultCard({ text: o.text || 'Title', subtitle: o.subtitle || '', bgOpacity: full ? (o.background_opacity ?? 0.9) : 0,
    x: o.x ?? 50, y: o.y ?? 50, w: o.width ?? (full ? 101 : 70), h: o.height ?? (full ? 101 : 28), fit: o.fit || 'shrink' });
  const m = makeCard('Title', cfg, 7);
  m.parent = camNode; m.position.set(0, 0, -5); m.rotation.set(0, 0, 0);
  layoutCard(m);
  if (o.start != null && o.end != null) fadeKeys(m, Math.round(o.start), Math.round(o.end), o.fade || 8);
  emitHierarchy(); select(m); return m;
}
export function rebuildCardFromData(d) { return makeCard(d.name, d.meta.title, d.meta.width || 7); }

/** Called every rendered frame: keeps cards fitted and repaints keyed text / colours during playback and export. */
export function initTitles() { app.scene.onBeforeRenderObservable.add(() => { for (const n of allEditorNodes()) if (kindOf(n) === 'title') layoutCard(n); }); }
