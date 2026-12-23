// Weather / fire / smoke / spark effects on Babylon's ParticleSystem: procedural noise sprites, colour and size
// gradients over each particle's life, velocity-stretched streaks, turbulence, ground splashes/bounces, and a
// flickering point light so fire and sparks actually light the scene. An effect can have several layers.
import { ParticleSystem, DynamicTexture, TransformNode, MeshBuilder, StandardMaterial, PointLight, Color3, Color4, Vector3 } from 'babylon';
import { app, fail } from '../core/app.js';
import { tag, uniqueName, emitHierarchy } from './registry.js';
import { select } from './selection.js';
import { setEditorVfx } from '../engine/vfx.js';

/* ---------------- procedural sprites ---------------- */
const sprites = new Map();
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi) + (hash(xi + 1, yi) - hash(xi, yi)) * u, b = hash(xi, yi + 1) + (hash(xi + 1, yi + 1) - hash(xi, yi + 1)) * u;
  return a + (b - a) * v;
};
const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3) * 0.17;
const sat = v => Math.min(1, Math.max(0, v));

// alpha as a function of (x, y) in -1..1
const SHAPES = {
  soft:   (x, y) => sat(1 - Math.hypot(x, y)) ** 1.8,
  puff:   (x, y) => { const r = Math.hypot(x, y); return sat((1 - r) * 1.6) * sat(fbm(x * 2.4 + 7, y * 2.4 + 3) * 2.1 - 0.45); },
  flame:  (x, y) => { const w = (fbm(x * 2 + 11, y * 2 + 5) - 0.5) * 0.7; const r = Math.hypot((x + w) * 1.45, y * 0.95 + w * 0.4); return sat(1 - r) ** 1.2 * sat(fbm(x * 3.5, y * 2.5 + 9) * 1.9 - 0.15); },
  streak: (x, y) => sat(1 - Math.abs(x) * 2.8) * sat(1 - y * y),
  flake:  (x, y) => { const r = Math.hypot(x, y), arms = Math.abs(Math.cos(Math.atan2(y, x) * 3)); return sat((1 - r) * 2.2) * (0.45 + 0.55 * sat(arms * 1.4 - r * 0.6)); },
};
function sprite(name) {
  const old = sprites.get(name);
  if (old && app.scene.textures.includes(old)) return old;
  const size = 128, t = new DynamicTexture('fx ' + name, size, app.scene, true), ctx = t.getContext(), img = ctx.createImageData(size, size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const p = (j * size + i) * 4;
    img.data[p] = img.data[p + 1] = img.data[p + 2] = 255;
    img.data[p + 3] = sat(SHAPES[name]((i + 0.5) / size * 2 - 1, (j + 0.5) / size * 2 - 1)) * 255;
  }
  ctx.putImageData(img, 0, 0); t.update(); t.hasAlpha = true; sprites.set(name, t); return t;
}

/* ---------------- effect recipes ---------------- */
const ADD = ParticleSystem.BLENDMODE_ADD, MIX = ParticleSystem.BLENDMODE_STANDARD;
// colors: [age, r, g, b, a] · sizes: [age, factor]
const FIRE_CORE = { sprite: 'flame', n: 700, rate: 190, life: [0.45, 1.05], size: [0.45, 0.95], power: [0.9, 1.9], dir: [[-0.18, 1, -0.18], [0.18, 1.3, 0.18]], box: [0.22, 0, 0.22], grav: [0, 1.6, 0], blend: ADD, spin: 1.2, rot: 0.35, turb: 2.2,
  colors: [[0, 1, 0.82, 0.45, 0], [0.1, 1, 0.68, 0.22, 0.75], [0.45, 1, 0.3, 0.04, 0.55], [0.8, 0.45, 0.06, 0.01, 0.28], [1, 0.1, 0, 0, 0]], sizes: [[0, 0.55], [0.25, 1.1], [1, 0.2]] };
const SMOKE = { sprite: 'puff', n: 400, rate: 26, life: [3, 5], size: [0.55, 1.0], power: [0.5, 1.1], dir: [[-0.2, 1, -0.2], [0.2, 1, 0.2]], box: [0.25, 0, 0.25], grav: [0.12, 0.28, 0], blend: MIX, spin: 0.45, turb: 0.7,
  colors: [[0, 0.3, 0.29, 0.29, 0], [0.18, 0.34, 0.33, 0.34, 0.5], [0.6, 0.48, 0.48, 0.5, 0.28], [1, 0.65, 0.65, 0.68, 0]], sizes: [[0, 0.6], [0.4, 1.7], [1, 3.4]] };

const RECIPES = {
  fire: { h: 0, light: { color: '#ff8a2a', intensity: 26, range: 18, y: 0.7 }, layers: [
    FIRE_CORE,
    { ...SMOKE, rate: 16, lift: 0.9, colors: [[0, 0.1, 0.09, 0.09, 0], [0.25, 0.14, 0.13, 0.13, 0.32], [1, 0.4, 0.4, 0.42, 0]] },
    { sprite: 'soft', n: 250, rate: 34, life: [0.9, 2.2], size: [0.025, 0.06], power: [1.4, 3], dir: [[-0.45, 1, -0.45], [0.45, 1.6, 0.45]], box: [0.2, 0, 0.2], grav: [0, 0.5, 0], blend: ADD, turb: 5,
      colors: [[0, 1, 0.85, 0.4, 1], [0.6, 1, 0.42, 0.08, 0.9], [1, 0.6, 0.1, 0, 0]] },
  ] },
  smoke: { h: 0, layers: [{ ...SMOKE, rate: 45, n: 700 }] },
  sparks: { h: 0.1, light: { color: '#ffc25a', intensity: 4, range: 8, y: 0.3 }, layers: [
    { sprite: 'streak', n: 900, rate: 170, life: [0.7, 1.6], size: [0.09, 0.17], power: [2.8, 6], dir: [[-0.6, 1, -0.6], [0.6, 1.7, 0.6]], box: [0.08, 0, 0.08], grav: [0, -8.5, 0], blend: ADD, stretch: [0.45, 1.6], bounce: 0.38,
      colors: [[0, 1, 0.95, 0.7, 1], [0.5, 1, 0.62, 0.16, 1], [1, 0.8, 0.15, 0, 0]] },
    { sprite: 'soft', n: 60, rate: 22, life: [0.1, 0.22], size: [0.25, 0.5], power: [0, 0.1], dir: [[0, 1, 0], [0, 1, 0]], box: [0.05, 0, 0.05], grav: [0, 0, 0], blend: ADD,
      colors: [[0, 1, 0.8, 0.45, 0.7], [1, 1, 0.45, 0.1, 0]] },
  ] },
  rain: { h: 12, layers: [
    { sprite: 'streak', n: 6000, rate: 3000, life: [0.7, 0.85], size: [0.45, 0.75], power: [13, 17], dir: [[0.04, -1, -0.02], [0.1, -1, 0.02]], box: [11, 0, 11], grav: [0, -3, 0], blend: MIX, stretch: [0.17, 1.4], floor: true,
      colors: [[0, 0.72, 0.82, 0.95, 0], [0.12, 0.8, 0.88, 1, 0.8], [1, 0.72, 0.82, 0.95, 0.6]] },
    { sprite: 'soft', n: 1500, rate: 700, life: [0.12, 0.26], size: [0.015, 0.04], power: [0.7, 1.8], dir: [[-0.7, 1, -0.7], [0.7, 1.4, 0.7]], box: [11, 0, 11], grav: [0, -10, 0], blend: MIX, ground: true,
      colors: [[0, 0.82, 0.9, 1, 0.75], [1, 0.75, 0.85, 1, 0]] },
  ] },
  snow: { h: 9, layers: [
    { sprite: 'flake', n: 5000, rate: 650, life: [7, 10], size: [0.04, 0.12], power: [0.35, 0.85], dir: [[-0.15, -1, -0.15], [0.25, -1, 0.15]], box: [12, 0, 12], grav: [0.04, -0.14, 0], blend: MIX, spin: 1.4, turb: 0.55, floor: true,
      colors: [[0, 1, 1, 1, 0], [0.08, 1, 1, 1, 0.95], [0.9, 0.9, 0.94, 1, 0.85], [1, 0.9, 0.94, 1, 0]] },
  ] },
  dust: { h: 2, layers: [
    { sprite: 'soft', n: 900, rate: 110, life: [5, 8], size: [0.012, 0.04], power: [0.02, 0.12], dir: [[-1, -0.3, -1], [1, 0.5, 1]], box: [6, 2, 6], grav: [0, 0, 0], blend: ADD, turb: 0.12,
      colors: [[0, 1, 0.9, 0.7, 0], [0.3, 1, 0.9, 0.7, 0.7], [0.7, 1, 0.88, 0.65, 0.55], [1, 1, 0.85, 0.6, 0]] },
  ] },
  mist: { h: 0.8, layers: [
    { sprite: 'puff', n: 350, rate: 26, life: [9, 13], size: [2.2, 3.6], power: [0.05, 0.2], dir: [[-1, 0, -0.4], [1, 0.02, 0.4]], box: [10, 0.1, 10], grav: [0.03, 0, 0], blend: MIX, squash: 0.36,
      colors: [[0, 0.75, 0.79, 0.84, 0], [0.3, 0.75, 0.79, 0.84, 0.17], [0.7, 0.75, 0.79, 0.84, 0.15], [1, 0.75, 0.79, 0.84, 0]] },
  ] },
};
export const FX_TYPES = RECIPES;

function makeLayer(name, cfg) {
  const ps = new ParticleSystem(name, cfg.n, app.scene);
  ps.particleTexture = sprite(cfg.sprite);
  ps.blendMode = cfg.blend; ps.updateSpeed = 1 / 60;
  cfg.colors.forEach(([at, ...c]) => ps.addColorGradient(at, new Color4(...c)));
  (cfg.sizes || []).forEach(([at, f]) => ps.addSizeGradient(at, cfg.size[0] * f, cfg.size[1] * f));
  if (!cfg.sizes) { ps.minSize = cfg.size[0]; ps.maxSize = cfg.size[1]; }
  ps.minLifeTime = cfg.life[0]; ps.maxLifeTime = cfg.life[1];
  ps.gravity = new Vector3(...cfg.grav);
  if (cfg.spin) { ps.minInitialRotation = -(cfg.rot ?? Math.PI); ps.maxInitialRotation = cfg.rot ?? Math.PI; ps.minAngularSpeed = -cfg.spin; ps.maxAngularSpeed = cfg.spin; }
  if (cfg.squash) { ps.minScaleY = ps.maxScaleY = cfg.squash; }
  if (cfg.stretch) { ps.billboardMode = ParticleSystem.BILLBOARDMODE_STRETCHED; ps.minScaleX = ps.maxScaleX = cfg.stretch[0]; ps.minScaleY = ps.maxScaleY = cfg.stretch[1]; }
  if (cfg.turb || cfg.bounce !== undefined || cfg.floor) {
    const update = ps.updateFunction;
    ps.updateFunction = particles => {
      update.call(ps, particles);
      const dt = ps._scaledUpdateSpeed || ps.updateSpeed;
      for (const p of particles) {
        if (cfg.turb) {   // smooth swirl, so plumes curl instead of rising in straight lines
          const q = p.position, t = p.age * 2.3;
          p.direction.x += Math.sin(q.y * 2.1 + t + q.z * 1.3) * cfg.turb * dt;
          p.direction.z += Math.cos(q.y * 1.7 - t + q.x * 1.1) * cfg.turb * dt;
        }
        if (cfg.bounce !== undefined && p.position.y < 0.02 && p.direction.y < 0) { p.position.y = 0.02; p.direction.y *= -cfg.bounce; p.direction.x *= 0.7; p.direction.z *= 0.7; }
        if (cfg.floor && p.position.y < 0) p.age = p.lifeTime;
      }
    };
  }
  return ps;
}

function configure(node) {
  const recipe = RECIPES[node.metadata.fx], { opt } = node.metadata;
  node.__fx.layers.forEach(({ ps, cfg }) => {
    ps.minEmitBox = new Vector3(-cfg.box[0] * opt.spread, -cfg.box[1], -cfg.box[2] * opt.spread);
    ps.maxEmitBox = new Vector3(cfg.box[0] * opt.spread, cfg.box[1], cfg.box[2] * opt.spread);
    ps.direction1 = new Vector3(...cfg.dir[0]); ps.direction2 = new Vector3(...cfg.dir[1]);
    ps.emitRate = cfg.rate * opt.rate; ps.minEmitPower = cfg.power[0] * opt.speed; ps.maxEmitPower = cfg.power[1] * opt.speed;
  });
  return recipe;
}

/** Recolour / fade an effect. Smoke (the 'puff' layers) takes the tint; fire keeps its flames unless it has no smoke layer. */
function applyLook(node) {
  const fx = node.__fx, opt = node.metadata.opt, hasPuff = fx.layers.some(l => l.cfg.sprite === 'puff');
  const tint = opt.tintOn ? opt.tint : null, alpha = opt.alpha ?? 1;
  const sig = `${tint ? [tint.r, tint.g, tint.b] : ''}|${alpha}`; if (fx.look === sig) return; fx.look = sig;
  for (const { ps, cfg } of fx.layers) {
    const smoky = !hasPuff || cfg.sprite === 'puff', t = smoky ? tint : null, a = smoky || node.metadata.fx !== 'fire' ? alpha : 1;
    const lum = c => (c[1] + c[2] + c[3]) / 3, top = Math.max(0.001, ...cfg.colors.map(lum));
    cfg.colors.forEach(c => ps.removeColorGradient(c[0]));
    cfg.colors.forEach(c => { const shade = 0.7 + 0.3 * lum(c) / top, rgb = t ? [t.r * shade, t.g * shade, t.b * shade] : [c[1], c[2], c[3]]; ps.addColorGradient(c[0], new Color4(rgb[0], rgb[1], rgb[2], Math.min(1, c[4] * a))); });
  }
}
export const hexToRgb = h => { if (!/^#[0-9a-f]{6}$/i.test(h)) fail(`“${h}” is not a colour like #ff8800.`); return { r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255 }; };
export const rgbToHex = c => '#' + [c.r, c.g, c.b].map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
/** color: '#rrggbb', or '' for the natural colours. alpha: 0 (invisible) … 3 (thicker than default). */
export function setFxLook(node, { color, alpha } = {}) {
  const opt = node?.metadata?.opt; if (!opt || !node.__fx) fail('Select a particle effect (smoke, fire, mist…).');
  if (color !== undefined) { if (color) { opt.tint = hexToRgb(color); opt.tintOn = 1; } else opt.tintOn = 0; }
  if (alpha !== undefined) { const a = Number(alpha); if (!Number.isFinite(a)) fail('alpha must be a number'); opt.alpha = Math.min(3, Math.max(0, a)); }
  applyLook(node);
  return { color: opt.tintOn ? rgbToHex(opt.tint) : '', alpha: opt.alpha ?? 1 };
}

function build(node) {
  const recipe = RECIPES[node.metadata.fx], fx = node.__fx = { layers: [], light: null };
  node.metadata.opt = { alpha: 1, tintOn: 0, tint: { r: 0.6, g: 0.6, b: 0.62 }, ...node.metadata.opt };
  recipe.layers.forEach((cfg, i) => {
    const ps = makeLayer(`${node.name} particles ${i + 1}`, cfg);
    ps.emitter = cfg.ground || cfg.lift ? new Vector3() : node;
    fx.layers.push({ ps, cfg });
  });
  if (recipe.light) {
    const l = fx.light = new PointLight(node.name + ' glow', new Vector3(0, recipe.light.y, 0), app.scene);
    l.parent = node; l.diffuse = Color3.FromHexString(recipe.light.color); l.specular = l.diffuse.clone(); l.range = recipe.light.range; l.metadata = { ui: true };
  }
  configure(node); applyLook(node);
  let conf = '';
  const follow = () => {
    const o = node.metadata.opt, key = `${o.rate}|${o.speed}|${o.spread}`;
    if (key !== conf) { conf = key; configure(node); }   // keyed rate / speed / spread apply during playback too
    applyLook(node);
    const at = node.getAbsolutePosition(), on = node.isEnabled();
    fx.layers.forEach(({ ps, cfg }) => {
      if (cfg.ground) ps.emitter.set(at.x, 0.03, at.z);
      if (cfg.lift) ps.emitter.set(at.x, at.y + cfg.lift, at.z);
      if (!on && ps.isStarted() && !fx.stopped) ps.stop();
      if (on && fx.stopped && ps.isStarted() === false) ps.start();
    });
    fx.stopped = !on;
    if (fx.light) {   // timeline time while playing/exporting, so renders are repeatable
      const t = app.frame / app.fps + (app.playing || app.exporting ? 0 : performance.now() / 1000);
      const flicker = 0.82 + 0.12 * Math.sin(t * 17.3) + 0.06 * Math.sin(t * 41.7 + 1.3);
      fx.light.intensity = recipe.light.intensity * flicker * Math.min(2, node.metadata.opt.rate);
      fx.light.setEnabled(on && app.scene.particlesEnabled);
    }
  };
  let started = false;
  const tickFx = () => {
    follow();
    if (started) return;
    started = true;
    fx.layers.forEach(({ ps, cfg }) => {   // warm up about one lifetime, so weather already fills the air
      ps.preWarmStepOffset = Math.max(1, Math.ceil(cfg.life[1] * 60 / 150)); ps.preWarmCycles = Math.min(150, Math.ceil(cfg.life[1] * 60));
      if (node.isEnabled()) ps.start();
    });
  };
  const observer = app.scene.onBeforeRenderObservable.add(tickFx);
  node.onDisposeObservable.add(() => disposeFx(node, observer));
}

export function createFx(type, { quiet } = {}) {
  const recipe = RECIPES[type]; if (!recipe) fail('Unknown effect ' + type);
  const proxy = new TransformNode(uniqueName(type), app.scene);
  tag(proxy, 'particles', { fx: type, opt: { rate: 1, speed: 1, spread: 1, alpha: 1, tintOn: 0, tint: { r: 0.6, g: 0.6, b: 0.62 } }, order: app.counter });
  proxy.position.set(0, recipe.h, 0);
  build(proxy);
  proxy.metadata.ps = proxy.__fx.layers[0].ps;
  const h = MeshBuilder.CreateSphere('pick', { diameter: 0.25, segments: 6 }, app.scene);
  h.parent = proxy; h.renderingGroupId = 1; h.metadata = { ui: true, pickHandle: true };
  const m = new StandardMaterial('fxPick', app.scene); m.emissiveColor = Color3.FromHexString('#ffd060'); m.disableLighting = true; m.wireframe = true; h.material = m;
  emitHierarchy();
  if (!quiet) { select(proxy); if (!app.editFx) setEditorVfx(true); }   // a new effect should be visible
  return proxy;
}
export function updateFx(proxy) { configure(proxy); }
export function disposeFx(proxy, observer) {
  const fx = proxy.__fx; if (!fx) return;
  if (observer) app.scene.onBeforeRenderObservable.remove(observer);
  fx.layers.forEach(({ ps }) => ps.dispose(false));   // false: keep the shared sprite textures
  fx.light?.dispose(); proxy.__fx = null;
}
