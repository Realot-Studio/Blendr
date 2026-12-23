// Reversible edit-mode rendering controls. Final export temporarily promotes
// every setting to maximum quality, then restores the user's edit preferences.
import { app, bus } from '../core/app.js';
import { SLOTS } from '../scene/materials.js';

const EDIT_LOD = '_blendrEditLod';
const RAW_TEXTURES = 'editRawTextures';

function removeEditLod(mesh) {
  for (const level of mesh.getLODLevels?.() || []) {
    if (level.mesh?.metadata?.[EDIT_LOD]) {
      mesh.removeLODLevel(level.mesh);
      level.mesh.dispose();
    }
  }
}

async function setVertexQuality(ratio) {
  const meshes = app.scene.meshes.filter(m => m.getTotalVertices?.() > 1000 && m.metadata?.kind === 'mesh');
  for (const mesh of meshes) {
    removeEditLod(mesh);
    if (ratio >= 1) continue;
    await new Promise(resolve => {
      let resolved = false;
      const finish = () => {
        for (const level of mesh.getLODLevels?.() || []) {
          if (level.mesh && level.mesh !== mesh) level.mesh.metadata ||= {};
          if (level.mesh?.metadata) level.mesh.metadata[EDIT_LOD] = true;
        }
        if (!resolved) { resolved = true; resolve(); }
      };
      const timeout = setTimeout(finish, 5000);
      try { mesh.simplify([{ quality: Math.max(0.05, Math.min(1, ratio)), distance: Math.max(25, (app.performance.cullingDistance || 80) * 0.35) }], false, undefined, finish); }
      catch (error) { clearTimeout(timeout); console.warn('mesh simplification', mesh.name, error); finish(); }
    });
  }
}

function setRawMode(on) {
  for (const mesh of app.scene.meshes) {
    const m = mesh.material;
    if (!m || m.getClassName?.() !== 'PBRMaterial') continue;
    m.metadata ||= {};
    if (on) {
      m.metadata[RAW_TEXTURES] ||= {};
      for (const spec of Object.values(SLOTS)) {
        const prop = spec.prop;
        if (m[prop] && !m.metadata[RAW_TEXTURES][prop]) m.metadata[RAW_TEXTURES][prop] = m[prop];
        m[prop] = null;
      }
    } else {
      for (const [prop, texture] of Object.entries(m.metadata[RAW_TEXTURES] || {})) m[prop] = texture;
      delete m.metadata[RAW_TEXTURES];
    }
  }
}

export async function applyPerformanceSettings({ final = false } = {}) {
  const s = final ? {
    vertexRatio: 1,
    shadows: true,
    lights: true,
    frustumCulling: true,
    cullingDistance: 800,
    rawMode: false,
    fpsLimit: app.performance.fpsLimit || 30,
    batterySaver: false,
  } : app.performance;

  app.scene.shadowsEnabled = s.batterySaver ? false : (s.shadows || (!final && app.editFx));
  app.scene.skipFrustumClipping = !s.frustumCulling;
  app.editorCam.maxZ = s.cullingDistance;
  const activeCamera = app.activeCam?.metadata?.camera;
  if (activeCamera) {
    if (final) {
      activeCamera.maxZ = activeCamera.metadata?._blendrFullMaxZ ?? 800;
    } else {
      activeCamera.metadata ||= {};
      if (activeCamera.maxZ !== s.cullingDistance && activeCamera.metadata._blendrFullMaxZ === undefined) activeCamera.metadata._blendrFullMaxZ = activeCamera.maxZ;
      activeCamera.maxZ = s.cullingDistance;
    }
  }
  app.scene.lights.forEach(light => {
    if (light.metadata?.ui) return;
    light.setEnabled(s.batterySaver ? false : s.lights);
  });
  setRawMode(s.rawMode);
  await setVertexQuality(s.vertexRatio);
  bus.emit('performance');
}

/** "VFX in editor" also shows shadows, without rebuilding the low-poly meshes. */
export function syncEditorShadows() {
  app.scene.shadowsEnabled = app.performance.batterySaver ? false : (app.performance.shadows || app.editFx);
  bus.emit('performance');
}

export async function setFinalRenderMode(on) {
  await applyPerformanceSettings({ final: on });
}

export function performanceSettings() {
  return { ...app.performance };
}

