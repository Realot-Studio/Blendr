// Creating, duplicating, deleting and re-parenting editor objects (primitives, groups, empties).
import { MeshBuilder, TransformNode, Mesh, Vector3, Color3, StandardMaterial } from 'babylon';
import { app, bus, status, fail } from '../core/app.js';
import { duplicateHooks, tag, uniqueName, isEditor, kindOf, walk, descendants, meshesOf, byId, setParentKeepWorld, wouldCycle, emitHierarchy, eulerize, editorParent } from './registry.js';
import { makeMaterial } from './materials.js';
import { registerMeshForShadows, unregisterMeshForShadows } from '../engine/shadows.js';
import { select } from './selection.js';
import { deleteTracksOf } from '../anim/tracks.js';
import { pruneCuts } from '../anim/cuts.js';
import { pruneIK } from '../rig/ik.js';
import { deleteBone } from '../rig/rig.js';

export const PRIMITIVES = {
  cube:     { label: 'Cube',      build: (s, p) => MeshBuilder.CreateBox('b', { size: 1, ...p }, s) },
  sphere:   { label: 'Sphere',    build: (s, p) => MeshBuilder.CreateSphere('b', { diameter: 1.2, segments: 32, ...p }, s) },
  cylinder: { label: 'Cylinder',  build: (s, p) => MeshBuilder.CreateCylinder('b', { height: 1.5, diameter: 0.8, tessellation: 32, ...p }, s) },
  cone:     { label: 'Cone',      build: (s, p) => MeshBuilder.CreateCylinder('b', { height: 1, diameterTop: 0, diameterBottom: 1, tessellation: 32, ...p }, s) },
  capsule:  { label: 'Capsule',   build: (s, p) => MeshBuilder.CreateCapsule('b', { height: 1.6, radius: 0.4, ...p }, s) },
  torus:    { label: 'Torus',     build: (s, p) => MeshBuilder.CreateTorus('b', { diameter: 1.2, thickness: 0.4, tessellation: 48, ...p }, s) },
  knot:     { label: 'Torus knot', build: (s, p) => MeshBuilder.CreateTorusKnot('b', { radius: 0.5, tube: 0.16, radialSegments: 120, tubularSegments: 20, ...p }, s) },
  ico:      { label: 'Icosphere', build: (s, p) => MeshBuilder.CreateIcoSphere('b', { radius: 0.7, subdivisions: 3, ...p }, s) },
  disc:     { label: 'Disc', build: (s, p) => MeshBuilder.CreateDisc('b', { radius: 0.7, tessellation: 48, sideOrientation: Mesh.DOUBLESIDE, ...p }, s) },
  ring:     { label: 'Ring', build: (s, p) => MeshBuilder.CreateTorus('b', { diameter: 1.2, thickness: 0.12, tessellation: 64, ...p }, s) },
  tube:     { label: 'Tube', build: (s, p) => MeshBuilder.CreateTube('b', { path: [new Vector3(-1, 0, 0), new Vector3(-0.5, 0.6, 0), new Vector3(0.5, 0.6, 0), new Vector3(1, 0, 0)], radius: 0.12, tessellation: 16, ...p }, s) },
  plane:    { label: 'Plane',     build: (s, p) => MeshBuilder.CreatePlane('b', { size: 3, sideOrientation: Mesh.DOUBLESIDE, ...p }, s) },
};

export function buildPrimitiveMesh(type, params = {}) {
  const def = PRIMITIVES[type]; if (!def) fail('Unknown primitive ' + type);
  return def.build(app.scene, params);
}

export function addPrimitive(type, { name, color, position, quiet } = {}) {
  const mesh = buildPrimitiveMesh(type);
  mesh.name = name || uniqueName(type);
  mesh.material = makeMaterial(mesh.name + ' Material', { color: color || '#d8d4cc' });
  tag(mesh, 'mesh', { prim: { type, params: {} } });
  if (position) mesh.position.copyFromFloats(...position);
  else if (type === 'plane') mesh.rotation.x = -Math.PI / 2;
  else mesh.position.y = type === 'cube' ? 0.5 : 0.6;
  if (type === 'plane') mesh.rotation.x = -Math.PI / 2;
  registerMeshForShadows(mesh, { cast: type !== 'plane' });
  mesh.metadata.order = app.counter;
  emitHierarchy(); if (!quiet) select(mesh);
  return mesh;
}

export function addEmpty(name = 'Empty', position) {
  const n = new TransformNode(uniqueName(name), app.scene);
  tag(n, 'empty');
  if (position) n.position.copyFromFloats(...position);
  const h = MeshBuilder.CreatePolyhedron('pick', { type: 1, size: 0.14 }, app.scene);
  h.parent = n; h.renderingGroupId = 1; h.metadata = { ui: true, pickHandle: true }; h.isPickable = true;
  const mat = new StandardMaterial('emptyMat', app.scene); mat.emissiveColor = Color3.FromHexString('#55ff88'); mat.disableLighting = true; mat.wireframe = true;
  h.material = mat;
  emitHierarchy(); select(n); return n;
}
export function addGroup(name = 'Group') {
  const n = new TransformNode(uniqueName(name), app.scene); tag(n, 'group');
  emitHierarchy(); select(n); return n;
}

/** Re-parent with cycle rejection; keeps the world transform. */
export function reparent(node, parent) {
  if (!node) fail('Select an object first');
  if (parent === node || (parent && wouldCycle(node, parent))) fail('Cannot parent an object to itself or its own child');
  if (kindOf(node) === 'bone' && parent && kindOf(parent) !== 'bone') fail('Bones can only be parented to bones (use Rigging > Join).');
  setParentKeepWorld(node, parent);
  emitHierarchy(); bus.emit('transform', node);
}

export function setVisible(node, v) {
  descendants(node).forEach(n => { n.setEnabled(v); });
  node.metadata.hidden = !v;
  emitHierarchy(); bus.emit('selection', app.selected);
}

/** Clone an editor object with its hierarchy (rigid parts, children, materials). Skinned meshes are cloned with their skeleton. */
export function duplicate(node, { offset = [0.5, 0, 0], quiet } = {}) {
  if (!node) return null;
  const map = new Map();
  const cloneRec = (src, parent) => {
    if (!isEditor(src) || src.metadata.pickFor) return null;
    const kind = kindOf(src);
    if (['light', 'camera', 'bone', 'particles', 'face'].includes(kind)) return null; // these have dedicated duplicate paths
    let c;
    if (src.getTotalVertices) { c = src.clone(src.name + '.copy', parent, true); if (src.material) c.material = src.material.clone(src.material.name + '.copy'); }
    else { c = new TransformNode(src.name + '.copy', app.scene); c.parent = parent; }
    c.position.copyFrom(src.position); c.scaling.copyFrom(src.scaling);
    if (src.rotation) c.rotation.copyFrom(src.rotationQuaternion ? src.rotationQuaternion.toEulerAngles() : src.rotation);
    c.rotationQuaternion = null;
    c.metadata = JSON.parse(JSON.stringify({ ...src.metadata, id: undefined, light: undefined, camera: undefined, ps: undefined, bone: undefined }));
    tag(c, kind, { order: app.counter, hidden: false });
    if (c.getTotalVertices) registerMeshForShadows(c);
    map.set(src, c);
    src.getChildren(n => isEditor(n), true).forEach(ch => cloneRec(ch, c));
    return c;
  };
  const c = cloneRec(node, node.parent);
  if (!c) { status('This object type cannot be duplicated here', true); return null; }
  duplicateHooks.forEach(h => { try { h(map); } catch (e) { console.warn(e); } });
  c.position.addInPlaceFromFloats(...offset);
  emitHierarchy(); if (!quiet) select(c);
  return c;
}

export function duplicateArray(node, { count = 5, offset = [2, 0, 0] } = {}) {
  const out = []; let prev = node;
  for (let i = 0; i < Math.min(count, 100); i++) { const c = duplicate(prev, { offset, quiet: true }); if (!c) break; out.push(c); prev = c; }
  emitHierarchy(); return out;
}

export function disposeNode(node) {
  if (!node || node.isDisposed?.()) return;
  // Bone deletion is special: detach its rigidly-parented body pieces before removing the rig.
  if (kindOf(node) === 'bone') { deleteBone(node); return; }
  // Removing an armature should remove the rig, not unexpectedly erase meshes parented to bones.
  if (kindOf(node) === 'armature') {
    const survivor = editorParent(node);
    const before = descendants(node);
    before.filter(n => isEditor(n) && kindOf(n) !== 'bone' && kindOf(editorParent(n)) === 'bone')
      .forEach(n => setParentKeepWorld(n, survivor));
  }
  const owned = descendants(node);
  const ids = owned.map(n => n.metadata?.id).filter(Boolean);
  // Remove dependent timeline/shot/IK data before the nodes disappear.
  deleteTracksOf(ids);
  pruneCuts(ids);
  pruneIK(ids);
  owned.slice().reverse().forEach(n => {
    n.metadata?.onDelete?.(n);
    n.metadata && (n.metadata.onDelete = null);
    if (n.getTotalVertices) unregisterMeshForShadows(n);
  });
  bus.emit('before-delete', node);
  // Dispose both editor objects and their non-editor helpers (camera/light lenses,
  // joint handles, hinge wrappers, empty handles, etc.).
  const all = [node, ...node.getDescendants(false)];
  all.forEach(n => { n.metadata?.ps?.dispose?.(); n.metadata?.light?.dispose?.(); n.metadata?.camera?.dispose?.(); });
  node.dispose(false, true);
  if (owned.some(n => n === app.selected)) select(null);
  emitHierarchy();
}
