// Wardrobe engine: dresses a character (the six-part default avatar) with items from library.js.
//  - garments are painted SHELLS: a slightly inflated copy of each body part's own mesh with a 3x2 painted atlas (see paint.js)
//  - accessories are baked geometry (vertex colours) placed through a per-part frame (axis map + bounding box)
//  - everything lives as untagged child meshes of the body parts, so editor tools, outliner and saving never see them
//  - the state is a flat object on root.metadata.outfit ({upper:'tee', upper_c1:'#fff', …, skin:'#f0c5a5'}); every field is a
//    step-keyable string, exposed to the timeline as resolveBase(root,'outfit'); an evaluator rebuilds whatever changed.
import { Mesh, VertexData, VertexBuffer, StandardMaterial, DynamicTexture, Texture, Vector3, Color3, Matrix, Quaternion } from 'babylon';
import { app, bus, status, fail } from '../core/app.js';
import { byId, editorParent, descendants, duplicateHooks } from '../scene/registry.js';
import { addKey, addValueKey, addEvaluator, markDirty, trackOf, hasKeyAt, removeKeyAt, getValue, setValue, go } from '../anim/tracks.js';
import { registerProjectPart } from '../project/project.js';
import { SLOTS, ITEMS, itemById, itemsOf, defaultColors, SKINS, OUTFITS, outfitById, slotOf } from './library.js';
import { paintAtlas, buildGeo, atlasSize, CELL_INDEX, normDims } from './shell.js';

export { SLOTS, ITEMS, itemById, itemsOf, defaultColors, SKINS, OUTFITS, outfitById, slotOf };
export const PART_KEYS = ['head', 'torso', 'armL', 'armR', 'legL', 'legR'];
const KIND_PARTS = { torso: ['torso'], arm: ['armL', 'armR'], leg: ['legL', 'legR'], head: ['head'] };
const roots = new Set();

/* ------------------------------------------------------------------ finding things */
const topOf = n => { let t = n; for (let p = editorParent(t); p; p = editorParent(t)) t = p; return t; };
const partNodeOf = (root, key) => descendants(root).find(n => n.metadata?.part === key && n.getTotalVertices && n.getTotalVertices()) || null;
/** The default-character root for any selection (root, body part, or anything inside it). */
export function rootOf(node) {
  if (!node) return null;
  for (let n = node; n; n = editorParent(n)) if (n.metadata?.isDefaultCharacter || n.metadata?.outfit) return n;
  const t = topOf(node); return descendants(t).find(n => n.metadata?.isDefaultCharacter) || null;
}
export const outfitState = root => root?.metadata?.outfit || null;
const need = target => { const r = rootOf(target); if (!r) fail('Select the default character (or one of its body parts) first — the wardrobe fits its six-part body.'); if (!partNodeOf(r, 'torso')) fail('This character has no classified body parts, so it cannot be dressed.'); return r; };
export const allDressed = () => [...roots].filter(r => !r.isDisposed());

/* ------------------------------------------------------------------ frames (axis map + local bounding box per part) */
const UNIT = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
const PERMS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
function computeFrame(root, part) {
  root.computeWorldMatrix(true); part.computeWorldMatrix(true);
  const rw = root.getWorldMatrix(), pw = part.getWorldMatrix();
  const C = UNIT.map(u => Vector3.TransformNormal(u, rw).normalize()); // character right / up / forward in world
  const L = UNIT.map(u => Vector3.TransformNormal(u, pw).normalize()); // part local axes in world
  let best = null;
  for (const p of PERMS) { let s = 0; const sg = [1, 1, 1]; for (let c = 0; c < 3; c++) { const d = Vector3.Dot(C[c], L[p[c]]); s += Math.abs(d); sg[c] = d < 0 ? -1 : 1; } if (!best || s > best.s) best = { s, ax: p, sg }; }
  const P = part.getVerticesData(VertexBuffer.PositionKind), min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.length; i += 3) for (let c = 0; c < 3; c++) { const v = best.sg[c] * P[i + best.ax[c]]; if (v < min[c]) min[c] = v; if (v > max[c]) max[c] = v; }
  return { ax: best.ax, sg: best.sg, min, max };
}
export function framesOf(root, force = false) {
  const st = root.metadata; if (!force && st.outfitFrames && PART_KEYS.every(k => st.outfitFrames[k])) return st.outfitFrames;
  const f = {}; for (const k of PART_KEYS) { const p = partNodeOf(root, k); if (!p) fail(`Missing body part “${k}”.`); f[k] = computeFrame(root, p); }
  st.outfitFrames = f; return f;
}
const dimsOf = fr => ({ w: fr.max[0] - fr.min[0], h: fr.max[1] - fr.min[1], d: fr.max[2] - fr.min[2] });
const detOf = fr => { // determinant of the ch -> local map (negative = mirrors winding)
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; for (let c = 0; c < 3; c++) M[fr.ax[c]][c] = fr.sg[c];
  return M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]); };

/* ------------------------------------------------------------------ mesh builders */
let accMat = null;
const accessoryMaterial = () => {
  if (accMat && !accMat.getScene?.()?.isDisposed) return accMat;
  const m = new StandardMaterial('wardrobe-acc', app.scene); m.diffuseColor = new Color3(1, 1, 1); m.specularColor = new Color3(0.12, 0.12, 0.12); m.specularPower = 24; m.backFaceCulling = false; m.twoSidedLighting = true; m.emissiveColor = new Color3(0.06, 0.06, 0.06);
  return (accMat = m);
};
function finish(name, parent, vd, mat) {
  const m = new Mesh(name, app.scene); vd.applyToMesh(m); m.parent = parent; m.material = mat; m.isPickable = false; m.receiveShadows = false; m.metadata = { wardrobe: true };
  m.alwaysSelectAsActiveMesh = false; return m;
}
function shellMesh(part, fr, item, colors, kind, ref, key) {
  const P = part.getVerticesData(VertexBuffer.PositionKind), N = part.getVerticesData(VertexBuffer.NormalKind), I = part.getIndices(); if (!P || !I) return null;
  const { ax, sg, min, max } = fr, W = max[0] - min[0], H = max[1] - min[1], D = max[2] - min[2], c = [0, 1, 2].map(q => (min[q] + max[q]) / 2);
  const k = item.shell.k[kind] || 1.05, kk = [k, 1 + (k - 1) * 0.45, k], e = 0.004;
  const ch = i => [sg[0] * P[i * 3 + ax[0]], sg[1] * P[i * 3 + ax[1]], sg[2] * P[i * 3 + ax[2]]];
  const pos = [], nor = [], uv = [], idx = [];
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]], p = v.map(ch);
    const a = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], b = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], an = n.map(Math.abs);
    // dominant axis of the face normal (sign flipped when the mesh winding is mirrored)
    const sgn = detOf(fr) < 0 ? -1 : 1, q = an[0] >= an[1] && an[0] >= an[2] ? 0 : an[1] >= an[2] ? 1 : 2, dir = n[q] * sgn >= 0 ? 1 : -1;
    const cell = q === 0 ? (dir > 0 ? 'right' : 'left') : q === 1 ? (dir > 0 ? 'top' : 'bottom') : (dir > 0 ? 'front' : 'back');
    const [col, row] = CELL_INDEX[cell];
    for (let j = 0; j < 3; j++) {
      const pc = p[j]; let u, vt;
      switch (cell) {
        case 'front': u = (pc[0] - min[0]) / W; vt = (max[1] - pc[1]) / H; break;
        case 'back': u = (max[0] - pc[0]) / W; vt = (max[1] - pc[1]) / H; break;
        case 'right': u = (max[2] - pc[2]) / D; vt = (max[1] - pc[1]) / H; break;
        case 'left': u = (pc[2] - min[2]) / D; vt = (max[1] - pc[1]) / H; break;
        case 'top': u = (pc[0] - min[0]) / W; vt = (max[2] - pc[2]) / D; break;
        default: u = (pc[0] - min[0]) / W; vt = (pc[2] - min[2]) / D;
      }
      u = Math.min(1, Math.max(0, u)); vt = Math.min(1, Math.max(0, vt));
      uv.push((col + e + u * (1 - 2 * e)) / 3, 1 - (row + e + vt * (1 - 2 * e)) / 2);
      const o = [c[0] + (pc[0] - c[0]) * kk[0], c[1] + (pc[1] - c[1]) * kk[1], c[2] + (pc[2] - c[2]) * kk[2]], loc = [0, 0, 0]; for (let q2 = 0; q2 < 3; q2++) loc[ax[q2]] = sg[q2] * o[q2];
      pos.push(loc[0], loc[1], loc[2]);
      if (N) nor.push(N[v[j] * 3], N[v[j] * 3 + 1], N[v[j] * 3 + 2]);
      idx.push(idx.length);
    }
  }
  const vd = new VertexData(); vd.positions = pos; vd.indices = idx; vd.uvs = uv; if (N) vd.normals = nor; else { vd.normals = []; VertexData.ComputeNormals(pos, idx, vd.normals); }
  const dims = dimsOf(fr), { w, h } = atlasSize(dims);
  const tex = new DynamicTexture(`wd-${key}-tex`, { width: w, height: h }, app.scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  tex.hasAlpha = true; tex.wrapU = tex.wrapV = Texture.CLAMP_ADDRESSMODE; tex.anisotropicFilteringLevel = 4;
  paintAtlas(item, key.split(':')[1], colors, dims, { canvas: tex.getContext().canvas, ref }); tex.update(true);
  const mat = new StandardMaterial(`wd-${key}-mat`, app.scene); mat.diffuseTexture = tex; mat.useAlphaFromDiffuseTexture = true; mat.transparencyMode = 1; mat.alphaCutOff = 0.4; mat.backFaceCulling = false; mat.twoSidedLighting = true;
  mat.specularColor = new Color3(0.06, 0.06, 0.06); mat.emissiveColor = new Color3(0.2, 0.2, 0.2);
  const m = finish(`wd:${key}`, part, vd, mat); m.__disposeWith = [tex, mat]; return m;
}
function accessoryMesh(part, fr, batch, key) {
  const { ax, sg, min, max } = fr, W = max[0] - min[0], c = [0, 1, 2].map(q => (min[q] + max[q]) / 2), n = batch.p.length / 3;
  const pos = new Array(n * 3), nor = new Array(n * 3);
  for (let i = 0; i < n; i++) { for (let q = 0; q < 3; q++) { pos[i * 3 + ax[q]] = sg[q] * (c[q] + batch.p[i * 3 + q] * W); nor[i * 3 + ax[q]] = sg[q] * batch.n[i * 3 + q]; } }
  const idx = detOf(fr) < 0 ? batch.i.slice().reverse() : batch.i.slice();
  const vd = new VertexData(); vd.positions = pos; vd.normals = nor; vd.colors = batch.c; vd.indices = idx;
  const m = finish(`wd:${key}`, part, vd, accessoryMaterial()); m.hasVertexAlpha = false; return m;
}
const disposeMeshes = list => { for (const m of list || []) { try { m.__disposeWith?.forEach(x => x.dispose()); m.dispose(); } catch (e) { /* already gone */ } } };

/* ------------------------------------------------------------------ state */
const NONE = 'none';
/** Per-slot fine adjustment. x/y/z are fractions of the body part's width (right, up, front), rx/ry/rz degrees, s a size factor.
 *  Back items turn around the neck, everything else around the middle of its body part. */
export const OFFSETS = { ox: 0, oy: 0, oz: 0, rx: 0, ry: 0, rz: 0, s: 1 };
export function ensureState(root) {
  const m = root.metadata; if (!m.outfit) m.outfit = { skin: '' };
  for (const s of SLOTS) { if (m.outfit[s.id] == null) m.outfit[s.id] = NONE; for (let i = 1; i <= 3; i++) if (m.outfit[`${s.id}_c${i}`] == null) m.outfit[`${s.id}_c${i}`] = ''; }
  for (const s of SLOTS) for (const [k, v] of Object.entries(OFFSETS)) if (m.outfit[`${s.id}_${k}`] == null) m.outfit[`${s.id}_${k}`] = v;
  roots.add(root); return m.outfit;
}
const colorsOf = (st, slot, it) => { const d = defaultColors(it); return d.map((c, i) => st[`${slot}_c${i + 1}`] || c); };
const slotSig = (st, slot) => { const id = st[slot]; if (!id || id === NONE) return NONE; const it = itemById(id); return it ? id + '|' + colorsOf(st, slot, it).join() : NONE; };

function buildSlot(root, slot) {
  const st = root.metadata.outfit, id = st[slot], store = (root.__wd ||= {}), key = slot;
  disposeMeshes(store[key]); store[key] = [];
  const it = id && id !== NONE ? itemById(id) : null; if (!it || it.slot !== slot) return;
  const fr = framesOf(root), colors = colorsOf(st, slot, it), meshes = store[key], ref = dimsOf(fr.torso).w;
  if (it.shell?.paint) for (const kind of it.shell.parts) for (const pk of KIND_PARTS[kind]) {
    const part = partNodeOf(root, pk); if (!part) continue; const m = shellMesh(part, fr[pk], it, colors, kind, ref, `${slot}:${pk}`); if (m) meshes.push(m);
  }
  if (it.build) {
    const real = Object.fromEntries(PART_KEYS.map(k => [k, dimsOf(fr[k])])), geo = buildGeo(it, colors, normDims(real));
    for (const [pk, b] of Object.entries(geo)) { if (!b || b.empty) continue; const part = partNodeOf(root, pk); if (part) meshes.push(accessoryMesh(part, fr[pk], b, `${slot}:${pk}:g`)); }
  }
}
/** Apply a slot's offset as a transform on its meshes (cheap enough to animate: nothing is rebuilt). */
function placeSlot(root, slot) {
  const st = root.metadata.outfit, o = Object.fromEntries(Object.entries(OFFSETS).map(([k, v]) => [k, Number(st[`${slot}_${k}`] ?? v)]));
  for (const m of root.__wd?.[slot] || []) {
    const fr = root.metadata.outfitFrames?.[PART_KEYS.find(k => m.name.split(':')[2] === k)]; if (!fr) continue;
    const { ax, sg, min, max } = fr, W = max[0] - min[0], d = dimsOf(fr), c = [0, 1, 2].map(q => (min[q] + max[q]) / 2);
    const pivot = slot === 'back' ? [c[0], c[1] + d.h / 2, c[2] - d.d / 2] : c;
    const turn = ([x, y, z]) => { // z, then x, then y (positive rx swings the bottom of an item backwards)
      const [a, b, g] = [o.rx, o.ry, o.rz].map(v => v * Math.PI / 180); let C = Math.cos(g), S = Math.sin(g); [x, y] = [x * C - y * S, x * S + y * C];
      C = Math.cos(a); S = Math.sin(a); [y, z] = [y * C - z * S, y * S + z * C]; C = Math.cos(b); S = Math.sin(b); [x, z] = [x * C + z * S, -x * S + z * C]; return [x, y, z]; };
    const toLocal = v => { const l = [0, 0, 0]; for (let q = 0; q < 3; q++) l[ax[q]] = sg[q] * v[q]; return l; };
    const rows = [0, 1, 2].map(j => toLocal(turn([0, 1, 2].map(q => (ax[q] === j ? sg[q] * o.s : 0)))));
    const moved = turn(pivot.map(v => v * o.s)), t = toLocal([0, 1, 2].map(q => pivot[q] + [o.ox, o.oy, o.oz][q] * W - moved[q]));
    const M = Matrix.FromValues(rows[0][0], rows[0][1], rows[0][2], 0, rows[1][0], rows[1][1], rows[1][2], 0, rows[2][0], rows[2][1], rows[2][2], 0, t[0], t[1], t[2], 1);
    m.rotationQuaternion ||= new Quaternion(); M.decompose(m.scaling, m.rotationQuaternion, m.position);
  }
}
const baseColors = new WeakMap();
function applySkin(root, hex) {
  for (const k of PART_KEYS) { const p = partNodeOf(root, k), mat = p?.material; if (!mat || !('albedoColor' in mat)) continue;
    if (!baseColors.has(mat)) baseColors.set(mat, mat.albedoColor.clone());
    if (hex) { const c = Color3.FromHexString(hex).toLinearSpace(); mat.albedoColor.copyFrom(c); mat.emissiveColor = c.scale(0.55); } else { mat.albedoColor.copyFrom(baseColors.get(mat)); mat.emissiveColor = new Color3(0, 0, 0); } }
}
export function syncOutfit(root, force = false) {
  const st = root.metadata.outfit; if (!st) return;
  const sig = (root.__wdSig ||= {});
  for (const s of SLOTS) {
    const v = slotSig(st, s.id), place = Object.keys(OFFSETS).map(k => st[`${s.id}_${k}`]).join(), pk = s.id + '@';
    let rebuilt = false;
    if (force || sig[s.id] !== v) { sig[s.id] = v; rebuilt = true; try { buildSlot(root, s.id); } catch (e) { console.warn('wardrobe', s.id, e); } }
    if (rebuilt || sig[pk] !== place) { sig[pk] = place; placeSlot(root, s.id); }
  }
  const sk = 'skin|' + (st.skin || ''); if (force || sig.skin !== sk) { sig.skin = sk; applySkin(root, st.skin || ''); }
}
addEvaluator(() => { for (const r of roots) { if (r.isDisposed()) { roots.delete(r); continue; } syncOutfit(r); } });
const refresh = root => { syncOutfit(root); bus.emit('wardrobe', root); bus.emit('transform', root); };

/* ------------------------------------------------------------------ keyframes */
const offsetKey = p => SLOTS.some(s => p.startsWith(s.id + '_') && p.slice(s.id.length + 1) in OFFSETS);
export const isValidPath = p => p === 'skin' || offsetKey(p) || SLOTS.some(s => p === s.id || /^_c[1-3]$/.test(p.slice(s.id.length)) && p.startsWith(s.id));
export function keyPath(root, path, value, frame = app.frame, { prev } = {}) {
  if (!isValidPath(path)) fail(`Unknown wardrobe field “${path}”.`);
  const id = root.metadata.id, st = root.metadata.outfit; frame = Math.round(frame); if (value === undefined) value = getValue(st, path);
  const add = offsetKey(path) ? addKey : addValueKey; // offsets interpolate, items and colours step
  if (!trackOf(id, 'outfit', path) && frame > app.start) add(id, 'outfit', path, app.start, prev !== undefined ? prev : getValue(st, path));
  add(id, 'outfit', path, frame, value);
}
export const hasKey = (root, path, frame = app.frame) => !!root && hasKeyAt(root.metadata.id, 'outfit', path, frame);
export const unkeyPath = (root, path, frame = app.frame) => removeKeyAt(root.metadata.id, 'outfit', path, frame);
function setField(root, path, value, key, frame, interp) {
  const st = root.metadata.outfit, prev = st[path]; if (prev === value && !key) return false;
  st[path] = value; if (key) keyPath(root, path, value, frame, { prev }); return true;
}
const hex = c => { c = String(c || '').trim(); if (!c) return ''; if (!/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(c)) fail(`“${c}” is not a hex colour like #ff8800.`); return c.length === 4 ? '#' + [...c.slice(1)].map(x => x + x).join('') : c.toLowerCase(); };

/* ------------------------------------------------------------------ public editing API */
/** Put an item on a slot. colors: optional array (hex or '' for default) matching the item's colour list. */
export function equip(target, slotOrItem, itemId, colors, { key = false, frame = app.frame } = {}) {
  const root = need(target), st = ensureState(root); let slot = slotOrItem;
  if (itemId === undefined && itemById(slotOrItem)) { itemId = slotOrItem; slot = itemById(itemId).slot; }
  if (!slotOf(slot)) fail(`Unknown slot “${slot}”. Slots: ${SLOTS.map(s => s.id).join(', ')}`);
  if (itemId === null || itemId === NONE || itemId === '') return unequip(root, slot, { key, frame });
  const it = itemById(itemId); if (!it) fail(`Unknown item “${itemId}”. Use wardrobe.list_items.`); if (it.slot !== slot) fail(`“${itemId}” belongs to the “${it.slot}” slot, not “${slot}”.`);
  const cols = it.colors.map((c, i) => hex(colors?.[i]) || ''); // '' = item default
  const fields = [[slot, itemId], ...[1, 2, 3].map(i => [`${slot}_c${i}`, cols[i - 1] || ''])];
  for (const [p, v] of fields) setField(root, p, v, key, frame);
  refresh(root); return describe(root);
}
export function unequip(target, slot, { key = false, frame = app.frame } = {}) {
  const root = need(target), st = ensureState(root); if (!slotOf(slot)) fail(`Unknown slot “${slot}”.`);
  setField(root, slot, NONE, key, frame); refresh(root); return describe(root);
}
export function setColor(target, slot, index, color, { key = false, frame = app.frame } = {}) {
  const root = need(target); ensureState(root); if (!slotOf(slot)) fail(`Unknown slot “${slot}”.`);
  const i = Number(index); if (!(i >= 1 && i <= 3)) fail('Colour index is 1, 2 or 3 (see the item’s colour list).');
  setField(root, `${slot}_c${i}`, hex(color), key, frame); refresh(root); return describe(root);
}
export function setSkin(target, color, { key = false, frame = app.frame } = {}) {
  const root = need(target); ensureState(root); setField(root, 'skin', hex(color), key, frame); refresh(root); return describe(root);
}
/** Nudge / turn / resize whatever is worn in a slot: {x,y,z,rx,ry,rz,scale}; {reset:true} goes back to the default fit. */
export function setOffset(target, slot, values = {}, { key = false, frame = app.frame } = {}) {
  const root = need(target); ensureState(root); if (!slotOf(slot)) fail(`Unknown slot “${slot}”. Slots: ${SLOTS.map(s => s.id).join(', ')}`);
  const map = { x: 'ox', y: 'oy', z: 'oz', rx: 'rx', ry: 'ry', rz: 'rz', scale: 's' };
  for (const [name, k] of Object.entries(map)) {
    let v = values[name] ?? (values.reset ? OFFSETS[k] : undefined); if (v === undefined) continue;
    v = Number(v); if (!Number.isFinite(v)) fail(`${name} must be a number`); if (k === 's') v = Math.min(4, Math.max(0.1, v));
    setField(root, `${slot}_${k}`, v, key, frame);
  }
  refresh(root); return describe(root);
}
export function clearAll(target, { key = false, frame = app.frame } = {}) {
  const root = need(target), st = ensureState(root); for (const s of SLOTS) if (st[s.id] !== NONE) setField(root, s.id, NONE, key, frame); refresh(root); return describe(root);
}
const normSlotSpec = spec => Array.isArray(spec) ? { id: spec[0], colors: spec.slice(1) } : typeof spec === 'string' ? { id: spec, colors: [] } : spec ? { id: spec.item || spec.id, colors: spec.colors || [] } : { id: null, colors: [] };
/** Apply a whole outfit (id from OUTFITS, or {slots:{slot:'item'|['item',c1,c2,c3]|null}, skin, clear}) — optionally keyed at `frame`. */
export function applyOutfit(target, outfit, { key = false, frame = app.frame, clear = true } = {}) {
  const root = need(target), st = ensureState(root);
  const o = typeof outfit === 'string' ? outfitById(outfit) : outfit; if (!o) fail(`Unknown outfit “${outfit}”. Use wardrobe.list_outfits.`);
  const slots = o.slots || {}, doClear = o.clear ?? clear;
  for (const s of SLOTS) {
    const has = Object.prototype.hasOwnProperty.call(slots, s.id), spec = has ? normSlotSpec(slots[s.id]) : null;
    if (!has) { if (doClear && st[s.id] !== NONE) setField(root, s.id, NONE, key, frame); continue; }
    if (!spec.id) { setField(root, s.id, NONE, key, frame); continue; }
    const it = itemById(spec.id); if (!it) fail(`Unknown item “${spec.id}”.`); if (it.slot !== s.id) fail(`“${spec.id}” is a “${it.slot}” item, not “${s.id}”.`);
    setField(root, s.id, spec.id, key, frame); for (let i = 1; i <= 3; i++) setField(root, `${s.id}_c${i}`, hex(spec.colors?.[i - 1]) || '', key, frame);
  }
  if (o.skin !== undefined) setField(root, 'skin', hex(o.skin), key, frame);
  refresh(root); return describe(root);
}
/** Timeline helper: steps = [{frame, outfit?, slots?, skin?, clear?}] — every change becomes step keys on the timeline. */
export function animateOutfit(target, steps) {
  const root = need(target); ensureState(root); if (!Array.isArray(steps) || !steps.length) fail('steps must be a non-empty array of {frame, outfit|slots|skin}.');
  const back = app.frame;
  for (const s of [...steps].sort((a, b) => a.frame - b.frame)) { const base = s.outfit ? (typeof s.outfit === 'string' ? outfitById(s.outfit) : s.outfit) : { slots: s.slots || {}, clear: s.clear ?? false, skin: s.skin };
    if (!base) fail(`Unknown outfit “${s.outfit}”.`); applyOutfit(root, { ...base, ...(s.slots && s.outfit ? { slots: { ...base.slots, ...s.slots } } : {}), clear: base.clear ?? s.clear ?? true }, { key: true, frame: s.frame }); }
  go(back); refresh(root); return describe(root);
}
export function keyAll(target, { frame = app.frame } = {}) {
  const root = need(target), st = ensureState(root); for (const p of fieldPaths()) keyPath(root, p, st[p], frame, { prev: st[p] }); markDirty(); return describe(root);
}
export const fieldPaths = () => ['skin', ...SLOTS.flatMap(s => [s.id, `${s.id}_c1`, `${s.id}_c2`, `${s.id}_c3`, ...Object.keys(OFFSETS).map(k => `${s.id}_${k}`)])];
export function refit(target) { const root = need(target); ensureState(root); framesOf(root, true); syncOutfit(root, true); bus.emit('wardrobe', root); return describe(root); }

export function describe(root) {
  const st = root.metadata.outfit || {}; const out = { character: root.name, skin: st.skin || '(default)', equipped: {} };
  for (const s of SLOTS) { const id = st[s.id]; if (id && id !== NONE) { const it = itemById(id); out.equipped[s.id] = { item: id, name: it?.name, colors: it ? colorsOf(st, s.id, it) : [] };
    const off = Object.entries(OFFSETS).filter(([k, v]) => st[`${s.id}_${k}`] != null && st[`${s.id}_${k}`] !== v);
    if (off.length) out.equipped[s.id].offset = Object.fromEntries(off.map(([k]) => [{ ox: 'x', oy: 'y', oz: 'z', s: 'scale' }[k] || k, st[`${s.id}_${k}`]])); } }
  return out;
}
const G = g => ({ male: 'm', female: 'f', m: 'm', f: 'f' }[g] || 'all');
export const listItems = (slot, gender = 'all') => ((gender = G(gender)), 0) ||  (slot ? itemsOf(slot, gender) : ITEMS.filter(i => gender === 'all' || i.gender === 'u' || i.gender === gender)).map(i => ({ id: i.id, name: i.name, slot: i.slot, gender: i.gender === 'm' ? 'male' : i.gender === 'f' ? 'female' : 'unisex', colors: i.colors.map(([label, def]) => ({ label, default: def })) }));
export const listOutfits = (gender = 'all') => ((gender = G(gender)), 0) || OUTFITS.filter(o => gender === 'all' || o.gender === gender).map(o => ({ id: o.id, name: o.name, gender: o.gender === 'm' ? 'male' : 'female', items: Object.fromEntries(Object.entries(o.slots).map(([k, v]) => [k, v[0]])) }));

/* ------------------------------------------------------------------ duplicate + project persistence */
duplicateHooks.push(map => {
  for (const [src, clone] of map) { const st = src.metadata?.outfit; if (!st || !clone.metadata) continue;
    clone.metadata.outfit = JSON.parse(JSON.stringify(st)); if (src.metadata.outfitFrames) clone.metadata.outfitFrames = JSON.parse(JSON.stringify(src.metadata.outfitFrames));
    clone.metadata.isDefaultCharacter = true; try { ensureState(clone); syncOutfit(clone, true); } catch (e) { console.warn('wardrobe duplicate', e); } }
});
registerProjectPart('wardrobe', {
  save: () => ({ characters: allDressed().map(r => ({ id: r.metadata.id, state: JSON.parse(JSON.stringify(r.metadata.outfit)), frames: r.metadata.outfitFrames || null })) }),
  load: d => {
    for (const c of d?.characters || []) { const r = byId(c.id); if (!r) continue; r.metadata.outfit = c.state; if (c.frames) r.metadata.outfitFrames = c.frames;
      try { ensureState(r); syncOutfit(r, true); } catch (e) { console.warn('restore wardrobe', e); } }
    bus.emit('wardrobe');
  },
  reset: () => { for (const r of allDressed()) { for (const s of SLOTS) disposeMeshes(r.__wd?.[s.id]); r.__wd = {}; r.__wdSig = {}; applySkin(r, ''); } roots.clear(); },
});
