// Camera cuts (shot list) and Track-To constraints, evaluated after the Babylon timeline.
import { app, bus, status } from '../core/app.js';
import { byId, aim, worldPos } from '../scene/registry.js';
import { addEvaluator } from './tracks.js';

export const cuts = [];          // [{f, cam: nodeId}]
export const looks = [];         // [{obj: nodeId, target: nodeId}]
export const activeCamNode = () => byId(app.activeCamId);

export function setActiveCamera(node) {
  app.activeCamId = node?.metadata?.id || null;
  app.activeCam = node || null;
  if (app.camView) useActiveCameraForRender();
  bus.emit('active-camera', node);
}
export function useActiveCameraForRender() {
  const cam = app.activeCam?.metadata?.camera;
  app.scene.activeCamera = app.camView && cam ? cam : app.editorCam;
}

export function cutTo(node, f = Math.round(app.frame)) {
  const i = cuts.findIndex(c => c.f === f); if (i >= 0) cuts.splice(i, 1);
  cuts.push({ f, cam: node.metadata.id }); cuts.sort((a, b) => a.f - b.f);
  setActiveCamera(node); bus.emit('keys'); status(`Cut to ${node.name} at frame ${f}`);
}
export function removeCutNear(f = app.frame, tol = 3) {
  let best = null, bd = tol + 1; cuts.forEach(c => { const d = Math.abs(c.f - f); if (d < bd) { bd = d; best = c; } });
  if (!best) return false; cuts.splice(cuts.indexOf(best), 1); bus.emit('keys'); return true;
}
export function pruneCuts(ids) { const s = new Set(ids); for (let i = cuts.length - 1; i >= 0; i--) if (s.has(cuts[i].cam)) cuts.splice(i, 1); for (let i = looks.length - 1; i >= 0; i--) if (s.has(looks[i].obj) || s.has(looks[i].target)) looks.splice(i, 1); }

export function setTrackTo(node, target) {
  const i = looks.findIndex(l => l.obj === node.metadata.id); if (i >= 0) looks.splice(i, 1);
  if (target) looks.push({ obj: node.metadata.id, target: target.metadata.id });
}
export const trackTargetOf = node => byId(looks.find(l => l.obj === node.metadata.id)?.target);

addEvaluator(frame => {
  let cur = null; for (const c of cuts) if (c.f <= frame) cur = c;
  if (cur) { const n = byId(cur.cam); if (n && n !== app.activeCam) setActiveCamera(n); }
  applyLooks();
});
export function applyLooks() {
  for (const l of looks) { const o = byId(l.obj), t = byId(l.target); if (o && t) aim(o, worldPos(t)); }
}
export function serializeCuts() { return { cuts: cuts.map(c => ({ ...c })), looks: looks.map(l => ({ ...l })), active: app.activeCamId }; }
export function restoreCuts(d) { cuts.length = 0; looks.length = 0; (d?.cuts || []).forEach(c => cuts.push({ ...c })); (d?.looks || []).forEach(l => looks.push({ ...l })); app.activeCamId = d?.active || null; app.activeCam = byId(app.activeCamId); }
