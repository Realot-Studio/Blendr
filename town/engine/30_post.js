// ---------- post (FORMAT_SPEC §10.4): scene (HalfFloat, MSAA 4x) -> GTAO -> + bloom of emissives only -> sRGB, no tone mapping ----------
// The refs measure 0 DOF, 0 vignette, 0 grain, 0 chromatic aberration, 0 motion blur: none here. POST.sat / POST.vig stay for story effects.
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(VW, VH, { type: THREE.HalfFloatType, samples: 4 }));
composer.renderToScreen = false;
composer.addPass(new RenderPass(scene, cam));
const gtao = new GTAOPass(scene, cam, VW, VH);
gtao.output = GTAOPass.OUTPUT.Default;
gtao.blendIntensity = 1;
gtao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.5, thickness: 2, scale: 1, samples: 16, distanceFallOff: 1, screenSpaceRadius: false });
gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1, rings: 2, samples: 16 });
composer.addPass(gtao);
// sprites and additive / no-depth FX (halos, beams, rain) stay out of the AO normal pass (they came out as black boxes)
{ const ov = gtao._overrideVisibility.bind(gtao); gtao._overrideVisibility = () => { ov(); gtao.scene.traverse(o => { if ((o.isSprite || o.material?.depthWrite === false) && o.visible) { o.visible = false; gtao._visibilityCache.push(o); } }); }; }

const rtGlow = [0, 1, 2, 3].map(i => new THREE.WebGLRenderTarget(Math.ceil(VW / (i < 2 ? 4 : 16)), Math.ceil(VH / (i < 2 ? 4 : 16)), { type: THREE.HalfFloatType }));
const quadCam = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), quadScene = new THREE.Scene(); quadScene.add(quad);
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(quadScene, quadCam); };

const POST = { bloom: 0.3, vig: 0, sat: 1, ao: 1 };
const blurMat = new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, dir: { value: new THREE.Vector2() } }, vertexShader: VS,
  fragmentShader: `uniform sampler2D t; uniform vec2 dir; varying vec2 vUv;
    void main(){ vec3 c = vec3(0.); float ws = 0.;
      for (int i = -12; i <= 12; i++) { float w = exp(-float(i * i) / 32.); c += texture2D(t, vUv + dir * float(i)).rgb * w; ws += w; }
      gl_FragColor = vec4(c / ws, 1.); }`,
});
const finalMat = new THREE.ShaderMaterial({
  uniforms: { tScene: { value: null }, g1: { value: rtGlow[0].texture }, g2: { value: rtGlow[2].texture }, bloom: { value: 0.3 }, vig: { value: 0 }, sat: { value: 1 },
    expo: { value: 1 }, tone: { value: 0.75 }, contrast: { value: 1 }, grain: { value: 0 }, seed: { value: 0 }, lift: { value: new THREE.Vector3() }, gain: { value: new THREE.Vector3(1, 1, 1) } },
  vertexShader: VS,
  fragmentShader: `uniform sampler2D tScene, g1, g2; uniform float bloom, vig, sat, expo, tone, contrast, grain, seed; uniform vec3 lift, gain; varying vec2 vUv;
    vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0., 1.); }
    float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)) + seed * 17.13) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tScene, vUv).rgb + bloom * (0.6 * texture2D(g1, vUv).rgb + 0.4 * texture2D(g2, vUv).rgb);
      c *= expo;
      c = mix(clamp(c, 0., 1.), aces(c * 0.8) * 1.1, tone);                    // soft highlight shoulder instead of a hard clip
      vec3 s = clamp(sRGBTransferOETF(vec4(clamp(c, 0., 1.), 1.)).rgb, 0., 1.);
      s = (s - 0.5) * contrast + 0.5;
      s = s * gain + lift * (1. - s);
      s = mix(vec3(dot(s, vec3(0.299, 0.587, 0.114))), s, sat);
      vec2 q = vUv * 2. - 1.; s *= 1. - vig * smoothstep(0.35, 1.25, length(q * vec2(0.8, 1.0)));
      s += (hsh(vUv * 1000.) - 0.5) * grain;
      gl_FragColor = vec4(clamp(s, 0., 1.), 1.);
    }`,
});
finalMat.toneMapped = false;

const GLOW_LAYER = 1;
const BLACK = new THREE.MeshBasicMaterial({ color: 0x000000 }), hidden = [], swapped = [];
function renderPost(out = null) {
  // 1 scene + ambient occlusion
  cam.layers.set(0); cam.layers.enable(GLOW_LAYER);
  gtao.enabled = POST.ao > 0;
  composer.render();
  // 2 bloom from the glow layer only (lamps, screens, eyes): white walls never bloom (FORMAT_SPEC §10.4)
  //   every other opaque mesh is drawn black so walls and people in front of a lamp hide its glow
  const bg = scene.background, fog = scene.fog; scene.background = null; scene.fog = null; renderer.setClearColor(0x000000, 1);
  scene.traverse(o => {
    if (!o.visible || o.layers.isEnabled(GLOW_LAYER) || !(o.isMesh || o.isSprite || o.isPoints)) return;
    if (o === sky || o.isSprite || o.isPoints || o.material.transparent || o.material.depthWrite === false) { o.visible = false; hidden.push(o); return; }
    swapped.push([o, o.material]); o.material = BLACK;
  });
  renderer.setRenderTarget(rtGlow[0]); renderer.clear(); renderer.render(scene, cam);
  renderer.setRenderTarget(rtGlow[2]); renderer.clear(); renderer.render(scene, cam);
  while (hidden.length) hidden.pop().visible = true;
  while (swapped.length) { const [o, m] = swapped.pop(); o.material = m; }
  scene.background = bg; scene.fog = fog;
  for (const [a, b] of [[0, 1], [2, 3]]) {
    blurMat.uniforms.t.value = rtGlow[a].texture; blurMat.uniforms.dir.value.set(1 / rtGlow[a].width, 0); pass(blurMat, rtGlow[b]);
    blurMat.uniforms.t.value = rtGlow[b].texture; blurMat.uniforms.dir.value.set(0, 1 / rtGlow[a].height); pass(blurMat, rtGlow[a]);
  }
  // 3 final
  finalMat.uniforms.tScene.value = composer.readBuffer.texture;
  const U = finalMat.uniforms; U.bloom.value = POST.bloom; U.vig.value = Math.max(POST.vig, GRADE.vig); U.sat.value = POST.sat * GRADE.sat;
  U.expo.value = GRADE.expo; U.tone.value = GRADE.tone; U.contrast.value = GRADE.contrast; U.grain.value = GRADE.grain; U.seed.value = (window.FRAME_T ?? window.__t ?? 0) % 7.0;
  U.lift.value.set(...GRADE.lift); U.gain.value.set(...GRADE.gain);
  pass(finalMat, out);
}
