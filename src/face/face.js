// Face system: a 2D painted decal plane that is a CHILD of the avatar's head, driven by a keyable state object.
//
//  - metadata.face on the plane holds the state (style, strengths, adjustments, colours, effects). resolveBase(owner,'face') points at it,
//    so every numeric control is an ordinary timeline track and every style/colour is a step (discrete) track.
//  - an animation evaluator repaints the canvas texture whenever the evaluated state changes (scrubbing, playback, export).
//  - project save/load goes through registerProjectPart('faces').
import { MeshBuilder, StandardMaterial, DynamicTexture, Texture, Vector3, VertexBuffer, VertexData, Matrix } from 'babylon';
import { app, bus, status, fail } from '../core/app.js';
import { tag, byId, uniqueName, editorChildren, editorParent, kindOf, descendants, meshesOf, setParentKeepWorld, duplicateHooks } from '../scene/registry.js';
import { disposeNode } from '../scene/objects.js';
import { addKey, addValueKey, removeKeyAt, trackOf, tracksOf, hasKeyAt, addEvaluator, markDirty, resolveBase, getValue, setValue } from '../anim/tracks.js';
import { registerProjectPart } from '../project/project.js';
import { drawFace, EYES, BROWS, MOUTHS, EFFECT_ORDER, clamp } from './face-draw.js';
import {
  defaultState, resolveFace, getPreset, allPresets, getUserPresets, setUserPresets, bakePreset, KEY_GROUPS, isStringKey, isValidPath, defaultValueOf,
  PARAMS, PARAM_BY_KEY, STRENGTH_PARAMS, EXTRA_PARAMS, BUILTIN_PRESETS, PRESET_CATEGORIES,
} from './face-model.js';

export const TEX_SIZE = 512;
const faces = new Map();          // headId -> face node
export const allFaces = () => [...faces.values()].filter(n => !n.isDisposed());
let presetVersion = 0;

/* ------------------------------------------------------------------ finding things */
const topAncestor = n => { let t = n; for (let p = editorParent(t); p; p = editorParent(t)) t = p; return t; };

/** Which mesh should carry the face for an arbitrary selection (character root, body part, head or any mesh). */
export function headOf(node) {
  if (!node) return null;
  const root = node.metadata?.parts ? node : (descendants(topAncestor(node)).find(n => n.metadata?.parts) || null);
  const partId = root?.metadata?.parts?.head; if (partId && byId(partId)) return byId(partId);
  if (node.getTotalVertices && node.metadata?.kind === 'mesh' && node.metadata?.part !== 'torso' && !node.metadata?.parts) { if (!root || node.metadata?.part === 'head') return node; }
  const meshes = meshesOf(root || node).filter(m => m.getTotalVertices() && m.metadata?.kind === 'mesh');
  const named = meshes.find(m => /head|face|skull/i.test(m.name)); if (named) return named;
  if (node.getTotalVertices && node.metadata?.kind === 'mesh') return node;
  if (meshes.length) { meshes.forEach(m => m.computeWorldMatrix(true)); return meshes.sort((a, b) => b.getBoundingInfo().boundingBox.centerWorld.y - a.getBoundingInfo().boundingBox.centerWorld.y)[0]; }
  return null;
}
/** The face attached to a selection (the selected face itself, or the face on its character / head / mesh). */
export function faceOf(node) {
  if (!node) return null;
  if (kindOf(node) === 'face') return node;
  const direct = faces.get(node.metadata?.id); if (direct && !direct.isDisposed()) return direct;
  for (let n = node; n; n = editorParent(n)) {
    const f = descendants(n).find(d => kindOf(d) === 'face'); if (f) return f;
  }
  return null;
}
export const faceStateOf = f => f?.metadata?.face || null;

/* ------------------------------------------------------------------ geometry fit */
function measureHead(head, forward) {
  head.computeWorldMatrix(true);
  const pos = head.getVerticesData(VertexBuffer.PositionKind), M = head.getWorldMatrix();
  const up = new Vector3(0, 1, 0), right = Vector3.Cross(up, forward).normalize();
  let aMin = 1e9, aMax = -1e9, bMin = 1e9, bMax = -1e9, dMax = -1e9; const pts = [];
  const v = new Vector3();
  if (pos) for (let i = 0; i < pos.length; i += 3) {
    Vector3.TransformCoordinatesFromFloatsToRef(pos[i], pos[i + 1], pos[i + 2], M, v);
    const a = Vector3.Dot(v, right), b = Vector3.Dot(v, up), d = Vector3.Dot(v, forward);
    aMin = Math.min(aMin, a); aMax = Math.max(aMax, a); bMin = Math.min(bMin, b); bMax = Math.max(bMax, b); dMax = Math.max(dMax, d); pts.push(a, b, d);
  }
  if (!pts.length) { const bb = head.getBoundingInfo().boundingBox; const c = bb.centerWorld, e = bb.extendSizeWorld; return { right, up, a: Vector3.Dot(c, right), b: Vector3.Dot(c, up), W: e.x * 2, H: e.y * 2, d: Vector3.Dot(c, forward) + Math.max(e.x, e.y, e.z) }; }
  const ac = (aMin + aMax) / 2, bc = (bMin + bMax) / 2, W = aMax - aMin, H = bMax - bMin;
  let front = -1e9; for (let i = 0; i < pts.length; i += 3) if (Math.abs(pts[i] - ac) < W * 0.32 && Math.abs(pts[i + 1] - bc) < H * 0.32) front = Math.max(front, pts[i + 2]);
  return { right, up, a: ac, b: bc, W, H, d: front > -1e8 ? front : dMax };
}
/** Place (or re-place) the plane in front of the head, keeping it parented to the head. */
export function fitFace(face, head = byId(face.metadata.headId)) {
  if (!head) return;
  const rootNode = topAncestor(head); rootNode.computeWorldMatrix(true);
  const forward = Vector3.TransformNormal(new Vector3(0, 0, 1), rootNode.getWorldMatrix()).normalize();
  const m = measureHead(head, forward);
  const size = Math.min(m.W, m.H) * 0.96, eps = size * 0.006;
  const world = m.right.scale(m.a).add(new Vector3(0, m.b, 0)).add(forward.scale(m.d + eps));
  face.parent = null; face.rotationQuaternion = null;
  face.scaling.set(size, size, 1); face.position.copyFrom(world);
  face.rotation.set(0, Math.atan2(forward.x, forward.z) + Math.PI, 0);
  face.computeWorldMatrix(true);
  setParentKeepWorld(face, head);
  conformFace(face, head);
}

/** Wrap the decal onto the head's surface. A flat card sticks out past a rounded head and gets drawn over things that are
 * really in front of it; a skin-tight decal sorts by depth exactly like the head itself. */
const GRID = 32;
export function conformFace(face, head = byId(face.metadata.headId)) {
  const pos = head?.getVerticesData(VertexBuffer.PositionKind), idx = head?.getIndices(); if (!pos || !idx) return false;
  head.computeWorldMatrix(true); face.computeWorldMatrix(true);
  const HM = head.getWorldMatrix(), FM = face.getWorldMatrix(), inv = Matrix.Invert(FM);
  const fwd = Vector3.TransformNormal(new Vector3(0, 0, -1), FM).normalize();
  const side = Vector3.TransformNormal(new Vector3(1, 0, 0), FM), up = Vector3.TransformNormal(new Vector3(0, 1, 0), FM);
  const size = Math.min(side.length(), up.length()), eps = size * 0.006; side.normalize(); up.normalize();
  const world = []; const v = new Vector3();
  for (let i = 0; i < pos.length; i += 3) { Vector3.TransformCoordinatesFromFloatsToRef(pos[i], pos[i + 1], pos[i + 2], HM, v); world.push([Vector3.Dot(v, side), Vector3.Dot(v, up), Vector3.Dot(v, fwd)]); }
  // front-most head surface under a point of the decal (triangles seen from the front, in decal axes)
  const depthAt = (a, b) => {
    let best = -Infinity;
    for (let t = 0; t < idx.length; t += 3) {
      const p = world[idx[t]], q = world[idx[t + 1]], r = world[idx[t + 2]];
      const den = (q[1] - r[1]) * (p[0] - r[0]) + (r[0] - q[0]) * (p[1] - r[1]); if (Math.abs(den) < 1e-12) continue;
      const u = ((q[1] - r[1]) * (a - r[0]) + (r[0] - q[0]) * (b - r[1])) / den, w = ((r[1] - p[1]) * (a - r[0]) + (p[0] - r[0]) * (b - r[1])) / den;
      if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue;
      const d = u * p[2] + w * q[2] + (1 - u - w) * r[2]; if (d > best) best = d;
    }
    return best;
  };
  const positions = [], uvs = [], hit = [], indices = [], P = new Vector3();
  for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) {
    const x = i / GRID - 0.5, y = j / GRID - 0.5;
    Vector3.TransformCoordinatesFromFloatsToRef(x, y, 0, FM, P);
    const d = depthAt(Vector3.Dot(P, side), Vector3.Dot(P, up));
    hit.push(Number.isFinite(d)); uvs.push(x + 0.5, y + 0.5);
    if (Number.isFinite(d)) { const Q = Vector3.TransformCoordinates(P.add(fwd.scale(d + eps - Vector3.Dot(P, fwd))), inv); positions.push(Q.x, Q.y, Q.z); }
    else positions.push(x, y, 0);
  }
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    const a = j * (GRID + 1) + i, b = a + 1, c = b + GRID + 1, d = a + GRID + 1;
    if (hit[a] && hit[b] && hit[c] && hit[d]) indices.push(a, b, c, a, c, d);
  }
  if (!indices.length) return false; // nothing under it (moved off the head): keep the flat card
  const data = new VertexData(); Object.assign(data, { positions, uvs, indices, normals: positions.map((_, i) => (i % 3 === 2 ? -1 : 0)) });
  data.applyToMesh(face, true); face.refreshBoundingInfo();
  return true;
}

/* ------------------------------------------------------------------ drawing */
function repaint(face) {
  const tex = face.__tex; if (!tex) return;
  const st = face.metadata.face, ctx = tex.getContext();
  const pre = getPreset(st.style);
  drawFace(ctx, TEX_SIZE, resolveFace(st, pre));
  tex.update(true);
}
export function syncFace(face, force = false) {
  const st = face.metadata.face; if (!st) return;
  const sig = presetVersion + '|' + JSON.stringify(st);
  if (!force && face.__sig === sig) return;
  face.__sig = sig; repaint(face);
}
addEvaluator(() => { for (const f of faces.values()) if (!f.isDisposed()) syncFace(f); });

/* ------------------------------------------------------------------ create / remove */
function buildPlane(head, state, xf) {
  const name = uniqueName(`${(topAncestor(head).name || head.name).trim()} Face`);
  const plane = MeshBuilder.CreatePlane(name, { size: 1 }, app.scene);
  const tex = new DynamicTexture(name + ' tex', { width: TEX_SIZE, height: TEX_SIZE }, app.scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  tex.hasAlpha = true; tex.anisotropicFilteringLevel = 8; tex.wrapU = Texture.CLAMP_ADDRESSMODE; tex.uScale = -1; tex.uOffset = 1; /* plane is seen from its back in this right-handed scene: un-mirror */ tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  const mat = new StandardMaterial(name + ' mat', app.scene);
  mat.diffuseTexture = tex; mat.emissiveTexture = tex; mat.opacityTexture = tex; mat.disableLighting = true; mat.backFaceCulling = true;
  mat.zOffset = 0; mat.zOffsetUnits = -1; mat.specularColor.set(0, 0, 0);
  // painted pixels write depth, so the face sorts with the rest of the scene instead of floating on top of it
  mat.transparencyMode = 3; /* alpha test and blend */ mat.alphaCutOff = 0.05; mat.forceDepthWrite = true;
  plane.material = mat; plane.isPickable = false; plane.receiveShadows = false;
  plane.renderingGroupId = 0;
  tag(plane, 'face', { id: 'face-' + head.metadata.id, headId: head.metadata.id, face: state, order: app.counter });
  plane.__tex = tex;
  plane.parent = head;
  plane.metadata.onDelete = () => { faces.delete(head.metadata.id); tex.dispose(); mat.dispose(); markDirty(); };
  if (xf) { plane.position.copyFromFloats(...xf.pos); plane.rotationQuaternion = null; plane.rotation.copyFromFloats(...xf.rot); plane.scaling.copyFromFloats(...xf.scl); conformFace(plane, head); }
  else fitFace(plane, head);
  faces.set(head.metadata.id, plane); head.metadata.faceId = plane.metadata.id;
  return plane;
}
/** Attach a face to the head of `target` (character root / body part / any mesh). Re-uses an existing face. */
export function attachFace(target, { preset = 'smile', state = null, xf = null, quiet = false } = {}) {
  const head = headOf(target); if (!head) fail('Select a character or a mesh to put a face on.');
  let face = faces.get(head.metadata.id);
  if (face && !face.isDisposed()) { if (state) Object.assign(face.metadata.face, state); else if (preset) applyPreset(face, preset); syncFace(face, true); return face; }
  if (preset && !getPreset(preset) && !state) fail(`Unknown face preset “${preset}”.`);
  const st = Object.assign(defaultState(preset || 'smile'), state ? JSON.parse(JSON.stringify(state)) : {});
  st.fx = { ...defaultState().fx, ...(state?.fx || {}) };
  face = buildPlane(head, st, xf);
  syncFace(face, true); markDirty(); bus.emit('hierarchy');
  if (!quiet) status(`Face added to ${head.name}`);
  return face;
}
export function removeFace(face) { if (!face) fail('No face on this object.'); disposeNode(face); markDirty(); }
export function refitFace(face) { fitFace(face); syncFace(face, true); bus.emit('transform', face); }

/* ------------------------------------------------------------------ editing + keyframes */
const getPath = (st, path) => getValue(st, path);
const setPath = (st, path, v) => setValue(st, path, v);

/** Key one control. When the control has no track yet and the frame is after the start, the pre-change value is keyed at the range start
 * so the move actually animates from what the user saw instead of being constant from frame 0. */
export function keyPath(face, path, value, frame = app.frame, { interp, seed = true, prev } = {}) {
  if (!isValidPath(path)) fail(`Unknown face control “${path}”.`);
  const id = face.metadata.id, st = face.metadata.face, str = isStringKey(path);
  frame = Math.round(frame);
  if (value === undefined) value = getPath(st, path);
  if (seed && !trackOf(id, 'face', path) && frame > app.start) {
    const sv = prev !== undefined ? prev : (path.startsWith('fx.') ? defaultValueOf(path) : getPath(st, path));
    if (str) addValueKey(id, 'face', path, app.start, sv); else addKey(id, 'face', path, app.start, sv, interp);
  }
  if (str) addValueKey(id, 'face', path, frame, value); else addKey(id, 'face', path, frame, value, interp);
}
export const hasKey = (face, path, frame = app.frame) => !!face && hasKeyAt(face.metadata.id, 'face', path, frame);
export const unkeyPath = (face, path, frame = app.frame) => removeKeyAt(face.metadata.id, 'face', path, frame);

function coerce(path, v) {
  if (isStringKey(path)) {
    v = String(v ?? '');
    if (path === 'style' && !getPreset(v)) fail(`Unknown face preset “${v}”. Use face.list_presets.`);
    if (path === 'eyeStyle' && v && !EYES[v]) fail(`Unknown eye style “${v}”. Options: ${Object.keys(EYES).join(', ')}`);
    if (path === 'browStyle' && v && !BROWS[v]) fail(`Unknown brow style “${v}”. Options: ${Object.keys(BROWS).join(', ')}`);
    if (path === 'mouthStyle' && v && !MOUTHS[v]) fail(`Unknown mouth style “${v}”. Options: ${Object.keys(MOUTHS).join(', ')}`);
    if (['ink', 'iris', 'accent'].includes(path) && v && !/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v)) fail(`${path} must be a hex colour like #ff8800 (or empty to use the preset colour).`);
    return v;
  }
  const n = Number(v); if (!Number.isFinite(n)) fail(`“${path}” needs a number.`);
  return n;
}
/** Set one control (and key it when asked, or when auto-key is on and `autoKey` is true). */
export function setControl(face, path, value, { key = false, frame = app.frame, interp } = {}) {
  if (!isValidPath(path)) fail(`Unknown face control “${path}”.`);
  const st = face.metadata.face, prev = getPath(st, path); value = coerce(path, value);
  setPath(st, path, value);
  if (key) keyPath(face, path, value, frame, { interp, prev });
  syncFace(face); bus.emit('transform', face);
}
/** Set many controls at once: { eyeOpen: .5, 'fx.blush': 1, style: 'joy' }. */
export function setControls(face, values, opts = {}) { for (const [k, v] of Object.entries(values || {})) setControl(face, k, v, opts); }

/** Switch preset. Unless keepAdjustments, per-part overrides/offsets/colours/effects are reset so the preset appears exactly as designed. */
export function applyPreset(face, id, { keepAdjustments = false, key = false, frame = app.frame, interp } = {}) {
  const pre = getPreset(id); if (!pre) fail(`Unknown face preset “${id}”. Use face.list_presets.`);
  const st = face.metadata.face, prev = st.style;
  if (!keepAdjustments) {
    const d = defaultState(id), keep = ['scale', 'x', 'y', 'rot', 'opacity', 'lineWidth', 'strength', 'eyeStrength', 'browStrength', 'mouthStrength', 'fxStrength'];
    for (const k of Object.keys(d)) if (!keep.includes(k) && k !== 'fx') st[k] = d[k];
    st.fx = { ...d.fx };
  }
  st.style = id;
  if (key) keyPath(face, 'style', id, frame, { prev, interp });
  syncFace(face); bus.emit('transform', face);
}

/** Key a group ('style','strength','eyes','brows','mouth','effects','transform','colors','all') or an explicit list of controls at a frame. */
export function keyControls(face, what = 'all', frame = app.frame, { interp } = {}) {
  let paths;
  if (Array.isArray(what)) paths = what;
  else if (what === 'all') paths = Object.values(KEY_GROUPS).flat().filter(p => !p.startsWith('fx.') || face.metadata.face.fx[p.slice(3)] || trackOf(face.metadata.id, 'face', p));
  else if (KEY_GROUPS[what]) paths = KEY_GROUPS[what]; else fail(`Unknown key group “${what}”. Use one of: ${Object.keys(KEY_GROUPS).join(', ')}, all.`);
  for (const p of paths) keyPath(face, p, undefined, frame, { interp });
  return paths.length;
}

/** Batch authoring: [{frame, style?, params:{name:value}, interp?}] — keys without touching the live state first. Seeds untouched controls with their default at the range start. */
export function animateFace(face, keys, { seedDefaults = true } = {}) {
  let count = 0;
  for (const k of keys) {
    const frame = Math.round(k.frame ?? app.frame), interp = k.interp;
    const values = { ...(k.params || {}), ...(k.values || {}) };
    if (k.style || k.preset) values.style = k.style || k.preset;
    for (const key of ['eyeStyle', 'browStyle', 'mouthStyle', 'ink', 'iris', 'accent']) if (k[key] !== undefined) values[key] = k[key];
    if (k.effects) for (const [e, a] of Object.entries(k.effects)) values['fx.' + e] = a;
    for (const [path, v] of Object.entries(values)) {
      if (!isValidPath(path)) fail(`Unknown face control “${path}”.`);
      const val = coerce(path, v), id = face.metadata.id;
      if (seedDefaults && !trackOf(id, 'face', path) && frame > app.start) keyPath(face, path, defaultValueOf(path) ?? getPath(face.metadata.face, path), app.start, { interp, seed: false, prev: undefined });
      keyPath(face, path, val, frame, { interp, seed: false }); count++;
    }
  }
  markDirty(); return count;
}

/* ------------------------------------------------------------------ presets + helpers */
export function saveAsPreset(face, name) {
  name = String(name || '').trim(); if (!name) fail('Name the face first.');
  const id = 'custom-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const up = getUserPresets(); up[id] = bakePreset(face.metadata.face, id, name); setUserPresets(up); presetVersion++; bus.emit('faces'); return id;
}
export function deletePreset(id) { const up = getUserPresets(); if (!up[id]) fail('Only saved custom faces can be deleted.'); delete up[id]; presetVersion++; bus.emit('faces'); }
export function randomizeFace(face, seed = Math.random()) {
  let s = Math.floor(seed * 2 ** 31) || 7; const R = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296), pick = a => a[Math.floor(R() * a.length)];
  const pre = pick(allPresets()), st = face.metadata.face;
  applyPreset(face, pre.id);
  if (R() < 0.7) st.eyeStyle = pick(Object.keys(EYES)); if (R() < 0.6) st.browStyle = pick(Object.keys(BROWS)); if (R() < 0.7) st.mouthStyle = pick(Object.keys(MOUTHS));
  for (const k of ['eyeOpen', 'browRaise', 'browTilt', 'mouthCurve', 'mouthOpen', 'lookX', 'lookY']) st[k] = +((R() * 2 - 1) * 0.35).toFixed(2);
  const hue = Math.floor(R() * 360); st.iris = hslHex(hue, 80, 58); st.accent = hslHex((hue + 150) % 360, 85, 60);
  const fx = pick(EFFECT_ORDER); st.fx[fx] = 0.6 + R() * 0.5;
  syncFace(face); bus.emit('transform', face); return { preset: pre.id, eye: st.eyeStyle || pre.eye, brow: st.browStyle || pre.brow, mouth: st.mouthStyle || pre.mouth };
}
function hslHex(h, s, l) { s /= 100; l /= 100; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); return '#' + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join(''); }

export function faceInfo(face) {
  const st = face.metadata.face, pre = getPreset(st.style), r = resolveFace(st, pre);
  const tracks = tracksOf(face.metadata.id).filter(t => t.sub === 'face').map(t => ({ control: t.path, keys: t.k.map(k => ({ frame: k.f, value: k.v })) }));
  return { id: face.metadata.id, name: face.name, headId: face.metadata.headId, headName: byId(face.metadata.headId)?.name, preset: st.style, presetName: pre?.name, state: st,
    resolved: { eye: r.eye, brow: r.brow, mouth: r.mouth, pose: Object.fromEntries(Object.entries(r.p).map(([k, v]) => [k, +v.toFixed(3)])), effects: Object.fromEntries(Object.entries(r.fx).filter(([, v]) => v > 0.01).map(([k, v]) => [k, +v.toFixed(3)])) }, tracks };
}

/** Thumbnail / preview canvas for a state or preset id (used by the panel and the MCP preview tool). */
export function renderPreview(spec, size = 128, bg) {
  const state = typeof spec === 'string' ? defaultState(spec) : spec, pre = getPreset(state.style);
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const ctx = cv.getContext('2d');
  if (bg !== null) { ctx.fillStyle = bg || pre?.bg || '#f2c94c'; ctx.fillRect(0, 0, size, size); }
  const tmp = document.createElement('canvas'); tmp.width = tmp.height = size; drawFace(tmp.getContext('2d'), size, resolveFace(state, pre)); ctx.drawImage(tmp, 0, 0);
  return cv;
}

/* ------------------------------------------------------------------ duplicate + project persistence */
duplicateHooks.push(map => {
  for (const [src, clone] of map) { const f = faces.get(src.metadata?.id); if (f && !f.isDisposed() && clone.getTotalVertices) { try { attachFace(clone, { preset: null, state: f.metadata.face, quiet: true }); } catch (e) { console.warn('face duplicate', e); } } }
});
registerProjectPart('faces', {
  save: () => ({
    presets: getUserPresets(),
    faces: allFaces().map(n => ({ headId: n.metadata.headId, state: JSON.parse(JSON.stringify(n.metadata.face)), vis: n.isEnabled(false),
      xf: { pos: n.position.asArray(), rot: [n.rotation.x, n.rotation.y, n.rotation.z], scl: n.scaling.asArray() } })),
  }),
  load: d => {
    setUserPresets(d?.presets || {}); presetVersion++;
    for (const f of d?.faces || []) {
      const head = byId(f.headId); if (!head) continue;
      try { const n = attachFace(head, { preset: null, state: f.state, xf: f.xf, quiet: true }); if (f.vis === false) n.setEnabled(false); } catch (e) { console.warn('restore face', e); }
    }
    markDirty(); bus.emit('faces');
  },
  reset: () => { setUserPresets({}); presetVersion++; },
});
bus.on('range', () => {}); // (kept so tools that import this module always load it)

export { PARAMS, PARAM_BY_KEY, STRENGTH_PARAMS, EXTRA_PARAMS, KEY_GROUPS, BUILTIN_PRESETS, PRESET_CATEGORIES, allPresets, getPreset, EFFECT_ORDER, EYES, BROWS, MOUTHS };
export { EFFECTS } from './face-draw.js';
