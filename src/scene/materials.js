// Materials: everything is Babylon PBR (physically based) for a cinematic look; textures are Babylon Textures.
import { PBRMaterial, StandardMaterial, Texture, Color3 } from 'babylon';
import { app, bus, status } from '../core/app.js';
import { assets } from './assets.js';

export function makeMaterial(name, { color = '#d8d4cc', roughness = 0.62, metallic = 0, emissive = null, emissiveIntensity = 1, alpha = 1 } = {}) {
  const m = new PBRMaterial(name, app.scene);
  m.albedoColor = Color3.FromHexString(color); m.roughness = roughness; m.metallic = metallic;
  if (emissive) { m.emissiveColor = Color3.FromHexString(emissive); m.emissiveIntensity = emissiveIntensity; }
  if (alpha < 1) { m.alpha = alpha; m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND; }
  m.environmentIntensity = 1; m.metadata = { slots: {} };
  return m;
}

export const SLOTS = {
  albedo: { label: 'Color / Albedo', prop: 'albedoTexture' },
  normal: { label: 'Normal map', prop: 'bumpTexture' },
  metalRough: { label: 'Metal (B) + Rough (G)', prop: 'metallicTexture' },
  emissive: { label: 'Emission', prop: 'emissiveTexture' },
  ao: { label: 'Ambient occlusion', prop: 'ambientTexture' },
  opacity: { label: 'Opacity', prop: 'opacityTexture' },
};

/** Convert Standard (e.g. OBJ) materials to PBR so every object shares one lighting model. */
export function ensurePBR(mesh) {
  const m = mesh.material;
  if (!m || m.getClassName() === 'PBRMaterial') return m;
  const p = makeMaterial(m.name + ' PBR', { color: (m.diffuseColor || Color3.White()).toHexString(), roughness: 0.7 });
  if (m.diffuseTexture) p.albedoTexture = m.diffuseTexture;
  if (m.alpha < 1) { p.alpha = m.alpha; p.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND; }
  mesh.material = p; return p;
}
export const isPBR = m => m?.getClassName?.() === 'PBRMaterial';

export function assignImage(mesh, slot, assetId, tile) {
  const a = assets.get(assetId); if (!a || a.type !== 'image') throw new Error('Pick an imported image first');
  const m = ensurePBR(mesh); if (!m) throw new Error('Mesh has no material');
  const S = SLOTS[slot]; if (!S) throw new Error('Unknown texture slot ' + slot);
  const old = m[S.prop];
  const t = new Texture(a.url, app.scene, false, true, Texture.TRILINEAR_SAMPLINGMODE, null, null, null, false, undefined, undefined, undefined, a.mime);
  t.name = a.name; t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilterLevel = 8;
  if (tile) { t.uScale = tile.u; t.vScale = tile.v; t.uOffset = tile.ou || 0; t.vOffset = tile.ov || 0; }
  if (slot === 'metalRough') { m.useRoughnessFromMetallicTextureGreen = true; m.useMetallnessFromMetallicTextureBlue = true; m.useRoughnessFromMetallicTextureAlpha = false; }
  if (slot === 'opacity') m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  if (slot === 'albedo' && old === null && m.albedoColor) m.albedoColor = Color3.White();
  m[S.prop] = t;
  (m.metadata ||= { slots: {} }).slots ||= {}; m.metadata.slots[slot] = assetId;
  old?.dispose();
  bus.emit('material-changed', mesh); return t;
}
export function clearSlot(mesh, slot) {
  const m = mesh.material, S = SLOTS[slot]; if (!m || !S) return;
  m[S.prop]?.dispose(); m[S.prop] = null; if (m.metadata?.slots) delete m.metadata.slots[slot];
  bus.emit('material-changed', mesh);
}
export function setTiling(mesh, u, v, ou = 0, ov = 0) {
  const m = mesh.material; if (!m) return;
  Object.values(SLOTS).forEach(S => { const t = m[S.prop]; if (t?.uScale !== undefined) { t.uScale = u; t.vScale = v; t.uOffset = ou; t.vOffset = ov; } });
  m.metadata ||= {}; m.metadata.tile = { u, v, ou, ov };
}
export function getTiling(mesh) { return mesh.material?.metadata?.tile || { u: 1, v: 1, ou: 0, ov: 0 }; }
