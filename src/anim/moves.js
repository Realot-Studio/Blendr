// Camera moves: generate keyframes on a camera proxy (smooth interpolation by default).
import { Vector3 } from 'babylon';
import { app, bus, status, fail, D2R } from '../core/app.js';
import { addKey } from './tracks.js';
import { aim, eulerOf, worldPos } from '../scene/registry.js';

export const MOVES = ['orbit', 'dolly_in', 'dolly_out', 'truck', 'crane_up', 'crane_down', 'pan', 'shake', 'push_to_target'];
function keyPose(n, f, interp) { const e = eulerOf(n), id = n.metadata.id;
  ['x', 'y', 'z'].forEach(a => { addKey(id, '', 'position.' + a, f, n.position[a], interp); addKey(id, '', 'rotation.' + a, f, e[a], interp); }); }

export function cameraMove(cam, type, { start = Math.round(app.frame), length = 72, target, amount = 1, interp = 'smooth' } = {}) {
  if (cam?.metadata?.kind !== 'camera') fail('Select a camera first');
  cam.rotationQuaternion = null; const tgt = target ? worldPos(target) : cam.position.add(forwardOf(cam).scale(8));
  const p0 = cam.position.clone(), e = start + length;
  const fwd = forwardOf(cam);
  const set = (pos, lookAt) => { cam.position.copyFrom(pos); aim(cam, lookAt || tgt); };
  const restore = () => { cam.position.copyFrom(p0); aim(cam, tgt); };
  aim(cam, tgt); keyPose(cam, start, interp);
  switch (type) {
    case 'orbit': { const rel = p0.subtract(tgt), r = Math.hypot(rel.x, rel.z), a0 = Math.atan2(rel.x, rel.z), N = 12;
      for (let i = 1; i <= N; i++) { const a = a0 + (i / N) * Math.PI * 0.5 * amount; set(new Vector3(tgt.x + Math.sin(a) * r, p0.y, tgt.z + Math.cos(a) * r)); keyPose(cam, Math.round(start + length * i / N), interp); } break; }
    case 'dolly_in': set(p0.add(fwd.scale(4 * amount))); keyPose(cam, e, interp); break;
    case 'dolly_out': set(p0.subtract(fwd.scale(4 * amount))); keyPose(cam, e, interp); break;
    case 'push_to_target': { const d = tgt.subtract(p0); set(p0.add(d.scale(0.6 * Math.min(1, amount)))); keyPose(cam, e, interp); break; }
    case 'truck': { const right = Vector3.Cross(Vector3.Up(), fwd).normalize(); set(p0.add(right.scale(-4 * amount)), tgt); keyPose(cam, e, interp); break; }
    case 'crane_up': set(p0.add(new Vector3(0, 4 * amount, 0))); keyPose(cam, e, interp); break;
    case 'crane_down': set(p0.add(new Vector3(0, -Math.min(p0.y - 0.3, 3 * amount), 0))); keyPose(cam, e, interp); break;
    case 'pan': { const rel = tgt.subtract(p0), a = Math.atan2(rel.x, rel.z) + 0.6 * amount; set(p0, p0.add(new Vector3(Math.sin(a), rel.y / Math.hypot(rel.x, rel.z || 1), Math.cos(a)).scale(8))); keyPose(cam, e, interp); break; }
    case 'shake': { for (let f = start + 2; f < e; f += 2) { cam.position.set(p0.x + (Math.random() - .5) * 0.08 * amount, p0.y + (Math.random() - .5) * 0.08 * amount, p0.z + (Math.random() - .5) * 0.04 * amount); aim(cam, tgt); keyPose(cam, f, 'linear'); } restore(); keyPose(cam, e, 'linear'); break; }
    default: fail('Unknown move ' + type);
  }
  restore(); bus.emit('transform', cam); status(`${type} added (${length} frames)`);
}
function forwardOf(n) { n.computeWorldMatrix(true); return Vector3.TransformNormal(new Vector3(0, 0, -1), n.getWorldMatrix()).normalize(); }
