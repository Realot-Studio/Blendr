// Skinning: automatic weights from bone segments, normalisation/smoothing, and vertex-colour weight painting.
// Weights are stored in Babylon's MatricesIndices / MatricesWeights vertex buffers; Skeleton does the deformation.
import { VertexBuffer, Vector3, Matrix, PBRMaterial } from 'babylon';
import { app, bus, status, fail, clamp } from '../core/app.js';
import { rigOf, isBone } from './rig.js';
import { eulerize, emitHierarchy } from '../scene/registry.js';

/** Bone segments (head->tail) in armature-local space at the rest pose. */
function segments(rig) {
  const sk = rig.skeleton; sk.returnToRest(); sk.computeAbsoluteMatrices?.(true);
  rig.armature.computeWorldMatrix(true);
  return sk.bones.map((b, i) => {
    const m = b.getAbsoluteMatrix(); const head = m.getTranslation().clone();
    const kid = sk.bones.find(k => k.getParent() === b);
    const tail = kid ? kid.getAbsoluteMatrix().getTranslation().clone() : head.add(Vector3.TransformNormal(new Vector3(0, 0.35, 0), m));
    return { i, head, tail };
  });
}
const segDist = (p, h, t) => { const d = t.subtract(h), l2 = d.lengthSquared() || 1e-9; const u = clamp(Vector3.Dot(p.subtract(h), d) / l2, 0, 1); return Vector3.Distance(p, h.add(d.scale(u))); };

/** Bind a normal mesh to a rig with automatic weights. The mesh is re-parented to the armature (identity local transform). */
export function bindMesh(mesh, rig, { power = 3, influences = 3 } = {}) {
  if (!mesh?.getTotalVertices || !mesh.getTotalVertices()) fail('Select a mesh to bind');
  if (mesh.skeleton) fail('This mesh is already skinned');
  if (!rig?.skeleton.bones.length) fail('The armature has no bones yet');
  mesh.computeWorldMatrix(true); rig.armature.computeWorldMatrix(true);
  const toArm = mesh.getWorldMatrix().multiply(rig.armature.getWorldMatrix().clone().invert());
  mesh.bakeTransformIntoVertices(mesh.getWorldMatrix());           // vertices -> world
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind), n = pos.length / 3;
  const inv = rig.armature.getWorldMatrix().clone().invert();
  mesh.parent = rig.armature; mesh.position.setAll(0); mesh.rotation.setAll(0); mesh.rotationQuaternion = null; mesh.scaling.setAll(1);
  mesh.bakeTransformIntoVertices(inv);
  const P = mesh.getVerticesData(VertexBuffer.PositionKind);
  const segs = segments(rig), idx = new Float32Array(n * 4), w = new Float32Array(n * 4);
  const v = new Vector3();
  for (let i = 0; i < n; i++) {
    v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const d = segs.map(s => ({ i: s.i, d: segDist(v, s.head, s.tail) })).sort((a, b) => a.d - b.d).slice(0, Math.min(4, influences));
    let sum = 0; const ws = d.map(x => { const k = 1 / Math.pow(x.d + 0.02, power); sum += k; return k; });
    d.forEach((x, j) => { idx[i * 4 + j] = x.i; w[i * 4 + j] = ws[j] / sum; });
  }
  mesh.setVerticesData(VertexBuffer.MatricesIndicesKind, idx, true);
  mesh.setVerticesData(VertexBuffer.MatricesWeightsKind, w, true);
  mesh.numBoneInfluencers = 4;
  mesh.skeleton = rig.skeleton; mesh.alwaysSelectAsActiveMesh = true;
  mesh.metadata.skinned = true;
  emitHierarchy(); status(`Bound ${mesh.name} to ${rig.name} · ${rig.skeleton.bones.length} bones, automatic weights`);
}

export function unbindMesh(mesh) {
  if (!mesh.skeleton) return;
  mesh.skeleton = null; mesh.removeVerticesData?.(VertexBuffer.MatricesIndicesKind); mesh.removeVerticesData?.(VertexBuffer.MatricesWeightsKind);
  mesh.numBoneInfluencers = 0; mesh.metadata.skinned = false; emitHierarchy();
}

/** Normalise + clean weights so each vertex sums to 1. */
export function normalizeWeights(mesh) {
  const w = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind); if (!w) return;
  for (let i = 0; i < w.length; i += 4) {
    let s = w[i] + w[i + 1] + w[i + 2] + w[i + 3]; if (s < 1e-6) { w[i] = 1; s = 1; }
    for (let j = 0; j < 4; j++) w[i + j] /= s;
  }
  mesh.updateVerticesData(VertexBuffer.MatricesWeightsKind, w);
}
export function smoothWeights(mesh, passes = 1) {
  const idx = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind), w = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind), ind = mesh.getIndices(); if (!w) return;
  const n = w.length / 4, nb = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < ind.length; t += 3) for (let a = 0; a < 3; a++) { nb[ind[t + a]].add(ind[t + (a + 1) % 3]); nb[ind[t + a]].add(ind[t + (a + 2) % 3]); }
  for (let p = 0; p < passes; p++) {
    const out = new Float32Array(w.length), oi = new Float32Array(idx.length);
    for (let i = 0; i < n; i++) {
      const acc = new Map(), add = (j, k) => { for (let s = 0; s < 4; s++) if (w[j * 4 + s] > 0) acc.set(idx[j * 4 + s], (acc.get(idx[j * 4 + s]) || 0) + w[j * 4 + s] * k); };
      add(i, 2); nb[i].forEach(j => add(j, 1 / Math.max(1, nb[i].size) * 2));
      const top = [...acc].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, x) => s + x[1], 0) || 1;
      top.forEach(([b, k], s) => { oi[i * 4 + s] = b; out[i * 4 + s] = k / sum; });
    }
    w.set(out); idx.set(oi);
  }
  mesh.updateVerticesData(VertexBuffer.MatricesIndicesKind, idx); mesh.updateVerticesData(VertexBuffer.MatricesWeightsKind, w);
}

/* ---------------- weight painting ---------------- */
export const paint = { on: false, mesh: null, radius: 0.3, strength: 0.25, mode: 'add', saved: null };

export function weightOf(mesh, boneIndex) {
  const idx = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind), w = mesh.getVerticesData(VertexBuffer.MatricesWeightsKind);
  const out = new Float32Array(w.length / 4);
  for (let i = 0; i < out.length; i++) for (let s = 0; s < 4; s++) if (idx[i * 4 + s] === boneIndex) out[i] += w[i * 4 + s];
  return out;
}
export function refreshWeightColors() {
  const m = paint.mesh, b = app.lastBone?.metadata?.bone; if (!m || !b) return;
  const bi = m.skeleton.bones.indexOf(b), wv = weightOf(m, bi), col = new Float32Array(wv.length * 4);
  for (let i = 0; i < wv.length; i++) { const t = wv[i]; col.set([t, Math.max(0, 1 - Math.abs(t * 2 - 1)) * 0.8, 1 - t, 1], i * 4); }
  m.setVerticesData(VertexBuffer.ColorKind, col, true);
}
export function startPaint(mesh) {
  if (!mesh?.skeleton) fail('Select a skinned mesh (bind it to a rig first)');
  if (!isBone(app.lastBone)) fail('Select a bone to paint its weights');
  paint.mesh = mesh; paint.on = true;
  paint.saved = { unlit: mesh.material?.unlit, vc: mesh.useVertexColors, mat: mesh.material };
  if (mesh.material) { mesh.material.unlit = true; } mesh.useVertexColors = true; refreshWeightColors(); bus.emit('paint', true);
}
export function stopPaint() {
  const m = paint.mesh; if (m && paint.saved) { if (m.material) m.material.unlit = !!paint.saved.unlit; m.useVertexColors = !!paint.saved.vc; m.removeVerticesData?.(VertexBuffer.ColorKind); }
  paint.on = false; paint.mesh = null; bus.emit('paint', false);
}
/** Paint at a picked point given in world space. */
export function paintAt(worldPoint) {
  const m = paint.mesh, bone = app.lastBone?.metadata?.bone; if (!m || !bone) return;
  const bi = m.skeleton.bones.indexOf(bone); if (bi < 0) return;
  const inv = m.getWorldMatrix().clone().invert(), p = Vector3.TransformCoordinates(worldPoint, inv);
  const pos = m.getVerticesData(VertexBuffer.PositionKind), idx = m.getVerticesData(VertexBuffer.MatricesIndicesKind), w = m.getVerticesData(VertexBuffer.MatricesWeightsKind);
  const r = paint.radius, sign = paint.mode === 'sub' ? -1 : 1;
  for (let i = 0; i < pos.length / 3; i++) {
    const d = Math.hypot(pos[i * 3] - p.x, pos[i * 3 + 1] - p.y, pos[i * 3 + 2] - p.z); if (d > r) continue;
    const k = paint.strength * (1 - d / r) * sign;
    // find/assign slot
    let slot = -1; for (let s = 0; s < 4; s++) if (idx[i * 4 + s] === bi && w[i * 4 + s] > 0) slot = s;
    if (slot < 0) { let mn = 0; for (let s = 1; s < 4; s++) if (w[i * 4 + s] < w[i * 4 + mn]) mn = s; slot = mn; idx[i * 4 + slot] = bi; w[i * 4 + slot] = 0; }
    w[i * 4 + slot] = clamp(w[i * 4 + slot] + k, 0, 1);
    let sum = 0; for (let s = 0; s < 4; s++) sum += w[i * 4 + s];
    if (sum < 1e-6) { w[i * 4 + slot] = 1; sum = 1; }
    for (let s = 0; s < 4; s++) w[i * 4 + s] /= sum;
  }
  m.updateVerticesData(VertexBuffer.MatricesIndicesKind, idx); m.updateVerticesData(VertexBuffer.MatricesWeightsKind, w);
  refreshWeightColors();
}
