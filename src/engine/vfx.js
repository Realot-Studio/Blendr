// Scene VFX: god rays (screen-space light scattering with depth occlusion, the technique behind Babylon's
// VolumetricLightScatteringPostProcess), screen-space global illumination (one light bounce) and the
// "show VFX in editor" switch. Built on Babylon's PostProcess + GeometryBufferRenderer (depth + normals).
import { PostProcess, ShaderStore, Texture, Constants, Vector3, Color3 } from 'babylon';
import { app, bus } from '../core/app.js';
import { world, hemi } from './environment.js';
import { syncEditorShadows } from './performance.js';

const KEY = 'blendr.editorVfx';
const SKY = 'bool isSky(float z) { return abs(z) < 0.0001 || abs(z) > 250.0; }';

ShaderStore.ShadersStore.blendrCopyPixelShader = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
void main() { gl_FragColor = texture2D(textureSampler, vUV); }`;

// Pass 2 (half resolution output): gather light bounced from nearby visible surfaces.
ShaderStore.ShadersStore.blendrGiPixelShader = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler, depthSampler, normalSampler;
uniform vec2 proj;          // tan(fov/2) * aspect, tan(fov/2)
uniform float radius, enabled, linearIn;
${SKY}
vec3 viewPos(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * proj * abs(z), z); }
void main() {
  float z = texture2D(depthSampler, vUV).r;
  if (enabled < 0.5 || isSky(z)) { gl_FragColor = vec4(0.0); return; }
  vec3 P = viewPos(vUV, z), N = normalize(texture2D(normalSampler, vUV).xyz);
  float screenR = clamp(radius / (abs(z) * proj.y) * 0.5, 0.01, 0.35);
  float rot = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 32; i++) {
    float t = (float(i) + 0.5) / 32.0;
    float a = float(i) * 2.3999632 + rot;
    vec2 uv = vUV + vec2(cos(a) * proj.y / proj.x, sin(a)) * screenR * sqrt(t);
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) continue;
    float sz = texture2D(depthSampler, uv).r;
    if (isSky(sz)) continue;
    vec3 v = viewPos(uv, sz) - P;
    float d2 = dot(v, v); vec3 dir = v / sqrt(d2 + 0.0001);
    float receive = max(dot(N, dir) - 0.04, 0.0);
    float emit = max(dot(normalize(texture2D(normalSampler, uv).xyz), -dir), 0.0);
    vec3 c = texture2D(textureSampler, uv).rgb;
    if (linearIn < 0.5) c = pow(c, vec3(2.2));
    sum += min(c, vec3(4.0)) * receive * emit / (1.0 + 2.0 * d2 / (radius * radius));
  }
  gl_FragColor = vec4(sum * (6.0 / 32.0), 1.0);
}`;

// Pass 3: depth-aware denoise of the bounce light + add it, then march toward the sun for the light shafts.
ShaderStore.ShadersStore.blendrCompositePixelShader = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler, sceneSampler, depthSampler;
uniform vec2 giTexel, sunUV;
uniform vec3 sunColor;
uniform float giAmount, rayAmount, aspect, linearIn, bars, fade;
${SKY}
float sunSource(vec2 uv) {
  if (!isSky(texture2D(depthSampler, clamp(uv, 0.001, 0.999)).r)) return 0.0;  // geometry blocks the light
  float r = length((uv - sunUV) * vec2(aspect, 1.0));
  return smoothstep(0.045, 0.015, r) + 0.4 * exp(-r * 7.0);
}
void main() {
  vec4 base = texture2D(sceneSampler, vUV);
  if (vUV.y < bars || vUV.y > 1.0 - bars) { gl_FragColor = base; return; }
  vec3 col = linearIn > 0.5 ? base.rgb : pow(base.rgb, vec3(2.2));
  float z = texture2D(depthSampler, vUV).r;
  if (giAmount > 0.0 && !isSky(z)) {
    vec3 gi = vec3(0.0); float total = 0.0;
    for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) {
      vec2 uv = vUV + vec2(float(x), float(y)) * giTexel * 1.5;
      float w = exp(-abs(texture2D(depthSampler, uv).r - z) * 12.0 / abs(z)) * exp(-float(x * x + y * y) * 0.18) + 0.0001;
      gi += texture2D(textureSampler, uv).rgb * w; total += w;
    }
    vec3 albedo = clamp(col * 1.4 + 0.12, 0.0, 1.0);     // no albedo buffer: estimate from the lit colour
    col += gi / total * albedo * giAmount * (1.0 - fade);
  }
  if (rayAmount > 0.0) {
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec2 step = (sunUV - vUV) / 72.0;
    float weight = 1.0, light = 0.0, norm = 0.0;
    for (int i = 0; i < 72; i++) {
      light += sunSource(vUV + step * (float(i) + jitter)) * weight;
      norm += weight; weight *= 0.982;
    }
    vec3 ray = sunColor * (light / norm) * rayAmount * 2.2 * (1.0 - fade);
    col = linearIn > 0.5 ? col + ray : 1.0 - (1.0 - clamp(col, 0.0, 1.0)) * (1.0 - clamp(ray, 0.0, 1.0));
  }
  if (linearIn < 0.5) col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  gl_FragColor = vec4(col, base.a);
}`;

let chain = null;            // { camera, copy, gi, composite }
let gbuffer = null;

/** Effects are drawn during export, and in the editor only while "VFX" is switched on. */
export const vfxVisible = () => !!(app.exporting || app.editFx);
const wantPasses = () => vfxVisible() && (app.fx.gi || app.fx.godrays);

const sunLight = () => app.scene.lights.find(l => l.getClassName() === 'DirectionalLight' && l.isEnabled() && l.parent?.isEnabled());
export function sunDirection(light = sunLight()) {
  if (!light) return null;
  light.parent?.computeWorldMatrix(true);
  const d = light.parent ? Vector3.TransformNormal(light.direction, light.parent.getWorldMatrix()) : light.direction.clone();
  return d.normalize().scaleInPlace(-1);   // from the scene toward the sun
}

function sunOnScreen(camera) {
  const light = sunLight(), dir = sunDirection(light);
  if (!dir) return null;
  const v = Vector3.TransformNormal(dir, camera.getViewMatrix());
  const forward = app.scene.useRightHandedSystem ? -v.z : v.z;
  if (forward <= 0.05) return null;       // sun is behind the camera
  const ty = Math.tan(camera.fov / 2), tx = ty * app.engine.getAspectRatio(camera);
  const u = 0.5 + 0.5 * v.x / forward / tx, w = 0.5 + 0.5 * v.y / forward / ty;
  const off = Math.hypot(u - 0.5, w - 0.5);
  const visible = Math.min(1, (forward - 0.05) * 3) * Math.max(0, Math.min(1, 2.2 - off * 1.6));
  return { u, v: w, visible, light };
}

function build(camera) {
  const engine = app.engine;
  const options = extra => ({ size: 1, samplingMode: Texture.BILINEAR_SAMPLINGMODE, engine, textureType: Constants.TEXTURETYPE_HALF_FLOAT, ...extra });
  const copy = new PostProcess('vfx copy', 'blendrCopy', options());
  const gi = new PostProcess('vfx bounce', 'blendrGi', options({ uniforms: ['proj', 'radius', 'enabled', 'linearIn'], samplers: ['depthSampler', 'normalSampler'] }));
  // size 0.5 = this pass's INPUT (the bounce pass output) is half resolution.
  const composite = new PostProcess('vfx composite', 'blendrComposite', options({ size: 0.5,
    uniforms: ['giTexel', 'sunUV', 'sunColor', 'giAmount', 'rayAmount', 'aspect', 'linearIn', 'bars', 'fade'], samplers: ['sceneSampler', 'depthSampler'] }));
  copy.samples = 4;
  const linear = () => (app.scene.imageProcessingConfiguration.applyByPostProcess ? 1 : 0);
  gi.onApply = effect => {
    const ty = Math.tan(camera.fov / 2), [depth, normal] = gbuffer.getGBuffer().textures;
    effect.setTexture('depthSampler', depth); effect.setTexture('normalSampler', normal);
    effect.setFloat2('proj', ty * engine.getAspectRatio(camera), ty);
    effect.setFloat('radius', app.fx.giRadius); effect.setFloat('enabled', app.fx.gi ? 1 : 0); effect.setFloat('linearIn', linear());
  };
  composite.onApply = effect => {
    const sun = app.fx.godrays ? sunOnScreen(camera) : null;
    effect.setTextureFromPostProcess('sceneSampler', copy);
    effect.setTexture('depthSampler', gbuffer.getGBuffer().textures[0]);
    effect.setFloat2('giTexel', 1 / composite.width, 1 / composite.height);
    effect.setFloat2('sunUV', sun?.u ?? 0.5, sun?.v ?? 0.5);
    effect.setColor3('sunColor', sun ? sun.light.diffuse : Color3.Black());
    effect.setFloat('rayAmount', sun ? app.fx.godrayStrength * sun.visible * Math.min(1.3, sun.light.intensity / 3) : 0);
    effect.setFloat('giAmount', app.fx.gi ? app.fx.giAmount : 0);
    effect.setFloat('aspect', engine.getAspectRatio(camera)); effect.setFloat('linearIn', linear());
    effect.setFloat('bars', Math.max(0, app.film.bars)); effect.setFloat('fade', Math.min(1, Math.max(0, app.film.fade)));
  };
  // Run first in the chain, so tone mapping, bloom and DOF treat the new light like any other light.
  [composite, gi, copy].forEach(p => camera.attachPostProcess(p, 0));
  return { camera, copy, gi, composite };
}

function teardown() {
  if (!chain) return;
  const { camera, copy, gi, composite } = chain;
  [copy, gi, composite].forEach(p => p.dispose(camera));
  chain = null;
}

/** One-bounce light from the ground, also for surfaces the screen-space pass cannot see. */
function groundBounce() {
  const base = Color3.FromHexString(world.ambientGround);
  const light = vfxVisible() && app.fx.gi ? sunLight() : null;
  if (light) {
    const height = Math.max(0, sunDirection(light).y);
    const albedo = app.scene.getMaterialByName('Ground Material')?.albedoColor || Color3.White();
    const k = app.fx.giAmount * 0.45 * height * Math.min(1.5, light.intensity / 3);
    base.addInPlace(light.diffuse.multiply(albedo).multiply(new Color3(0.45, 0.55, 0.35)).scale(k));
  }
  hemi.groundColor.copyFrom(base);
}

export function syncVfx() {
  const scene = app.scene;
  if (!scene || !hemi) return;
  scene.particlesEnabled = vfxVisible();
  groundBounce();
  if (!wantPasses() || !scene.activeCamera) {
    teardown();
    if (gbuffer && !wantPasses()) { scene.disableGeometryBufferRenderer(); gbuffer = null; }
    return;
  }
  if (!gbuffer) {
    gbuffer = scene.enableGeometryBufferRenderer(1);
    if (!gbuffer) { app.fx.gi = app.fx.godrays = false; bus.emit('status', 'This GPU cannot run God rays / Light bounce', true); return; }
  }
  if (chain?.camera !== scene.activeCamera) { teardown(); chain = build(scene.activeCamera); }
}

/** Export waits for the effect shaders, so the first frame already has them. */
export async function vfxReady() {
  syncVfx();
  for (let i = 0; chain && i < 300; i++) {
    if ([chain.copy, chain.gi, chain.composite].every(p => p.isReady())) return;
    await new Promise(r => setTimeout(r, 30));
  }
}

export function setVfxOptions(options = {}) {
  const num = (k, min, max) => { if (options[k] === undefined) return; const v = Number(options[k]); if (Number.isFinite(v)) app.fx[k] = Math.min(max, Math.max(min, v)); };
  if (options.gi !== undefined) app.fx.gi = !!options.gi;
  if (options.godrays !== undefined) app.fx.godrays = !!options.godrays;
  num('giAmount', 0, 3); num('giRadius', 0.5, 12); num('godrayStrength', 0, 2);
  syncVfx(); bus.emit('fx'); bus.emit('film');
  return { ...app.fx };
}

export function setEditorVfx(on) {
  app.editFx = !!on;
  try { localStorage.setItem(KEY, app.editFx ? '1' : '0'); } catch { /* storage unavailable */ }
  syncEditorShadows();
  bus.emit('editor-vfx', app.editFx); bus.emit('fx'); bus.emit('film');
}

/** Turn the editor camera so the sun is in frame (god rays only show when you look toward it). */
export function lookTowardSun() {
  const dir = sunDirection(), cam = app.editorCam;
  if (!dir) return false;
  const flat = new Vector3(dir.x, 0, dir.z).normalize();
  const eye = cam.target.subtract(flat.scale(Math.min(cam.radius, 14)));
  const rise = Math.max(0.05, Math.min(0.5, dir.y));
  eye.y = 1.4;
  cam.setTarget(eye.add(new Vector3(flat.x, rise * 0.6, flat.z).scale(14)));
  cam.setPosition(eye);
  return true;
}

export function initVfx() {
  try { app.editFx = localStorage.getItem(KEY) !== '0'; } catch { app.editFx = true; }
  app.scene.onBeforeRenderObservable.add(syncVfx);   // follows camera cuts
  syncEditorShadows();
}
