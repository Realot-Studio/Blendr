// 2D image overlay clips on the movie timeline, rendered by Babylon `Layer`s so they appear in preview AND in exports.
import { Layer, Color4, Constants } from 'babylon';
import { app, bus, status, uid } from '../core/app.js';
import { assets } from '../scene/assets.js';
import { addEvaluator, go } from '../anim/tracks.js';
import { registerProjectPart } from '../project/project.js';

export const overlays = []; // {id,name,assetId,start,end(frames),fit,opacity,x,y,scale,order,visible,fadeIn,fadeOut(frames),trimIn}
export const overlayTrack = { visible: true, lock: false };
const layers = new Map(), imgs = new Map(); // id -> Layer / {w,h}
export const selection = { kind: null, id: null };
export const selectClip = (kind, id) => { selection.kind = kind; selection.id = id; bus.emit('clip-selection'); };

function ensureLayer(c) {
  let l = layers.get(c.id); if (l) return l; const a = assets.get(c.assetId); if (!a) return null;
  l = new Layer('ovl:' + c.id, a.url, app.scene, false); l.alphaBlendingMode = Constants.ALPHA_COMBINE; l.isEnabled = false; layers.set(c.id, l);
  const im = new Image(); im.onload = () => { imgs.set(c.id, { w: im.naturalWidth, h: im.naturalHeight }); update(); }; im.src = a.url; orderLayers(); return l;
}
function orderLayers() { // overlays (by order) below the film bars / fade layers
  const sc = app.scene, ov = overlays.slice().sort((a, b) => a.order - b.order).map(c => layers.get(c.id)).filter(Boolean);
  const rest = sc.layers.filter(l => !ov.includes(l)); const first = rest.filter(l => l.isBackground), last = rest.filter(l => !l.isBackground);
  sc.layers.length = 0; sc.layers.push(...first, ...ov, ...last);
}
export function addOverlay(assetId, start = Math.round(app.frame), frames = Math.round(app.fps * 3)) {
  const a = assets.get(assetId); if (!a || a.type !== 'image') throw new Error('Pick an imported image first (Assets tab)');
  const c = { id: uid('o'), name: a.name, assetId, start, end: start + frames, fit: 'contain', opacity: 1, x: 0, y: 0, scale: 1, order: overlays.length, visible: true, fadeIn: 0, fadeOut: 0 };
  overlays.push(c); ensureLayer(c); bus.emit('overlays'); selectClip('overlay', c.id); return c;
}
export function removeOverlay(id) { const i = overlays.findIndex(c => c.id === id); if (i < 0) return; layers.get(id)?.dispose(); layers.delete(id); overlays.splice(i, 1); bus.emit('overlays'); }
export function splitOverlay(c, frame = Math.round(app.frame)) {
  if (frame <= c.start || frame >= c.end) throw new Error('Put the playhead inside the clip to split it');
  const b = { ...c, id: uid('o'), start: frame, fadeIn: 0, order: overlays.length }; c.end = frame; c.fadeOut = 0; overlays.push(b); ensureLayer(b); bus.emit('overlays'); return b;
}
export function duplicateOverlay(c) { const b = { ...c, id: uid('o'), start: c.end, end: c.end + (c.end - c.start), order: overlays.length }; overlays.push(b); ensureLayer(b); bus.emit('overlays'); return b; }
export function reorderOverlay(c, dir) { const s = overlays.slice().sort((a, b) => a.order - b.order), i = s.indexOf(c), j = i + dir; if (j < 0 || j >= s.length) return; [s[i].order, s[j].order] = [s[j].order, s[i].order]; orderLayers(); bus.emit('overlays'); }

export function update(frame = app.frame) {
  const show = app.camView || app.exporting, aspect = app.res[0] / app.res[1];
  overlays.forEach(c => {
    const l = ensureLayer(c); if (!l) return;
    const on = show && overlayTrack.visible && c.visible && frame >= c.start && frame < c.end; l.isEnabled = on; if (!on) return;
    let al = c.opacity; if (c.fadeIn > 0) al *= Math.min(1, (frame - c.start) / c.fadeIn); if (c.fadeOut > 0) al *= Math.min(1, (c.end - frame) / c.fadeOut);
    l.color = new Color4(1, 1, 1, Math.max(0, Math.min(1, al)));
    const im = imgs.get(c.id) || { w: 1, h: 1 }, A = im.w / im.h; let sx = 1, sy = 1;
    if (c.fit !== 'stretch') { const contain = c.fit === 'contain'; const wide = A > aspect; if (wide === contain) { sx = 1; sy = aspect / A; } else { sx = A / aspect; sy = 1; } }
    l.scale.set(sx * c.scale, sy * c.scale); l.offset.set(c.x, c.y);
  });
}
addEvaluator(update);
['camera-view', 'overlays', 'range'].forEach(e => bus.on(e, () => update()));

registerProjectPart('overlays', {
  save: () => ({ track: { ...overlayTrack }, clips: overlays.map(c => ({ ...c })) }),
  load(d) { Object.assign(overlayTrack, d.track || {}); (d.clips || []).forEach(c => { overlays.push({ ...c }); ensureLayer(c); }); orderLayers(); bus.emit('overlays'); update(); },
  reset() { layers.forEach(l => l.dispose()); layers.clear(); overlays.length = 0; Object.assign(overlayTrack, { visible: true, lock: false }); },
});
