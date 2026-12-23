// Cinematic finishing, all through Babylon's DefaultRenderingPipeline (ACES tone mapping, bloom, DOF, grain,
// chromatic aberration, vignette, colour curves) + optional SSAO2, + Layers for letterbox bars and fade-to-black.
import { DefaultRenderingPipeline, ImageProcessingConfiguration, SSAO2RenderingPipeline, Layer, RawTexture, Color4, Color3,
  DepthOfFieldEffectBlurLevel, Constants } from 'babylon';
import { app, bus, DEFAULT_FILM } from '../core/app.js';
import { syncVfx } from './vfx.js';

export let pipeline, ssao;
let barTop, barBottom, fadeLayer, ipConfig;
const cameras = new Set();

export function initFilm() {
  const scene = app.scene;
  pipeline = new DefaultRenderingPipeline('film', true, scene, [app.editorCam]);
  cameras.add(app.editorCam);
  pipeline.samples = 4;
  pipeline.bloomEnabled = true; pipeline.bloomKernel = 56; pipeline.bloomScale = 0.5;
  pipeline.imageProcessingEnabled = true;
  const ip = ipConfig = pipeline.imageProcessing;
  ip.toneMappingEnabled = true; ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  ip.vignetteEnabled = true; ip.vignetteColor = new Color4(0, 0, 0, 0); ip.vignetteStretch = 0.4; ip.vignetteCameraFov = 1;
  ip.colorCurvesEnabled = true;
  pipeline.grainEnabled = true; pipeline.grain.animated = true;
  pipeline.chromaticAberrationEnabled = false;
  pipeline.depthOfFieldEnabled = false; pipeline.depthOfFieldBlurLevel = DepthOfFieldEffectBlurLevel.Medium;
  pipeline.sharpenEnabled = false; pipeline.fxaaEnabled = false;

  const black = RawTexture.CreateRGBATexture(new Uint8Array([0, 0, 0, 255]), 1, 1, scene, false, false, Constants.TEXTURE_NEAREST_SAMPLINGMODE);
  const mk = (name) => { const l = new Layer(name, null, scene, false); l.texture = black; l.alphaBlendingMode = Constants.ALPHA_COMBINE; l.isEnabled = false; return l; };
  barTop = mk('bars-top'); barBottom = mk('bars-bottom'); fadeLayer = mk('fade');
  applyFilm();
}

export function attachFilmCamera(cam) {
  if (!pipeline || cameras.has(cam)) return;
  app.scene.postProcessRenderPipelineManager.attachCamerasToRenderPipeline('film', cam);
  if (ssao && app.fx.ssao) app.scene.postProcessRenderPipelineManager.attachCamerasToRenderPipeline('ssao', cam);
  cameras.add(cam);
}
export function detachFilmCamera(cam) {
  if (!cameras.has(cam)) return;
  try { app.scene.postProcessRenderPipelineManager.detachCamerasFromRenderPipeline('film', cam); } catch { /* camera already detached */ }
  try { if (ssao) app.scene.postProcessRenderPipelineManager.detachCamerasFromRenderPipeline('ssao', cam); } catch { /* idem */ }
  cameras.delete(cam);
}

/** Push app.film (keyable values) + fx toggles into the Babylon pipeline. Cheap: called every frame the values may have changed. */
export function applyFilm() {
  if (!pipeline) return;
  syncVfx();
  const post = app.fx.post && !!(app.exporting || app.editFx);   // Edit Mode: effects off unless previewing
  syncSSAO(post && !!app.fx.ssao);
  const f = app.film;
  // Babylon returns null here while post-processing is off, so keep the config from init.
  const ip = pipeline.imageProcessing || ipConfig;
  if (!ip) return;
  ip.exposure = f.exposure * (1 - Math.min(1, Math.max(0, f.fade)));
  ip.contrast = f.contrast;
  ip.vignetteEnabled = f.vig > 0.002; ip.vignetteWeight = f.vig * 8;
  const cc = ip.colorCurves;
  cc.globalSaturation = (f.sat - 1) * 100;
  cc.midtonesHue = f.warm >= 0 ? 38 : 212; cc.midtonesDensity = Math.abs(f.warm) * 55;
  cc.highlightsHue = f.warm >= 0 ? 42 : 205; cc.highlightsDensity = Math.abs(f.warm) * 25;
  pipeline.bloomEnabled = post && f.bloom > 0.002; pipeline.bloomWeight = f.bloom; pipeline.bloomThreshold = f.bloomThreshold;
  pipeline.grainEnabled = post && f.grain > 0.001; pipeline.grain.intensity = f.grain * 220;
  pipeline.chromaticAberrationEnabled = post && f.aber > 0.01; pipeline.chromaticAberration.aberrationAmount = f.aber * 30;
  pipeline.depthOfFieldEnabled = post && app.fx.dof;
  if (post && app.fx.dof) { const d = pipeline.depthOfField; d.focusDistance = Math.max(0.1, f.dofFocus) * 1000; d.fStop = Math.max(0.7, f.dofFStop); d.focalLength = Math.max(10, f.dofFocal); }
  ip.toneMappingEnabled = post;
  ip.colorCurvesEnabled = post;
  pipeline.imageProcessingEnabled = post;
  // letterbox bars + fade layers
  const b = Math.min(0.45, Math.max(0, f.bars));
  [barTop, barBottom].forEach(l => { l.isEnabled = b > 0.001; });
  barTop.scale.set(1, b); barTop.offset.set(0, 1 - b);
  barBottom.scale.set(1, b); barBottom.offset.set(0, -(1 - b));
  const fd = Math.min(1, Math.max(0, f.fade));
  fadeLayer.isEnabled = fd > 0.001; fadeLayer.color = new Color4(1, 1, 1, fd);
}

let ssaoLive = false;
function syncSSAO(want) {
  if (!ssao || want === ssaoLive) return; ssaoLive = want; const m = app.scene.postProcessRenderPipelineManager;
  cameras.forEach(c => { try { want ? m.attachCamerasToRenderPipeline('ssao', c) : m.detachCamerasFromRenderPipeline('ssao', c); } catch (e) { console.warn('SSAO', e); } });
}
export function setSSAO(on) {
  app.fx.ssao = on;
  const scene = app.scene;
  if (on && !ssao) {
    ssao = new SSAO2RenderingPipeline('ssao', scene, { ssaoRatio: 0.5, blurRatio: 1 }, [], false);
    ssao.radius = 2.2; ssao.totalStrength = 1.1; ssao.expensiveBlur = true; ssao.samples = 16; ssao.maxZ = 150;
  }
  if (!ssao) return;
  syncSSAO(on);   // attach only on a real change (re-attaching logs Babylon 'reuse a post process' errors)
  bus.emit('fx'); bus.emit('film');
}
export function setPost(on) { app.fx.post = on; applyFilm(); }
export function setDOF(on) { app.fx.dof = on; if (on) app.fx.post = true; applyFilm(); bus.emit('fx'); bus.emit('film'); }
export function resetFilm() { Object.assign(app.film, DEFAULT_FILM); applyFilm(); }
export function setFilmOverlaysEnabled(on) { /* bars & fade are part of the picture; kept on for export */ }

export const GRADES = {
  natural: { exposure: 1, contrast: 1.12, warm: 0, sat: 1.05, vig: 0.22, grain: 0.008, bloom: 0.18, aber: 0 },
  warm_sunset: { exposure: 1.05, contrast: 1.2, warm: 0.45, sat: 1.18, vig: 0.32, grain: 0.012, bloom: 0.3, aber: 0 },
  cold_blue: { exposure: 0.95, contrast: 1.22, warm: -0.45, sat: 0.98, vig: 0.35, grain: 0.012, bloom: 0.2, aber: 0 },
  noir: { exposure: 0.95, contrast: 1.5, warm: 0, sat: 0, vig: 0.6, grain: 0.04, bloom: 0.1, aber: 0 },
  vintage: { exposure: 1, contrast: 1.12, warm: 0.35, sat: 0.78, vig: 0.5, grain: 0.05, bloom: 0.2, aber: 0.12 },
  dreamy: { exposure: 1.2, contrast: 1.0, warm: 0.15, sat: 1.1, vig: 0.28, grain: 0.0, bloom: 0.75, aber: 0 },
  horror: { exposure: 0.85, contrast: 1.3, warm: -0.2, sat: 0.55, vig: 0.65, grain: 0.04, bloom: 0.1, aber: 0.2 },
  cyberpunk: { exposure: 1, contrast: 1.3, warm: -0.15, sat: 1.4, vig: 0.38, grain: 0.015, bloom: 0.8, aber: 0.35 },
  vivid: { exposure: 1.05, contrast: 1.2, warm: 0.05, sat: 1.45, vig: 0.18, grain: 0.0, bloom: 0.25, aber: 0 },
};
export function applyGrade(name) {
  const g = GRADES[name]; if (!g) throw new Error('Unknown grade. Use: ' + Object.keys(GRADES).join(', '));
  Object.assign(app.film, g); applyFilm(); bus.emit('film'); return name;
}
