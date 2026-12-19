// Pose tools: rest pose, reset, key pose, mirror.
import { app, bus, status } from '../core/app.js';
import { allBones, isBone, rigOf } from './rig.js';
import { addKey } from '../anim/tracks.js';
import { eulerize } from '../scene/registry.js';

export function captureRest(bones = allBones()) { bones.forEach(b => { b.metadata.rest = { p: b.position.asArray(), r: b.rotation.asArray(), s: b.scaling.asArray() }; if (b.hingePivotNode) b.hingePivotNode.metadata.rest = { p: b.hingePivotNode.position.asArray(), r: b.hingePivotNode.rotation.asArray(), s: b.hingePivotNode.scaling.asArray() }; }); }
export function resetPose(bones = allBones()) {
  bones.forEach(b => { const r = b.metadata.rest; if (r) { eulerize(b); b.position.copyFromFloats(...r.p); b.rotation.copyFromFloats(...r.r); b.scaling.copyFromFloats(...r.s); } const h = b.hingePivotNode, hr = h?.metadata?.rest; if (h && hr) { h.position.copyFromFloats(...hr.p); h.rotation.copyFromFloats(...hr.r); h.scaling.copyFromFloats(...hr.s); } });
  bus.emit('transform', app.selected); status('Pose reset');
}
export function keyPose(bones = allBones()) {
  bones.forEach(b => { const sub = b.hingePivotNode ? 'hinge' : ''; ['x', 'y', 'z'].forEach(a => addKey(b.metadata.id, sub, 'rotation.' + a)); });
  status('Pose keyed at frame ' + Math.round(app.frame));
}
export function mirrorPose(bones = allBones()) { bones.forEach(b => { eulerize(b); b.rotation.z *= -1; b.rotation.y *= -1; if (b.hingePivotNode) { b.hingePivotNode.rotation.z *= -1; b.hingePivotNode.rotation.y *= -1; } }); bus.emit('transform', app.selected); }
export function setXray(on) {
  app.scene.meshes.forEach(m => {
    if (!m.metadata?.ed || m.getTotalVertices() <= 0) return;
    let rigged = !!m.skeleton;
    for (let p = m.parent; !rigged && p; p = p.parent) rigged = isBone(p);
    if (!rigged) return;
    if (on) {
      if (m.metadata._rigXrayOriginalVisibility == null) m.metadata._rigXrayOriginalVisibility = m.visibility;
      m.visibility = 0.35;
    } else if (m.metadata._rigXrayOriginalVisibility != null) {
      m.visibility = m.metadata._rigXrayOriginalVisibility;
      delete m.metadata._rigXrayOriginalVisibility;
    }
  });
  app.xray = on;
}
