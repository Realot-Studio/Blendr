// Camera view toggle: render through the active scene camera (cinematic post stack attached) or the orbit editor camera.
import { app, bus, status } from '../core/app.js';
import { useActiveCameraForRender } from '../anim/cuts.js';
import { attachFilmCamera } from './film.js';
import { layoutViewport } from './engine.js';
import { setGizmosVisible } from './gizmos.js';
import { setHelpersVisible } from './environment.js';

export function setCameraView(on) {
  if (on && !app.activeCam?.metadata?.camera) { status('Add a camera first (Add ▸ Camera)', true); return; }
  app.camView = !!on;
  if (on) attachFilmCamera(app.activeCam.metadata.camera);
  useActiveCameraForRender();
  setGizmosVisible(!on); setHelpersVisible(!on);
  layoutViewport();
  bus.emit('camera-view', app.camView);
}
