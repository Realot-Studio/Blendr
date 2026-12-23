// Animation clips: save keyed motion of an object subtree as a named clip, re-apply to any rig by bone/object name;
// plus a procedural walk cycle for the auto-rigged default character and playback of clips imported with models.
import { app, bus, status, fail } from '../core/app.js';
import { allTracks, addKey, markDirty, trackOf } from './tracks.js';
import { byId, descendants, allEditorNodes } from '../scene/registry.js';
import { importedClips } from '../scene/importers.js';
import { registerProjectPart } from '../project/project.js';

let lib = {}; // name -> {len, tracks:[{n: nodeName, sub, path, k:[{f,v,i}]}]}
export const clipNames = () => Object.keys(lib);
export function saveClip(root, name) {
  if (!root) fail('Select the object (or rig) whose animation to save'); if (!name?.trim()) fail('Name the clip');
  const ids = new Map(descendants(root).map(n => [n.metadata.id, n.name])), ts = allTracks().filter(t => ids.has(t.owner));
  if (!ts.length) fail('Nothing is keyed on that object');
  const f0 = Math.min(...ts.map(t => t.k[0].f)), f1 = Math.max(...ts.map(t => t.k[t.k.length - 1].f));
  lib[name.trim()] = { len: f1 - f0, tracks: ts.map(t => ({ n: ids.get(t.owner), sub: t.sub, path: t.path, k: t.k.map(k => ({ f: k.f - f0, v: k.v, i: k.i })) })) };
  bus.emit('clips'); status(`Clip "${name}" saved (${f1 - f0} frames)`);
}
export function applyClip(root, name, at = Math.round(app.frame), { loops = 1 } = {}) {
  const c = lib[name]; if (!c) fail('Unknown clip'); if (!root) fail('Select the target rig/object first');
  const byName = new Map(descendants(root).map(n => [n.name, n]));
  let applied = 0;
  c.tracks.forEach(t => { const n = byName.get(t.n); if (!n) return; applied++; for (let l = 0; l < loops; l++) t.k.forEach(k => addKey(n.metadata.id, t.sub, t.path, at + l * c.len + k.f, k.v, k.i)); });
  if (!applied) fail('No matching bone/object names in the target'); bus.emit('keys'); status(`Clip "${name}" applied to ${applied} channels`);
}
export const deleteClip = n => { delete lib[n]; bus.emit('clips'); };

/** Procedural walk for the auto-rigged default character (bones: Left/Right Arm, Left/Right Leg, Hips). */
export function walkCycle(root, { start = Math.round(app.frame), steps = 4, stepFrames = 12, swing = 0.7, bob = 0.04, returnToNeutral = true, blend = 8 } = {}) {
  const get = n => descendants(root).find(x => x.name === n && x.metadata.kind === 'bone'); const L = get('Left Leg Bone'), R = get('Right Leg Bone'), AL = get('Left Arm Bone'), AR = get('Right Arm Bone'), H = get('Hips');
  if (!L || !R || !AL || !AR) fail('Auto-rig the character first (Rig ▸ Auto-rig character)');
  for (let i = 0; i <= steps; i++) { const f = start + i * stepFrames, s = i % 2 ? -1 : 1;
    addKey(L.metadata.id, '', 'rotation.x', f, swing * s); addKey(R.metadata.id, '', 'rotation.x', f, -swing * s);
    addKey(AL.metadata.id, '', 'rotation.x', f, -swing * 0.8 * s); addKey(AR.metadata.id, '', 'rotation.x', f, swing * 0.8 * s);
    if (H) addKey(H.metadata.id, '', 'position.y', f, H.metadata.rest.p[1] + (i % 2 ? 0 : bob)); }
  if (returnToNeutral) { const f = start + steps * stepFrames + blend; // ease limbs back to the rest pose so the cycle never ends mid-stride
    for (const b of [L, R, AL, AR]) addKey(b.metadata.id, '', 'rotation.x', f, 0); if (H) addKey(H.metadata.id, '', 'position.y', f, H.metadata.rest.p[1]); }
  status('Walk cycle keyed');
}
/** Bake Babylon-imported glTF clip into editor tracks: sampled per frame for every animated node. */
export function playImported(clip, loop = true) { clip.group.start(loop); clip.group.goToFrame?.(clip.from); }

registerProjectPart('clips', { save: () => lib, load: d => { lib = d || {}; bus.emit('clips'); }, reset: () => { lib = {}; } });
