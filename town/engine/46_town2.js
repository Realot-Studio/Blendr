// ---------- town2: the pastel town of the reference format (FORMAT_SPEC §10.1-10.6, §12 rows 2, 7, 8) ----------
// This module builds the whole town shared by the episodes, in code (no assets):
//  • shopping street along x (x -175 → 126): navy road, light-slab sidewalks, pastel facades of 3-5 floors
//    on the north and 2-4 on the south (otherwise their shadow covers the whole street), white-framed windows with opaque blue glass, cornices, dark-framed shops (mullioned windows, diagonal sheen), diagonal-striped awnings,
//    our own signs in Poppins 700, dark grey lamps with a rectangular head, ball trees, benches, fire hydrants,
//    3 strings of bunting (none in front of the town hall), 1 tree every 60 studs per sidewalk, parked block cars;
//  • at the end (+x) a paved plaza and the white neoclassical town hall (columns, pediment with clock, gold dome, wide steps
//    = stage; blue glass between the columns; the plaza holds a crowd of ~15), beige paving (axis + ring), fountain set off to the side;
//  • to the west (-x) the suburb: 12 houses with pastel siding, porch with columns, grey-blue shingle roofs, white
//    fences, hedges, red mailboxes; the school (steps + sign) and its bus;
//  • the skyline: 233 pastel blocks and 56 slim glass towers, instanced (3 and 4 templates; vertical gradient, no fog,
//    sky between them like the refs), low-poly hills, 3D clouds + painted sky clouds (10_core),
//    so no shot shows an empty plain behind a character.
// Perf: all static parts are merged per material (put → flush: ~45 draw calls), trees / towers / blocks as InstancedMesh;
//   ~20 ms per 1080x1920 frame (GTAO + bloom included), load ~1.1 s.
// Calibration (12 stills TOWN.shots, prod_metrics.py, review of 19/11): mean L 0.674, p5 0.364, p95 0.964, mean S 0.40,
//   colourfulness 31.3, gradient 2.12, edges 7.6 % (before the review: shadows L 0.356 / B-R +83, whites 15 %, pastel 44 %). The albedos are the target
//   RENDERED colours divided by the measured lighting (lit ≈ x0.97/1.24/1.31 in linear RGB, shade ≈ x0.23/0.55/1.04).
// API (globals): G, ROAD_Y, SOLIDS, LAMPS, WINDOWS (meshes whose material lights up at night), GLOW_LAYER_ID, setNight(on),
//   TOWN (anchors + tested framings, documented at the bottom).
// Frame: unit = stud (adult avatar 5.2). The sun comes from -x / +z: north facades (z < 0, facing +z) lit,
// south facades in shade (bluish lavender), town hall (facing -x) lit from the front.

const G = 0.3, ROAD_Y = G - 0.2;   // sidewalks, plaza, lawns, porches start at G; roads sit 0.2 lower (curb)
const GLOW_LAYER_ID = 1, SOLIDS = [], LAMPS = [], WINDOWS = [];   // SOLIDS: [x0, x1, z0, z1, y0, y1, name] for the camera check; LAMPS: V3 of lamp heads
// everything below lives in one closure (all kit files share one module scope): only setNight and TOWN come out
const { setNight, TOWN } = (() => {

// ---- static batch: parts are placed in a local frame (at: +z = front), then merged per material by flushTown() ----
const BATCH = new Map(), FRAME = new THREE.Matrix4(), _M = new THREE.Matrix4(), _P = V3(), _S = V3(), _Q = new THREE.Quaternion(), _E = new THREE.Euler();
const at = (x, z, ry = 0) => FRAME.makeRotationY(ry).setPosition(x, 0, z);
const wp = (x, y, z) => V3(x, y, z).applyMatrix4(FRAME).toArray().map(v => +v.toFixed(2));   // local -> world [x, y, z]
function worldUV(g, [su, sv]) {      // tiling textures in studs, whatever the box size (top: x,z / sides: x|z,y)
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    uv.setXY(i, (ay > ax && ay > az ? p.getX(i) : ax > az ? p.getZ(i) : p.getX(i)) / su, (ay > ax && ay > az ? p.getZ(i) : p.getY(i)) / sv);
  }
}
function put(geo, m, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _M.compose(_P.set(x, y, z), _Q.setFromEuler(_E.set(rx, ry, rz)), _S.set(sx, sy, sz)).premultiply(FRAME);
  const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(_M);   // RoundedBoxGeometry is non-indexed: all non-indexed
  if (m.userData.uv) worldUV(g, m.userData.uv);
  if (!BATCH.has(m)) BATCH.set(m, []);
  BATCH.get(m).push(g);
}
const B = (w, h, d, m, x, y, z, rx, ry, rz) => put(new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, ry, rz);
const R = (w, h, d, m, x, y, z, r = Math.min(w, h, d) * 0.08) => put(rgeo(w, h, d, r), m, x, y, z);
const C = (r0, r1, h, m, x, y, z, seg = 16, rx = 0, rz = 0) => put(new THREE.CylinderGeometry(r0, r1, h, seg), m, x, y, z, rx, 0, rz);
const SPH = new THREE.SphereGeometry(1, 16, 10);
// gable prism: length 1 along x, base y 0 -> ridge y 1, depth z +-0.5, flat-shaded slopes
const PRISM = (() => {
  const P = [], I = [], f = (...v) => { const k = P.length / 3; v.forEach(p => P.push(...p)); I.push(k, k + 1, k + 2, ...(v.length > 3 ? [k, k + 2, k + 3] : [])); };
  f([-.5, 0, .5], [.5, 0, .5], [.5, 1, 0], [-.5, 1, 0]); f([.5, 0, -.5], [-.5, 0, -.5], [-.5, 1, 0], [.5, 1, 0]);
  f([.5, 0, .5], [.5, 0, -.5], [.5, 1, 0]); f([-.5, 0, -.5], [-.5, 0, .5], [-.5, 1, 0]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(P.length / 3 * 2).fill(0), 2)); g.computeVertexNormals(); return g;
})();

// ---- materials (albedos tuned so the RENDERED colours hit the §10.5 tokens under the day rig) ----
const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, envMapIntensity: 0.4, ...o });
const rep = t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
const tileMat = (c, tex, su, sv = su, o = {}) => { const m = mat(c, { map: tex, ...o }); m.userData.uv = [su, sv]; return m; };
const lines = (w, h, fn) => rep(canTex(w, h, (g, W, H) => { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); fn(g, W, H); }));
const TX = {
  joint: lines(128, 128, (g, w, h) => { g.fillStyle = 'rgba(40,50,110,0.14)'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h); }),
  tile: lines(128, 128, (g, w, h) => { g.fillStyle = 'rgba(40,60,130,0.16)'; g.fillRect(0, 0, w, 4); g.fillRect(0, 0, 4, h); }),
  siding: lines(64, 128, (g, w) => { for (let j = 0; j < 8; j++) { g.fillStyle = 'rgba(30,50,100,0.2)'; g.fillRect(0, j * 16 + 12, w, 4); } }),
  shingle: lines(128, 128, (g, w) => { g.fillStyle = 'rgba(20,30,60,0.3)'; for (let j = 0; j < 4; j++) { g.fillRect(0, j * 32 + 28, w, 4); for (let i = 0; i < 4; i++) g.fillRect(i * 32 + (j % 2) * 16, j * 32, 3, 30); } }),
  road: (bg, edge) => rep(canTex(256, 512, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = '#ffe14a'; g.fillRect(0, 0, w / 2, 7); g.fillRect(0, h - 7, w / 2, 7); if (edge) { g.fillStyle = '#eef4ff'; g.fillRect(0, h * 0.4 - 4, w, 8); g.fillRect(0, h * 0.6 - 4, w, 8); } })),
};
const M = {
  white: mat('#ffffff'), stone: mat('#eef2f8'), dark: mat('#34405e', { roughness: 0.6 }), tire: mat('#22252c', { roughness: 0.9 }),
  glass: mat('#2a6ee6', { roughness: 0.2 }), glassLit: mat('#2a6ee6', { roughness: 0.2, emissive: '#fbdea9', emissiveIntensity: 0 }),
  glassShop: mat('#ffffff', { roughness: 0.2, emissive: '#fbdea9', emissiveIntensity: 0, map: canTex(64, 128, (g, w, h) => {   // lighter top + one diagonal sheen per pane
    const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#5d9cf2'); l.addColorStop(1, '#2459d0'); g.fillStyle = l; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.22)'; g.beginPath(); g.moveTo(6, h); g.lineTo(26, h); g.lineTo(w, 36); g.lineTo(w, 8); g.fill(); }) }),
  road: tileMat('#ffffff', TX.road('#3e4e78', true), 16, 20, { roughness: 0.9 }), roadS: tileMat('#ffffff', TX.road('#8a8fa2', false), 16, 16, { roughness: 0.9 }),
  avenue: mat('#53647f', { roughness: 0.9 }), paint: mat('#f4f8ff'),
  walk: tileMat('#b4b4d6', TX.tile, 4), plaza: tileMat('#d6d6ec', TX.tile, 6), warm: tileMat('#e6b48a', TX.tile, 3), pad: tileMat('#c4c4dc', TX.tile, 8), path: tileMat('#e8eaf2', TX.tile, 3),
  grass: mat('#a0e462', { roughness: 0.95 }), hedge: mat('#3faa3c', { roughness: 0.9 }), hill: mat('#7fcf62', { roughness: 1, flatShading: true }),
  shingle: tileMat('#6a7c9e', TX.shingle, 4), porch: mat('#dfe5ee'), wood: mat('#d08a4e'), red: mat('#e8453c', { roughness: 0.5 }),
  gold: mat('#ffc93a', { metalness: 0.85, roughness: 0.3, envMapIntensity: 1, emissive: '#5a3c00', emissiveIntensity: 0.35 }),
  water: mat('#58c6f6', { roughness: 0.1 }), soil: mat('#6b4a33', { roughness: 1 }), jet: mat('#bfeeff', { roughness: 0.1, transparent: true, opacity: 0.55, emissive: '#7fd8ff', emissiveIntensity: 0.25 }),
  lampLight: mat('#e9eef6', { emissive: '#fff1cf', emissiveIntensity: 0 }), busY: mat('#f7c21d', { roughness: 0.6 }),
  cloud: mat('#ffffff', { roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.45, fog: false }),
  pool: new THREE.MeshBasicMaterial({ color: '#ffd9a0', map: canTex(128, 128, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,255,255,0.26)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, visible: false }),
};
for (const k of ['road', 'roadS', 'avenue', 'paint', 'walk', 'plaza', 'warm', 'pad', 'path', 'grass', 'pool', 'cloud']) M[k].userData.flat = true;   // ground: no shadow casting
const FACADE = ['#ffe2c2', '#d3eccf', '#ffcad8', '#d8dcf2', '#ddd3fb', '#ffd2b8', '#cfeef2'].map(c => tileMat(c, TX.joint, 6, 4.5));
const SIDING = ['#c6ecd0', '#dcd2fb', '#ffe2c2', '#ffcad8', '#d0dcf6', '#bfeae0'].map(c => tileMat(c, TX.siding, 8, 8));
const AWN = ['#e8453c', '#2f7fe8', '#2bb673', '#f6b21b', '#ef6aa8', '#8a5ae0', '#22b8d8'].map(c => tileMat('#ffffff', rep(canTex(64, 64, (g, w) => {   // 45 deg candy stripes, seamless (x + y period 64)
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, w); g.fillStyle = c;
  for (const k of [0, 1, 2]) { g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64 + 32, 0); g.lineTo(k * 64 - 32, 64); g.lineTo(k * 64 - 64, 64); g.fill(); }
})), 3, 3, { roughness: 0.7 }));
const CARS = ['#e8453c', '#f7c934', '#2fc0c0', '#f4f4f4', '#f27fb4', '#3d7bea'].map(c => mat(c, { roughness: 0.45 }));
const FLAGS = ['#e8453c', '#f7c934', '#2bb673', '#2f7fe8', '#ef6aa8'].map(c => mat(c, { roughness: 0.7, side: THREE.DoubleSide }));

// ---- signs: one 2048 x 2048 atlas of 8:1 slots, all in Poppins 700 (redrawn once the font is loaded) ----
const SIGN_TXT = [['PIXEL PIZZA', '#e8453c', '#fff'], ['BLOCK BURGER', '#2c3242', '#ffd23a'], ['TOY BOX', '#2f7fe8', '#fff'], ['MINT CAFE', '#2bb673', '#fff'],
  ['CANDY CLOUD', '#ef6aa8', '#fff'], ['GADGET HUT', '#2c3242', '#5fd3ff'], ['FLOWER POP', '#ffffff', '#e8453c'], ['DONUT DEN', '#9b59d0', '#fff'],
  ['SHOE SPOT', '#f6b21b', '#2c3242'], ['SCOOP SHOP', '#ffffff', '#2f7fe8'], ['PET PALS', '#2fc0c0', '#fff'], ['COMIC CAVE', '#e8453c', '#ffd23a'],
  ['TOWN BANK', '#2c3242', '#fff'], ['GAME ZONE', '#6a3fd6', '#5fffb0'], ['MUSIC MAX', '#2f7fe8', '#ffd23a'], ['BOOK NOOK', '#2bb673', '#fff'],
  ['TACO TIME', '#f6b21b', '#fff'], ['SPORT STOP', '#e8453c', '#fff'], ['CUPCAKE CO', '#ffffff', '#ef6aa8'], ['PHONE FIX', '#2c3242', '#2bb673'],
  ['BUBBLE TEA', '#ef6aa8', '#fff'], ['FRESH MART', '#2bb673', '#fff'], ['HAIR HUB', '#9b59d0', '#fff'], ['ART ATTIC', '#2fc0c0', '#fff'],
  ['CLEAN SPIN', '#2f7fe8', '#fff'], ['GIFT GALAXY', '#e8453c', '#fff'], ['TOWN HALL', '#f4f7fb', '#3b4a6b'], ['MAPLE PARK SCHOOL', '#2f6fd6', '#fff']];
const SLOT_HALL = 26, SLOT_SCHOOL = 27;
const signCan = document.createElement('canvas'); signCan.width = signCan.height = 2048;
const signTex = new THREE.CanvasTexture(signCan); if (THREE.SRGBColorSpace) signTex.colorSpace = THREE.SRGBColorSpace; else if (THREE.sRGBEncoding) signTex.encoding = THREE.sRGBEncoding; signTex.anisotropy = 8;
function drawSigns() {
  const g = signCan.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  SIGN_TXT.forEach(([t, bg, fg], i) => {
    const x = (i % 2) * 1024, y = Math.floor(i / 2) * 128;
    g.fillStyle = bg; g.fillRect(x, y, 1024, 128);
    g.font = '700 86px Poppins'; const fs = Math.min(86, 86 * 920 / g.measureText(t).width);
    g.font = `700 ${fs}px Poppins`; g.fillStyle = fg; g.fillText(t, x + 512, y + 70);
  });
  signTex.needsUpdate = true;
}
drawSigns(); document.fonts.load('700 86px Poppins').then(drawSigns);
M.sign = mat('#ffffff', { map: signTex, roughness: 0.6, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 0 });
function signGeo(i, w) {   // plane w x w/8 showing atlas slot i
  const g = new THREE.PlaneGeometry(w, w / 8), uv = g.attributes.uv, x0 = (i % 2) / 2, y1 = 1 - Math.floor(i / 2) / 16;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, x0 + uv.getX(k) / 2, y1 - (1 - uv.getY(k)) / 16);
  return g;
}

// ---- props ----
let WIN_I = 0;
function win(x, y, z, w = 3.4, h = 4.8) {   // white frame + sill + cross, opaque blue glass; 70 % of them light up at night
  const t = 0.5, d = 0.55;
  B(w + 2 * t, t, d, M.white, x, y + h / 2 + t / 2, z + d / 2);
  B(w + 2 * t + 0.6, 0.45, d + 0.35, M.white, x, y - h / 2 - 0.22, z + (d + 0.35) / 2);
  B(t, h, d, M.white, x - w / 2 - t / 2, y, z + d / 2); B(t, h, d, M.white, x + w / 2 + t / 2, y, z + d / 2);
  B(0.22, h, 0.3, M.white, x, y, z + 0.15); B(w, 0.22, 0.3, M.white, x, y + h * 0.1, z + 0.15);
  B(w, h, 0.12, hash(++WIN_I * 1.37) < 0.7 ? M.glassLit : M.glass, x, y, z + 0.06);
}
const POOL = new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2);
function lamp(x, z, ry) {   // dark grey pole, arm and rectangular head reaching over local +z; warm pool on the ground at night
  at(x, z, ry);
  C(0.7, 0.8, 1.2, M.dark, 0, G + 0.6, 0); C(0.26, 0.34, 13.6, M.dark, 0, G + 7, 0, 10);
  B(0.3, 0.3, 3.4, M.dark, 0, G + 13.7, 1.5); R(1.4, 0.55, 3, M.dark, 0, G + 13.6, 3.6, 0.15);
  B(1.0, 0.1, 2.4, M.lampLight, 0, G + 13.3, 3.6); put(POOL, M.pool, 0, G + 0.05, 3.6);
  LAMPS.push(V3(...wp(0, G + 13.2, 3.6)));
  SOLIDS.push([x - 0.8, x + 0.8, z - 0.8, z + 0.8, 0, G + 14, 'lamp']);
}
const TREES = [];   // [x, y, z, scale]: instanced at the end (3 templates of noisy spheres in 2 greens)
function tree(x, z, s = 1, planter = false, y = G) {
  TREES.push([x, y, z, s]); SOLIDS.push([x - 4.5 * s, x + 4.5 * s, z - 4.5 * s, z + 4.5 * s, y + 5 * s, y + 14.5 * s, 'tree']);
  if (planter) { at(x, z); R(3.4, 0.9, 3.4, M.dark, 0, y + 0.45, 0, 0.2); B(2.9, 0.1, 2.9, M.soil, 0, y + 0.92, 0); }
}
function bench(x, z, ry) { at(x, z, ry); for (const s of [-1, 1]) B(0.3, 1.8, 1.6, M.dark, s * 2.6, G + 0.9, 0); R(6, 0.35, 1.8, M.wood, 0, G + 1.9, 0, 0.1); R(6, 1.3, 0.3, M.wood, 0, G + 3.1, -0.85, 0.1); }
function hydrant(x, z) { at(x, z); C(0.75, 0.75, 0.3, M.red, 0, G + 0.15, 0, 12); C(0.5, 0.55, 2, M.red, 0, G + 1.1, 0, 12); put(SPH, M.red, 0, G + 2.1, 0, 0, 0, 0, 0.55, 0.45, 0.55); C(0.22, 0.22, 1.6, M.red, 0, G + 1.4, 0, 8, 0, Math.PI / 2); }
function car(x, z, ry, k) {   // parked block car, length along local x
  at(x, z, ry); const m = CARS[k % CARS.length], y = ROAD_Y;
  R(8.6, 2.2, 4.2, m, 0, y + 2, 0, 0.5); R(5, 2, 3.9, m, -0.5, y + 4, 0, 0.45);
  B(4.4, 1.3, 4.0, M.glass, -0.5, y + 4.1, 0); B(5.1, 1.3, 3.3, M.glass, -0.5, y + 4.1, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) C(1, 1, 0.8, M.tire, sx * 2.7, y + 1, sz * 1.85, 14, Math.PI / 2);
  for (const sz of [-1, 1]) { B(0.2, 0.6, 0.9, M.paint, 4.3, y + 2.4, sz * 1.4); B(0.2, 0.6, 0.9, M.red, -4.3, y + 2.4, sz * 1.4); }
  const a = wp(-4.5, 0, -2.2), b = wp(4.5, 0, 2.2);
  SOLIDS.push([Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[2], b[2]), 0, y + 5.2, 'car']);
}
const FLAG = new THREE.CylinderGeometry(0.8, 0.8, 0.05, 3).rotateX(Math.PI / 2).translate(0, -0.4, 0);   // triangle pointing down
function bunting(x0, z0, x1, z1, y, sag = 2.5) {
  at(0, 0); const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 1.7), head = Math.atan2(-(z1 - z0), x1 - x0);
  const pt = u => [lerp(x0, x1, u), y - sag * 4 * u * (1 - u), lerp(z0, z1, u)];
  for (let i = 0; i < n; i++) {
    const [ax, ay, az] = pt(i / n), [bx, by, bz] = pt((i + 1) / n);
    B(L / n + 0.05, 0.08, 0.08, M.dark, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, 0, head, Math.atan2(by - ay, L / n));
    if (i) put(FLAG, FLAGS[i % FLAGS.length], ax, ay - 0.05, az, 0, head, 0);
  }
}
function bus(x, z) {   // yellow block school bus along x
  at(x, z); const y = ROAD_Y;
  R(24, 7, 7.4, M.busY, 0, y + 5, 0, 0.8); B(24.1, 0.5, 7.5, M.dark, 0, y + 3.3, 0);
  for (let i = 0; i < 7; i++) B(2.4, 2, 7.6, M.glass, -9 + i * 3, y + 6.3, 0);
  B(0.2, 2.4, 5.8, M.glass, 12.05, y + 6.3, 0);
  for (const sx of [-8, 7.5]) for (const sz of [-1, 1]) C(1.3, 1.3, 0.9, M.tire, sx, y + 1.3, sz * 3.3, 14, Math.PI / 2);
  SOLIDS.push([x - 12.5, x + 12.5, z - 4, z + 4, 0, y + 9, 'bus']);
}
function box2solid(name, x0, x1, z0, z1, y1) {   // local rectangle -> world SOLIDS row
  const a = wp(x0, 0, z0), b = wp(x1, 0, z1);
  SOLIDS.push([Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[2], b[2]), 0, y1, name]);
}

// ---- downtown buildings: front at local z 0 (world zf), ground-floor shop, 9-stud floors ----
let SLOT = 0;
function building(x, zf, ry, w, floors, k) {
  at(x, zf, ry);
  const H = 12.9 + floors * 9, d = 24, s = -hash(k * 5.1) * 0.8, F = FACADE[(k * 5 + 2) % FACADE.length];
  R(w, H, d, F, 0, G + H / 2, s - d / 2, 0.3);
  R(w + 0.8, 1.3, d + 0.8, M.white, 0, G + H + 0.3, s - d / 2, 0.3);           // roof cap = cornice
  B(w + 0.2, 0.9, 0.8, M.white, 0, G + 12.4, s + 0.3);                         // band over the shop
  B(w - 1.4, 9.4, 0.5, M.dark, 0, G + 4.7, s + 0.2);                           // dark shop frame
  const dx = (hash(k * 2.3) > 0.5 ? 1 : -1) * (w / 2 - 4);
  B(3.4, 7.6, 0.3, M.glassShop, dx, G + 3.8, s + 0.5);                          // door
  B(3.4, 0.3, 0.2, M.dark, dx, G + 5.6, s + 0.7);                              // door push bar
  for (const [a, b] of [[-w / 2 + 1.6, dx - 2.2], [dx + 2.2, w / 2 - 1.6]]) if (b - a > 1.5) {
    B(b - a, 6.2, 0.3, M.glassShop, (a + b) / 2, G + 4.6, s + 0.5);
    const n = Math.max(1, Math.round((b - a) / 3.4));                          // dark mullions every ~3.4 studs + transom
    for (let j = 1; j < n; j++) B(0.3, 6.2, 0.2, M.dark, a + j * (b - a) / n, G + 4.6, s + 0.7);
    B(b - a, 0.3, 0.2, M.dark, (a + b) / 2, G + 6.4, s + 0.7);
  }
  const aw = AWN[(k * 3) % AWN.length], a = 0.42, L = 3.8;                     // striped awning + valance
  B(w - 1, 0.22, L, aw, 0, G + 9.6 - Math.sin(a) * L / 2, s + Math.cos(a) * L / 2, a);
  B(w - 1, 0.9, 0.18, aw, 0, G + 9.6 - Math.sin(a) * L - 0.4, s + Math.cos(a) * L);
  const sw = Math.min(w - 4, 15);
  B(sw + 0.5, sw / 8 + 0.5, 0.3, M.dark, 0, G + 11, s + 0.2); put(signGeo(SLOT++ % SLOT_HALL, sw), M.sign, 0, G + 11, s + 0.36);
  const n = Math.max(2, Math.floor((w - 1) / 6));
  for (let f = 0; f < floors; f++) for (let j = 0; j < n; j++) win(-w / 2 + (j + 0.5) * w / n, G + 17.4 + f * 9, s);
  if (hash(k * 7.7) > 0.35) R(4 + hash(k) * 3, 2.6, 4, M.stone, (hash(k * 3.3) - 0.5) * (w - 8), G + H + 2.2, s - d / 2 - 3);
  box2solid('building', -w / 2, w / 2, s - d, s, G + H + 1.5);
  box2solid('awning', -w / 2, w / 2, s, s + 4, G + 12);
}

// ===== downtown street (road along x, z -10..10) =====
at(0, 0);
put(new THREE.CircleGeometry(2400, 48).rotateX(-Math.PI / 2), M.grass, 0, ROAD_Y - 0.08, 0);
put(new THREE.CircleGeometry(445, 64).rotateX(-Math.PI / 2), M.pad, 0, ROAD_Y - 0.04, 0);
put(new THREE.PlaneGeometry(16, 890).rotateX(-Math.PI / 2), M.avenue, -168, ROAD_Y - 0.02, 0);   // cross avenue (aerials)
put(new THREE.PlaneGeometry(301, 20).rotateX(-Math.PI / 2), M.road, -24.5, ROAD_Y, 0);
for (const s of [-1, 1]) { B(301, 0.2, 8, M.walk, -24.5, ROAD_Y + 0.1, s * 14); B(301, 0.24, 0.5, M.stone, -24.5, G - 0.08, s * 10.25); }
for (const xc of [-160, 117]) for (let zz = -8; zz <= 8; zz += 2.2) B(6, 0.04, 1.2, M.paint, xc, ROAD_Y + 0.02, zz);
for (let k = 0, side = -1; side <= 1; side += 2) for (let x = -160; ;) {
  const w = 18 + Math.floor(hash(k * 3.7 + side) * 4) * 2.5;
  if (x + w > 127) break;
  building(x + w / 2, side * 18, side < 0 ? 0 : Math.PI, w, (side < 0 ? 3 : 2) + Math.floor(hash(k * 1.9 + 0.3) * 3), k++); x += w;   // south row 2-4 floors: its shadow stops mid-road
}
for (let i = 0; i < 9; i++) {
  lamp(-150 + i * 30, -11.2, 0); lamp(-135 + i * 30, 11.2, Math.PI);
  if (i % 2) tree(-124 + i * 30, 14.2, 0.9, true); else tree(-139 + i * 30, -14.2, 0.9, true);   // one tree per 60 studs a side: discrete puffs, shopfronts stay visible
  if (i % 2) bench(-129 + i * 30, -16.3, 0); else bench(-114 + i * 30, 16.3, Math.PI);
}
for (const [x, z] of [[-100, -11], [-10, -11], [80, -11], [-55, 11], [35, 11], [105, 11]]) hydrant(x, z);
[[-112, -7.5], [-55, -7.5], [28, -7.5], [92, -7.5], [-80, 7.5], [-6, 7.5], [62, 7.5]].forEach(([x, z], k) => car(x, z, z < 0 ? 0 : Math.PI, k));
for (const x of [-118, -70, -28]) bunting(x - 3, -18.3, x + 3, 18.3, G + 17.5, 3);

// ===== plaza + town hall (+x end of the street) =====
at(0, 0);
B(90, 0.2, 110, M.plaza, 171, ROAD_Y + 0.1, 0);
B(62, 0.04, 10, M.warm, 157, G + 0.02, 0); put(new THREE.CylinderGeometry(12.5, 12.5, 0.04, 48), M.warm, 150, G + 0.02, 28);   // tan paving: axis to the steps + ring under the fountain
for (const side of [-1, 1]) [140.5, 165.5, 190.5].forEach((x, i) => building(x, side * 52, side < 0 ? 0 : Math.PI, 25, 3 + ((i + side + 2) % 3), 40 + i * 2 + side));
for (const x of [134, 154, 174]) { tree(x, -41, 1, true); tree(x, 41, 1, true); }
for (const z of [-28, 28]) { lamp(131, z, Math.PI / 2); lamp(186, z, -Math.PI / 2); bench(168, z * 1.25, z < 0 ? 0 : Math.PI); }
const FOUNTAIN = [150, G, 28];
at(FOUNTAIN[0], FOUNTAIN[2]);
C(8, 8.4, 1.6, M.stone, 0, G + 0.8, 0, 40); C(7.3, 7.3, 0.1, M.water, 0, G + 1.62, 0, 40);
C(1.4, 1.8, 4, M.stone, 0, G + 3, 0); C(4, 1.5, 1.4, M.stone, 0, G + 5.6, 0, 32); C(3.6, 3.6, 0.1, M.water, 0, G + 6.32, 0, 32);
C(0.7, 0.9, 3, M.stone, 0, G + 7.6, 0); C(2, 0.8, 0.8, M.stone, 0, G + 9.3, 0, 24); put(SPH, M.stone, 0, G + 10.3, 0, 0, 0, 0, 0.9, 0.9, 0.9);
put(new THREE.CylinderGeometry(3.7, 4.6, 4.7, 32, 1, true), M.jet, 0, G + 3.95, 0); put(new THREE.CylinderGeometry(1.8, 2.4, 2.4, 24, 1, true), M.jet, 0, G + 8.1, 0);
SOLIDS.push([FOUNTAIN[0] - 8.4, FOUNTAIN[0] + 8.4, FOUNTAIN[2] - 8.4, FOUNTAIN[2] + 8.4, 0, G + 11, 'fountain']);
const HALL = (() => {   // local frame: front of the podium (top step) at local z 0 = world x 200, facing -x
  at(200, 0, -Math.PI / 2);
  const P = 4.5, top = G + P, W = M.white;
  R(98, P, 52, M.stone, 0, G + P / 2, -26, 0.2);
  for (let i = 0; i < 6; i++) R(50, (i + 1) * 0.75, 2.1, M.stone, 0, G + (i + 1) * 0.375, 11 - 2 * i, 0.1);
  for (const s of [-1, 1]) { R(4, P + 2, 13, W, s * 27, G + (P + 2) / 2, 6, 0.3); R(5, 0.8, 14, W, s * 27, G + P + 2.4, 6, 0.2); }
  for (let i = 0; i < 8; i++) { const x = -21 + i * 6; R(2.8, 1, 2.8, W, x, top + 0.5, -11); C(1.1, 1.25, 17, W, x, top + 9.5, -11, 20); R(3, 1, 3, W, x, top + 18.5, -11); }
  R(52, 3.6, 7, W, 0, top + 20.8, -12.5, 0.3); put(signGeo(SLOT_HALL, 26), M.sign, 0, top + 20.8, -8.94);
  put(PRISM, W, 0, top + 22.6, -12.5, 0, Math.PI / 2, 0, 7.4, 8, 54);
  C(2.6, 2.6, 0.4, mat('#fdfdfd'), 0, top + 25.4, -8.75, 24, Math.PI / 2); C(2.9, 2.9, 0.3, M.gold, 0, top + 25.4, -8.85, 24, Math.PI / 2);
  B(0.25, 1.9, 0.1, M.dark, 0, top + 26.2, -8.5); B(1.4, 0.25, 0.1, M.dark, 0.6, top + 25.4, -8.5);
  R(46, 26, 36, W, 0, top + 13, -33, 0.4); R(47, 1.4, 37, W, 0, top + 26.7, -33, 0.3);
  R(10, 13.5, 0.6, W, 0, top + 6.75, -14.8, 0.2); B(7.6, 12, 0.4, mat('#3c5d8f', { roughness: 0.5 }), 0, top + 6, -14.4);
  for (const x of [-18, -12, 12, 18]) for (const y of [5, 13.5]) win(x, top + y, -15, 3, 6);   // blue glass between the columns: the white front reads
  for (const x of [-6, 6]) win(x, top + 16, -15, 3, 4);
  for (const s of [-1, 1]) {
    R(24, 20, 38, W, s * 36, top + 10, -30, 0.4); R(25, 1.2, 39, W, s * 36, top + 20.6, -30, 0.3);
    for (const x of [-7, 0, 7]) for (const y of [6, 14]) win(s * 36 + x, top + y, -11, 3.4, 5);
    C(0.2, 0.25, 24, M.dark, s * 34, G + 12, 16, 8); B(7, 4.4, 0.15, FLAGS[s < 0 ? 3 : 0], s * 34 + 3.6, G + 21.6, 16);
  }
  C(12, 12, 6, W, 0, top + 30.4, -33, 32); C(12.8, 12.8, 1, W, 0, top + 33.9, -33, 32);
  put(new THREE.SphereGeometry(12, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2), M.gold, 0, top + 34.4, -33);
  C(2.4, 2.4, 3.5, W, 0, top + 48, -33, 16); put(SPH, M.gold, 0, top + 51.2, -33, 0, 0, 0, 2.2, 2.2, 2.2);
  C(0.15, 0.15, 7, M.dark, 0, top + 56, -33, 8); B(4.4, 2.8, 0.12, FLAGS[3], 2.3, top + 58, -33);
  box2solid('hall', -49, 49, -52, 0, top + 27); box2solid('dome', -13, 13, -46, -20, top + 62); box2solid('steps', -25, 25, 0, 12, G + 4.5);
  return { x: 200, z: 0, facing: -Math.PI / 2, stepsTop: wp(0, top, -4), stepsBottom: wp(0, G, 13), door: wp(0, top, -13.5), plaza: [170, G, 0], dome: wp(0, top + 46, -33) };
})();

// ===== suburb (-x): grey road, lawns, houses, school =====
at(0, 0);
put(new THREE.PlaneGeometry(270, 16).rotateX(-Math.PI / 2), M.roadS, -310, ROAD_Y, 0);
for (const s of [-1, 1]) { B(270, 0.2, 4, M.walk, -310, ROAD_Y + 0.1, s * 10); B(270, 0.24, 0.5, M.stone, -310, G - 0.08, s * 8.25); B(270, 0.2, 70, M.grass, -310, ROAD_Y + 0.1, s * 47); }
const HOUSES = [], DOORS = ['#2f6fd6', '#e8453c', '#2bb673', '#9b59d0', '#f6b21b', '#2fc0c0'].map(c => mat(c, { roughness: 0.45 }));
function house(x, side, k) {   // 2-floor pastel siding house, porch with columns, grey-blue shingles; front at |z| 32
  const ry = side < 0 ? 0 : Math.PI; at(x, side * 32, ry);
  const w = 22, d = 16, h = 17, top = G + 1 + h, door = DOORS[k % DOORS.length];
  R(w + 0.4, 1.2, d + 0.4, M.stone, 0, G + 0.6, -d / 2, 0.2); R(w, h, d, SIDING[(k * 4 + 1) % SIDING.length], 0, G + 1 + h / 2, -d / 2, 0.15);
  put(PRISM, M.shingle, 0, top, -d / 2, 0, 0, 0, w + 2.4, 7.5, d + 3); B(w + 2.4, 0.5, 0.4, M.white, 0, top + 0.1, 1.5);
  for (const sx of [-1, 1]) B(0.6, h, 0.6, M.white, sx * w / 2, G + 1 + h / 2, 0.05);
  R(2.4, 7, 2.4, M.stone, 6, top + 3, -11, 0.2);
  R(15, 1, 7, M.porch, 0, G + 0.5, 3.5, 0.15); B(4.5, 0.5, 1.5, M.porch, 0, G + 0.25, 7.6);
  R(16, 0.8, 7.6, M.shingle, 0, G + 9.4, 3.6, 0.15); B(16, 0.8, 0.5, M.white, 0, G + 8.7, 7.1);
  for (const cx of [-7, -2.8, 2.8, 7]) R(0.9, 7.6, 0.9, M.white, cx, G + 4.8, 6.6, 0.12);
  for (const sx of [-1, 1]) { B(4, 0.3, 0.3, M.white, sx * 4.9, G + 3.6, 6.6); for (let bx = 3.4; bx < 6.6; bx += 0.8) B(0.2, 2.6, 0.2, M.white, sx * bx, G + 2.3, 6.6); }
  B(4.6, 7.8, 0.3, M.white, 0, G + 4.9, 0.1); B(3.6, 7.2, 0.4, door, 0, G + 4.6, 0.15); put(SPH, M.gold, 1.2, G + 4.4, 0.45, 0, 0, 0, 0.22, 0.22, 0.22);
  for (const sx of [-1, 1]) win(sx * 6.4, G + 5.6, 0, 3.2, 4.2);
  for (const wx of [-6.4, 0, 6.4]) win(wx, G + 13.2, 0, 3.2, 4);
  for (const sx of [-1, 1]) R(3.2, 2.6, 3, M.hedge, sx * 9.6, G + 1.3, 2.4, 1);
  R(1.6, 2.4, 17, M.hedge, 16.6, G + 1.2, 10.5, 0.6);
  B(3.6, 0.06, 12, M.path, 0, G + 0.03, 14);
  for (let px = -17; px <= 17.01; px += 1.25) if (Math.abs(px) > 2.4) B(0.4, 2.6, 0.22, M.white, px, G + 1.3, 19.4);
  for (const sx of [-1, 1]) for (const y of [0.9, 2.0]) B(14.6, 0.3, 0.16, M.white, sx * 9.75, G + y, 19.3);
  C(0.18, 0.18, 3.4, M.white, 3.6, G + 1.7, 20.6, 8); R(1.1, 1.1, 1.9, M.red, 3.6, G + 3.8, 20.6, 0.3); B(0.12, 0.9, 0.25, M.busY, 4.2, G + 4.3, 20.2);
  box2solid('house', -w / 2 - 1.2, w / 2 + 1.2, -d - 1.5, 8.4, top + 7.6);
  const t = wp(-7, 0, -26); tree(t[0], t[2], 1.1); if (k % 2) { const f = wp(10.5, 0, 12); tree(f[0], f[2], 0.75); }
  const H = { x, z: side * 32, facing: ry, door: wp(0, G + 1, 1.6), porch: wp(0, G + 1, 4.5), yard: wp(-8.5, G, 12), mailbox: wp(3.6, G, 20.6), walk: wp(0, G, 22) };
  HOUSES.push(H); return H;
}
[-270, -305, -340, -375, -410].forEach((x, i) => house(x, -1, i));
[-200, -235, -270, -305, -340, -375, -410].forEach((x, i) => house(x, 1, i + 5));
for (let i = 0; i < 6; i++) { lamp(-195 - i * 45, -9.6, 0); lamp(-217 - i * 45, 9.6, Math.PI); }
const SCHOOL = (() => {   // north side, front at z -34 facing +z (lit)
  at(-222, -34, 0);
  const sc = mat('#ffd2b0');
  R(58, 18, 24, sc, 0, G + 9, -12, 0.3); R(59, 1.3, 25, M.white, 0, G + 18.6, -12, 0.3);
  R(18, 24, 27, M.white, 0, G + 12, -11.5, 0.3); R(19, 1.3, 28, mat('#2f6fd6'), 0, G + 24.6, -11.5, 0.3);
  for (const sx of [-1, 1]) for (const x of [13, 19.5, 26]) for (const y of [6.5, 14]) win(sx * x, G + y, 0, 4, 5);
  win(0, G + 14.4, 2, 7, 4);
  B(8.4, 9.6, 0.4, M.white, 0, G + 7.2, 2.1); B(7.4, 8.8, 0.4, mat('#2fa7a0', { roughness: 0.45 }), 0, G + 6.8, 2.2);
  for (const sx of [-1, 1]) { B(2.6, 3.4, 0.45, M.glass, sx * 1.8, G + 8, 2.25); R(1.4, 10, 1.4, M.white, sx * 5.6, G + 7.4, 3, 0.15); }
  B(18.4, 3, 0.4, M.white, 0, G + 20.3, 2.1); put(signGeo(SLOT_SCHOOL, 17), M.sign, 0, G + 20.3, 2.32);
  R(16, 2.4, 5, M.stone, 0, G + 1.2, 4.5, 0.15);
  for (let i = 0; i < 3; i++) R(16, 0.6 * (i + 1), 1.7, M.stone, 0, G + 0.3 * (i + 1), 7.8 + 1.6 * (2 - i), 0.1);
  C(0.2, 0.25, 26, M.dark, -22, G + 13, 8, 8); B(6, 4, 0.15, FLAGS[3], -18.9, G + 23.6, 8);
  for (const sx of [-1, 1]) R(16, 2, 2, M.hedge, sx * 15, G + 1, 12, 0.8);
  B(8, 0.06, 9, M.path, 0, G + 0.03, 17);
  box2solid('school', -29, 29, -26, 12, G + 26);
  return { x: -222, z: -34, facing: 0, stepsTop: wp(0, G + 2.4, 4.5), stepsBottom: wp(0, G, 13), door: wp(0, G + 2.4, 3), yard: wp(-16, G, 16), sign: wp(0, G + 20.3, 2.4), bus: [-205, ROAD_Y, -4.8] };
})();
bus(-205, -4.8);
for (const [x, z] of [[-182, -24], [-182, 26], [-448, -20], [-448, 22], [-430, 60], [-190, 64], [-250, 70]]) tree(x, z, 1.2);

// ===== sky: soft clouds (no fog, no shadow) =====
for (let i = 0; i < 14; i++) {
  const a = i / 14 * 6.28 + hash(i * 4.1), r = 520 + hash(i * 2.7) * 560, y = 170 + hash(i * 9.1) * 170;
  at(Math.cos(a) * r, Math.sin(a) * r, -a);
  for (let j = 0; j < 6; j++) { const s = 14 + hash(i * 7 + j) * 12; put(SPH, M.cloud, (j - 2.5) * 15, y + hash(i + j * 3) * 10, (hash(i * 3 + j) - 0.5) * 18, 0, 0, 0, s, s * 0.5, s); }
}

// ---- merge the batch ----
for (const [m, list] of BATCH) {
  const me = new THREE.Mesh(mergeGeometries(list), m);
  me.castShadow = !m.userData.flat; me.receiveShadow = m !== M.cloud && m !== M.pool; me.frustumCulled = false; scene.add(me); m.userData.mesh = me;
}
BATCH.clear();
WINDOWS.push(M.glassLit.userData.mesh, M.glassShop.userData.mesh);

// ---- instanced: trees, background blocks, glass towers, hills ----
function inst(geo, m, list, cast = true) {   // list rows: [x, y, z, ry, sx, sy, sz, tint]
  const me = new THREE.InstancedMesh(geo, m, list.length);
  list.forEach((p, i) => { me.setMatrixAt(i, _M.compose(_P.set(p[0], p[1], p[2]), _Q.setFromEuler(_E.set(0, p[3], 0)), _S.set(p[4], p[5], p[6]))); me.setColorAt(i, col(p[7] || '#ffffff')); });
  me.castShadow = cast; me.receiveShadow = true; scene.add(me); return me;
}
function blob(r, x, y, z, c, sd) {   // noisy sphere, smooth normals, vertex colour
  const g = new THREE.SphereGeometry(r, 16, 12), p = g.attributes.position, cc = col(c);
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i) / r, b = p.getY(i) / r, e = p.getZ(i) / r;
    const k = 1 + 0.12 * Math.sin(7 * a + sd) * Math.sin(7 * b + 2 * sd) * Math.sin(7 * e + 3 * sd) + 0.05 * Math.sin(15 * a + 11 * e + sd);
    p.setXYZ(i, x + a * r * k, y + b * r * k * 0.92, z + e * r * k);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal, v = V3(), u = V3();
  for (let iy = 0; iy <= 12; iy++) {   // weld the seam (and the poles) so no line shows on the canopy
    const row = iy === 0 || iy === 12 ? [...Array(17).keys()] : [0, 16];
    v.set(0, 0, 0); for (const ix of row) v.add(u.fromBufferAttribute(n, iy * 17 + ix)); v.normalize();
    for (const ix of row) n.setXYZ(iy * 17 + ix, v.x, v.y, v.z);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(p.count).fill(0).flatMap(() => [cc.r, cc.g, cc.b]), 3));
  return g;
}
const TREE_MAT = mat('#ffffff', { vertexColors: true, roughness: 0.85 });
for (let t = 0; t < 3; t++) {
  const trunk = new THREE.CylinderGeometry(0.45, 0.65, 7.5, 8).translate(0, 3.75, 0), tc = col('#8a5a3c');
  trunk.setAttribute('color', new THREE.Float32BufferAttribute(new Array(trunk.attributes.position.count).fill(0).flatMap(() => [tc.r, tc.g, tc.b]), 3));
  const parts = [trunk], n = 3 + t;
  for (let i = 0; i < n; i++) { const a = i / n * 6.28 + t, rr = 2.6 + hash(i + t * 9) * 0.8; parts.push(blob(2.7 + hash(i * 3 + t) * 0.8, Math.cos(a) * rr, 8.4 + hash(i * 5 + t) * 2.2, Math.sin(a) * rr, i % 2 ? '#4fd04a' : '#2fa83a', i + t * 7)); }
  parts.push(blob(3.7, 0, 11.2, 0, '#4fd04a', t * 3 + 1));
  const mine = TREES.filter((_, i) => Math.floor(hash(i * 2.13) * 3) === t);
  inst(mergeGeometries(parts), TREE_MAT, mine.map(([x, y, z, s], i) => [x, y, z, hash(i * 1.7 + t) * 6.28, s, s, s, new THREE.Color().setScalar(0.86 + hash(i * 4.4 + t) * 0.14)]));
}
const nightCells = canTex(128, 128, (g, w) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, w); g.fillStyle = '#fbdea9'; for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) if (hash(i * 17.3 + j * 3.1) < 0.4) g.fillRect(i * 8 + 2, j * 8 + 2, 4, 5); });
function cellMat(tex, w, h, cw, ch, o = {}) {   // window-grid material for a w x h box template (cells cw x ch studs)
  const m = mat('#ffffff', { map: rep(tex.clone()), emissive: '#ffffff', emissiveMap: rep(nightCells.clone()), emissiveIntensity: 0, ...o });
  m.map.repeat.set(w / cw, h / ch); m.emissiveMap.repeat.set(w / cw / 16, h / ch / 16); m.map.needsUpdate = m.emissiveMap.needsUpdate = true; return m;
}
function cellBox(w, h, d, grad) {   // roof: plain corner of a cell; grad: vertex colour dark at the foot -> full at the top (the refs' glass towers)
  const g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0); for (let i = 8; i < 16; i++) g.attributes.uv.setXY(i, 0.001, 0.001);
  const p = g.attributes.position;
  if (grad) g.setAttribute('color', new THREE.Float32BufferAttribute([...Array(p.count)].flatMap((_, i) => { const k = 0.7 + 0.3 * p.getY(i) / h; return [k, k, k]; }), 3));
  return g;
}
const blockTex = canTex(64, 64, (g, w) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, w); g.fillStyle = '#f2f6ff'; g.fillRect(14, 10, 36, 40); g.fillStyle = '#3a7cea'; g.fillRect(18, 14, 28, 32); g.fillStyle = '#f2f6ff'; g.fillRect(31, 14, 2, 32); });
// glass: saturated blue with lighter vertical strips and thin white mullions / floor lines (cell 8 x 6 studs)
const towerTex = canTex(64, 64, (g, w) => { g.fillStyle = '#5ab4f6'; g.fillRect(0, 0, w, w); g.fillStyle = '#a2e2ff'; g.fillRect(8, 0, 18, w); g.fillRect(40, 0, 10, w); g.fillStyle = '#eefaff'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 3, w); g.fillRect(32, 0, 2, w); });
const BLOCK_T = [[26, 40, 26], [34, 52, 28], [22, 30, 22]], TOWER_T = [[30, 210, 30], [36, 170, 32], [26, 250, 26], [42, 150, 36]];
const PASTEL = ['#ffe2c2', '#d3eccf', '#ffcad8', '#d8dcf2', '#ddd3fb', '#ffd2b8', '#ffffff'];
const blocks = [[], [], []];
for (let gx = -440; gx <= 440; gx += 44) for (let gz = -440; gz <= 440; gz += 44) {
  const k = gx * 7.1 + gz * 1.3, x = gx + (hash(k) - 0.5) * 12, z = gz + (hash(k + 1) - 0.5) * 12, r = Math.hypot(x, z);
  if (r > 440 || (x > -185 && x < 268 && Math.abs(z) < 66) || (x > 115 && x < 268 && Math.abs(z) < 100) || (x < -170 && Math.abs(z) < 92) || Math.abs(x + 168) < 22) continue;
  const t = Math.floor(hash(k + 2) * 3), s = 0.8 + hash(k + 3) * 0.5;
  blocks[t].push([x, ROAD_Y, z, hash(k + 4) > 0.5 ? 0 : Math.PI / 2, 1, s, 1, PASTEL[Math.floor(hash(k + 5) * PASTEL.length)]]);
}
const BLOCK_MATS = BLOCK_T.map(([w, h]) => cellMat(blockTex, w, h, 7, 9));
BLOCK_T.forEach(([w, h, d], t) => WINDOWS.push(inst(cellBox(w, h, d), BLOCK_MATS[t], blocks[t])));
// ~6 slim towers per 36 deg view with sky between them (not a wall); no fog so they stay crisp and saturated like the refs
const towers = [[], [], [], []];
for (let i = 0; i < 56; i++) {
  const a = i / 56 * 6.283 + (hash(i * 3.3) - 0.5) * 0.07, r = 540 + hash(i * 1.9) * 260, t = Math.floor(hash(i * 5.7) * 4), s = 0.8 + hash(i * 2.9) * 0.35;
  towers[t].push([Math.cos(a) * r, ROAD_Y, Math.sin(a) * r, Math.round(hash(i * 8.1) * 3) * Math.PI / 4, s, s * (0.85 + hash(i * 4.3) * 0.35), s, ['#ffffff', '#e2f4ff', '#cfeaff'][i % 3]]);
}
const TOWER_MATS = TOWER_T.map(([w, h]) => cellMat(towerTex, w, h, 8, 6, { vertexColors: true, fog: false, roughness: 0.35 }));
TOWER_T.forEach(([w, h, d], t) => WINDOWS.push(inst(cellBox(w, h, d, true), TOWER_MATS[t], towers[t], false)));
const hills = [];
for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283 + hash(i * 6.1), r = 1050 + hash(i * 3.9) * 300, s = 180 + hash(i * 2.2) * 170; hills.push([Math.cos(a) * r, ROAD_Y - 10, Math.sin(a) * r, hash(i) * 6, s, 60 + hash(i * 7.7) * 90, s * 0.8]); }
inst(new THREE.IcosahedronGeometry(1, 1), M.hill, hills, false);
WINDOWS.push(M.lampLight.userData.mesh);

// ---- night: 70 % of the windows warm #fbdea9, lamps on with warm pools, emissive bloom (FORMAT_SPEC §10.3) ----
const envGround = envScene.children.find(o => o.geometry?.type === 'CircleGeometry');   // core's PMREM grass bounce
function setNight(on) {
  // ponytail: the core's env ground disc stays grass green at night (teal facades); dimmed here until 10_core follows TIME.hemiGnd
  if (envGround && TIME_NOW !== (on ? 'night' : 'day')) envGround.material.color.set(on ? '#46507e' : '#9ccf86');
  setTime(on ? 'night' : 'day');
  // lit panes warm on a dark base, unlit ones dark blue (the day blue #2a6ee6 under the night fill turned lit windows pink-white)
  M.glassLit.emissiveIntensity = on ? 1.7 : 0; M.glassShop.emissiveIntensity = on ? 0.9 : 0;
  M.glassLit.color.set(on ? '#1a2036' : '#2a6ee6'); M.glass.color.set(on ? '#17337a' : '#2a6ee6');
  M.lampLight.emissiveIntensity = on ? 9 : 0;
  M.sign.emissiveIntensity = on ? 0.45 : 0;
  for (const m of [...BLOCK_MATS, ...TOWER_MATS]) m.emissiveIntensity = on ? 1 : 0;
  M.pool.visible = on;
  const lamps = M.lampLight.userData.mesh; on ? lamps.layers.enable(GLOW_LAYER_ID) : lamps.layers.disable(GLOW_LAYER_ID);   // bloom: lamp heads only (the glow pass has no depth test: windows would haze through walls)
  POST.bloom = on ? 1.1 : 0.3;
}

// ---- anchors: every place an episode needs ([x, y, z] = where a character's feet go; facing = actor ry looking out of the place,
//      which is also the shotCam yaw that films its front) ----
const TOWN = {
  street: { x0: -175, x1: 126, roadY: ROAD_Y, roadZ: 10, walkZ: 14, facadeZ: 18 },   // road |z| < 10, sidewalks |z| 10-18 at G, facades at |z| 18
  shopDoors: SOLIDS.filter(s => s[6] === 'awning' && Math.abs(s[2]) < 30).map(s => [(s[0] + s[1]) / 2, G, s[2] < 0 ? s[3] + 1 : s[2] - 1]),   // a point in front of each shop
  hall: HALL,                       // {x, z, facing, stepsTop (stage, 50 x 10 landing), stepsBottom, door, plaza (crowd centre, ~60 x 40 free), dome}
  fountain: FOUNTAIN, fountainR: 8.4,
  plaza: [170, G, 0],
  suburb: { x0: -445, x1: -175, roadY: ROAD_Y, walkZ: 10, lawnZ: [12, 82] },
  houses: HOUSES,                   // [{x, z, facing, door (porch top), porch, yard (front lawn), mailbox, walk (sidewalk)}]: 0-4 north (lit), 5-11 south
  heroHouse: HOUSES[1],             // north side x -305, lit front
  neighborYard: HOUSES[2].yard,     // the next house (x -340), front lawn
  school: SCHOOL,                   // {x, z, facing, stepsTop, stepsBottom, door, yard, sign, bus}
  lamps: LAMPS,
  // tested framings (shotCam fields): pass {...TOWN.shots.street, t0, t1, move}
  shots: {
    aerial: { at: [-10, 12, 0], dist: 190, yaw: -1.53, pitch: 0.3 },                // opener: down the main street to the hall
    street: { at: [34, 4.5, 3], dist: 34, yaw: -Math.PI / 2, pitch: 0.06 },            // eye level, looking +x: the hall framed at the end of the canyon
    streetBack: { at: [60, 6, -3], dist: 34, yaw: Math.PI / 2, pitch: 0.06 },        // looking -x toward the suburb
    shopsN: { at: [-38, 5, -13], dist: 16, yaw: -0.3, pitch: 0.05 },                 // medium, north sidewalk (lit facades)
    shopsS: { at: [38, 5, 15.5], dist: 16, yaw: Math.PI - 0.35, pitch: 0.05 },         // medium, south sidewalk (facades in shade)
    hallLow: { at: [196, 14, 0], dist: 38, yaw: -1.15, pitch: -0.18 },        // low angle on the hall
    hallWide: { at: [175, 14, 0], dist: 80, yaw: -1.45, pitch: 0.2 },
    plaza: { at: [160, 4, 12], dist: 26, yaw: -1.25, pitch: 0.1 },
    suburb: { at: [-300, 6, -22], dist: 42, yaw: 0.35, pitch: 0.1 },
    house: { at: [-313, 4, -20], dist: 14, yaw: 0.2, pitch: 0.16 },
    school: { at: [-222, 10, -24], dist: 48, yaw: -0.12, pitch: 0.06 },
    aerialSub: { at: [-300, 0, 0], dist: 150, yaw: -2.4, pitch: 0.5 },
  },
};
return { setNight, TOWN };
})();
