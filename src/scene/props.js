// Movie-kit props built from Babylon MeshBuilder + PBR materials.
import { MeshBuilder, TransformNode, DynamicTexture, Texture, Vector3, Mesh, Color3, PBRMaterial } from 'babylon';
import { app, status, fail, D2R } from '../core/app.js';
import { tag, uniqueName, emitHierarchy, byId } from './registry.js';
import { makeMaterial } from './materials.js';
import { registerMeshForShadows } from '../engine/shadows.js';

const S = () => app.scene;
const part = (m, c, x = 0, y = 0, z = 0, o = {}) => { m.material = makeMaterial('m', { color: c, roughness: o.rough ?? 0.85, metallic: o.metal ?? 0, emissive: o.emissive, emissiveIntensity: o.ei ?? 1 }); if (o.flat) m.convertToFlatShadedMesh(); m.position.set(x, y, z); return m; };
const box = (w, h, d) => MeshBuilder.CreateBox('p', { width: w, height: h, depth: d }, S());
const cyl = (h, dt, db, t = 12) => MeshBuilder.CreateCylinder('p', { height: h, diameterTop: dt, diameterBottom: db, tessellation: t }, S());
const ico = (r, sub = 1) => MeshBuilder.CreateIcoSphere('p', { radius: r, subdivisions: sub, flat: true }, S());
const sph = (r) => MeshBuilder.CreateSphere('p', { diameter: r * 2, segments: 20 }, S());

function buildingTexture(w, h) {
  const t = new DynamicTexture('win', { width: 128, height: 256 }, S(), true), c = t.getContext();
  c.fillStyle = '#4a5160'; c.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 8; j++) { c.fillStyle = Math.random() < 0.35 ? '#ffd98a' : '#1e2530'; c.fillRect(10 + i * 30, 10 + j * 30, 18, 20); }
  t.update(); t.uScale = Math.max(1, Math.round(w / 4)); t.vScale = Math.max(1, Math.round(h / 8)); return t;
}

export const PROPS = {
  tree: () => [part(cyl(1.4, 0.26, 0.4, 8), '#6b4a2b', 0, 0.7), part(ico(0.95), '#3f8f45', 0, 2, 0, { flat: true }), part(ico(0.65), '#4aa352', 0.3, 2.7, 0.1, { flat: true })],
  pine: () => [part(cyl(0.8, 0.24, 0.32, 8), '#5b3d22', 0, 0.4), ...[[1.1, 1.5, 1.1], [0.85, 1.3, 2], [0.6, 1.1, 2.8]].map(([r, h, y]) => part(cyl(h, 0, r * 2, 9), '#2e6b3a', 0, y))],
  house: () => { const roof = part(cyl(1.3, 0, 5.4, 4), '#9b3d2e', 0, 2.65); roof.rotation.y = Math.PI / 4;
    return [part(box(3, 2, 3), '#e8d8b8', 0, 1), roof, part(box(0.7, 1.2, 0.08), '#5a3a22', 0, 0.6, 1.52), part(box(0.6, 0.6, 0.08), '#9fd3ff', -1, 1.2, 1.52, { emissive: '#335577', ei: 0.6, rough: 0.1 }), part(box(0.6, 0.6, 0.08), '#9fd3ff', 1, 1.2, 1.52, { emissive: '#335577', ei: 0.6, rough: 0.1 })]; },
  building: (o = {}) => { const w = o.width || 4, h = o.height || 10, d = o.depth || 4, b = box(w, h, d); b.material = makeMaterial('building', { roughness: 0.7 }); b.material.albedoTexture = buildingTexture(w, h); b.material.albedoColor = Color3.White(); b.position.y = h / 2; return [b]; },
  lamp: () => [part(cyl(3.2, 0.1, 0.16, 8), '#2b2b30', 0, 1.6, 0, { metal: 0.6, rough: 0.4 }), part(sph(0.22), '#fff2c0', 0, 3.3, 0, { emissive: '#ffe08a', ei: 3 })],
  rock: () => { const m = part(ico(0.7, 1), '#7d7d80', 0, 0.4, 0, { flat: true }); m.scaling.set(1.2, 0.8, 1); return [m]; },
  road: (o = {}) => { const len = o.length || 40, w = o.width || 5, r = MeshBuilder.CreateGround('p', { width: w, height: len }, S()); part(r, '#2b2d33', 0, 0.02, 0, { rough: 0.9 }); const out = [r]; for (let z = -len / 2 + 2; z < len / 2; z += 4) { const l = MeshBuilder.CreateGround('p', { width: 0.15, height: 1.8 }, S()); part(l, '#e8e0b0', 0, 0.03, z); out.push(l); } return out; },
  fence: (o = {}) => { const n = o.count || 8, out = []; for (let i = 0; i < n; i++) out.push(part(box(0.12, 1.1, 0.12), '#8a6a45', i * 1.2, 0.55, 0)); [0.35, 0.8].forEach(y => out.push(part(box(n * 1.2, 0.08, 0.06), '#9b7a52', (n - 1) * 0.6, y, 0))); return out; },
  mountain: () => [part(cyl(11, 0, 18, 7), '#6c7280', 0, 5.5, 0, { flat: true }), part(cyl(3.6, 0, 6.4, 7), '#f2f5fa', 0, 9.2, 0, { flat: true })],
  cloud: () => [[0, 0, 0, 1.4], [1.3, -0.1, 0.2, 1.1], [-1.3, -0.15, 0, 1], [0.4, 0.5, 0, 1]].map(([x, y, z, r]) => part(sph(r), '#ffffff', x, y, z, { emissive: '#ffffff', ei: 0.5, rough: 1 })),
  car: () => { const out = [part(box(1.9, 0.6, 4), '#c0392b', 0, 0.65, 0, { metal: 0.6, rough: 0.25 }), part(box(1.6, 0.55, 2), '#d9e6f2', 0, 1.2, -0.2, { rough: 0.05, metal: 0.2 })]; [[-0.95, 1.3], [0.95, 1.3], [-0.95, -1.3], [0.95, -1.3]].forEach(([x, z]) => { const w = part(cyl(0.3, 0.76, 0.76, 20), '#1a1a1a', x, 0.38, z); w.rotation.z = Math.PI / 2; out.push(w); }); return out; },
};
export const propTypes = Object.keys(PROPS);

/** color = main body, roofColor / trimColor / accentColor = other parts; works on every prop (house, building, car, tree, lamp …). */
function applyPropColors(meshes, type, o) {
  const tint = (m, hex) => { if (!m || !hex || !m.material) return; const mat = m.material.clone ? m.material.clone(m.material.name + '-c') : m.material; if ('albedoColor' in mat) mat.albedoColor = Color3.FromHexString(hex); else if ('diffuseColor' in mat) mat.diffuseColor = Color3.FromHexString(hex); m.material = mat; };
  if (o.color) tint(meshes[0], o.color);
  if (o.roofColor && meshes[1]) tint(meshes[1], o.roofColor);
  if (o.trimColor && meshes[2]) tint(meshes[2], o.trimColor);
  if (o.accentColor) meshes.slice(3).forEach(m => tint(m, o.accentColor));
  if (o.style === 'flat' || o.style === 'faceted') meshes.forEach(m => m.convertToFlatShadedMesh?.());
  if (o.style === 'glossy') meshes.forEach(m => { if (m.material && 'roughness' in m.material) m.material.roughness = 0.15; });
  if (o.style === 'matte') meshes.forEach(m => { if (m.material && 'roughness' in m.material) m.material.roughness = 0.95; });
}
function assemble(type, o = {}) {
  const meshes = PROPS[type](o); applyPropColors(meshes, type, o);
  const g = new TransformNode(uniqueName(o.name || type), S());
  tag(g, 'group', { prop: type, order: app.counter });
  meshes.forEach((m, i) => { m.parent = g; m.name = `${type} part ${i + 1}`; tag(m, 'mesh', {}); registerMeshForShadows(m, { cast: type !== 'cloud' && type !== 'road' }); });
  return g;
}
export function addProp(type, o = {}) {
  if (!PROPS[type]) fail(`Unknown prop "${type}". Types: ${propTypes.join(', ')}`);
  const g = assemble(type, o); const p = o.position || [0, 0, 0];
  g.position.set(p[0] || 0, type === 'cloud' ? (p[1] || 14) : (p[1] || 0), p[2] || 0);
  if (o.rotation_y != null) g.rotation.y = o.rotation_y * D2R;
  if (o.scale) g.scaling.setAll(o.scale);
  emitHierarchy(); return g;
}
export function scatter(type, { count = 10, radius = 15, center = [0, 0, 0], min_scale = 0.8, max_scale = 1.3 } = {}) {
  const made = [];
  for (let i = 0; i < Math.min(200, count); i++) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * radius, g = assemble(type);
    g.position.set(center[0] + Math.cos(a) * d, type === 'cloud' ? 14 : 0, center[2] + Math.sin(a) * d); g.rotation.y = Math.random() * 6.283;
    g.scaling.setAll(min_scale + Math.random() * (max_scale - min_scale)); made.push(g);
  }
  emitHierarchy(); return made;
}
export function addWater({ size = 60, color = '#2a6f9e', y = 0.05 } = {}) {
  const m = MeshBuilder.CreateGround(uniqueName('water'), { width: size, height: size }, S());
  m.material = makeMaterial('water', { color, roughness: 0.06, metallic: 0.4, alpha: 0.82 });
  m.position.y = y; tag(m, 'mesh', { prim: { type: 'water', params: { size } }, order: app.counter }); registerMeshForShadows(m, { cast: false }); emitHierarchy(); return m;
}
