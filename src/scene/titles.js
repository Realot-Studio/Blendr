// Title cards and captions: Babylon planes with a DynamicTexture, parented to a camera so they stay in frame.
import { MeshBuilder, StandardMaterial, DynamicTexture, Mesh, Color3, Texture } from 'babylon';
import { app, status, fail, D2R } from '../core/app.js';
import { tag, uniqueName, emitHierarchy, byId } from './registry.js';
import { addKey } from '../anim/tracks.js';
import { select } from './selection.js';

const RATIO = 660 / 1400;
export function defaultCard(o = {}) { return { text: 'Title', subtitle: '', color: '#ffffff', background: '#101522', bgOpacity: 0.85, font: 'Arial', fontSize: 76, subSize: 30, align: 'center', ...o }; }

export function drawCard(mesh) {
  const cfg = mesh.metadata.title, t = mesh.material.diffuseTexture, c = t.getContext(), W = 1400, H = 660;
  c.clearRect(0, 0, W, H);
  if (cfg.bgOpacity > 0) { c.globalAlpha = cfg.bgOpacity; c.fillStyle = cfg.background; c.fillRect(0, 0, W, H); c.globalAlpha = 1; }
  c.textBaseline = 'middle'; c.textAlign = cfg.align; const x = cfg.align === 'left' ? 90 : cfg.align === 'right' ? W - 90 : W / 2;
  c.fillStyle = cfg.color; c.font = `700 ${cfg.fontSize}px ${cfg.font}, sans-serif`;
  const lines = String(cfg.text).split('\n'), lh = cfg.fontSize * 1.15, total = lines.length * lh + (cfg.subtitle ? cfg.subSize * 1.6 : 0);
  lines.forEach((l, i) => { c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 12; c.fillText(l, x, H / 2 - total / 2 + lh / 2 + i * lh); });
  if (cfg.subtitle) { c.shadowBlur = 0; c.font = `400 ${cfg.subSize}px ${cfg.font}, sans-serif`; c.globalAlpha = 0.85; c.fillText(cfg.subtitle, x, H / 2 + total / 2 - cfg.subSize * 0.6); c.globalAlpha = 1; }
  t.update(true);
}

function makeCard(name, cfg, width) {
  const m = MeshBuilder.CreatePlane(uniqueName(name), { width, height: width * RATIO, sideOrientation: Mesh.FRONTSIDE }, app.scene);
  const mat = new StandardMaterial(m.name + ' mat', app.scene), tex = new DynamicTexture(m.name + ' tex', { width: 1400, height: 660 }, app.scene, true);
  tex.hasAlpha = true; mat.diffuseTexture = tex; mat.emissiveTexture = tex; mat.opacityTexture = tex; mat.disableLighting = true; mat.backFaceCulling = false;
  mat.disableDepthWrite = true; mat.useAlphaFromDiffuseTexture = true; m.material = mat; m.renderingGroupId = 2; m.alwaysSelectAsActiveMesh = true;
  tag(m, 'title', { title: cfg, width, order: app.counter }); m.isPickable = true; drawCard(m); return m;
}
function fadeKeys(m, s, e, fade) {
  fade = Math.max(1, fade | 0); const id = m.metadata.id;
  addKey(id, '', 'visibility', Math.max(0, s - 1), 0, 'linear'); addKey(id, '', 'visibility', s + fade, 1, 'smooth');
  addKey(id, '', 'visibility', e - fade, 1, 'linear'); addKey(id, '', 'visibility', e, 0, 'smooth');
}
function frameSize(cam, d) { const vh = 2 * d * Math.tan((cam.fov || 0.87) / 2), vw = vh * (app.res[0] / app.res[1]); return { vw, vh }; }

export function addTitle(o = {}) {
  const camNode = o.camera ? byId(o.camera) : app.activeCam; if (!camNode?.metadata?.camera) fail('Add a camera first (titles attach to a camera)');
  const d = 5, { vw, vh } = frameSize(camNode.metadata.camera, d), full = o.fullscreen !== false;
  const cfg = defaultCard({ text: o.text || 'Title', subtitle: o.subtitle || '', bgOpacity: full ? (o.background_opacity ?? 0.9) : 0 });
  const m = makeCard('Title', cfg, full ? vw * 1.01 : Math.min(7, vw * 0.8));
  m.parent = camNode; m.position.set(0, 0, -d); m.rotation.set(0, 0, 0);
  if (o.start != null && o.end != null) fadeKeys(m, Math.round(o.start), Math.round(o.end), o.fade || 8);
  emitHierarchy(); select(m); return m;
}
export function addCaption(o = {}) {
  const camNode = o.camera ? byId(o.camera) : app.activeCam; if (!camNode?.metadata?.camera) fail('Captions attach to a camera. Add one first.');
  const d = 4, { vw, vh } = frameSize(camNode.metadata.camera, d), w = vw * 0.9;
  const m = makeCard('Caption', defaultCard({ text: o.text || 'Caption', fontSize: 64, bgOpacity: 0 }), w);
  m.parent = camNode; m.position.set(0, -vh * (o.y ?? 0.34), -d); m.rotation.set(0, 0, 0);
  const s = Math.round(o.start ?? app.frame), e = Math.round(o.end ?? s + 72); fadeKeys(m, s, e, o.fade || 5);
  emitHierarchy(); return m;
}
export function rebuildCardFromData(d) { const bb = d.meta.title; const w = d.scl ? 1 : 1; const width = d.meta.width || 7; const m = makeCard(d.name, bb, width); return m; }
