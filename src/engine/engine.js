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
  // fire/spark lights must not push the user's lights out of the material's default limit of 4
  scene.onNewMaterialAddedObservable.add(m => queueMicrotask(() => { if ('maxSimultaneousLights' in m) m.maxSimultaneousLights = 8; if (m.getClassName() === 'PBRMaterial') m.enableSpecularAntiAliasing = true; }));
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
  const { engine, scene, canvas } = app;
  const sel = document.getElementById('editQ');
  try { const v = localStorage.getItem('blendr.editQ'); if (v && sel) sel.value = v; } catch {}
  let last = 0, dirty = true, lastCam = null;
  const invalidate = () => { dirty = true; };
  const events = ['editor-vfx','hierarchy','selection','transform','material-changed','material','film','world','keys','range','transport','performance','viewport-resized','camera-view','audio','fx','scenes','mcp-status'];
  events.forEach(name => bus.on(name, invalidate));
  canvas?.addEventListener('pointerdown', invalidate, { passive: true });
  canvas?.addEventListener('pointerup', invalidate, { passive: true });
  canvas?.addEventListener('pointermove', e => { if (e.buttons) invalidate(); }, { passive: true });
  canvas?.addEventListener('wheel', invalidate, { passive: true });
  sel?.addEventListener('change', () => { try { localStorage.setItem('blendr.editQ', sel.value); } catch {} invalidate(); });
  document.addEventListener('visibilitychange', invalidate);
  const cameraState = () => {
    const c = scene.activeCamera;
    if (!c) return '';
    const t = c.target?.asArray?.() || [];
    return [c.alpha,c.beta,c.radius,c.position?.x,c.position?.y,c.position?.z,...t].map(v => Number(v || 0).toFixed(4)).join('|');
  };
  engine.runRenderLoop(() => {
    const now = performance.now();
    if (app.exporting || document.hidden) { last = now; return; }
    const [scale, uiFps] = (sel?.value || '0.75,30').split(',').map(Number);
    const cap = app.performance.batterySaver ? Math.min(20, app.performance.fpsLimit || 20) : (app.performance.fpsLimit || uiFps || 30);
    const fps = Math.max(1, Math.min(uiFps || 30, cap));
    const cam = cameraState(); if (cam !== lastCam) { dirty = true; lastCam = cam; }
    const c = scene.activeCamera;
    if (c && (Math.abs(c.inertialAlphaOffset || 0) > 1e-5 || Math.abs(c.inertialBetaOffset || 0) > 1e-5 || Math.abs(c.inertialRadiusOffset || 0) > 1e-5)) dirty = true;
    const liveFx = app.editFx && scene.particleSystems.length > 0;   // keep fire, rain… moving while idle
    if (!dirty && !app.playing && !liveFx) return;
    if (now - last < 1000 / fps - 1) return;
    if (engine.getHardwareScalingLevel() !== 1 / scale) engine.setHardwareScalingLevel(1 / scale);
    const dt = Math.min(0.25, last ? (now - last) / 1000 : 1 / fps); last = now;
    beforeRender?.(dt);
    scene.render(); dirty = false;
  });
}

/** Camera currently used to render (editor orbit camera or the active scene camera in camera view). */
export function currentCamera() { return app.scene.activeCamera; }
