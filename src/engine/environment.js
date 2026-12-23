// World: gradient sky dome, reflection-probe IBL, ground, grid, fog, HDR environments and lighting presets.
import { MeshBuilder, StandardMaterial, PBRMaterial, DynamicTexture, Texture, Color3, Color4, Vector3, Mesh,
  HemisphericLight, ReflectionProbe, RenderTargetTexture, HDRCubeTexture, Scene, CubeTexture } from 'babylon';
import { getSetting, putSetting } from '../project/storage.js';
import { app, bus, status } from '../core/app.js';
import { tag } from '../scene/registry.js';
import { registerMeshForShadows } from './shadows.js';

export const world = { skyTop: '#3a78c9', skyBottom: '#cfe6ff', ambient: 0.45, ambientSky: '#bcd4f0', ambientGround: '#6b5d4a', envIntensity: 1, fog: null, hdr: false };
export let sky, ground, grid, probe, hemi, groundMat;
let skyTex, hdrTex;

export function initEnvironment() {
  const scene = app.scene;
  hemi = new HemisphericLight('World Ambient', new Vector3(0, 1, 0), scene);
  hemi.metadata = { ui: true };
  hemi.groundColor = Color3.FromHexString(world.ambientGround);

  skyTex = new DynamicTexture('skyGradient', { width: 8, height: 512 }, scene, false);
  sky = MeshBuilder.CreateSphere('Sky', { diameter: 900, segments: 24, sideOrientation: Mesh.BACKSIDE }, scene);
  const sm = new StandardMaterial('skyMat', scene);
  sm.disableLighting = true; sm.backFaceCulling = false; sm.fogEnabled = false; sm.emissiveTexture = skyTex;
  sm.diffuseColor = Color3.Black(); sm.specularColor = Color3.Black();
  sky.material = sm; sky.infiniteDistance = true; sky.isPickable = false; sky.applyFog = false; sky.metadata = { ui: true };
  sky.renderingGroupId = 0; sky.alwaysSelectAsActiveMesh = true;

  probe = new ReflectionProbe('worldProbe', 128, scene, true);
  probe.renderList.push(sky);
  probe.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  scene.environmentTexture = probe.cubeTexture;
  scene.environmentIntensity = world.envIntensity;

  // ground
  groundMat = new PBRMaterial('Ground Material', scene);
  groundMat.albedoTexture = makeNoiseTexture(scene, '#5c7a4a', '#4a6b3c');
  groundMat.albedoTexture.uScale = groundMat.albedoTexture.vScale = 28;
  groundMat.roughness = 0.96; groundMat.metallic = 0;
  ground = MeshBuilder.CreateGround('Ground', { width: 120, height: 120, subdivisions: 1 }, scene);
  ground.material = groundMat; ground.receiveShadows = true;
  tag(ground, 'mesh', { persistent: true });
  registerMeshForShadows(ground, { cast: false });

  // grid (editor-only helper)
  const lines = [], colors = [], N = 40;
  for (let i = -N; i <= N; i++) {
    const c = i === 0 ? new Color4(0.75, 0.3, 0.3, 0.9) : (i % 5 === 0 ? new Color4(0.45, 0.45, 0.45, 0.8) : new Color4(0.3, 0.3, 0.3, 0.55));
    lines.push([new Vector3(i, 0, -N), new Vector3(i, 0, N)]); colors.push([c, c]);
    const c2 = i === 0 ? new Color4(0.3, 0.45, 0.8, 0.9) : c;
    lines.push([new Vector3(-N, 0, i), new Vector3(N, 0, i)]); colors.push([c2, c2]);
  }
  grid = MeshBuilder.CreateLineSystem('Grid', { lines, colors }, scene);
  grid.position.y = 0.012; grid.isPickable = false; grid.metadata = { ui: true }; grid.alwaysSelectAsActiveMesh = true;
  grid.applyFog = false;

  applyWorld();
}

export function makeNoiseTexture(scene, c1, c2, size = 512) {
  const t = new DynamicTexture('noise', { width: size, height: size }, scene, true);
  const ctx = t.getContext();
  ctx.fillStyle = c1; ctx.fillRect(0, 0, size, size);
  const a = Color3.FromHexString(c1), b = Color3.FromHexString(c2);
  for (let i = 0; i < size * size / 5; i++) {
    const x = Math.random() * size, y = Math.random() * size, k = Math.random();
    ctx.fillStyle = `rgba(${(a.r + (b.r - a.r) * k) * 255 | 0},${(a.g + (b.g - a.g) * k) * 255 | 0},${(a.b + (b.b - a.b) * k) * 255 | 0},.55)`;
    ctx.fillRect(x, y, 2 + Math.random() * 3, 1 + Math.random() * 4);
  }
  t.update(); t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilterLevel = 8;
  return t;
}

function paintSky() {
  const ctx = skyTex.getContext(), h = 512;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, world.skyTop); g.addColorStop(0.48, world.skyTop); g.addColorStop(0.5, world.skyBottom); g.addColorStop(1, shade(world.skyBottom, 0.72));
  // sphere UV: v=1 at the top in Babylon -> flip the gradient
  ctx.save(); ctx.scale(1, -1); ctx.translate(0, -h); ctx.fillStyle = g; ctx.fillRect(0, 0, 8, h); ctx.restore();
  skyTex.update(true);
}
const shade = (hex, k) => { const c = Color3.FromHexString(hex).scale(k); return c.toHexString(); };

/** Re-apply world settings to the scene (sky, ambient, fog, probe). */
export function applyWorld() {
  const scene = app.scene;
  if (!world.hdr) { paintSky(); sky.setEnabled(true); }
  scene.clearColor = Color4.FromColor3(Color3.FromHexString(world.skyBottom), 1);
  hemi.diffuse = Color3.FromHexString(world.ambientSky);
  hemi.groundColor = Color3.FromHexString(world.ambientGround);
  hemi.intensity = world.ambient;
  scene.environmentIntensity = world.envIntensity;
  if (world.fog) {
    scene.fogMode = Scene.FOGMODE_LINEAR; scene.fogColor = Color3.FromHexString(world.fog.color);
    scene.fogStart = world.fog.near; scene.fogEnd = world.fog.far;
  } else scene.fogMode = Scene.FOGMODE_NONE;
  if (!world.hdr) { probe.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE; scene.environmentTexture = probe.cubeTexture; }
  bus.emit('world');
}
export function setSky(top, bottom) { world.skyTop = top; world.skyBottom = bottom; world.hdr = false; clearHDR(false); applyWorld(); }
export function setFog(f) { world.fog = f; applyWorld(); }

/** Import an equirectangular .hdr file (kept local through an object URL). Babylon builds the cube + spherical harmonics. */
export function loadHDR(file, { persist = true } = {}) {
  return new Promise(resolve => {
  const url = URL.createObjectURL(file);
  const tex = new HDRCubeTexture(url, app.scene, 512, false, true, false, true, () => {
    clearHDR(false);
    hdrTex = tex; world.hdr = true;
    if (persist) { world.hdrKey = 'hdr:' + file.name + ':' + file.size; putSetting(world.hdrKey, file).catch(() => {}); } // survives reloads
    app.scene.environmentTexture = tex;
    const mat = sky.material; mat.emissiveTexture = null; mat.reflectionTexture = tex.clone();
    mat.reflectionTexture.coordinatesMode = Texture.SKYBOX_MODE; mat.disableLighting = true;
    hemi.intensity = 0.12; world.ambient = 0.12;
    applyWorld(); status('HDR environment loaded: ' + file.name); URL.revokeObjectURL(url); resolve(true);
  }, () => { status('HDR load failed (use an equirectangular .hdr file)', true); URL.revokeObjectURL(url); resolve(false); });
  });
}
export function clearHDR(reapply = true) {
  if (hdrTex) { hdrTex.dispose(); hdrTex = null; }
  const mat = sky?.material; if (mat) { mat.reflectionTexture?.dispose(); mat.reflectionTexture = null; mat.emissiveTexture = skyTex; }
  world.hdr = false; if (reapply) { world.ambient = Math.max(world.ambient, 0.45); applyWorld(); }
}

export function setHelpersVisible(on) { grid.setEnabled(on && world.gridOn !== false); }
export function toggleGrid() { world.gridOn = world.gridOn === false; grid.setEnabled(world.gridOn); return world.gridOn; }

export function serializeWorld() { return JSON.parse(JSON.stringify({ ...world })); }
export async function restoreWorld(w) {
  Object.assign(world, { fog: null, hdr: false, hdrKey: null }, w || {});
  const key = world.hdrKey;
  world.hdr = false; applyWorld(); grid.setEnabled(world.gridOn !== false);
  if (key) {
    try {
      const file = await getSetting(key);
      if (file) {
        const loaded = await loadHDR(file, { persist: false });
        if (loaded) { world.hdrKey = key; world.hdr = true; applyWorld(); }
        else { world.hdr = false; status(`Could not restore saved HDRI (${file.name || 'environment'}).`, true); }
      }
    } catch (error) { world.hdr = false; status(`Could not restore saved HDRI: ${error.message}`, true); }
  }
  return { hdr: !!world.hdr, fog: world.fog };
}
