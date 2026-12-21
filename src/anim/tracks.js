// Keyframe model + playback. Tracks are plain data ({owner, sub, path, keys}); every change is compiled into a Babylon
// AnimationGroup (Animation / AnimationKeyInterpolation / Hermite tangents). Scrubbing, playback and rendering all call
// group.goToFrame(), so Babylon's own evaluator drives every animated property.
import { Animation, AnimationGroup, AnimationKeyInterpolation } from 'babylon';
import { app, bus, status, uid } from '../core/app.js';
import { byId } from '../scene/registry.js';
import { ease } from './easing.js';

export const tracks = new Map();            // id -> {id, owner, sub, path, k:[{f,v,i}]}
export const evaluators = [];               // fn(frame) run after Babylon evaluated the timeline (cuts, track-to, IK ...)
export const timeline = { interp: 'smooth', selKey: null };
let group = null, dirty = true, clockTarget = { t: 0 };

export const trackId = (owner, sub, path) => `${owner}|${sub || ''}|${path}`;
export const addEvaluator = fn => evaluators.push(fn);
export const markDirty = () => { dirty = true; bus.emit('keys'); };

/* ---- target resolution ---- */
export function resolveBase(owner, sub) {
  if (owner === 'film') return app.film;
  const n = byId(owner); if (!n) return null;
  if (!sub) return n;
  if (sub === 'light') return n.metadata.light;
  if (sub === 'camera') return n.metadata.camera;
  if (sub === 'material') return n.material || null;
  if (sub === 'ps') return n.metadata.ps || null;
  if (sub === 'opt') return n.metadata.opt || null;
  if (sub === 'title') return n.metadata.title || null;
  if (sub === 'meta') return n.metadata || null;
  if (sub === 'bone') return n.metadata.bone || null;
  if (sub === 'face') return n.metadata.face || null;
  if (sub === 'outfit') return n.metadata.outfit || null;
  if (sub === 'hinge') return n.hingePivotNode || null;
  if (sub === 'pivot') return n.__editorPivotWrapper || n.hingePivotNode || null;
  if (sub.startsWith('morph:')) return n.morphTargetManager?.getTarget(+sub.slice(6)) || null;
  return null;
}
export const getValue = (base, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), base);
export function setValue(base, path, v) { const p = path.split('.'), l = p.pop(); const o = p.reduce((a, k) => a[k], base); o[l] = v; }

/* ---- editing ---- */
export function addKey(owner, sub, path, f = app.frame, v, interp) {
  f = Math.round(f);
  const base = resolveBase(owner, sub); if (!base) return null;
  if (v === undefined) v = getValue(base, path);
  if (!Number.isFinite(v)) return null;
  const id = trackId(owner, sub, path);
  let t = tracks.get(id); if (!t) tracks.set(id, t = { id, owner, sub: sub || '', path, k: [] });
  if (t.k.length && typeof t.k[0].v !== 'number') throw new Error('This property already has discrete keys; remove them before creating numeric keys.');
  const e = t.k.find(k => k.f === f);
  if (e) { e.v = v; if (interp) e.i = interp; }
  else { t.k.push({ f, v, i: interp || timeline.interp }); t.k.sort((a, b) => a.f - b.f); }
  if (f > app.end) { app.end = f; bus.emit('range'); }
  markDirty(); return t;
}
/** Step-key arbitrary JSON-safe values (for example title strings and object labels). */
export function addValueKey(owner, sub, path, f = app.frame, v, interp = 'step') {
  f = Math.round(f);
  const base = resolveBase(owner, sub); if (!base) return null;
  if (v === undefined) v = getValue(base, path);
  if (typeof v !== 'string' && typeof v !== 'boolean' && v !== null) throw new Error('Discrete keyframes support text, booleans and null values.');
  const id = trackId(owner, sub, path);
  let t = tracks.get(id); if (!t) tracks.set(id, t = { id, owner, sub: sub || '', path, k: [] });
  const typeOfValue = v === null ? 'null' : typeof v;
  if (t.k.length && (t.k[0].v === null ? 'null' : typeof t.k[0].v) !== typeOfValue) throw new Error('A keyframe track cannot mix numeric and discrete value types.');
  const e = t.k.find(k => k.f === f);
  if (e) { e.v = v; e.i = 'step'; }
  else { t.k.push({ f, v, i: 'step' }); t.k.sort((a, b) => a.f - b.f); }
  if (f > app.end) { app.end = f; bus.emit('range'); }
  markDirty(); return t;
}
export function removeKeyAt(owner, sub, path, f = app.frame) {
  const id = trackId(owner, sub, path), t = tracks.get(id); if (!t) return false;
  f = Math.round(f); const n = t.k.length; t.k = t.k.filter(k => k.f !== f);
  if (!t.k.length) tracks.delete(id);
  if (t.k.length !== n) markDirty(); return t.k.length !== n;
}
export const hasKeyAt = (owner, sub, path, f = app.frame) => tracks.get(trackId(owner, sub, path))?.k.some(k => k.f === Math.round(f)) || false;
export const trackOf = (owner, sub, path) => tracks.get(trackId(owner, sub, path));
export function tracksOf(owner) { return [...tracks.values()].filter(t => t.owner === owner); }
export function deleteTracksOf(ownerIds) { const s = new Set(ownerIds); let c = 0; for (const [id, t] of tracks) if (s.has(t.owner)) { tracks.delete(id); c++; } if (c) markDirty(); }
export function clearTracks() { tracks.clear(); markDirty(); }
export function keySelected(node, which = ['position', 'rotation', 'scaling']) {
  if (!node) return;
  const sub = node.hingePivotNode ? 'hinge' : node.__editorPivotWrapper ? 'pivot' : '';
  which.forEach(p => ['x', 'y', 'z'].forEach(a => addKey(node.metadata.id, sub, `${p}.${a}`)));
}
export function deleteKeysAtFrame(owner, f = app.frame) {
  tracksOf(owner).forEach(t => removeKeyAt(t.owner, t.sub, t.path, f));
}
export const allTracks = () => [...tracks.values()];
export function sortTrack(t) { t.k.sort((a, b) => a.f - b.f); markDirty(); }

/* ---- compile into a Babylon AnimationGroup ---- */
function bakedKeys(t) {
  const out = [], ks = t.k;
  for (let n = 0; n < ks.length; n++) {
    const a = ks[n], b = ks[n + 1], prev = ks[n - 1];
    const key = { frame: a.f, value: a.v };
    if (prev && (prev.i || 'smooth') === 'smooth') key.inTangent = 0;
    if (b) {
      const m = a.i || 'smooth';
      if (m === 'smooth') key.outTangent = 0;
      else if (m === 'step') key.interpolation = AnimationKeyInterpolation.STEP;
    }
    out.push(key);
    if (b) {
      const m = a.i;
      if (m === 'bounce' || m === 'elastic' || m === 'custom') {
        const span = b.f - a.f, step = span > 240 ? 1 : 0.5;
        for (let f = a.f + step; f < b.f - 1e-6; f += step) out.push({ frame: f, value: a.v + (b.v - a.v) * ease(m, (f - a.f) / span) });
      }
    }
  }
  return out;
}

export function compile() {
  const scene = app.scene;
  if (group) { group.dispose(); group = null; }
  group = new AnimationGroup('Timeline', scene);
  for (const t of tracks.values()) {
    const base = resolveBase(t.owner, t.sub); if (!base || !t.k.length || typeof t.k[0].v !== 'number') continue;
    const a = new Animation(t.id, t.path, app.fps, Animation.ANIMATIONTYPE_FLOAT, Animation.ANIMATIONLOOPMODE_CONSTANT);
    a.setKeys(bakedKeys(t));
    group.addTargetedAnimation(a, base);
  }
  // hidden clock track keeps the group alive (and its frame range right) even when nothing is keyed
  const clock = new Animation('clock', 't', app.fps, Animation.ANIMATIONTYPE_FLOAT, Animation.ANIMATIONLOOPMODE_CONSTANT);
  clock.setKeys([{ frame: 0, value: 0 }, { frame: Math.max(1, app.end), value: 1 }]);
  group.addTargetedAnimation(clock, clockTarget);
  group.start(false, 1, 0, Math.max(1, app.end), false);
  group.pause();
  dirty = false;
}

export function go(frame, { emit = true } = {}) {
  frame = Math.max(0, frame);
  if (dirty || !group) compile();
  app.frame = frame;
  group.goToFrame(frame);
  for (const t of tracks.values()) {
    if (!t.k.length || typeof t.k[0].v === 'number') continue;
    const base = resolveBase(t.owner, t.sub); if (!base) continue;
    // Texture slots require rebuilding Babylon Texture objects; their side effects are handled by fields.js.
    if (t.sub === 'material' && t.path.startsWith('metadata.slots.')) continue;
    const value = evaluateValue(t, frame), before = getValue(base, t.path);
    if (before !== value) {
      setValue(base, t.path, value);
      if (t.path === 'name' && base.metadata?.bone) base.metadata.bone.name = value;
      if (t.path === 'name') bus.emit('hierarchy');
    }
  }
  evaluators.forEach(fn => fn(frame));
  if (emit) bus.emit('frame', frame);
}
export const goRounded = f => go(Math.round(f));

export function play() { if (app.playing) return; app.playing = true; if (app.frame >= app.end) go(app.start); bus.emit('transport'); }
export function pause() { if (!app.playing) return; app.playing = false; go(Math.round(app.frame)); bus.emit('transport'); }
export const togglePlay = () => (app.playing ? pause() : play());

/** Called once per rendered frame with Babylon's frame delta (seconds). */
export function tick(dt) {
  if (app.exporting) return;
  if (app.playing) {
    let f = app.frame + dt * app.fps;
    if (f > app.end) { if (app.loop) f = app.start + ((f - app.end) % Math.max(1, app.end - app.start)); else { f = app.end; app.playing = false; bus.emit('transport'); } }
    go(f);
  } else if (dirty) go(app.frame);
}

export function setRange(start, end) { app.start = Math.max(0, start | 0); app.end = Math.max(app.start + 1, end | 0); markDirty(); bus.emit('range'); }
export function setFps(fps) { app.fps = Math.max(1, Math.min(120, fps | 0 || 24)); markDirty(); bus.emit('range'); }
export function rebuildAfterSceneChange() { dirty = true; }
export function evaluateValue(t, f) {
  const k = t.k; if (!k.length) return 0; if (f <= k[0].f) return k[0].v; const m = k.length - 1; if (f >= k[m].f) return k[m].v;
  let i = 0; while (k[i + 1].f < f) i++; const a = k[i], b = k[i + 1];
  if (typeof a.v !== 'number' || typeof b.v !== 'number' || (a.i || 'smooth') === 'step') return f >= b.f ? b.v : a.v;
  return a.v + (b.v - a.v) * ease(a.i || 'smooth', (f - a.f) / (b.f - a.f));
}
export function serializeTracks() { return allTracks().map(t => ({ owner: t.owner, sub: t.sub, path: t.path, k: t.k.map(k => ({ f: k.f, v: k.v, i: k.i })) })); }
export function restoreTracks(list) {
  tracks.clear();
  (list || []).forEach(t => tracks.set(trackId(t.owner, t.sub, t.path), { id: trackId(t.owner, t.sub, t.path), owner: t.owner, sub: t.sub || '', path: t.path, k: t.k.map(k => ({ ...k })) }));
  markDirty();
}
