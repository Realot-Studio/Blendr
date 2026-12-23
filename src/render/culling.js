// "Render only what the camera sees" (like Blender's camera culling). Babylon already skips *drawing* off-screen meshes;
// this also drops off-screen particle effects from the draw and, when keepShadows is off, off-screen objects from the
// shadow maps. Applied around each rendered frame and undone straight after, so the scene itself never changes.
import { Vector3 } from 'babylon';
import { app } from '../core/app.js';
import { allEditorNodes, kindOf } from '../scene/registry.js';
import { registerProjectPart } from '../project/project.js';

export const culling = { enabled: false, keepShadows: true, margin: 0.15 };
export const cullStats = { frames: 0, skipped: 0 };
let undo = [];

function seen(center, radius, cam) {
  const v = Vector3.TransformCoordinates(center, cam.getViewMatrix(true)), depth = -v.z;
  const ty = Math.tan(cam.fov / 2) * (1 + culling.margin), tx = ty * app.engine.getAspectRatio(cam);
  return depth > -radius && depth - radius < cam.maxZ && Math.abs(v.x) <= Math.max(0, depth) * tx + radius * Math.hypot(1, tx) && Math.abs(v.y) <= Math.max(0, depth) * ty + radius * Math.hypot(1, ty);
}
export function cullToCamera() {
  restoreCulled();
  const cam = app.scene.activeCamera;
  if (!culling.enabled || !cam?.fov) return;
  cullStats.frames++;
  if (!culling.keepShadows) for (const m of app.scene.meshes) {
    const md = m.metadata || {};
    if (!m.isVisible || !m.isEnabled() || md.ui || md.kind === 'title' || m.skeleton || !m.getTotalVertices?.()) continue;
    m.computeWorldMatrix(true);
    const s = m.getBoundingInfo().boundingSphere;
    if (!seen(s.centerWorld, s.radiusWorld * 1.05, cam)) { m.isVisible = false; undo.push(() => (m.isVisible = true)); cullStats.skipped++; }
  }
  for (const n of allEditorNodes()) {
    if (kindOf(n) !== 'particles' || !n.__fx) continue;
    n.computeWorldMatrix(true);
    const spread = n.metadata.opt?.spread ?? 1, reach = Math.max(...n.__fx.layers.map(({ cfg }) => Math.hypot(cfg.box[0] * spread, cfg.box[2] * spread) + Math.max(cfg.power[1] * cfg.life[1], 3)));
    if (!seen(n.getAbsolutePosition(), Math.min(reach, 30), cam)) {
      for (const { ps } of n.__fx.layers) { const was = ps.layerMask; ps.layerMask = 0; undo.push(() => (ps.layerMask = was)); }
      cullStats.skipped++;
    }
  }
}
export function restoreCulled() { undo.forEach(f => f()); undo = []; }

registerProjectPart('culling', { save: () => ({ ...culling }), load: d => Object.assign(culling, d || {}), reset: () => Object.assign(culling, { enabled: false, keepShadows: true, margin: 0.15 }) });
