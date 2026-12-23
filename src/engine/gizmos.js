// Babylon-native gizmos: GizmoManager (move/rotate/scale), plus CameraGizmo / LightGizmo for scene cameras and lights.
import { GizmoManager, UtilityLayerRenderer, CameraGizmo, LightGizmo, Color3 } from 'babylon';
import { app, bus, D2R } from '../core/app.js';
import { eulerize, isEditor } from '../scene/registry.js';
import { addKey } from '../anim/tracks.js';
import { getPivotTarget } from '../core/pivots.js';

let gm, layer, keepDepthLayer;
const camGizmos = new Map();   // camera -> CameraGizmo
const lightGizmos = new Map(); // light  -> LightGizmo
export let dragging = false;
export const gizmoLayers = () => [layer, keepDepthLayer];

export function initGizmos() {
  const scene = app.scene;
  layer = new UtilityLayerRenderer(scene);
  keepDepthLayer = new UtilityLayerRenderer(scene, true, true);
  gm = new GizmoManager(scene, 1.15, layer, keepDepthLayer);
  gm.usePointerToAttachGizmos = false;
  gm.clearGizmoOnEmptyPointerEvent = false;
  gm.boundingBoxGizmoEnabled = false;
  const g = gm.gizmos;
  gm.positionGizmoEnabled = true; gm.rotationGizmoEnabled = true; gm.scaleGizmoEnabled = true; // create all, toggle below
  const pos = gm.gizmos.positionGizmo, rot = gm.gizmos.rotationGizmo, sc = gm.gizmos.scaleGizmo;
  [[pos, 'position'], [rot, 'rotation'], [sc, 'scaling']].forEach(([gizmo, path]) => {
    gizmo.onDragStartObservable.add(() => { dragging = true; bus.emit('drag-start'); });
    gizmo.onDragEndObservable.add(() => {
      dragging = false;
      const n = gm.attachedNode;
      if (n?.rotation) eulerize(n);
      const owner = app.selected;
      if (app.autoKey && owner?.metadata?.id) {
        const sub = owner.hingePivotNode && n === owner.hingePivotNode ? 'hinge' : owner.__editorPivotWrapper && n === owner.__editorPivotWrapper ? 'pivot' : '';
        ['x', 'y', 'z'].forEach(axis => addKey(owner.metadata.id, sub, `${path}.${axis}`));
      }
      bus.emit('drag-end', owner || n);
      bus.emit('transform', owner || n);
    });
  });
  pos.snapDistance = 0; rot.snapDistance = 0; sc.snapDistance = 0;
  app.scene.onBeforeRenderObservable.add(() => { if (dragging) bus.emit('transform', gm.attachedNode); });
  setTool(app.tool);
  return gm;
}

export function setTool(tool) {
  app.tool = tool;
  if (!gm) return;
  gm.positionGizmoEnabled = tool === 'translate';
  gm.rotationGizmoEnabled = tool === 'rotate';
  gm.scaleGizmoEnabled = tool === 'scale';
  setSpace(app.space);
  setSnap(app.snap);
  const pan = app.editorCam.inputs.attached.pointers;
  pan.panningMouseButton = tool === 'pan' ? 0 : 2;
  // Switching tools also changes which transform a custom-hinged bone edits.
  attachGizmo(app.selected, { small: app.selected?.metadata?.kind === 'bone' });
  bus.emit('tool', tool);
}
export function setSpace(space) {
  app.space = space;
  const { positionGizmo: p, rotationGizmo: r } = gm.gizmos;
  const local = space === 'local';
  if (p) p.updateGizmoRotationToMatchAttachedMesh = local;
  if (r) r.updateGizmoRotationToMatchAttachedMesh = local;
  bus.emit('space', space);
}
export function setSnap(on) {
  app.snap = on;
  const { positionGizmo: p, rotationGizmo: r, scaleGizmo: s } = gm.gizmos;
  if (p) p.snapDistance = on ? 0.25 : 0;
  if (r) r.snapDistance = on ? 15 * D2R : 0;
  if (s) s.snapDistance = on ? 0.1 : 0;
}

export function attachGizmo(node, { small = false } = {}) {
  if (!gm) return;
  const show = node && !app.camView && !app.exporting && tool_uses_gizmo();
  // A custom hinge affects rotation only. Translate/scale should still act on the bone itself.
  const target = app.tool === 'rotate' ? getPivotTarget(node, app.pivotMode) : node;
  gm.attachToNode(show ? target : null);
  const { positionGizmo: p, rotationGizmo: r, scaleGizmo: s } = gm.gizmos;
  const k = small ? 0.38 : 1;
  [p, r, s].forEach(x => x && (x.scaleRatio = k));
}
const tool_uses_gizmo = () => ['translate', 'rotate', 'scale'].includes(app.tool);

export function setGizmosVisible(on) {
  [layer, keepDepthLayer].forEach(l => { if (l) l.shouldRender = on; });
  if (!on) gm?.attachToNode(null);
}
export const getGizmosVisible = () => !!layer?.shouldRender && !!keepDepthLayer?.shouldRender;

/* ---- Babylon camera / light helper gizmos ---- */
export function addCameraGizmo(camera, onClick) {
  const g = new CameraGizmo(layer, Color3.FromHexString('#4aa8ff'), Color3.FromHexString('#4aa8ff'));
  g.camera = camera; g.displayFrustum = true;
  g.onClickedObservable.add(() => onClick?.(camera));
  camGizmos.set(camera, g); return g;
}
export function removeCameraGizmo(camera) { camGizmos.get(camera)?.dispose(); camGizmos.delete(camera); }
export function addLightGizmo(light, onClick) {
  const g = new LightGizmo(layer);
  g.light = light;
  g.onClickedObservable.add(() => onClick?.(light));
  lightGizmos.set(light, g); return g;
}
export function removeLightGizmo(light) { lightGizmos.get(light)?.dispose(); lightGizmos.delete(light); }
export function clearHelperGizmos() { camGizmos.forEach(g => g.dispose()); lightGizmos.forEach(g => g.dispose()); camGizmos.clear(); lightGizmos.clear(); }
export const isGizmoHovered = () => !!(gm?.isHovered) || [...camGizmos.values(), ...lightGizmos.values()].some(g => g.isHovered);
