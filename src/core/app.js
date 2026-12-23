// Shared editor state + a tiny event bus. Every module imports `app` and `bus`; nothing else is global.
const listeners = new Map();
export const bus = {
  on(evt, fn) { (listeners.get(evt) || listeners.set(evt, new Set()).get(evt)).add(fn); return () => listeners.get(evt)?.delete(fn); },
  emit(evt, ...a) { listeners.get(evt)?.forEach(fn => { try { fn(...a); } catch (e) { console.error(`[bus:${evt}]`, e); } }); },
};

export const DEFAULT_FILM = {
  fade: 0, exposure: 1.0, contrast: 1.15, warm: 0, sat: 1.05, bars: 0, vig: 0.28, grain: 0.012, aber: 0.0,
  bloom: 0.22, bloomThreshold: 0.85, dofFocus: 12, dofFStop: 2.8, dofFocal: 50,
};

export const app = {
  engine: null, scene: null, canvas: null, host: null,
  editorCam: null,
  selected: null, lastBone: null,
  // timeline
  frame: 0, playing: false, loop: true,
  fps: 24, start: 0, end: 120,
  // viewport
  camView: false, exporting: false, tool: 'select', space: 'local', autoKey: false, snap: false,
  pivotMode: 'origin', cursorPosition: [0, 0, 0], pivotPicking: false,
  res: [1280, 720], quality: 8,
  activeCam: null,            // editor node (camera proxy) that renders in camera view / export
  film: { ...DEFAULT_FILM },  // keyable post-processing params, animated through Babylon Animations
  // Post-processing is opt-in. Users enable effects from Camera & FX when they want them.
  fx: { post: true, dof: false, ssao: false, gi: false, giAmount: 1, giRadius: 4, godrays: false, godrayStrength: 0.6 },
  editFx: true,               // show VFX in the editor viewport (export always renders them)
  performance: {
    vertexRatio: 0.75,
    shadows: false,
    lights: false,
    frustumCulling: true,
    cullingDistance: 80,
    rawMode: false,
    fpsLimit: 30,
    batterySaver: false,
  },
  hingePickBone: null,
  rigDrawing: false,
  projectName: 'My Movie',
  counter: 0,
};

export const status = (msg, isError = false) => { bus.emit('status', String(msg), isError); if (isError) console.warn('[studio]', msg); };
export const fail = (msg) => { throw new Error(msg); };
export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const uid = (p = 'o') => `${p}${(++app.counter).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
