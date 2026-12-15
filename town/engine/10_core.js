// ---------- core: renderer, helpers, sun + sky, materials, canvas textures (units = Roblox studs, R6 adult = 5.2) ----------
const VW = innerWidth, VH = innerHeight, S = VW / 1080;   // S: px scale vs the 1080x1920 spec
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(VW, VH, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(60, VW / VH, 0.05, 2500);

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = u => { u = clamp(u); return u * u * (3 - 2 * u); };
const easeOut = u => 1 - (1 - clamp(u)) ** 3;
const easeIn = u => clamp(u) ** 3;
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const col = c => new THREE.Color(c);

// ---- light (FORMAT_SPEC §10.2-10.3): Blender "Standard" look = NoToneMapping that clips; huge sky fill, bluish shadows ----
const sun = new THREE.DirectionalLight(0xfff3df, 2.75);
sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const SUN_DIR = V3(-0.5, 0.82, 0.45).normalize(), SUN_DIR0 = SUN_DIR.clone();   // elevation ~45 deg, fixed in the world
const hemi = new THREE.HemisphereLight(0x9fd4ff, 0xaebcd8, 2.2); scene.add(hemi);
function aimSun(at, size) {           // shadow box centred on what the camera looks at, sized to the shot
  const s = clamp(size, 4, 160);
  sun.target.position.copy(at); sun.position.copy(at).addScaledVector(SUN_DIR, s * 3 + 40);
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: s * 6 + 160 });
  sun.shadow.camera.updateProjectionMatrix();
}

// ---- sky: vertical gradient dome + painted streaky clouds (rendered colours = the hex below: NoToneMapping) ----
// clouds: 3D value noise on the view direction, stretched flat (thin wisps 3-30 deg up, like the refs' painted sky); amount per TIME preset
const SKY = { top: col('#3a9bfd'), mid: col('#66b1ff'), low: col('#90c8fc'), cloud: col('#ffffff'), cl: { value: 0 } };
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: SKY.top }, mid: { value: SKY.mid }, low: { value: SKY.low }, cloud: { value: SKY.cloud }, cl: SKY.cl },
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }',
  fragmentShader: `uniform vec3 top, mid, low, cloud; uniform float cl; varying vec3 vD;
    float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
    float n(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
    void main(){ float y = vD.y; vec3 c = y > 0.12 ? mix(mid, top, smoothstep(0.12, 0.7, y)) : mix(low, mid, smoothstep(-0.02, 0.12, y));
      vec3 q = vD * vec3(3.2, 34., 3.2);
      float k = n(q) * .55 + n(q * vec3(2.3, 1.7, 2.3) + 7.1) * .3 + n(q * vec3(6., 2.5, 6.) + 3.3) * .15;
      k = smoothstep(.52, .78, k) * smoothstep(.04, .14, y) * (1. - smoothstep(.3, .55, y));
      gl_FragColor = vec4(mix(c, cloud, k * cl), 1.); }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), skyMat); sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);
// environment light = the sky dome (PMREM), rebuilt when the time of day changes
const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene();
envScene.add(new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), skyMat));
{ const g = new THREE.Mesh(new THREE.CircleGeometry(1400, 32), new THREE.MeshBasicMaterial({ color: '#9ccf86' })); g.rotation.x = -Math.PI / 2; g.position.y = -20; envScene.add(g); }   // grass bounce
let envRT = null;
function rebuildEnv() { if (envRT) envRT.dispose(); envRT = pmrem.fromScene(envScene, 0.04, 0.1, 2000); scene.environment = envRT.texture; }
const TIME = {
  day: { top: '#3a8fe8', mid: '#62a8f0', low: '#9cc6ee', sun: 2.05, sunCol: '#ffe9cc', hemi: 1.5, hemiSky: '#b3d3fa', hemiGnd: '#c9b8a0', fog: '#a6c9ec', fogD: [260, 1500], cloud: [0.9, '#ffffff'] },
  // night (FORMAT_SPEC §10.3): a dark navy sky over a brightly lit town, warm frontal key on a cold blue fill. The first rig (sun 0.8,
  // hemi 2.2) left night shots at L 0.27-0.34, far darker than the format's night frames (~0.50): this one gives 0.50-0.80.
  // Lit windows, lamps and bloom 1.1 come from setNight (46_town2).
  night: { top: '#33406c', mid: '#4a5a90', low: '#6a78a8', sun: 3.8, sunCol: '#ffd9a8', hemi: 4.6, hemiSky: '#8f9cdc', hemiGnd: '#5e6894', fog: '#56649a', fogD: [220, 1500], cloud: [0.5, '#4b5784'] },
  grey: { top: '#7d8796', mid: '#98a2b0', low: '#b4bcc6', sun: 0.6, sunCol: '#dfe6f0', hemi: 2.2, hemiSky: '#c3cad6', hemiGnd: '#8e958c', fog: '#aab2bd', fogD: [120, 900] },
};

// ---- CINEMATIC MOODS (story-driven light + grade). Pick per shot with `time: '<name>'` (or setTime(name)).
//   day        clear, friendly, soft warm sun            golden   late-afternoon warmth: hope, nostalgia, warm resolution
//   overcast   flat cool grey, low contrast              sad      melancholy: loneliness, loss, "nobody cares" beats
//   cozy       warm low key, amber fill (interiors)      tense    desaturated green-grey, heavy vignette: suspense, danger
//   dawn       pink-peach soft light: new beginning      storm / night  existing dark presets (+ grade)
//   dramatic   hard low sun, deep shadows, punchy: reveal, conflict, climax      dusk  purple-orange: bittersweet end of day
// p.dir = sun direction (world), p.g = grade: expo, tone (0 clip..1 filmic), contrast, sat, lift/gain rgb, vig, grain.
const GRADE_BASE = { expo: 1.0, tone: 0.75, contrast: 1.04, sat: 1.04, lift: [0.0, 0.0, 0.0], gain: [1, 1, 1], vig: 0.2, grain: 0.018 };
const GRADE = { ...GRADE_BASE };
TIME.day.g = { expo: 1.06, tone: 0.8, contrast: 1.06, sat: 1.05, gain: [1.02, 1.0, 0.96], vig: 0.22 };
TIME.night.g = { expo: 1.1, tone: 0.6, contrast: 1.08, sat: 0.95, gain: [0.96, 1.0, 1.1], lift: [0.0, 0.01, 0.03], vig: 0.3 };
TIME.grey.g = { expo: 1.05, tone: 0.7, contrast: 0.98, sat: 0.82, gain: [0.97, 1.0, 1.05], vig: 0.28 };
TIME.golden = { top: '#4a86d8', mid: '#e9b27c', low: '#ffc98e', sun: 2.6, sunCol: '#ffc27a', hemi: 1.25, hemiSky: '#c7d3f0', hemiGnd: '#d6a878', fog: '#f0c696', fogD: [200, 1300], cloud: [0.8, '#ffe1c0'], dir: V3(-0.78, 0.34, 0.5),
  g: { expo: 1.05, tone: 0.85, contrast: 1.1, sat: 1.1, gain: [1.07, 1.0, 0.88], lift: [0.012, 0.004, 0], vig: 0.3, grain: 0.022 } };
TIME.overcast = { top: '#6f7b8e', mid: '#8c97a6', low: '#aab4c0', sun: 0.55, sunCol: '#dfe6f0', hemi: 1.9, hemiSky: '#b9c3d2', hemiGnd: '#7f8a82', fog: '#9ba5b2', fogD: [120, 900], cloud: [0.6, '#cfd6e0'],
  g: { expo: 1.04, tone: 0.8, contrast: 1.02, sat: 0.78, gain: [0.96, 0.99, 1.06], vig: 0.36, grain: 0.03 } };
TIME.sad = TIME.overcast;
TIME.cozy = { top: '#7a6a8c', mid: '#c49a7c', low: '#e8bf94', sun: 1.2, sunCol: '#ffcf93', hemi: 1.35, hemiSky: '#f3d2a8', hemiGnd: '#b98a5c', fog: '#e8c6a0', fogD: [260, 1500], cloud: [0.4, '#ffe6c8'], dir: V3(-0.55, 0.45, 0.7),
  g: { expo: 1.08, tone: 0.8, contrast: 1.08, sat: 1.06, gain: [1.08, 1.0, 0.88], lift: [0.01, 0.004, 0], vig: 0.34, grain: 0.024 } };
TIME.dawn = { top: '#6b86c8', mid: '#e8a9a8', low: '#ffd0b0', sun: 1.7, sunCol: '#ffc0a0', hemi: 1.4, hemiSky: '#d6c0e0', hemiGnd: '#d6a8a0', fog: '#f2c8c0', fogD: [200, 1300], cloud: [0.7, '#ffd8d0'], dir: V3(0.8, 0.3, 0.4),
  g: { expo: 1.05, tone: 0.85, contrast: 1.04, sat: 1.0, gain: [1.05, 0.99, 0.97], lift: [0.012, 0.006, 0.01], vig: 0.26 } };
TIME.dusk = { top: '#3d3f86', mid: '#a56a9c', low: '#ff9a6a', sun: 1.8, sunCol: '#ff9a62', hemi: 1.0, hemiSky: '#8e86c8', hemiGnd: '#8a6a7a', fog: '#c58a8e', fogD: [180, 1200], cloud: [0.7, '#ff9a8a'], dir: V3(0.7, 0.22, -0.5),
  g: { expo: 1.05, tone: 0.85, contrast: 1.12, sat: 1.05, gain: [1.06, 0.97, 1.0], lift: [0.012, 0, 0.012], vig: 0.34 } };
TIME.dramatic = { top: '#27508c', mid: '#4a78b0', low: '#86a8c6', sun: 3.4, sunCol: '#ffe3bc', hemi: 0.8, hemiSky: '#8aa6d0', hemiGnd: '#5c5650', fog: '#7d9abc', fogD: [220, 1400], cloud: [0.8, '#e8ecf4'], dir: V3(-0.85, 0.3, 0.2),
  g: { expo: 1.0, tone: 0.8, contrast: 1.2, sat: 1.0, gain: [1.03, 1.0, 0.95], vig: 0.4, grain: 0.026 } };
TIME.tense = { top: '#3f5a55', mid: '#62786f', low: '#8b9e92', sun: 0.9, sunCol: '#cfe0d0', hemi: 1.1, hemiSky: '#8ea89c', hemiGnd: '#5a6258', fog: '#6f8278', fogD: [90, 700], cloud: [0.5, '#a8b8ae'], dir: V3(0.2, 0.9, 0.1),
  g: { expo: 1.0, tone: 0.75, contrast: 1.14, sat: 0.65, gain: [0.94, 1.02, 0.97], vig: 0.5, grain: 0.034 } };
scene.fog = new THREE.Fog(0x90c8fc, 260, 1500);
let TIME_NOW = '';
function setTime(name) {
  if (name === TIME_NOW) return; TIME_NOW = name;
  const p = TIME[name];
  SKY.top.set(p.top); SKY.mid.set(p.mid); SKY.low.set(p.low); SKY.cl.value = p.cloud?.[0] ?? 0; SKY.cloud.set(p.cloud?.[1] ?? '#ffffff');
  sun.intensity = p.sun; sun.color.set(p.sunCol); hemi.intensity = p.hemi; hemi.color.set(p.hemiSky); hemi.groundColor.set(p.hemiGnd);
  scene.fog.color.set(p.fog); scene.fog.near = p.fogD[0]; scene.fog.far = p.fogD[1];
  Object.assign(GRADE, GRADE_BASE, p.g || {}); SUN_DIR.copy(p.dir || SUN_DIR0).normalize();
  rebuildEnv();
}
setTime('day');

// ---- materials: matte plastic, flat colours with modelled bevels (FORMAT_SPEC §10.2) ----
const matCache = new Map();
const plastic = (c, o = {}) => {
  const k = typeof c === 'string' && !Object.keys(o).length ? c : null;
  if (k && matCache.has(k)) return matCache.get(k);
  const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, metalness: 0, envMapIntensity: 0.4, ...o });   // matte plastic (FORMAT_SPEC §9.1)
  if (k) matCache.set(k, m);
  return m;
};

// ---- geometry helpers ----
const mesh = (geo, mat, x = 0, y = 0, z = 0, parent = null) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; if (parent) parent.add(m); return m; };
const geoCache = new Map();
const rgeo = (w, h, d, r) => { const k = `${w}|${h}|${d}|${r}`; if (!geoCache.has(k)) geoCache.set(k, new RoundedBoxGeometry(w, h, d, 2, r)); return geoCache.get(k); };
const rbox = (w, h, d, mat, x, y, z, parent, r = Math.min(w, h, d) * 0.08) => mesh(rgeo(w, h, d, r), mat, x, y, z, parent);
const box = (w, h, d, mat, x, y, z, parent) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent);
const cyl = (r0, r1, h, mat, x, y, z, parent, seg = 24) => mesh(new THREE.CylinderGeometry(r0, r1, h, seg), mat, x, y, z, parent);
const ball = (r, mat, x, y, z, parent) => mesh(new THREE.SphereGeometry(r, 24, 16), mat, x, y, z, parent);

// canvas textures (exact text, sRGB)
function canTex(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (rx !== 1 || ry !== 1) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); }
  return t;
}
function speckle(g, w, h, base, amt = 0.05, n = 900, seed = 1) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const x = hash(i * 3.1 + seed) * w, y = hash(i * 7.7 + seed * 2) * h, r = 1 + hash(i + seed * 5) * 6;
    g.fillStyle = hash(i * 1.3 + seed) > 0.5 ? `rgba(255,255,255,${amt})` : `rgba(0,0,0,${amt})`;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
}
const texMat = (draw, rx, ry, o = {}, w = 512, h = 512) => new THREE.MeshStandardMaterial({ map: canTex(w, h, draw, rx, ry), roughness: 0.8, envMapIntensity: 0.4, ...o });
