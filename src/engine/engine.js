// Babylon engine + scene bootstrap, editor (orbit) camera, render loop and viewport layout.
import { Engine, Scene, ArcRotateCamera, Vector3, Color4, Color3 } from 'babylon';
import { app, bus } from '../core/app.js';
import { el } from '../core/dom.js';

export function initEngine(host) {
  const canvas = el('canvas', { id: 'renderCanvas', tabindex: 0, 'aria-label': '3D viewport' });
  host.append(canvas);
  const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true, antialias: true, powerPreference: 'high-performance' }, true);
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;          // same handedness as glTF / the old Three.js build: no mirrored imports
  scene.clearColor = new Color4(0.62, 0.77, 0.91, 1);
  scene.ambientColor = new Color3(0.2, 0.2, 0.22);
  scene.skipPointerMovePicking = true;
  scene.skipFrustumClipping = false;
  Object.assign(app, { engine, scene, canvas, host });

  const cam = new ArcRotateCamera('Editor View', 0.85, 1.12, 17, new Vector3(0, 1.2, 0), scene);
  cam.minZ = 0.05; cam.maxZ = 800; cam.fov = 0.8;
  cam.lowerRadiusLimit = 0.4; cam.upperRadiusLimit = 400;
  cam.wheelPrecision = 30; cam.pinchPrecision = 40; cam.panningSensibility = 600;
  cam.attachControl(canvas, true);
  cam.inputs.attached.pointers.buttons = [0, 1, 2];
  cam.inputs.attached.pointers.panningMouseButton = 2;
  cam.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');
  cam.metadata = { ui: true };
  scene.activeCamera = cam;
  app.editorCam = cam;

  const ro = new ResizeObserver(() => layoutViewport());
  ro.observe(host);
  addEventListener('resize', layoutViewport);
  return { engine, scene, canvas };
}

/** Fit the canvas into the viewport host. In camera view the canvas takes the render aspect ratio (letterboxed). */
export function layoutViewport() {
  const { host, canvas, engine } = app;
  if (!host || app.exporting) return;
  const w = host.clientWidth, h = host.clientHeight;
  if (w < 2 || h < 2) return;
  let cw = w, ch = h;
  if (app.camView) {
    const [W, H] = app.res, s = Math.min(w / W, h / H);
    cw = Math.floor(W * s); ch = Math.floor(H * s);
  }
  canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
  canvas.style.left = ((w - cw) / 2) + 'px'; canvas.style.top = ((h - ch) / 2) + 'px';
  engine.setHardwareScalingLevel(1 / Math.min(devicePixelRatio || 1, 2));
  engine.resize();
  bus.emit('viewport-resized', cw, ch);
}

export function startRenderLoop(beforeRender) {
  const { engine, scene } = app;
  engine.runRenderLoop(() => {
    if (app.exporting) return;
    beforeRender?.(engine.getDeltaTime() / 1000);
    scene.render();
  });
}

/** Camera currently used to render (editor orbit camera or the active scene camera in camera view). */
export function currentCamera() { return app.scene.activeCamera; }
