// Adopts skeletons that came from glTF files: their joint TransformNodes become editor bones, so they can be posed and keyed.
import { MeshBuilder } from 'babylon';
import { app, uid } from '../core/app.js';
import { tag, isEditor, eulerize } from '../scene/registry.js';
import { rigs, refreshViewer, handleMaterial, ensureOverlayLoop } from './rig.js';

export function registerImportedSkeleton(skeleton, root) {
  const id = 'rig_' + skeleton.id + Math.random().toString(36).slice(2, 5);
  const rig = { id, name: skeleton.name, armature: root, skeleton, viewer: null, bones: [], imported: true };
  rigs.set(id, rig);
  skeleton.bones.forEach(b => {
    const n = b.getTransformNode(); if (!n) return;
    eulerize(n);
    if (isEditor(n)) { n.metadata.kind = 'bone'; n.metadata.bone = b; n.metadata.rig = id; if (!n.metadata.id) n.metadata.id = uid('b'); }
    else { tag(n, 'bone', { bone: b, rig: id, order: app.counter }); if (!n.metadata.id) n.metadata.id = uid('b'); }
    n.metadata.rest = { p: n.position.asArray(), r: n.rotation.asArray(), s: n.scaling.asArray() };
    rig.bones.push(n);
    if (!n.getChildMeshes(true).some(m => m.metadata?.pickHandle)) {
      const h = MeshBuilder.CreateSphere('bone joint handle', { diameter: 1, segments: 12 }, app.scene);
      h.parent = n;
      h.material = handleMaterial();
      h.renderingGroupId = 1;
      h.metadata = { ui: true, pickHandle: true, ownerBoneId: n.metadata.id };
      h.alwaysSelectAsActiveMesh = true;
      h.isVisible = false;
      h.isPickable = true;
      n.metadata.jointHandle = h;
    }
  });
  refreshViewer(rig);
  ensureOverlayLoop();
}
