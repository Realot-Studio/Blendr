// Shadow generators (Babylon ShadowGenerator with PCF) shared by every shadow-casting light.
import { ShadowGenerator } from 'babylon';
import { app } from '../core/app.js';

const generators = new Map(); // light -> generator

export function enableShadows(light, { size = 2048 } = {}) {
  if (generators.has(light)) return generators.get(light);
  const g = new ShadowGenerator(size, light);
  g.usePercentageCloserFiltering = true;
  g.filteringQuality = ShadowGenerator.QUALITY_HIGH;
  g.bias = 0.0006; g.normalBias = 0.025; g.darkness = 0.0;
  g.transparencyShadow = true;
  // soft, realistic penumbra: sharp where objects touch, softer further away
  if (app.engine.webGLVersion >= 2 && light.getClassName() !== 'PointLight') { g.useContactHardeningShadow = true; g.contactHardeningLightSizeUVRatio = 0.035; }
  light.shadowEnabled = true;
  if ('autoUpdateExtends' in light) { light.autoUpdateExtends = true; light.autoCalcShadowZBounds = true; }
  app.scene.meshes.forEach(m => { if (m.metadata?.ed || m.metadata?.castsShadow) addCaster(g, m); });
  generators.set(light, g);
  return g;
}
export function disableShadows(light) {
  const g = generators.get(light); if (!g) return;
  g.dispose(); generators.delete(light); light.shadowEnabled = false;
}
export const hasShadows = light => generators.has(light);
export function shadowGenerator(light) { return generators.get(light); }
function addCaster(g, mesh) { if (mesh.getTotalVertices?.() > 0) { g.addShadowCaster(mesh, false); mesh.receiveShadows = true; } }
/** Call for every mesh the editor creates/imports so it casts and receives shadows. */
export function registerMeshForShadows(mesh, { cast = true } = {}) {
  if (!mesh.getTotalVertices || mesh.getTotalVertices() === 0) return;
  mesh.receiveShadows = true;
  if (cast) generators.forEach(g => g.addShadowCaster(mesh, false));
}
export function unregisterMeshForShadows(mesh) { generators.forEach(g => g.removeShadowCaster(mesh, false)); }
export function setMeshCastsShadow(mesh, on) { on ? registerMeshForShadows(mesh) : unregisterMeshForShadows(mesh); mesh.metadata.noShadow = !on; }
export function clearShadows() { generators.forEach(g => g.dispose()); generators.clear(); }
