// Armatures and bones. A bone is a Babylon Bone linked to an editor TransformNode.
// A small pickable joint marker makes every bone head easy to select. Optional hinge
// wrappers give a bone a user-defined rotation pivot without changing its bind pose.
import { Mesh, Skeleton, Bone, TransformNode, MeshBuilder, Matrix, Vector3, StandardMaterial, Color3, SkeletonViewer } from 'babylon';
import { app, bus, status, fail, uid } from '../core/app.js';
import { tag, uniqueName, byId, kindOf, allEditorNodes, walk, emitHierarchy, setParentKeepWorld, eulerize, editorParent } from '../scene/registry.js';
import { select } from '../scene/selection.js';
import { deleteTracksOf } from '../anim/tracks.js';
import { pruneIK } from './ik.js';

export const rigs = new Map(); // id -> {id, name, armature, skeleton, viewer, bones:[nodes]}
let handleMat;
let rigsVisible = true;
let overlayLoopInstalled = false;

export const isBone = n => kindOf(n) === 'bone';
export const rigOf = n => rigs.get(n?.metadata?.rig);
export const allBones = () => allEditorNodes().filter(n => isBone(n) && !n.metadata?.rigHelper);
export const boneChildren = n => n.getChildren(c => isBone(c), true);

export function handleMaterial() {
  if (!handleMat) {
    handleMat = new StandardMaterial('boneJointHandle', app.scene);
    handleMat.emissiveColor = Color3.FromHexString('#ffb020');
    handleMat.diffuseColor = Color3.FromHexString('#ffb020');
    handleMat.disableLighting = true;
    handleMat.alpha = 0.98;
  }
  return handleMat;
}

export function ensureOverlayLoop() {
  if (overlayLoopInstalled || !app.scene) return;
  overlayLoopInstalled = true;
  app.scene.onBeforeRenderObservable.add(() => {
    rigs.forEach(rig => {
      const visible = rigsVisible && !app.camView && !app.exporting;
      if (rig.viewer && rig.viewer.isEnabled !== visible) rig.viewer.isEnabled = visible;
      rig.bones.forEach(node => {
        const h = node.metadata?.jointHandle;
        if (!h || h.isDisposed()) return;
        h.isVisible = visible && node.isEnabled();
        // Keep a marker proportional to its bone, but compensate for parent/model scale.
        // This prevents a scaled-up character from getting enormous handles and a tiny one
        // from getting handles that cover the whole mesh.
        const children = boneChildren(node);
        node.computeWorldMatrix(true);
        const worldScale = Vector3.One();
        node.getWorldMatrix().decompose(worldScale);
        let worldLength = 0;
        const origin = node.getAbsolutePosition();
        children.forEach(c => worldLength = Math.max(worldLength, c.getAbsolutePosition().subtract(origin).length()));
        // End bones have no child joint, so use their attached body-part bounds. This keeps
        // their handles proportional when the character is scaled up or down.
        if (!worldLength) node.getChildMeshes(false).filter(m => !m.metadata?.ui && m.getTotalVertices?.() > 0).forEach(m => {
          m.computeWorldMatrix(true);
          const bb = m.getBoundingInfo().boundingBox;
          const size = bb.maximumWorld.subtract(bb.minimumWorld);
          worldLength = Math.max(worldLength, size.x, size.y, size.z);
        });
        if (!worldLength) worldLength = (node.metadata.visualLengthWorld || 0.12) * Math.max(Math.abs(worldScale.x), Math.abs(worldScale.y), Math.abs(worldScale.z));
        const diameter = Math.min(0.036, Math.max(1e-8, worldLength * 0.096));
        h.scaling.set(
          diameter / Math.max(Math.abs(worldScale.x), 1e-6),
          diameter / Math.max(Math.abs(worldScale.y), 1e-6),
          diameter / Math.max(Math.abs(worldScale.z), 1e-6),
        );
      });
    });
  });
}

export function createArmature(name = 'Armature', position = [0, 0, 0]) {
  const scene = app.scene;
  const arm = new Mesh(uniqueName(name), scene);
  arm.position.copyFromFloats(...position);
  arm.isPickable = false;
  arm.visibility = 0;
  arm.isVisible = false;
  const skeleton = new Skeleton(arm.name + ' skeleton', uid('sk'), scene);
  arm.skeleton = skeleton;
  tag(arm, 'armature', { order: app.counter });
  const rig = { id: arm.metadata.id, name: arm.name, armature: arm, skeleton, viewer: null, bones: [] };
  rigs.set(rig.id, rig);
  arm.metadata.rigId = rig.id;
  arm.metadata.onDelete = () => deleteArmature(arm);
  ensureOverlayLoop();
  return rig;
}

function makeViewer(rig) {
  rig.viewer?.dispose();
  if (!rig.skeleton.bones.length) { rig.viewer = null; return; }
  rig.viewer = new SkeletonViewer(rig.skeleton, rig.armature, app.scene, true, 1, {
    displayMode: SkeletonViewer.DISPLAY_SPHERE_AND_SPURS,
    pauseAnimations: false,
    returnToRest: false,
    computeBonesUsingShaders: true,
    useAllBones: true,
    // Small display sizes. Joint pick markers are separately sized against the actual bone.
    displayOptions: { sphereBaseSize: 0.0144, sphereScaleUnit: 0.176, sphereFactor: 0.256, midStep: 0.12, midStepFactor: 0.192, showLocalAxes: false },
  });
  rig.viewer.isEnabled = rigsVisible && !app.camView && !app.exporting;
}

function parentBoneOf(node) {
  for (let p = node?.parent; p; p = p.parent) if (isBone(p)) return p;
  return null;
}

function pivotLocalPosition(node) {
  const p = node.metadata?.hinge?.p;
  return p ? Vector3.FromArray(p) : Vector3.Zero();
}

export function addBone(rig, { name = 'Bone', parent = null, position = [0, 1, 0], quiet = false, id, hinge = null, visualLengthWorld } = {}) {
  const scene = app.scene;
  const parentBone = parent?.metadata?.bone || null;
  let visualParent = parent || rig.armature;
  let hingeNode = null;
  if (hinge?.p) {
    hingeNode = new TransformNode(uniqueName(name + ' hinge'), scene);
    hingeNode.parent = visualParent;
    hingeNode.position.copyFromFloats(...hinge.p);
    hingeNode.rotation.setAll(0);
    hingeNode.scaling.setAll(1);
    visualParent = hingeNode;
  }
  const node = new TransformNode(uniqueName(name), scene);
  node.parent = visualParent;
  node.position.copyFromFloats(...position);
  const combined = hinge?.p
    ? Vector3.FromArray(hinge.p).add(Vector3.FromArray(position))
    : Vector3.FromArray(position);
  const bone = new Bone(node.name, rig.skeleton, parentBone, Matrix.Translation(combined.x, combined.y, combined.z));
  bone.linkTransformNode(node);
  tag(node, 'bone', {
    bone, rig: rig.id, id, order: app.counter,
    rest: { p: [...position], r: [0, 0, 0], s: [1, 1, 1] },
    ...(hinge?.p ? { hinge: { p: [...hinge.p] } } : {}),
    visualLengthWorld: visualLengthWorld || 0.12,
  });
  node.hingePivotNode = hingeNode;
  if (hingeNode) hingeNode.metadata.rest = { p: hingeNode.position.asArray(), r: [0, 0, 0], s: [1, 1, 1] };

  const h = MeshBuilder.CreateSphere('bone joint handle', { diameter: 1, segments: 12 }, scene);
  h.parent = node;
  h.material = handleMaterial();
  h.renderingGroupId = 1;
  h.metadata = { ui: true, pickHandle: true, ownerBoneId: node.metadata.id };
  h.isPickable = true;
  h.alwaysSelectAsActiveMesh = true;
  h.isVisible = rigsVisible && !app.camView && !app.exporting;
  node.metadata.jointHandle = h;

  rig.bones.push(node);
  makeViewer(rig);
  node.onDisposeObservable.add(() => {
    rig.bones = rig.bones.filter(b => b !== node);
    if (node.hingePivotNode && !node.hingePivotNode.isDisposed()) node.hingePivotNode.dispose();
    node.hingePivotNode = null;
  });
  node.metadata.onDelete = () => unlinkBoneResources(node);
  emitHierarchy();
  if (!quiet) select(node);
  return node;
}

function unlinkBoneResources(node) {
  const rig = rigOf(node);
  if (!rig) return;
  // Unwrap before disposal so the transparent hinge node cannot become orphaned.
  if (node.hingePivotNode && !node.hingePivotNode.isDisposed()) {
    const pivot = node.hingePivotNode;
    const parent = pivot.parent || rig.armature;
    try { setParentKeepWorld(node, parent); } catch { /* node may already be disposing */ }
    pivot.dispose();
    node.hingePivotNode = null;
  }
  const bone = node.metadata?.bone;
  const i = rig.skeleton.bones.indexOf(bone);
  if (i >= 0) rig.skeleton.bones.splice(i, 1);
  bone?.dispose?.();
  rig.bones = rig.bones.filter(b => b !== node);
  makeViewer(rig);
}

export function addChildBone(parent = app.selected, length) {
  if (!isBone(parent)) fail('Select a bone first (or build a rig with Rigging > New armature).');
  const rig = rigOf(parent);
  const len = length ?? Math.max(0.3, boneLength(parent) || 0.6);
  return addBone(rig, { name: parent.name + '_child', parent, position: [0, len, 0], visualLengthWorld: len });
}
export function addSiblingBone(bone = app.selected) {
  if (!isBone(bone)) fail('Select a bone first');
  const rig = rigOf(bone), par = parentBoneOf(bone);
  const p = pivotLocalPosition(bone).add(bone.position);
  return addBone(rig, { name: bone.name + '_sib', parent: par, position: [p.x + 0.4, p.y, p.z], visualLengthWorld: bone.metadata.visualLengthWorld });
}
export function boneLength(b) {
  const c = boneChildren(b)[0];
  if (c) return c.position.length();
  return b.metadata.visualLengthWorld || 0;
}
export function setBoneLength(b, len) {
  const c = boneChildren(b)[0];
  if (!c || len <= 0.001) return;
  const d = c.position.length() || 1, k = len / d;
  c.position.scaleInPlace(k);
  c.metadata.rest.p = c.position.asArray();
  bus.emit('transform', c);
}
export function renameBone(b, name) { b.name = name; b.metadata.bone.name = name; emitHierarchy(); }

/**
 * Move the rotation pivot to a point in world space. A hidden transform wrapper is used so
 * the bone's bind/rest transform remains unchanged; only the rotation center changes.
 */
export function setBoneHinge(bone, worldPoint) {
  if (!isBone(bone)) fail('Select a bone first');
  resetBoneHinge(bone);
  const parent = bone.parent || rigOf(bone)?.armature;
  if (!parent) fail('The bone has no parent transform');
  parent.computeWorldMatrix(true);
  const local = Vector3.TransformCoordinates(worldPoint, parent.getWorldMatrix().clone().invert());
  const pivot = new TransformNode(uniqueName(bone.name + ' hinge'), app.scene);
  pivot.parent = parent;
  pivot.position.copyFrom(local);
  pivot.rotation.setAll(0);
  pivot.scaling.setAll(1);
  setParentKeepWorld(bone, pivot);
  bone.hingePivotNode = pivot;
  pivot.metadata.rest = { p: pivot.position.asArray(), r: pivot.rotation.asArray(), s: pivot.scaling.asArray() };
  bone.metadata.rest = { p: bone.position.asArray(), r: bone.rotation.asArray(), s: bone.scaling.asArray() };
  bone.metadata.hinge = { p: local.asArray() };
  bus.emit('transform', bone);
  emitHierarchy();
  return pivot;
}

export function resetBoneHinge(bone) {
  if (!isBone(bone) || !bone.hingePivotNode) return false;
  const pivot = bone.hingePivotNode;
  const parent = pivot.parent || rigOf(bone)?.armature;
  if (parent) setParentKeepWorld(bone, parent);
  pivot.dispose();
  bone.hingePivotNode = null;
  bone.metadata.rest = { p: bone.position.asArray(), r: bone.rotation.asArray(), s: bone.scaling.asArray() };
  delete bone.metadata.hinge;
  select(bone, { quiet: true });
  bus.emit('transform', bone);
  emitHierarchy();
  return true;
}

/** Re-parent a bone to another bone of the same rig (keeps the pose), updating Babylon too. */
export function joinBone(bone, parent, snap = false) {
  if (!isBone(bone) || !isBone(parent)) fail('Select two bones');
  if (parent === bone) fail('Pick a different parent bone');
  for (let p = parent; p; p = p.parent) if (p === bone) fail('That would create a loop');
  if (rigOf(bone) !== rigOf(parent)) fail('Both bones must belong to the same armature');
  resetBoneHinge(bone);
  setParentKeepWorld(bone, parent);
  eulerize(bone);
  bone.metadata.bone.setParent(parent.metadata.bone, true);
  if (snap) { bone.position.set(0, boneLength(parent) || 1, 0); bone.rotation.setAll(0); }
  bone.metadata.rest = { p: bone.position.asArray(), r: bone.rotation.asArray(), s: bone.scaling.asArray() };
  rigOf(bone).skeleton.sortBones?.();
  makeViewer(rigOf(bone));
  emitHierarchy(); bus.emit('transform', bone);
}

export function deleteBone(bone) {
  const rig = rigOf(bone); if (!rig) return;
  for (const m of app.scene.meshes) if (m.skeleton === rig.skeleton && m.getTotalVertices() > 0 && m !== rig.armature) fail('This bone deforms a mesh: delete the skinned mesh first, or just rotate the bone');
  const kill = []; walk(bone, n => { if (isBone(n)) kill.push(n); });
  const killSet = new Set(kill), ids = kill.map(n => n.metadata.id);
  // Rigid character parts are editor children of their controlling bones. Move the first
  // non-bone editor child of each deleted bone to the nearest surviving parent, preserving pose.
  const preserve = [];
  walk(bone, n => {
    if (!n.metadata?.ed || isBone(n)) return;
    const parent = editorParent(n);
    if (parent && killSet.has(parent)) preserve.push(n);
  });
  const survivor = editorParent(bone);
  preserve.forEach(n => setParentKeepWorld(n, survivor));
  deleteTracksOf(ids);
  pruneIK(ids);
  kill.reverse().forEach(n => {
    unlinkBoneResources(n);
    n.metadata.onDelete = null;
    n.dispose(false, true);
  });
  if (kill.includes(app.selected)) select(null);
  rig.skeleton.sortBones?.();
  makeViewer(rig);
  emitHierarchy();
}
export function deleteArmature(arm) {
  const rig = rigs.get(arm?.metadata?.id);
  if (!rig) return;
  rig.viewer?.dispose(); rig.viewer = null;
  rigs.delete(rig.id);
  try { rig.skeleton.dispose(); } catch { /* already disposed */ }
}

export function setRigVisible(on) {
  rigsVisible = !!on;
  rigs.forEach(r => {
    if (r.viewer) r.viewer.isEnabled = rigsVisible && !app.camView && !app.exporting;
    r.bones.forEach(b => { const h = b.metadata?.jointHandle; if (h) h.isVisible = rigsVisible && !app.camView && !app.exporting; });
  });
}
export function refreshViewer(rig) { makeViewer(rig); }
export function bonesWorld(rig) { rig.skeleton.computeAbsoluteMatrices?.(true); return rig.bones; }
export function clearRigs() {
  rigs.forEach(r => { r.viewer?.dispose(); try { r.skeleton.dispose(); } catch { /* already disposed */ } });
  rigs.clear();
}

/** Babylon may write a quaternion onto linked nodes; convert it back to the editor's Euler representation. */
export function eulerizeBones() {
  for (const b of allBones()) {
    const q = b.rotationQuaternion;
    if (q) { b.rotation.copyFrom(q.toEulerAngles()); b.rotationQuaternion = null; }
  }
}
