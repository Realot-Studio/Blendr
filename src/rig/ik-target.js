import { MeshBuilder, TransformNode, StandardMaterial, Color3, Vector3 } from 'babylon';
import { app } from '../core/app.js';
import { tag, uniqueName, kindOf, worldPos } from '../scene/registry.js';
export const isBone = n => kindOf(n) === 'bone';
/** Locator the animator drags to pose a limb with IK. Sits on the tip bone's current position. */
export function addBoneTarget(tip) {
  const t = new TransformNode(uniqueName(tip.name + ' IK target'), app.scene);
  tag(t, 'empty', { ikTarget: true, order: app.counter });
  t.position.copyFrom(worldPos(tip));
  const h = MeshBuilder.CreateBox('pick', { size: 0.16 }, app.scene);
  h.parent = t; h.renderingGroupId = 1; h.metadata = { ui: true, pickHandle: true };
  const m = new StandardMaterial('ikMat', app.scene); m.emissiveColor = Color3.FromHexString('#ff4d6d'); m.disableLighting = true; m.wireframe = true; h.material = m;
  return t;
}
