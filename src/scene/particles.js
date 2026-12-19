// Weather / fire / smoke / spark effects using Babylon's ParticleSystem (soft round sprite generated on a DynamicTexture).
import { ParticleSystem, DynamicTexture, TransformNode, MeshBuilder, StandardMaterial, Color3, Color4, Vector3 } from 'babylon';
import { app, status, fail } from '../core/app.js';
import { tag, uniqueName, emitHierarchy } from './registry.js';
import { select } from './selection.js';

let sprite;
function spriteTexture() {
  if (sprite && !sprite.isDisposed?.()) return sprite;
  sprite = new DynamicTexture('particleSprite', 64, app.scene, true);
  const c = sprite.getContext(), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64); sprite.update(); sprite.hasAlpha = true; return sprite;
}

export const FX_TYPES = {
  rain:   { n: 4000, rate: 1800, life: [0.9, 1.1], size: [0.03, 0.06], power: [14, 18], dir: [[-0.05, -1, -0.05], [0.05, -1, 0.05]], box: [10, 0, 10], h: 12, c1: [0.62, 0.78, 1, 0.55], c2: [0.7, 0.85, 1, 0.3], blend: ParticleSystem.BLENDMODE_STANDARD, grav: [0, -4, 0] },
  snow:   { n: 3000, rate: 450,  life: [6, 9],   size: [0.05, 0.12], power: [0.3, 0.8], dir: [[-0.2, -1, -0.2], [0.2, -1, 0.2]], box: [12, 0, 12], h: 9, c1: [1, 1, 1, 0.9], c2: [0.85, 0.92, 1, 0.7], blend: ParticleSystem.BLENDMODE_STANDARD, grav: [0, -0.2, 0] },
  fire:   { n: 900,  rate: 260,  life: [0.5, 1.1], size: [0.25, 0.55], power: [1.2, 2.4], dir: [[-0.2, 1, -0.2], [0.2, 1, 0.2]], box: [0.25, 0, 0.25], h: 0, c1: [1, 0.55, 0.1, 1], c2: [1, 0.2, 0.02, 0.7], dead: [0.2, 0, 0, 0], blend: ParticleSystem.BLENDMODE_ONEONE, grav: [0, 1.2, 0], scaleOverLife: true },
  smoke:  { n: 600,  rate: 55,   life: [2.5, 4.5], size: [0.5, 1.1], power: [0.7, 1.4], dir: [[-0.15, 1, -0.15], [0.15, 1, 0.15]], box: [0.3, 0, 0.3], h: 0, c1: [0.45, 0.45, 0.47, 0.5], c2: [0.6, 0.6, 0.62, 0.35], dead: [0.7, 0.7, 0.72, 0], blend: ParticleSystem.BLENDMODE_STANDARD, grav: [0, 0.5, 0], grow: 2.6 },
  sparks: { n: 800,  rate: 140,  life: [0.8, 1.6], size: [0.04, 0.1], power: [3, 6.5], dir: [[-0.6, 1, -0.6], [0.6, 1.6, 0.6]], box: [0.1, 0, 0.1], h: 0, c1: [1, 0.85, 0.35, 1], c2: [1, 0.55, 0.12, 1], dead: [1, 0.2, 0, 0], blend: ParticleSystem.BLENDMODE_ONEONE, grav: [0, -7, 0] },
};

function configure(ps, cfg, opt) {
  ps.particleTexture = spriteTexture();
  ps.minEmitBox = new Vector3(-cfg.box[0] * opt.spread, 0, -cfg.box[2] * opt.spread); ps.maxEmitBox = new Vector3(cfg.box[0] * opt.spread, 0, cfg.box[2] * opt.spread);
  ps.direction1 = new Vector3(...cfg.dir[0]); ps.direction2 = new Vector3(...cfg.dir[1]);
  ps.color1 = new Color4(...cfg.c1); ps.color2 = new Color4(...cfg.c2); ps.colorDead = new Color4(...(cfg.dead || [cfg.c2[0], cfg.c2[1], cfg.c2[2], 0]));
  ps.minSize = cfg.size[0]; ps.maxSize = cfg.size[1];
  ps.minLifeTime = cfg.life[0]; ps.maxLifeTime = cfg.life[1];
  ps.emitRate = cfg.rate * opt.rate; ps.minEmitPower = cfg.power[0] * opt.speed; ps.maxEmitPower = cfg.power[1] * opt.speed;
  ps.updateSpeed = 1 / 60; ps.gravity = new Vector3(...cfg.grav); ps.blendMode = cfg.blend;
  if (cfg.grow) ps.addSizeGradient?.(0, cfg.size[0]), ps.addSizeGradient?.(1, cfg.size[1] * cfg.grow);
}

export function createFx(type, { quiet } = {}) {
  const cfg = FX_TYPES[type]; if (!cfg) fail('Unknown effect ' + type);
  const proxy = new TransformNode(uniqueName(type), app.scene);
  const opt = { rate: 1, speed: 1, spread: 1 };
  const ps = new ParticleSystem(proxy.name + ' particles', cfg.n, app.scene);
  ps.emitter = proxy; configure(ps, cfg, opt); ps.preWarmCycles = type === 'rain' || type === 'snow' ? 60 : 0; ps.preWarmStepOffset = 1;
  tag(proxy, 'particles', { fx: type, opt, ps, order: app.counter });
  proxy.position.set(0, cfg.h, 0);
  const h = MeshBuilder.CreateSphere('pick', { diameter: 0.25, segments: 6 }, app.scene);
  h.parent = proxy; h.renderingGroupId = 1; h.metadata = { ui: true, pickHandle: true };
  const m = new StandardMaterial('fxPick', app.scene); m.emissiveColor = Color3.FromHexString('#ffd060'); m.disableLighting = true; m.wireframe = true; h.material = m;
  ps.start(); emitHierarchy(); if (!quiet) select(proxy); return proxy;
}
export function updateFx(proxy) { const { ps, opt, fx } = proxy.metadata; configure(ps, FX_TYPES[fx], opt); }
export function disposeFx(proxy) { proxy.metadata.ps?.dispose(); }
