// Lights: Babylon lights parented to a TransformNode proxy (so gizmos/parenting/keyframes work), + LightGizmo helpers.
import { TransformNode, DirectionalLight, PointLight, SpotLight, Vector3, Color3 } from 'babylon';
import { app, bus, status, fail, D2R } from '../core/app.js';
import { tag, uniqueName, aim, byId, allEditorNodes, kindOf, emitHierarchy } from './registry.js';
import { enableShadows, disableShadows } from '../engine/shadows.js';
import { addLightGizmo, removeLightGizmo } from '../engine/gizmos.js';
import { select } from './selection.js';
import { world, setSky, applyWorld, setFog } from '../engine/environment.js';
import { applyFilm } from '../engine/film.js';

export const LIGHT_TYPES = { sun: 'Sun (directional)', point: 'Point', spot: 'Spot' };

export function createLight(type = 'point', { name, position, target, color = '#ffffff', intensity, quiet } = {}) {
  const scene = app.scene;
  const proxy = new TransformNode(uniqueName(name || (type === 'sun' ? 'sun' : type)), scene);
  let light;
  if (type === 'sun') { light = new DirectionalLight(proxy.name + ' light', new Vector3(0, 0, -1), scene); light.intensity = intensity ?? 3.2; light.shadowMinZ = 0.1; }
  else if (type === 'spot') { light = new SpotLight(proxy.name + ' light', Vector3.Zero(), new Vector3(0, 0, -1), 0.9, 12, scene); light.intensity = intensity ?? 120; light.range = 60; }
  else { light = new PointLight(proxy.name + ' light', Vector3.Zero(), scene); light.intensity = intensity ?? 40; light.range = 60; }
  light.diffuse = Color3.FromHexString(color); light.specular = Color3.FromHexString(color);
  light.parent = proxy;
  // Babylon's LightGizmo writes the WORLD direction back into parented lights, so the parent's rotation is applied
  // twice and the light no longer points where the node is aimed. Aim only through the node: keep local -Z fixed.
  if (type !== 'point') { const forward = new Vector3(0, 0, -1); Object.defineProperty(light, 'direction', { configurable: true, get: () => forward, set: () => {} }); }
  light.metadata = { ui: true };
  tag(proxy, 'light', { lightType: type, light, order: app.counter });
  proxy.metadata.onDelete = () => destroyLight(proxy);
  if (position) proxy.position.copyFromFloats(...position); else proxy.position.set(type === 'sun' ? 6 : 3, type === 'sun' ? 12 : 4, type === 'sun' ? 6 : 3);
  aim(proxy, target ? new Vector3(...target) : new Vector3(0, 0.5, 0));
  if (type !== 'point') enableShadows(light, { size: type === 'sun' ? 2048 : 1024 });
  addLightGizmo(light, () => select(proxy));
  emitHierarchy(); if (!quiet) select(proxy);
  return proxy;
}

export function destroyLight(proxy) { const l = proxy.metadata?.light; if (!l) return; removeLightGizmo(l); disableShadows(l); }
export const lightNodes = () => allEditorNodes().filter(n => kindOf(n) === 'light');
export const sunNode = () => lightNodes().find(n => n.metadata.lightType === 'sun');

/** Classic three-point rig built from Babylon spot lights. */
export function threePoint(center = [0, 1, 0]) {
  const mk = (n, c, i, p) => createLight('spot', { name: n, color: c, intensity: i, position: p, target: center, quiet: true });
  const out = [mk('Key light', '#fff1e0', 260, [5, 6, 5]), mk('Fill light', '#9ec5ff', 90, [-6, 4, 3]), mk('Rim light', '#ffffff', 200, [0, 5, -6])];
  emitHierarchy(); return out;
}

export const LIGHTING_PRESETS = {
  day:         { top: '#3a78c9', bottom: '#cfe6ff', sun: ['#ffffff', 3.2, [6, 12, 6]],   amb: 0.5,  film: { exposure: 1.0, warm: 0, sat: 1.05, contrast: 1.12, vig: 0.22 }, fog: null, ground: '#5c7a4a' },
  golden_hour: { top: '#5d86c9', bottom: '#f2b27a', sun: ['#ffbf70', 4.2, [14, 5, 8]],   amb: 0.4,  film: { exposure: 1.05, warm: 0.4, sat: 1.12, contrast: 1.15, vig: 0.3, bloom: 0.35 }, fog: ['#f0c8a0', 25, 110], ground: '#6b7a4a' },
  sunset:      { top: '#46508f', bottom: '#f08a5a', sun: ['#ff8a4a', 3.6, [16, 3, 6]],   amb: 0.32, film: { exposure: 1.0, warm: 0.5, sat: 1.2, contrast: 1.18, vig: 0.35, bloom: 0.4 }, fog: ['#e8a07a', 20, 100], ground: '#5d5a3d' },
  dusk:        { top: '#1c2347', bottom: '#5a5f8f', sun: ['#8f9bd8', 1.4, [-8, 4, 8]],   amb: 0.3,  film: { exposure: 0.95, warm: -0.15, sat: 1, contrast: 1.15, vig: 0.38 }, fog: ['#6a7099', 18, 90], ground: '#3d4a3f' },
  night:       { top: '#02040c', bottom: '#0d1530', sun: ['#7f9bff', 1.1, [-6, 12, 5]],  amb: 0.18, film: { exposure: 0.9, warm: -0.35, sat: 0.9, contrast: 1.18, vig: 0.42, bloom: 0.4 }, fog: ['#0a1022', 14, 80], ground: '#1d2a22' },
  overcast:    { top: '#8d98a6', bottom: '#c1c9d2', sun: ['#dde4ee', 1.1, [3, 12, 3]],   amb: 0.85, film: { exposure: 1.0, warm: -0.05, sat: 0.85, contrast: 1.0, vig: 0.18 }, fog: ['#b4bcc6', 25, 130], ground: '#566a48' },
  foggy:       { top: '#aeb8c0', bottom: '#c4ccd4', sun: ['#ffffff', 0.9, [3, 10, 3]],   amb: 0.8,  film: { exposure: 1.0, warm: 0, sat: 0.8, contrast: 0.95, vig: 0.22 }, fog: ['#c4ccd4', 3, 38], ground: '#5a6b50' },
  noir:        { top: '#050507', bottom: '#15151a', sun: ['#ffffff', 4.2, [-7, 9, 3]],   amb: 0.08, film: { exposure: 0.9, warm: 0, sat: 0, contrast: 1.5, vig: 0.6, grain: 0.04 }, fog: ['#0b0b0d', 10, 55], ground: '#222226' },
  studio:      { top: '#20232a', bottom: '#3a3e48', sun: ['#ffffff', 2.8, [5, 9, 6]],    amb: 0.6,  film: { exposure: 1.0, warm: 0, sat: 1, contrast: 1.1, vig: 0.2 }, fog: null, ground: '#2d3038' },
};
export function applyLighting(name, { keepHdr = true, keepFog = true } = {}) {
  const p = LIGHTING_PRESETS[name]; if (!p) fail('Unknown lighting preset. Use: ' + Object.keys(LIGHTING_PRESETS).join(', '));
  let sun = sunNode(); if (!sun) sun = createLight('sun', { quiet: true });
  const l = sun.metadata.light;
  l.diffuse = Color3.FromHexString(p.sun[0]); l.specular = l.diffuse.clone(); l.intensity = p.sun[1];
  sun.position.copyFromFloats(...p.sun[2]); aim(sun, new Vector3(0, 0.5, 0));
  const hadHdr = !!world.hdr, hadFog = world.fog; // looks must not wipe a loaded HDRI or the fog
  if (!(keepHdr && hadHdr)) { world.skyTop = p.top; world.skyBottom = p.bottom; world.ambient = p.amb; world.hdr = false; }
  world.fog = keepFog && hadFog ? hadFog : (p.fog ? { color: p.fog[0], near: p.fog[1], far: p.fog[2] } : null);
  Object.assign(app.film, { grain: 0.008 }, p.film);
  const g = byId(app.groundId)?.material; if (g) g.albedoColor = Color3.FromHexString(p.ground);
  applyWorld(); applyFilm(); bus.emit('film'); bus.emit('transform', sun);
  return name;
}
