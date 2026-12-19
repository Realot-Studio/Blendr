// Scene cameras: a Babylon UniversalCamera parented to a selectable TransformNode, with a CameraGizmo frustum helper.
import { TransformNode, UniversalCamera, Vector3 } from 'babylon';
import { app, bus, status, D2R } from '../core/app.js';
import { tag, uniqueName, allEditorNodes, kindOf, emitHierarchy, aim } from './registry.js';
import { addCameraGizmo, removeCameraGizmo } from '../engine/gizmos.js';
import { attachFilmCamera, detachFilmCamera } from '../engine/film.js';
import { select } from './selection.js';
import { setActiveCamera } from '../anim/cuts.js';

export const cameraNodes = () => allEditorNodes().filter(n => kindOf(n) === 'camera');

export function createCamera({ name, position = [6, 4, 8], target = [0, 1, 0], fovDeg = 50, quiet, id } = {}) {
  const proxy = new TransformNode(uniqueName(name || `Cam ${String.fromCharCode(65 + cameraNodes().length)}`), app.scene);
  const cam = new UniversalCamera(proxy.name + ' lens', Vector3.Zero(), app.scene);
  cam.parent = proxy; cam.minZ = 0.1; cam.maxZ = 600; cam.fov = fovDeg * D2R;
  cam.rotation.set(0, 0, 0);               // Babylon RH cameras default to yaw π; the proxy node's -Z is the view direction
  cam.inputs.clear();                       // scene cameras are keyframed, never user-driven
  cam.metadata = { ui: true };
  tag(proxy, 'camera', { camera: cam, order: app.counter, id });
  proxy.metadata.onDelete = () => destroyCamera(proxy);
  proxy.position.copyFromFloats(...position); aim(proxy, new Vector3(...target));
  addCameraGizmo(cam, () => select(proxy));
  attachFilmCamera(cam);
  if (!app.activeCam) setActiveCamera(proxy);
  emitHierarchy(); if (!quiet) select(proxy);
  return proxy;
}
export function destroyCamera(proxy) {
  const cam = proxy.metadata?.camera; if (!cam) return;
  removeCameraGizmo(cam); detachFilmCamera(cam);
  if (app.scene.activeCamera === cam) app.scene.activeCamera = app.editorCam;
  if (app.activeCam === proxy) { app.activeCam = null; app.activeCamId = null; const o = cameraNodes().find(n => n !== proxy); if (o) setActiveCamera(o); }
}
/** Create a scene camera matching the current editor view. */
export function cameraFromView() {
  const e = app.editorCam, p = e.position, t = e.target;
  return createCamera({ position: [p.x, p.y, p.z], target: [t.x, t.y, t.z], fovDeg: e.fov / D2R });
}
