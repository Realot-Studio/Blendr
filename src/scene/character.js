// The default character (assets/default-character.glb): the base body for the future avatar creator.
// Loaded through Babylon's glTF loader, its six parts are classified by their bounds, and can be auto-rigged
// (one Babylon bone per part, parts rigidly attached) so it can be posed, keyed and given IK like any rig.
import { Vector3 } from 'babylon';
import { app, bus, status, fail } from '../core/app.js';
import { meshesOf, tag, byId, setParentKeepWorld, worldPos } from './registry.js';
import { importFromBuffer } from './importers.js';
import { createArmature, addBone } from '../rig/rig.js';
import { captureRest } from '../rig/pose.js';
import { select } from './selection.js';

export const DEFAULT_CHARACTER_URL = 'assets/default-character.glb';
export const PART_NAMES = { head: 'Head', torso: 'Torso', armL: 'Left Arm', armR: 'Right Arm', legL: 'Left Leg', legR: 'Right Leg' };
let cache = null;

export async function loadDefaultCharacter({ position = [0, 0, 0], quiet = false, rig = false } = {}) {
  cache ||= await (await fetch(DEFAULT_CHARACTER_URL)).arrayBuffer();
  const root = await importFromBuffer(cache.slice(0), 'Character.glb', '.glb', { quiet: true });
  root.name = 'Character';
  groundAndCenter(root, position);
  classifyParts(root);
  root.metadata.isDefaultCharacter = true;
  if (rig) autoRigCharacter(root);
  if (!quiet) select(root);
  return root;
}

const bounds = m => { m.computeWorldMatrix(true); const b = m.getBoundingInfo().boundingBox; return { min: b.minimumWorld.clone(), max: b.maximumWorld.clone(), c: b.centerWorld.clone() }; };

const CHARACTER_HEIGHT = 1.8; // world units (the Sketchfab source is ~30 units tall)
function groundAndCenter(root, position) {
  const measure = () => {
    root.computeWorldMatrix(true);
    let min = new Vector3(1e9, 1e9, 1e9), max = new Vector3(-1e9, -1e9, -1e9);
    meshesOf(root).filter(m => m.getTotalVertices()).forEach(m => { const b = bounds(m); min = Vector3.Minimize(min, b.min); max = Vector3.Maximize(max, b.max); });
    return { min, max };
  };
  let { min, max } = measure();
  root.scaling.scaleInPlace(CHARACTER_HEIGHT / Math.max(1e-6, max.y - min.y));
  ({ min, max } = measure());
  root.position.addInPlace(new Vector3(position[0] - (min.x + max.x) / 2, position[1] - min.y, position[2] - (min.z + max.z) / 2));
  root.computeWorldMatrix(true);
}

/** Sort the six body meshes into head / torso / arms / legs (left = +X when the character faces +Z). */
export function classifyParts(root) {
  const ms = meshesOf(root).filter(m => m.getTotalVertices()).map(m => ({ m, ...bounds(m) }));
  if (ms.length !== 6) { root.metadata.parts = null; return null; }
  const byY = [...ms].sort((a, b) => a.c.y - b.c.y);
  const legs = byY.slice(0, 2), head = byY[5], mid = byY.slice(2, 5);
  const torso = [...mid].sort((a, b) => Math.abs(a.c.x) - Math.abs(b.c.x))[0];
  const arms = mid.filter(x => x !== torso);
  const lr = pair => [...pair].sort((a, b) => b.c.x - a.c.x); // +X first = Left
  const [legL, legR] = lr(legs), [armL, armR] = lr(arms);
  const parts = { head, torso, armL, armR, legL, legR };
  const out = {};
  for (const [k, v] of Object.entries(parts)) { v.m.name = PART_NAMES[k]; out[k] = v.m.metadata.id; v.m.metadata.part = k; }
  root.metadata.parts = out; return out;
}
export const partNode = (root, key) => byId(root.metadata.parts?.[key]);

/**
 * Build a compact humanoid hierarchy: one deform/control bone per body part plus a root.
 * All six body meshes are attached at anatomically useful pivots and keep their exact
 * world-space rest position. Coordinates are converted through the scaled character root;
 * this is important because the source GLB is much larger than the editor's 1.8-unit actor.
 */
export function autoRigCharacter(root) {
  if (!root.metadata.parts) fail('This model is not the default character (six body parts expected)');
  if (root.metadata.rigId) fail('The character is already rigged');

  const P = k => partNode(root, k), B = k => bounds(P(k));
  const t = B('torso'), h = B('head');
  const aL = B('armL'), aR = B('armR'), lL = B('legL'), lR = B('legR');

  // The armature sits at the character root's local origin. Every measured world point is
  // converted into this root's local coordinate space before creating the bone hierarchy.
  const rig = createArmature('Character Armature');
  rig.armature.parent = root;
  rig.armature.position.setAll(0);
  rig.armature.rotation.setAll(0);
  rig.armature.scaling.setAll(1);
  root.computeWorldMatrix(true);
  const worldToRoot = root.getWorldMatrix().clone().invert();
  const local = v => Vector3.TransformCoordinates(v, worldToRoot);
  const pt = (x, y, z) => local(new Vector3(x, y, z));
  const delta = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z];

  // Joint layout: bones run THROUGH the body parts (spine up the torso, limbs down the
  // middle of each arm/leg), so the viewer's spurs sit inside the mesh instead of forming
  // a "crown" from the pelvis to the shoulders.
  const th = t.max.y - t.min.y, hh = h.max.y - h.min.y;
  const shoulderY = Math.max(aL.max.y, aR.max.y);
  const hips      = pt(t.c.x, t.min.y - th * 0.08, t.c.z);          // Hips (root)
  const waist     = pt(t.c.x, t.min.y + th * 0.08, t.c.z);          // Torso: pivot just above the pelvis
  const chest     = pt(t.c.x, shoulderY, t.c.z);                    // Chest: shoulder line, parent of head + arms
  const neck      = pt(h.c.x, Math.max(h.min.y, shoulderY + hh * 0.05), h.c.z);
  const headTop   = pt(h.c.x, h.max.y, h.c.z);
  const shoulderL = pt(aL.c.x, aL.max.y, aL.c.z), handL = pt(aL.c.x, aL.min.y, aL.c.z);
  const shoulderR = pt(aR.c.x, aR.max.y, aR.c.z), handR = pt(aR.c.x, aR.min.y, aR.c.z);
  const hipL = pt(lL.c.x, lL.max.y, lL.c.z), footL = pt(lL.c.x, lL.min.y, lL.c.z);
  const hipR = pt(lR.c.x, lR.max.y, lR.c.z), footR = pt(lR.c.x, lR.min.y, lR.c.z);

  const mk = (name, parent, p, from, len) => addBone(rig, { name, parent, position: delta(p, from), quiet: true, visualLengthWorld: len });
  const rootBone = addBone(rig, { name: 'Hips', position: hips.asArray(), quiet: true, visualLengthWorld: 0.2 });
  const torso    = mk('Spine', rootBone, waist, hips, 0.35);
  const chestB   = mk('Chest', torso, chest, waist, 0.2);
  const head     = mk('Neck', chestB, neck, chest, 0.25);
  mk('Head Top', head, headTop, neck, 0.1);
  const armL = mk('Left Arm Bone', chestB, shoulderL, chest, 0.5);
  mk('Left Hand Tip', armL, handL, shoulderL, 0.1);
  const armR = mk('Right Arm Bone', chestB, shoulderR, chest, 0.5);
  mk('Right Hand Tip', armR, handR, shoulderR, 0.1);
  const legL = mk('Left Leg Bone', rootBone, hipL, hips, 0.6);
  mk('Left Foot Tip', legL, footL, hipL, 0.1);
  const legR = mk('Right Leg Bone', rootBone, hipR, hips, 0.6);
  mk('Right Foot Tip', legR, footR, hipR, 0.1);

  // Every body piece is parented to its corresponding bone without changing the visible rest pose.
  const attach = { head, torso, armL, armR, legL, legR };
  for (const [key, bone] of Object.entries(attach)) setParentKeepWorld(P(key), bone);
  captureRest(rig.bones);
  root.metadata.rigId = rig.id;
  bus.emit('hierarchy');
  status('Character rigged: spine, neck, arms and legs with bones running through each body part');
  return rig;
}
