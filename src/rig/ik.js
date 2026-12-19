// IK chains solved with CCD on the bone TransformNodes after the Babylon timeline has been evaluated. A chain is
// tip bone -> N parents. A target locator is created for it so the Babylon gizmos can drag it.
import { Quaternion, Vector3, TransformNode } from 'babylon';
import { app, bus, status, fail } from '../core/app.js';
import { byId } from '../scene/registry.js';
import { isBone, addBoneTarget } from './ik-target.js';
import { addEvaluator, addKey, deleteTracksOf, go } from '../anim/tracks.js';
import { eulerize, worldPos } from '../scene/registry.js';
import { select } from '../scene/selection.js';

export const iks = []; // {tip, target, length, iterations, on, flip}

export function createIK(tip = app.selected, length = 3) {
  if (!isBone(tip)) fail('Select the tip bone of a limb first (hand / foot)');
  if (iks.some(c => c.tip === tip.metadata.id)) fail('This bone already has an IK chain');
  const target = addBoneTarget(tip);
  iks.push({ tip: tip.metadata.id, target: target.metadata.id, length: Math.max(1, length | 0), iterations: 12, on: true, flip: 1 });
  bus.emit('ik'); status(`IK created: ${tip.name} follows ${target.name}`);
  select(target); return iks[iks.length - 1];
}
export function removeIK(i) {
  const c = iks[i]; if (!c) return;
  const target = byId(c.target);
  deleteTracksOf([c.target]);
  if (target === app.selected) select(null);
  target?.dispose(false, true);
  iks.splice(i, 1); bus.emit('ik'); bus.emit('hierarchy');
}
export function pruneIK(ids) {
  const s = new Set(ids);
  for (let i = iks.length - 1; i >= 0; i--) {
    const c = iks[i];
    if (!s.has(c.tip) && !s.has(c.target)) continue;
    // If its bone is deleted independently, remove the external IK locator too.
    // When the target is already inside the subtree being deleted, its owner handles it.
    if (!s.has(c.target)) {
      const target = byId(c.target);
      deleteTracksOf([c.target]);
      if (target === app.selected) select(null);
      target?.dispose(false, true);
    }
    iks.splice(i, 1);
  }
  bus.emit('ik');
}

const tmpQ = new Quaternion();
function worldQ(n) { n.computeWorldMatrix(true); const q = new Quaternion(); n.getWorldMatrix().decompose(undefined, q, undefined); return q; }

export function solve(chain) {
  const tip = byId(chain.tip), target = byId(chain.target); if (!tip || !target || chain.on === false) return;
  const joints = []; let n = tip.parent; while (n && isBone(n) && joints.length < chain.length) { joints.push(n); n = n.parent; }
  const goal = worldPos(target);
  for (let it = 0; it < chain.iterations; it++) {
    for (const j of joints) {
      const jp = worldPos(j), tp = worldPos(tip);
      const a = tp.subtract(jp), b = goal.subtract(jp);
      if (a.lengthSquared() < 1e-9 || b.lengthSquared() < 1e-9) continue;
      a.normalize(); b.normalize();
      const axis = Vector3.Cross(a, b), s = axis.length(); if (s < 1e-6) continue;
      const ang = Math.atan2(s, Vector3.Dot(a, b)) * (chain.flip || 1);
      const dq = Quaternion.RotationAxis(axis.scale(1 / s), ang);
      const wq = worldQ(j), pq = j.parent ? worldQ(j.parent) : Quaternion.Identity();
      const nq = pq.invert().multiply(dq.multiply(wq));
      j.rotationQuaternion = null; j.rotation.copyFrom(nq.toEulerAngles());
    }
    if (Vector3.Distance(worldPos(tip), goal) < 0.002) break;
  }
}
addEvaluator(() => iks.forEach(solve));
/** Live solve while editing (not playing): lets the user drag an IK target and see the chain follow. */
export const solveLive = () => { if (!app.playing && !app.exporting && iks.length) iks.forEach(solve); };
export function flipIK(c) { c.flip = -(c.flip || 1); bus.emit('ik'); }
/** Bake the IK result into ordinary FK rotation keys over the playback range and switch the chain off. */
export function bakeToFK(c, step = 1) {
  const tip = byId(c.tip); if (!tip) throw new Error('IK tip bone no longer exists.');
  step = Math.max(1, Math.round(Number(step) || 1));
  const joints = []; let n = tip.parent; while (n && isBone(n) && joints.length < c.length) { joints.push(n); n = n.parent; }
  const keep = app.frame;
  for (let f = app.start; f <= app.end; f += step) { go(f, { emit: false }); joints.forEach(j => ['x', 'y', 'z'].forEach(a => addKey(j.metadata.id, '', 'rotation.' + a, f))); }
  c.on = false; go(keep); bus.emit('ik'); status('IK baked to FK keys');
  return { joints: joints.length, start: app.start, end: app.end, step };
}
