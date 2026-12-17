// ---------- R6 avatar (the reference format look): rounded-cube head with drawn faces, painted clothes, sculpted hair, accessories, crowds ----------
// What this file does (FORMAT_SPEC §9.1, §9.2, §9.3, §9.5):
//  • R6: rounded-cube head 1.25 x 1.15 x 1.2 (r 0.12) sitting on the torso with no neck; torso 2x2x1 r 0.10; arms and legs 1x2x1 r 0.07.
//    Pivots: shoulders 0.5 under the top of the torso (arm axis), hips at the top of the legs, neck at the bottom of the head. Root at the feet, front +z,
//    height 5.2 at scale 1 (spec.h). The avatar's left side is +x.
//  • One material per part: matte plastic roughness 0.75 in the skin colour + 1 Canvas2D texture (atlas of the box's 6 faces), transparent
//    where skin shows (hand = bottom 10 % of the arm, neck, forearms of a t-shirt, face). So one garment works for every skin.
//  • Faces: drawn on the +z side only (1024 px = W), eyes at ±0.155 W and 0.53 W from the bottom, line 0.016 W #140E0A. 19 expressions
//    (FACES) + eyes-closed version (blink) + mouth version (talk) + stackable layers spec.overlays (OVERLAYS).
//  • Clothes: tops tee hoodie jacket plaid track suit uniform dress overalls lab; bottoms jeans plain shorts track (skirt / overalls auto);
//    shoe = bottom 27 % of the leg (white #e8f0fa with 2 grey lines, red, black or a hex). Soft painted fabric creases (folds) on
//    sleeves, legs and lower torso, like the refs' clothes.
//  • Hair (review 2026-11-19): like the refs, a "visor" 1.38 x 0.30 x 1.36 wider than the head, crisp fringe edge at y 0.88,
//    overhanging the forehead by 0.1, + temple slabs down to y 0.6 + nape; messy = 3 rows of sculpted peaks (TUFT, lathe) leaning
//    forward; spiky = 4 big cones in front + 3 behind; curly side bun girl buzz bald. 1 merged mesh per style, roughness 0.45.
//    A hat (tophat police hardhat) cuts the style down to visor + sides. Fringe shade painted on the face (hair casts no shadow).
//  • 3D accessories (spec.acc, "name" or "name:#colour"): goggles headband tophat tophat_gold police hardhat crown chain sash tie bowtie
//    glasses sunglasses. Headband and goggles sit on the fringe line, over the visor.
//  • Animation: walk 0.53 s ±35°, run 0.4 s (arms 85° forward, legs ±60°, torso 12°), wave raised in 0.13 s then held, idle almost
//    still; seeded blink every 4-10 s (5 closed frames + 1 frame at 50 % each side); mouth at ≈ 5.5 Hz inside A.talk.
//  • Background crowd: makeCrowd(spots, {cheer, seed}) = 1 InstancedMesh (R6 with no bevel or face), 4 colours per instance, arms in the shader.
//  • Skins: R6.skins[5] = cream, the refs' most common close-up skin (renders #FFFADE there); kid() picks it 2 times in 7.
//  • Colour calibration: R6.skins, R6.hairCols and WHITE (eye whites, teeth) are albedos tuned to render the refs' measured colours under the
//    10_core light (which lights vertical faces cyan: red gain 0.70, green 0.97). If 10_core changes, recalibrate these 3 lists.
// API:
//   makeR6(spec) -> A {spec, root, body, torso, neck, head, face, lA, rA, lL, rL, keys, talk:[[t0,t1]], setFace(name, blink 0..1, open), visible(v)}
//     spec {h 5.2, skin, top, topCol, top2, pants, pantsCol, shoes, hair, hairCol, acc:[], face, overlays:[], eyeY (W, ±0.05)}
//     anchors: head group origin = bottom of the head (eyes at y 0.66, face plane z 0.6, top 1.15); torso mesh origin = its centre (front z 0.5, top y 1).
//   kid(seed, overrides) -> A   random townsperson drawn from R6 lists (skin x6 with cream x2, hair, top, pants, face)
//   key(A, t, {at, ry, pose, face, ease, visible, scale}); snapKeysToCuts(SHOTS); stateAt(A, t); poseActor(A, t); POSES; JOINTS; ACTORS; FACES; OVERLAYS; R6 (lists)
//   makeCrowd(spots [[x,y,z,ry,scale?]], {cheer 0..1, seed}) -> {mesh, update(t)}

const R6 = {
  // skins: albedos calibrated so that a face lit like the refs' close-ups renders their measured skins (#fdd0b0, #fcb264, #c8a189, #9e5f34, #673f34);
  // the spec albedos (#F6D3B6 #F2C08C #D1A07E #8E5A40 #5E3A2C) render grey-green under the core's blue hemi light (red gain 0.70, green 0.97)
  skins: ['#FFBC9E', '#FFAA60', '#ECA589', '#BA6134', '#7B4034', '#FFDCB6'],   // [5] cream: the refs' most common close-up skin (renders #FFFADE-#FDFDDE)
  hairCols: ['#B0644A', '#2B2626', '#F27F45', '#F5DC70', '#C9BFBF', '#F7EEEA'],   // brown black ginger blond grey white: calibrated like the skins (spec #69423C #2B2626 #C8682E #E8C86A #BDBCC3 #F2F2F2)
  hairs: ['messy', 'spiky', 'curly', 'girl', 'bun', 'side', 'buzz', 'bald', 'long', 'bob', 'ponytail', 'twin_tails', 'braids', 'messy_fringe_boy', 'emo_fringe', 'fluffy_boy', 'wavy_long_bangs', 'long_straight_part', 'high_bun_wisps', 'bob_bangs', 'twin_buns', 'wavy_flower'],
  tops: ['tee', 'hoodie', 'jacket', 'plaid', 'track', 'suit', 'uniform', 'dress', 'overalls', 'lab'],
  pants: ['jeans', 'plain', 'shorts', 'track'],
  topCols: ['#7cc9f2', '#f5823c', '#1fc3cf', '#3aa65a', '#e2383f', '#f3c13f', '#8758d0', '#f175ae', '#f1f3f5', '#2e3f7a'],
  pantsCols: ['#36589a', '#283c6a', '#2a2a30', '#c4a26a', '#767c86', '#eceef0'],
};
const INK = '#140E0A', BROW = '#422111', WHITE = '#FFE9DF';   // WHITE: eye whites and teeth (#FFFFFF / #FFFEFA) warmed so they render neutral under the core's cyan fill

// ---- skin shader: material colour = skin; the texture (premultiplied, sRGB values) is laid over it by its alpha; map/mapB blend = blinks ----
const SKIN_FRAG = `
  vec4 fT = mix(texture2D(map, vMapUv), texture2D(mapB, vMapUv), fmix);
  vec3 fc = fT.a > 0.002 ? fT.rgb / fT.a : vec3(0.);
  fc = mix(fc / 12.92, pow((fc + 0.055) / 1.055, vec3(2.4)), step(0.04045, fc));
  diffuseColor.rgb = mix(diffuseColor.rgb, fc, fT.a);`;
function skinMat(skin, tex) {
  const u = { mapB: { value: tex }, fmix: { value: 0 } };
  const m = new THREE.MeshStandardMaterial({ color: skin, map: tex, roughness: 0.75, metalness: 0, envMapIntensity: 0.4 });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.fragmentShader = 'uniform sampler2D mapB; uniform float fmix;\n' + s.fragmentShader.replace('#include <map_fragment>', SKIN_FRAG); };
  m.customProgramCacheKey = () => 'r6skin'; m.userData.u = u;
  return m;
}
const texCache = new Map(), bodyMats = new Map();
function rtex(key, w, h, draw) {   // cached premultiplied canvas texture (sRGB values decoded in SKIN_FRAG)
  if (!texCache.has(key)) { const t = canTex(w, h, draw); if (THREE.NoColorSpace) t.colorSpace = THREE.NoColorSpace; else if (THREE.LinearEncoding) t.encoding = THREE.LinearEncoding; t.premultiplyAlpha = true; texCache.set(key, t); }
  return texCache.get(key);
}
const bodyMat = (skin, key, tex) => { const k = skin + '|' + key; if (!bodyMats.has(k)) bodyMats.set(k, skinMat(skin, tex)); return bodyMats.get(k); };

// ---- box atlas: the 6 faces of a w x h x d box side by side, 256 px per stud. Row 1: -x | front | +x | back ; row 2: top | bottom ----
const PX = 256;
const atlas = (w, h, d) => ({ W: (2 * w + 2 * d) * PX, H: (h + d) * PX, L: [0, 0, d * PX, h * PX], F: [d * PX, 0, w * PX, h * PX], R: [(d + w) * PX, 0, d * PX, h * PX], B: [(2 * d + w) * PX, 0, w * PX, h * PX], T: [0, h * PX, w * PX, d * PX], D: [w * PX, h * PX, w * PX, d * PX] });
function atlasGeo(w, h, d, r, seg = 3) {   // RoundedBoxGeometry with planar UVs into atlas(w, h, d) (its groups: +x -x +y -y +z -z)
  const key = `atlas|${w}|${h}|${d}|${r}|${seg}`; if (geoCache.has(key)) return geoCache.get(key);
  const g = new RoundedBoxGeometry(w, h, d, seg, r), P = g.attributes.position, U = g.attributes.uv, A = atlas(w, h, d), n = P.count / 6;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i) / w + 0.5, y = P.getY(i) / h + 0.5, z = P.getZ(i) / d + 0.5, f = Math.floor(i / n);
    const [p, s, t] = [[A.R, 1 - z, y], [A.L, z, y], [A.T, x, 1 - z], [A.D, x, z], [A.F, x, y], [A.B, 1 - x, y]][f];
    U.setXY(i, (p[0] + clamp(s) * p[2]) / A.W, 1 - (p[1] + (1 - clamp(t)) * p[3]) / A.H);
  }
  geoCache.set(key, g); return g;
}
const HEAD = { w: 1.25, h: 1.15, d: 1.2 };
const headGeo = (() => {   // front (+z) maps the whole face canvas (planar); every other side maps to a transparent corner = plain skin
  const g = new RoundedBoxGeometry(HEAD.w, HEAD.h, HEAD.d, 4, 0.12), P = g.attributes.position, U = g.attributes.uv, n = P.count / 6;
  for (let i = 0; i < P.count; i++) Math.floor(i / n) === 4 ? U.setXY(i, P.getX(i) / HEAD.w + 0.5, P.getY(i) / HEAD.h + 0.5) : U.setXY(i, 0.002, 0.998);
  return g;
})();

// ---- faces: canvas 1024 x 942 = W x H of the head front; drawn in 512 units (512 = W). X(dx): dx in W from the axis; Y(h): h in W above the bottom ----
const FH = 512 * HEAD.h / HEAD.w, LW = 0.016 * 512;
const X = dx => 256 + dx * 512, Y = h => FH - h * 512;
//            eyes      brows     mouth     talk alt  extra
const FACES = {
  neutre_ovales: ['oval', 0, 'pill', 'o'], parle_o: ['oval', 0, 'o', 'pill'], sourire_arc: ['oval', 0, 'arc', 'smallD'],
  joie_D: ['oval', 0, 'D', 'smallD'], yeux_fermes_sourire: ['shut', 0, 'D', 'smallD'], rire_yeux_fermes: ['happy', 0, 'bigD', 'D'],
  triste_paupiere: ['lid', 0, 'pout', 'frownO'], triste_sourcils: ['oval', 'sad', 'pout', 'frownO'], blase_en_coin: ['half', 'raise', 'smirk', 'pill'],
  determine: ['squint', 'det', 'line', 'pill'], colere_dents: ['angry', 'angry', 'teeth', 'yell'], effort_dents: ['xx', 'angry', 'teeth', 'yell'],
  surpris_cercles_o: ['circle', 0, 'o', 'O'], choc: ['big', 0, 'oval', 'O', 'drops'], inquiet_vague: ['circle', 'worried', 'wave', 'o'],
  cris: ['angry', 'angry', 'yell', 'teeth'], coeur: ['heart', 0, 'bigD', 'D'], fille_cils: ['lashes', 0, 'arc', 'smallD'],
  noob_classique: ['noob', 0, 'noob', 'noob'], blank: [0, 0, 0, 0],
  // ---- ported from the editor's expression library (same names in both): [eyes, brows, mouth, talk mouth, extras[]] ----
  laugh: ['happy', 'high', 'bigD', 'D'], joy: ['happy', 0, 'D', 'smallD', ['blush']], sparkle: ['sparkle', 'high', 'D', 'smallD'],
  starry: ['sparkle', 'high', 'bigD', 'D', ['blush']], sob: ['shut', 'sad', 'yell', 'frownO', ['tears']], teary: ['sparkle', 'sad', 'pout', 'frownO', ['tears']],
  furious: ['angry', 'angry', 'yell', 'teeth', ['vein']], scared: ['big', 'worried', 'wave', 'o', ['sueur']], evil: ['squint', 'angry', 'bigD', 'D'],
  sleepy: ['half', 0, 'line', 'pill'], tired: ['lid', 0, 'wave', 'o', ['gloom']], gloom: ['half', 'sad', 'wave', 'o', ['gloom']],
  deadpan: ['dot', 0, 'line', 'pill'], wink: ['wink', 0, 'arc', 'smallD'], embarrassed: ['oval', 'worried', 'wave', 'o', ['blush', 'sueur']],
  shy: ['oval', 'sad', 'wave', 'o', ['blush']], nervous: ['oval', 'worried', 'wave', 'o', ['sueur']], cat: ['oval', 0, 'cat', 'smallD'],
  uwu: ['happy', 0, 'cat', 'smallD', ['blush']], closed: ['shut', 0, 'arc', 'smallD'], dizzy: ['spiral', 0, 'wave', 'o'],
  pout: ['oval', 'flat', 'pout', 'frownO', ['blush']], kiss: ['shut', 0, 'kiss', 'kiss', ['blush']], proud: ['shut', 'high', 'arc', 'smallD', ['blush']],
  yawn: ['shut', 0, 'yawn', 'yawn'], annoyed: ['half', 'det', 'line', 'pill'], cutesmile: ['happy', 0, 'arc', 'smallD', ['blush']], serious: ['oval', 'flat', 'line', 'pill'],
};
const FACE_ALIAS = { smile: 'sourire_arc', grin: 'joie_D', happy: 'rire_yeux_fermes', o: 'parle_o', talk: 'parle_o', shock: 'choc', sad: 'triste_sourcils', worried: 'inquiet_vague', angry: 'colere_dents', yell: 'cris', pain: 'effort_dents', sneeze: 'effort_dents', smug: 'blase_en_coin', determined: 'determine', cry: 'triste_paupiere', neutral: 'neutre_ovales', love: 'coeur', surprised: 'surpris_cercles_o' };
const OVERLAYS = ['sueur', 'rousseur', 'rougeurs', 'barbe_points', 'moustache_grise', 'moustache_guidon', 'lunettes_rondes', 'lunettes_or', 'lunettes_soleil', 'blush', 'tears', 'vein', 'gloom'];
const EYE_H = { oval: 41, lid: 41, half: 41, squint: 41, angry: 41, lashes: 41, circle: 56, big: 69, heart: 44, noob: 38, shut: 30, happy: 30, xx: 24, sparkle: 56, spiral: 50, wink: 41, dot: 20 };

function drawEye(g, type, s, x, y) {
  const ell = (rx, ry, fill, dy = 0) => { g.beginPath(); g.ellipse(x, y + dy, rx, ry, 0, 0, 7); g.fillStyle = fill; g.fill(); };
  const hl = (dx, dy, r) => { g.beginPath(); g.arc(x + dx, y + dy, r, 0, 7); g.fillStyle = '#fff'; g.fill(); };
  const cut = (tilt, c, ext, light) => {   // filled oval under a lid line; tilt > 0 = lower on the inner side
    const rx = 25.6, ry = 41, k = -s * Math.tan(tilt * Math.PI / 180), ly = xx => y - ry + 2 * ry * c + (xx - x) * k;
    g.save(); g.beginPath(); g.moveTo(x - 70, ly(x - 70)); g.lineTo(x + 70, ly(x + 70)); g.lineTo(x + 70, y + 90); g.lineTo(x - 70, y + 90); g.clip();
    ell(rx, ry, INK); if (light) hl(-s * 6, 8, 6); g.restore();
    g.beginPath(); g.moveTo(x - rx * ext, ly(x - rx * ext)); g.lineTo(x + rx * ext, ly(x + rx * ext)); g.stroke();
  };
  g.lineWidth = LW; g.strokeStyle = INK;
  switch (type) {
    case 'oval': ell(25.6, 41, INK); hl(9, -18, 7.7); break;
    case 'lashes': ell(25.6, 41, INK); hl(9, -18, 7.7); g.lineWidth = 5;
      for (const [a, l] of [[-0.95, 15], [-0.45, 13]]) { const px = x + s * 25.6 * Math.cos(a), py = y + 41 * Math.sin(a); g.beginPath(); g.moveTo(px, py); g.lineTo(px + s * l, py - l * 0.7); g.stroke(); }
      break;
    case 'noob': ell(15, 38, INK); break;
    case 'circle': ell(43.5 - LW / 2, 56 - LW / 2, WHITE); g.stroke(); ell(10.2, 16.9, INK, 2); hl(4, -6, 3.5); break;
    case 'big': ell(53.8 - LW / 2, 69 - LW / 2, WHITE); g.stroke(); ell(8.4, 8.4, INK); break;
    case 'lid': cut(-12, 0.5, 1.4); break;
    case 'half': cut(0, 0.36, 1.45); break;
    case 'squint': cut(16, 0.4, 1.3); break;
    case 'angry': cut(32, 0.42, 1.1, true); break;
    case 'shut': g.beginPath(); g.moveTo(x - 31, y - 4); g.quadraticCurveTo(x, y + 20, x + 31, y - 4); g.stroke(); break;
    case 'happy': g.beginPath(); g.moveTo(x - 30, y + 10); g.quadraticCurveTo(x, y - 26, x + 30, y + 10); g.stroke(); break;
    case 'sparkle': ell(30, 47, INK); hl(10, -18, 11); hl(-9, 15, 5.5); g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 3 : 9; g.lineTo(x - 9 + Math.cos(a) * r, y - 2 + Math.sin(a) * r); } g.fill(); break;
    case 'spiral': { ell(40, 46, WHITE); g.lineWidth = 5; g.stroke(); g.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 6, r = 3 + i * 0.85, px = x + s * Math.cos(a) * r, py = y + Math.sin(a) * r * 1.1; i ? g.lineTo(px, py) : g.moveTo(px, py); } g.lineWidth = 4.5; g.stroke(); break; }
    case 'wink': if (s > 0) { g.beginPath(); g.moveTo(x - 30, y + 10); g.quadraticCurveTo(x, y - 26, x + 30, y + 10); g.stroke(); } else { ell(25.6, 41, INK); hl(9, -18, 7.7); } break;
    case 'dot': ell(11, 13, INK); break;
    case 'xx': g.beginPath(); g.moveTo(x + s * 22, y - 20); g.lineTo(x - s * 18, y); g.lineTo(x + s * 22, y + 20); g.stroke(); break;
    case 'heart': { const r = 40; ell(46, 50, WHITE); g.lineWidth = 5; g.stroke(); g.beginPath(); g.moveTo(x, y + r * 0.8); g.bezierCurveTo(x - r * 1.25, y, x - r * 0.9, y - r * 0.95, x, y - r * 0.35); g.bezierCurveTo(x + r * 0.9, y - r * 0.95, x + r * 1.25, y, x, y + r * 0.8); g.closePath(); g.fillStyle = '#F07AC8'; g.fill(); g.stroke(); hl(-14, -14, 6); break; }
  }
}
function drawBrows(g, type, by) {   // by = top of the eyes
  g.strokeStyle = BROW; g.lineCap = 'round';
  for (const s of [-1, 1]) {
    const x = X(s * 0.155), y = by - 20, L = (x0, y0, x1, y1, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    if (type === 'sad') L(x + s * 30, y + 6, x - s * 24, y - 12, 8.5);
    if (type === 'worried') { g.lineWidth = 8.5; g.beginPath(); g.moveTo(x + s * 32, y + 4); g.quadraticCurveTo(x, y - 4, x - s * 26, y - 16); g.stroke(); }
    if (type === 'angry') L(x + s * 34, y - 12, x - s * 26, y + 14, 13);
    if (type === 'det') L(x + s * 30, y - 10, x - s * 26, y + 12, 9);
    if (type === 'flat') L(x - 28, y + 2, x + 28, y + 2, 9);
    if (type === 'high') { g.lineWidth = 8.5; g.beginPath(); g.moveTo(x - 26, y - 6); g.quadraticCurveTo(x, y - 26, x + 26, y - 6); g.stroke(); }
    if (type === 'raise' && s > 0) L(x - 22, y - 16, x + 24, y - 18, 8.5);
  }
}
function drawMouth(g, type) {
  const cx = 256, M = '#AE4C4B';
  g.strokeStyle = INK; g.lineWidth = LW; g.lineCap = g.lineJoin = 'round';
  const inside = (path, teeth, tongue) => {   // open mouth: dark red, teeth band on top, tongue at the bottom, ink outline
    path(); g.fillStyle = M; g.fill(); g.save(); path(); g.clip();
    if (teeth) { g.fillStyle = WHITE; g.fillRect(0, teeth[0], 512, teeth[1]); }
    if (tongue) { g.fillStyle = '#FF979B'; g.beginPath(); g.ellipse(cx, tongue[0], tongue[1], tongue[2], 0, 0, 7); g.fill(); }
    g.restore(); path(); g.stroke();
  };
  const D = (w, h, top) => { const y0 = Y(top), rx = w * 256, ry = h * 512; inside(() => { g.beginPath(); g.moveTo(cx - rx, y0); g.lineTo(cx + rx, y0); g.ellipse(cx, y0, rx, ry, 0, 0, Math.PI); g.closePath(); }, [y0 - 10, 10 + ry * 0.22], [y0 + ry, rx * 0.5, ry * 0.42]); };
  const O = (rx, ry, h, teeth) => { const y = Y(h); inside(() => { g.beginPath(); g.ellipse(cx, y, rx, ry, 0, 0, 7); }, teeth && [y - ry - 10, 10 + ry * 0.3], [y + ry, rx * 0.7, ry * 0.5]); };
  const P = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); g.quadraticCurveTo(p[2], p[3], p[4], p[5]); g.stroke(); };
  switch (type) {
    case 'pill': g.beginPath(); g.ellipse(cx, Y(0.32), 12.8, 7.7, 0, 0, 7); g.fillStyle = INK; g.fill(); break;
    case 'o': g.beginPath(); g.ellipse(cx, Y(0.31), 13, 17, 0, 0, 7); g.fillStyle = '#982A33'; g.fill(); g.lineWidth = 6.5; g.stroke(); break;
    case 'O': O(22, 30, 0.29, true); break;
    case 'arc': P(cx - 40, Y(0.335), cx, Y(0.255), cx + 40, Y(0.335)); break;
    case 'noob': g.lineWidth = 6; P(cx - 56, Y(0.34), cx, Y(0.2), cx + 56, Y(0.34)); break;
    case 'smallD': D(0.16, 0.075, 0.30); break;
    case 'D': D(0.24, 0.11, 0.295); break;
    case 'bigD': D(0.28, 0.15, 0.31); break;
    case 'pout': P(cx - 31, Y(0.28), cx, Y(0.345), cx + 31, Y(0.28)); break;
    case 'frownO': inside(() => { g.beginPath(); g.moveTo(cx - 26, Y(0.27)); g.quadraticCurveTo(cx, Y(0.37), cx + 26, Y(0.27)); g.closePath(); }, null, null); break;
    case 'smirk': P(cx - 40, Y(0.305), cx + 6, Y(0.245), cx + 46, Y(0.345)); break;
    case 'line': g.beginPath(); g.moveTo(cx - 21, Y(0.30)); g.lineTo(cx + 21, Y(0.30)); g.stroke(); break;
    case 'teeth': { const w = 87, h = 31, x0 = cx - w / 2, y0 = Y(0.30) - h / 2; g.beginPath(); g.roundRect(x0, y0, w, h, 9); g.fillStyle = WHITE; g.fill(); g.lineWidth = 7; g.stroke(); g.lineWidth = 4.5; g.beginPath(); for (let i = 1; i < 4; i++) { g.moveTo(x0 + i * w / 4, y0); g.lineTo(x0 + i * w / 4, y0 + h); } g.moveTo(x0, y0 + h / 2); g.lineTo(x0 + w, y0 + h / 2); g.stroke(); break; }
    case 'oval': O(41 - LW / 2, 54 - LW / 2, 0.26, true); break;
    case 'yell': inside(() => { const y0 = Y(0.34), y1 = Y(0.17); g.beginPath(); g.moveTo(cx - 62, y0); g.lineTo(cx + 62, y0); g.bezierCurveTo(cx + 60, y1, cx - 60, y1, cx - 62, y0); g.closePath(); }, [Y(0.34) - 10, 22], [Y(0.2), 34, 18]); break;
    case 'cat': P(cx - 28, Y(0.305), cx - 14, Y(0.25), cx, Y(0.305)); P(cx, Y(0.305), cx + 14, Y(0.25), cx + 28, Y(0.305)); break;
    case 'kiss': g.beginPath(); g.ellipse(cx, Y(0.30), 9, 12, 0, 0, 7); g.fillStyle = '#982A33'; g.fill(); g.lineWidth = 5.5; g.stroke(); break;
    case 'yawn': O(36, 50, 0.25, false); break;
    case 'wave': g.beginPath(); for (let i = 0; i <= 60; i++) { const u = i / 60, x = cx - 51 + 102 * u, y = Y(0.29) - 8.7 * Math.sin(u * Math.PI * 6 - Math.PI / 2); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); break;
  }
}
function drop(g, x, y, k = 1) {   // sweat drop #8FD8FF, white glint
  g.beginPath(); g.moveTo(x, y - 24 * k); g.bezierCurveTo(x + 17 * k, y - 2 * k, x + 15 * k, y + 15 * k, x, y + 15 * k); g.bezierCurveTo(x - 15 * k, y + 15 * k, x - 17 * k, y - 2 * k, x, y - 24 * k);
  g.fillStyle = '#8FD8FF'; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
  g.beginPath(); g.ellipse(x - 5 * k, y + 2 * k, 3.5 * k, 6 * k, 0.3, 0, 7); g.fillStyle = '#fff'; g.fill();
}
function drawOverlay(g, o, ey) {
  g.strokeStyle = INK; g.lineCap = g.lineJoin = 'round';
  const sides = fn => [-1, 1].forEach(fn);
  switch (o) {
    case 'sueur': drop(g, X(0.36), Y(0.64)); break;
    case 'rousseur': sides(s => { g.fillStyle = '#C98A6A'; for (const [dx, dy] of [[-15, -5], [0, 5], [15, -5]]) { g.beginPath(); g.arc(X(s * 0.235) + dx, Y(0.41) + dy, 5.2, 0, 7); g.fill(); } }); break;
    case 'rougeurs': g.globalAlpha = 0.5; g.fillStyle = '#F4A0A0'; sides(s => { g.beginPath(); g.ellipse(X(s * 0.25), Y(0.395), 36, 21, 0, 0, 7); g.fill(); }); g.globalAlpha = 1; break;
    case 'barbe_points': g.fillStyle = 'rgba(70,45,30,0.55)'; for (let i = 0; i < 140; i++) { const a = hash(i * 1.7 + 3) * Math.PI, r = 0.5 + 0.5 * hash(i * 2.3 + 1), x = X(Math.cos(a) * 0.36 * r), y = Y(0.36 - Math.sin(a) * 0.3 * r); if (Math.abs(x - 256) < 60 && y < Y(0.2)) continue; g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill(); } break;
    case 'moustache_grise': g.fillStyle = '#C9C8CE'; g.lineWidth = 4.5; g.beginPath(); g.moveTo(256, Y(0.40)); g.bezierCurveTo(X(0.06), Y(0.43), X(0.15), Y(0.40), X(0.14), Y(0.345)); g.bezierCurveTo(X(0.08), Y(0.37), X(0.03), Y(0.36), 256, Y(0.375)); g.bezierCurveTo(X(-0.03), Y(0.36), X(-0.08), Y(0.37), X(-0.14), Y(0.345)); g.bezierCurveTo(X(-0.15), Y(0.40), X(-0.06), Y(0.43), 256, Y(0.40)); g.fill(); g.stroke(); break;
    case 'moustache_guidon': g.fillStyle = INK; g.beginPath(); g.moveTo(256, Y(0.40)); g.bezierCurveTo(X(0.1), Y(0.42), X(0.16), Y(0.37), X(0.2), Y(0.42)); g.bezierCurveTo(X(0.2), Y(0.36), X(0.1), Y(0.35), 256, Y(0.375)); g.bezierCurveTo(X(-0.1), Y(0.35), X(-0.2), Y(0.36), X(-0.2), Y(0.42)); g.bezierCurveTo(X(-0.16), Y(0.37), X(-0.1), Y(0.42), 256, Y(0.40)); g.fill(); break;
    case 'blush': g.globalAlpha = 0.62; g.fillStyle = '#F28C96'; sides(s => { g.beginPath(); g.ellipse(X(s * 0.25), Y(0.395), 38, 22, 0, 0, 7); g.fill(); }); g.globalAlpha = 0.7; g.strokeStyle = '#D9606E'; g.lineWidth = 4;
      sides(s => { for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(X(s * 0.25) + i * 16 - 5, Y(0.395) + 12); g.lineTo(X(s * 0.25) + i * 16 + 7, Y(0.395) - 10); g.stroke(); } }); g.globalAlpha = 1; break;
    case 'tears': sides(s => { const x = X(s * 0.155) + s * 6; g.fillStyle = '#8FD8FF'; g.globalAlpha = 0.92; g.beginPath(); g.moveTo(x - 7, ey + 44); g.lineTo(x + 7, ey + 44); g.lineTo(x + 12, Y(0.27)); g.quadraticCurveTo(x, Y(0.25), x - 12, Y(0.27)); g.closePath(); g.fill(); g.globalAlpha = 1; g.lineWidth = 4; g.stroke(); drop(g, x + s * 20, Y(0.2), 0.7); }); break;
    case 'vein': g.strokeStyle = '#E0453A'; g.lineWidth = 7; for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) { const a = Math.atan2(-sy, -sx); g.beginPath(); g.arc(X(0.36) + sx * 15, Y(0.67) + sy * 15, 15, a - 0.8, a + 0.8); g.stroke(); } break;
    case 'gloom': g.globalAlpha = 0.6; g.strokeStyle = '#4a3b5c'; g.lineWidth = 8; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(X(i * 0.1), Y(0.71)); g.lineTo(X(i * 0.1), Y(0.71) + 20 + 8 * Math.abs(i % 2)); g.stroke(); } g.globalAlpha = 1; break;
    case 'lunettes_rondes': case 'lunettes_or': {
      const gold = o === 'lunettes_or'; g.strokeStyle = gold ? '#D9A520' : INK; g.lineWidth = 7;
      sides(s => { g.beginPath(); gold ? g.roundRect(X(s * 0.155) - 50, ey - 38, 100, 76, 12) : g.arc(X(s * 0.155), ey, 54, 0, 7); g.stroke(); g.beginPath(); g.moveTo(X(s * 0.155) + s * 52, ey - 8); g.lineTo(X(s * 0.5), ey - 14); g.stroke(); });
      g.beginPath(); g.moveTo(X(-0.155) + 52, ey - 6); g.quadraticCurveTo(256, ey - 22, X(0.155) - 52, ey - 6); g.stroke(); break;
    }
    case 'lunettes_soleil': g.fillStyle = '#17171B'; g.lineWidth = 7;
      sides(s => { g.beginPath(); g.roundRect(X(s * 0.155) - 56, ey - 34, 112, 66, [10, 10, 26, 26]); g.fill(); g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.moveTo(X(s * 0.155) - 30, ey - 26); g.lineTo(X(s * 0.155) - 14, ey - 26); g.lineTo(X(s * 0.155) - 34, ey + 20); g.lineTo(X(s * 0.155) - 46, ey + 20); g.fill(); g.fillStyle = '#17171B'; g.beginPath(); g.moveTo(X(s * 0.155) + s * 54, ey - 20); g.lineTo(X(s * 0.5), ey - 24); g.stroke(); });
      g.beginPath(); g.moveTo(X(-0.155) + 54, ey - 20); g.lineTo(X(0.155) - 54, ey - 20); g.stroke(); break;
  }
}
function faceTex(name, blink, open, overlays = [], dy = 0, fringe = 0) {   // fringe: y (studs) of the hair edge on the forehead, 0 = none
  name = FACE_ALIAS[name] || name; const F = FACES[name] || FACES.neutre_ovales;
  const key = `face|${name}|${blink ? 1 : 0}|${open ? 1 : 0}|${overlays.join(',')}|${dy.toFixed(3)}|${fringe}`;
  return rtex(key, 1024, Math.round(FH * 2), g => {
    g.scale(2, 2); g.lineCap = g.lineJoin = 'round';
    if (fringe) {   // soft contact shade under the fringe, scalloped by the tufts (the refs' heads: darker band right under the hair)
      const y0 = Y(fringe / 1.25), gr = g.createLinearGradient(0, y0, 0, y0 + 46); gr.addColorStop(0, 'rgba(40,20,10,0.30)'); gr.addColorStop(1, 'rgba(40,20,10,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.lineTo(512, 0); for (let x = 512; x >= 0; x -= 8) g.lineTo(x, y0 + 30 + 12 * Math.sin(x / 512 * Math.PI * 10)); g.fill();
    }
    const ey = Y(0.53 + dy);
    if (F[0]) for (const s of [-1, 1]) drawEye(g, blink ? ({ happy: 'happy', xx: 'xx', noob: 'noob', dot: 'dot', spiral: 'spiral', wink: 'wink' }[F[0]] || 'shut') : F[0], s, X(s * (F[0] === 'noob' ? 0.105 : 0.155)), ey);
    if (F[1]) drawBrows(g, F[1], ey - EYE_H[F[0]]);
    if (F[2]) drawMouth(g, open ? F[3] : F[2]);
    const ex = [].concat(F[4] || []);
    if (ex.includes('drops')) { drop(g, X(0.38), Y(0.64), 1.1); drop(g, X(-0.40), Y(0.56), 0.8); }
    for (const o of [...ex.filter(e => e !== 'drops'), ...overlays]) drawOverlay(g, o, ey);
  });
}

// ---- clothes: tops paint the torso atlas (+ a sleeve style for the arms), pants paint the leg atlas. Designed for the right limbs (-x = outer);
//      the left limbs are mirrored meshes. Transparent = skin. ----
const shade = (c, k) => '#' + col(c).multiplyScalar(k).getHexString();
const inP = (g, r, fn) => { g.save(); g.translate(r[0], r[1]); g.beginPath(); g.rect(0, 0, r[2], r[3]); g.clip(); fn(r[2], r[3]); g.restore(); };
const erase = (g, fn) => { g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; fn(); g.restore(); };
function rib(g, x, y, w, h, c) { g.fillStyle = shade(c, 0.82); g.fillRect(x, y, w, h); g.fillStyle = shade(c, 0.62); for (let i = x + 3; i < x + w; i += 9) g.fillRect(i, y, 3, h); }
function stitch(g, pts, c, close = false, w = 3) { g.save(); g.setLineDash([10, 8]); g.lineWidth = w; g.strokeStyle = c; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); if (close) g.closePath(); g.stroke(); g.restore(); }
function folds(g, w, y0, y1, n, seed, k = 1) {   // soft fabric creases (the refs' clothes have baked wrinkles): blurred dark streak + light rim
  g.save(); g.filter = 'blur(9px)'; g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const r = j => hash(seed + i * 3.7 + j * 1.3), y = y0 + (y1 - y0) * (i + 0.2 + 0.6 * r(0)) / n, a = (r(1) - 0.5) * 30, x0 = -20 + w * 0.2 * r(2), x1 = w * (0.7 + 0.4 * r(3)), xm = (x0 + x1) / 2;
    for (const [c, lw, dy] of [[`rgba(0,0,0,${0.09 * k})`, 30, 0], [`rgba(255,255,255,${0.06 * k})`, 14, -20]]) {
      g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y + a + dy); g.quadraticCurveTo(xm, y - 12 + dy, x1, y - a + dy); g.stroke();
    }
  }
  g.restore();
}
function tartan(g, w, h, c) {
  g.fillStyle = c; g.fillRect(0, 0, w, h);
  g.fillStyle = shade(c, 0.45); g.globalAlpha = 0.5; for (let i = 0; i < Math.max(w, h); i += 96) { g.fillRect(i, 0, 36, h); g.fillRect(0, i, w, 36); }
  g.globalAlpha = 1; g.fillStyle = 'rgba(255,255,255,0.4)'; for (let i = 62; i < Math.max(w, h); i += 96) { g.fillRect(i, 0, 5, h); g.fillRect(0, i, w, 5); }
}
const neck = (g, rx, ry, ring) => { erase(g, () => { g.beginPath(); g.ellipse(256, 0, rx, ry, 0, 0, 7); g.fill(); }); if (ring) { g.strokeStyle = ring; g.lineWidth = 9; g.beginPath(); g.ellipse(256, 0, rx + 4, ry + 4, 0, 0, Math.PI); g.stroke(); } };
function openFront(g, x0, x1, inner, c) {   // open jacket / shirt: inner tee strip, collar points, zipper stitching along both edges
  g.fillStyle = inner; g.fillRect(x0, 0, x1 - x0, 512); neck(g, 52, 40, shade(inner, 0.8));
  for (const [e, s] of [[x0, -1], [x1, 1]]) {
    g.fillStyle = shade(c, 0.9); g.beginPath(); g.moveTo(e, 0); g.lineTo(e + s * 70, 0); g.lineTo(e + s * 4, 96); g.closePath(); g.fill(); g.strokeStyle = shade(c, 0.62); g.lineWidth = 3; g.stroke();
    stitch(g, [[e + s * 9, 100], [e + s * 9, 470]], 'rgba(255,255,255,0.75)');
    g.fillStyle = shade(c, 0.55); g.fillRect(e + (s < 0 ? -3 : 0), 0, 3, 512);
  }
}
function pocket(g, x, y, w, h, c, button = true) {   // flap pocket
  g.strokeStyle = shade(c, 0.62); g.lineWidth = 3; g.strokeRect(x, y, w, h);
  g.fillStyle = shade(c, 0.9); g.fillRect(x - 4, y - 8, w + 8, 30); g.strokeRect(x - 4, y - 8, w + 8, 30);
  if (button) { g.fillStyle = '#d9dde2'; g.beginPath(); g.arc(x + w / 2, y + 10, 6, 0, 7); g.fill(); }
}
function logo(g, x, y, c) { g.fillStyle = c; g.beginPath(); g.arc(x, y, 44, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); for (const [px, py] of [[8, -30], [-18, 6], [0, 6], [-8, 30], [18, -6], [0, -6]]) g.lineTo(x + px, y + py); g.fill(); }   // our own round logo: a bolt
const SLEEVE = { tee: 'short', dress: 'short', overalls: 'short', suit: 'suit', track: 'stripes', uniform: 'patch', lab: 'plain', cardigan: 'plain', sweater: 'rib', coat: 'plain', blouse: 'short', varsity: 'suit' };
function paintTop(g, A, kind, c, c2) {
  if (kind === 'plaid') tartan(g, A.W, A.H, c); else { g.fillStyle = c; g.fillRect(0, 0, A.W, A.H); }
  const sides = fn => { inP(g, A.L, fn); inP(g, A.R, fn); }, all4 = fn => { inP(g, A.L, fn); inP(g, A.R, fn); inP(g, A.B, fn); };
  switch (kind) {
    case 'tee': inP(g, A.F, () => neck(g, 64, 44, shade(c, 0.8))); inP(g, A.B, () => neck(g, 50, 18, shade(c, 0.8)));
      for (const p of [A.F, A.B, A.L, A.R]) inP(g, p, (w, h) => { g.fillStyle = shade(c, 0.86); g.fillRect(0, h - 22, w, 4); }); break;
    case 'hoodie': inP(g, A.F, () => {
      g.fillStyle = shade(c, 0.62); g.beginPath(); g.ellipse(256, 0, 118, 62, 0, 0, 7); g.fill();
      g.strokeStyle = shade(c, 0.86); g.lineWidth = 24; g.beginPath(); g.ellipse(256, 0, 128, 72, 0, 0, Math.PI); g.stroke();
      g.strokeStyle = '#f6f7f8'; g.lineWidth = 7; g.lineCap = 'round'; for (const x of [222, 290]) { g.beginPath(); g.moveTo(x, 66); g.lineTo(x + (x < 256 ? -4 : 4), 210); g.stroke(); g.fillStyle = '#c6ccd3'; g.fillRect(x - 6, 206, 12, 20); }
      g.fillStyle = shade(c, 0.93); g.beginPath(); g.moveTo(160, 300); g.lineTo(352, 300); g.lineTo(404, 452); g.lineTo(108, 452); g.closePath(); g.fill();
      g.strokeStyle = shade(c, 0.7); g.lineWidth = 3; g.stroke(); stitch(g, [[166, 310], [346, 310], [394, 452], [118, 452]], shade(c, 0.7));
      rib(g, 0, 452, 512, 60, c);
    }); inP(g, A.B, () => { g.fillStyle = shade(c, 0.84); g.beginPath(); g.roundRect(126, -40, 260, 210, 70); g.fill(); g.strokeStyle = shade(c, 0.66); g.lineWidth = 3; g.stroke(); g.beginPath(); g.moveTo(256, 0); g.lineTo(256, 168); g.stroke(); rib(g, 0, 452, 512, 60, c); });
      sides((w, h) => rib(g, 0, h - 60, w, 60, c)); break;
    case 'sweater': inP(g, A.F, () => {
      neck(g, 58, 42, shade(c, 0.72)); g.fillStyle = shade(c, 0.92);
      for (let x = 34; x < 478; x += 28) g.fillRect(x, 104, 5, 360);
      g.strokeStyle = shade(c, 1.18); g.lineWidth = 7;
      for (let x = 62; x < 470; x += 56) { g.beginPath(); g.moveTo(x, 150); g.lineTo(x + 18, 220); g.lineTo(x, 290); g.stroke(); }
      rib(g, 0, 462, 512, 50, shade(c, 0.82));
    }); all4((w, h) => rib(g, 0, h - 52, w, 52, shade(c, 0.82))); break;
    case 'cardigan': inP(g, A.F, () => {
      openFront(g, 188, 324, c2 || '#f4e9dd', c); g.fillStyle = shade(c, 0.82); g.fillRect(244, 0, 24, 512);
      g.fillStyle = '#f5e6c8'; for (const y of [120, 220, 320, 420]) { g.beginPath(); g.arc(256, y, 7, 0, 7); g.fill(); }
      pocket(g, 34, 300, 100, 78, c); pocket(g, 378, 300, 100, 78, c);
      rib(g, 0, 466, 188, 46, c); rib(g, 324, 466, 188, 46, c);
    }); all4((w, h) => rib(g, 0, h - 48, w, 48, c)); break;
    case 'coat': inP(g, A.F, () => {
      openFront(g, 184, 328, c2 || '#e7eaf0', c); g.fillStyle = shade(c, 0.78); g.fillRect(242, 0, 28, 512);
      g.strokeStyle = shade(c, 0.68); g.lineWidth = 5;
      for (const y of [150, 250, 350, 450]) { g.beginPath(); g.moveTo(188, y); g.lineTo(324, y); g.stroke(); }
      pocket(g, 22, 300, 110, 90, c); pocket(g, 380, 300, 110, 90, c);
    }); all4((w, h) => { g.fillStyle = shade(c, 0.82); g.fillRect(0, h - 28, w, 28); }); break;
    case 'blouse': inP(g, A.F, () => {
      neck(g, 52, 34, shade(c, 0.72)); g.fillStyle = c2 || '#f6f2ec';
      g.beginPath(); g.moveTo(190, 0); g.lineTo(256, 120); g.lineTo(322, 0); g.closePath(); g.fill();
      g.strokeStyle = shade(c, 0.75); g.lineWidth = 4; g.beginPath(); g.moveTo(256, 118); g.lineTo(256, 500); g.stroke();
      g.fillStyle = '#f6e6c6'; for (const y of [170, 250, 330, 410]) { g.beginPath(); g.arc(266, y, 5, 0, 7); g.fill(); }
    }); all4((w, h) => { g.fillStyle = shade(c, 0.9); g.fillRect(0, h - 18, w, 18); }); break;
    case 'varsity': inP(g, A.F, () => {
      openFront(g, 190, 322, c2 || '#f4f4f4', c); g.fillStyle = shade(c, 0.72); g.fillRect(242, 0, 28, 512);
      g.fillStyle = '#f4f4f4'; for (const x of [72, 410]) g.fillRect(x, 0, 18, 470);
      g.fillStyle = '#e6bb52'; g.beginPath(); g.arc(256, 210, 54, 0, 7); g.fill();
      g.fillStyle = shade(c, 0.85); g.font = 'bold 72px Arial'; g.textAlign = 'center'; g.fillText('R', 256, 236);
      rib(g, 0, 466, 512, 46, c);
    }); all4((w, h) => rib(g, 0, h - 48, w, 48, c)); break;
    case 'jacket': case 'plaid': inP(g, A.F, () => {
      const x0 = kind === 'plaid' ? 190 : 172, x1 = 512 - x0; openFront(g, x0, x1, c2, c);
      if (kind === 'jacket') { logo(g, 256, 236, shade(c, 0.9)); pocket(g, 40, 268, 106, 82, c); pocket(g, 366, 268, 106, 82, c); rib(g, 0, 470, x0, 42, c); rib(g, x1, 470, 512 - x1, 42, c); }
      else { pocket(g, 50, 132, 92, 78, c); pocket(g, 370, 132, 92, 78, c); for (const x of [x0 - 16, x1 + 16]) for (let y = 150; y < 500; y += 80) { g.fillStyle = '#e8e8e8'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); } }
    }); inP(g, A.B, (w, h) => { g.fillStyle = shade(c, 0.88); g.fillRect(0, 0, w, 26); if (kind === 'jacket') rib(g, 0, h - 42, w, 42, c); }); if (kind === 'jacket') sides((w, h) => rib(g, 0, h - 42, w, 42, c)); break;
    case 'track': inP(g, A.F, () => {
      g.fillStyle = '#1e1e24'; g.fillRect(0, 0, 512, 34); g.beginPath(); g.moveTo(206, 0); g.lineTo(256, 70); g.lineTo(306, 0); g.fill();
      stitch(g, [[256, 70], [256, 470]], '#f2f2f2', false, 4); g.fillStyle = '#f2f2f2'; g.fillRect(84, 34, 18, 436); g.fillRect(410, 34, 18, 436);
      g.strokeStyle = shade(c, 0.7); g.lineWidth = 3; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(256 + s * 70, 330); g.lineTo(256 + s * 110, 420); g.stroke(); }
      rib(g, 0, 470, 512, 42, '#2a2a30');
    }); all4((w, h) => { g.fillStyle = '#1e1e24'; g.fillRect(0, 0, w, 20); rib(g, 0, h - 42, w, 42, '#2a2a30'); }); sides((w, h) => { g.fillStyle = '#f2f2f2'; for (const x of [70, 119, 168]) g.fillRect(x, 20, 18, h - 62); }); break;
    case 'suit': inP(g, A.F, () => {
      const sh = c2 || '#f4f6f8'; g.fillStyle = sh; g.beginPath(); g.moveTo(170, 0); g.lineTo(342, 0); g.lineTo(256, 250); g.closePath(); g.fill(); neck(g, 44, 26, shade(sh, 0.8));
      g.fillStyle = '#c62a35'; g.fillRect(240, 26, 32, 30); g.beginPath(); g.moveTo(243, 56); g.lineTo(269, 56); g.lineTo(276, 196); g.lineTo(256, 222); g.lineTo(236, 196); g.closePath(); g.fill();
      g.fillStyle = shade(c, 0.8); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(256 + s * 86, 0); g.lineTo(256 + s * 120, 0); g.lineTo(256 + s * 96, 110); g.lineTo(256 + s * 118, 130); g.lineTo(256 + s * 6, 262); g.closePath(); g.fill(); }
      g.strokeStyle = shade(c, 0.6); g.lineWidth = 3; g.beginPath(); g.moveTo(256, 250); g.lineTo(256, 512); g.stroke();
      g.fillStyle = shade(c, 0.5); for (const y of [300, 380]) { g.beginPath(); g.arc(270, y, 8, 0, 7); g.fill(); }
      g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(380, 150); g.lineTo(400, 128); g.lineTo(418, 150); g.fill(); g.strokeRect(370, 150, 66, 6);
      for (const x of [56, 356]) g.strokeRect(x, 400, 100, 8);
    }); inP(g, A.B, (w, h) => { g.strokeStyle = shade(c, 0.7); g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, 30); g.lineTo(w / 2, h); g.stroke(); g.fillStyle = shade(c, 0.85); g.fillRect(0, 0, w, 24); }); break;
    case 'uniform': inP(g, A.F, () => {
      neck(g, 46, 26, shade(c, 0.7)); g.strokeStyle = shade(c, 0.65); g.lineWidth = 4; g.beginPath(); g.moveTo(256, 26); g.lineTo(256, 440); g.stroke();
      g.fillStyle = '#e9e9ea'; for (let y = 90; y < 440; y += 80) { g.beginPath(); g.arc(270, y, 6, 0, 7); g.fill(); }
      pocket(g, 70, 140, 116, 92, c); pocket(g, 326, 140, 116, 92, c);
      g.fillStyle = '#e3b23c'; g.beginPath(); g.moveTo(384, 52); g.lineTo(414, 64); g.lineTo(410, 98); g.lineTo(384, 116); g.lineTo(358, 98); g.lineTo(354, 64); g.closePath(); g.fill(); g.strokeStyle = '#9a7418'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#e9e9ea'; g.fillRect(96, 100, 64, 18); g.fillStyle = '#1b1b1f'; g.fillRect(120, 236, 40, 62); g.fillRect(150, 214, 5, 24);
      g.fillStyle = '#1b1b1f'; g.fillRect(0, 440, 512, 56); g.strokeStyle = '#e3b23c'; g.lineWidth = 6; g.strokeRect(228, 446, 56, 44); g.fillStyle = '#2b2b31'; g.fillRect(60, 434, 70, 70); g.fillRect(382, 434, 70, 70);
    }); all4((w, h) => { g.fillStyle = '#1b1b1f'; g.fillRect(0, h - 72, w, 56); }); inP(g, A.T, (w) => { g.fillStyle = shade(c, 0.75); g.fillRect(30, 0, 120, 256); g.fillRect(w - 150, 0, 120, 256); }); break;
    case 'dress': inP(g, A.F, () => {
      neck(g, 80, 56, shade(c, 0.78)); g.fillStyle = shade(c, 0.8); g.fillRect(0, 300, 512, 30);
      g.fillStyle = '#fff'; for (const y of [130, 200, 270]) { g.beginPath(); g.arc(256, y, 7, 0, 7); g.fill(); }
      g.strokeStyle = shade(c, 0.78); g.lineWidth = 4; for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(i * 512 / 6, 330); g.lineTo(i * 512 / 6 + (i - 3) * 14, 512); g.stroke(); }
    }); all4((w) => { g.fillStyle = shade(c, 0.8); g.fillRect(0, 300, w, 30); }); inP(g, A.B, () => neck(g, 60, 30)); break;
    case 'overalls': { const dn = c2 || '#3d62a6'; inP(g, A.F, () => {
      neck(g, 58, 40, shade(c, 0.78)); g.fillStyle = dn; g.fillRect(124, 200, 264, 312); g.fillRect(124, 0, 52, 210); g.fillRect(336, 0, 52, 210);
      stitch(g, [[134, 210], [378, 210], [378, 512]], 'rgba(255,214,120,0.8)'); stitch(g, [[134, 210], [134, 512]], 'rgba(255,214,120,0.8)');
      g.strokeStyle = shade(dn, 0.7); g.lineWidth = 3; g.strokeRect(198, 250, 116, 92); stitch(g, [[206, 258], [306, 258], [306, 334], [206, 334]], 'rgba(255,214,120,0.8)', true);
      g.fillStyle = '#e3b23c'; for (const x of [150, 362]) { g.beginPath(); g.arc(x, 216, 11, 0, 7); g.fill(); }
    }); inP(g, A.B, (w, h) => { g.fillStyle = dn; g.fillRect(124, 300, 264, 212); g.save(); g.lineWidth = 50; g.strokeStyle = dn; g.beginPath(); g.moveTo(150, 0); g.lineTo(362, 310); g.moveTo(362, 0); g.lineTo(150, 310); g.stroke(); g.restore(); });
      sides((w, h) => { g.fillStyle = dn; g.fillRect(0, h - 190, w, 190); }); break; }
    case 'lab': inP(g, A.F, () => {
      const sh = c2 || '#8fc7ef'; g.fillStyle = sh; g.beginPath(); g.moveTo(186, 0); g.lineTo(326, 0); g.lineTo(256, 300); g.closePath(); g.fill(); neck(g, 44, 28, shade(sh, 0.8));
      g.fillStyle = '#2f3a52'; g.beginPath(); g.moveTo(246, 30); g.lineTo(266, 30); g.lineTo(270, 180); g.lineTo(256, 196); g.lineTo(242, 180); g.closePath(); g.fill();
      g.fillStyle = shade(c, 0.86); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(256 + s * 70, 0); g.lineTo(256 + s * 104, 0); g.lineTo(256 + s * 6, 310); g.closePath(); g.fill(); }
      g.strokeStyle = shade(c, 0.7); g.lineWidth = 3; g.beginPath(); g.moveTo(256, 300); g.lineTo(256, 512); g.stroke(); g.strokeRect(350, 150, 92, 96); g.strokeRect(50, 340, 110, 100); g.strokeRect(352, 340, 110, 100);
      g.fillStyle = '#2f6fd6'; g.fillRect(368, 120, 10, 40); g.fillStyle = '#d63a3a'; g.fillRect(386, 126, 10, 34);
      g.fillStyle = shade(c, 0.6); for (const y of [330, 410]) { g.beginPath(); g.arc(240, y, 6, 0, 7); g.fill(); }
    }); inP(g, A.B, (w, h) => { g.strokeStyle = shade(c, 0.75); g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, 220); g.lineTo(w / 2, h); g.stroke(); g.fillStyle = shade(c, 0.88); g.fillRect(0, 0, w, 24); }); break;
  }
  for (const p of [A.F, A.B, A.L, A.R]) inP(g, p, (w) => folds(g, w, 290, 440, 2, p[0] + 7, 0.8));
}
function paintSleeve(g, A, style, c, plaid) {   // arm atlas 1 x 2 x 1: sleeve, cuff 9 %, hand 10 % (transparent = skin)
  if (plaid) tartan(g, A.W, A.H, c); else { g.fillStyle = c; g.fillRect(0, 0, A.W, A.H); }
  for (const p of [A.L, A.F, A.R, A.B]) inP(g, p, (w, h) => {
    const cuff = h * 0.81, hand = h * 0.90;
    style === 'short' ? folds(g, w, 40, 140, 1, p[0] + 3) : folds(g, w, 170, cuff - 20, 2, p[0] + 3);
    if (style === 'short') { g.fillStyle = shade(c, 0.82); g.fillRect(0, 160, w, 14); erase(g, () => g.fillRect(0, 174, w, h)); return; }
    if (style === 'suit') { g.fillStyle = '#f4f6f8'; g.fillRect(0, cuff, w, hand - cuff); g.fillStyle = shade(c, 0.7); g.fillRect(0, cuff - 4, w, 4); }
    else if (style === 'plain' || style === 'patch') { g.fillStyle = shade(c, 0.88); g.fillRect(0, cuff, w, hand - cuff); g.fillStyle = shade(c, 0.7); g.fillRect(0, cuff, w, 3); }
    else rib(g, 0, cuff, w, hand - cuff, style === 'stripes' ? '#2a2a30' : c);
    erase(g, () => g.fillRect(0, hand, w, h));
    if (p === A.L && style === 'stripes') { g.fillStyle = '#f2f2f2'; for (const x of [70, 119, 168]) g.fillRect(x, 0, 18, cuff); }
    if (p === A.L && style === 'patch') { g.fillStyle = '#e3b23c'; g.beginPath(); g.arc(w / 2, 90, 44, 0, 7); g.fill(); g.fillStyle = shade(c, 0.9); g.beginPath(); g.arc(w / 2, 90, 30, 0, 7); g.fill(); }
  });
  erase(g, () => g.fillRect(...A.D));
}
const SHOES = { white: ['#e8f0fa', '#a6b0bc'], red: ['#e84f4d', '#ffffff'], black: ['#26262b', '#8a8f98'], brown: ['#6b4430', '#c79a74'] };
function paintLegs(g, A, kind, c, shoe) {   // leg atlas 1 x 2 x 1: pants, shoe = bottom 27 %
  const [sc, lc] = SHOES[shoe] || [shoe, '#ffffff'], top = { shorts: 190, skirt: 215 }[kind] || 374;
  g.fillStyle = c; g.fillRect(0, 0, A.W, A.H);
  for (const p of [A.L, A.F, A.R, A.B]) inP(g, p, (w, h) => {
    folds(g, w, 60, top - 30, top > 300 ? 2 : 1, p[0] + 11, c === '#26262b' || col(c).getHSL({}).l < 0.2 ? 1.6 : 1);
    if (kind === 'skirt') { g.strokeStyle = shade(c, 0.78); g.lineWidth = 4; for (let x = 32; x < w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, top); g.stroke(); } }
    g.fillStyle = shade(c, 0.78); g.fillRect(0, top - 14, w, 14);
    erase(g, () => g.fillRect(0, top, w, 374 - top));
    g.fillStyle = sc; g.fillRect(0, 374, w, 138); g.fillStyle = shade(sc, 0.82); g.fillRect(0, 374, w, 5); g.fillRect(0, 498, w, 14);
    if (p === A.F) { g.strokeStyle = lc; g.lineWidth = 7; g.lineCap = 'round'; for (const y of [424, 448]) { g.beginPath(); g.moveTo(98, y); g.lineTo(158, y); g.stroke(); } }
    if (kind === 'jeans' && p === A.F) { g.strokeStyle = shade(c, 1.45); g.lineWidth = 4; g.beginPath(); g.moveTo(150, 4); g.quadraticCurveTo(52, 22, 8, 120); g.stroke(); g.strokeStyle = shade(c, 0.8); g.lineWidth = 6; g.beginPath(); g.moveTo(132, 150); g.lineTo(132, top - 20); g.stroke(); }
    if (kind === 'jeans' && p === A.L) stitch(g, [[w / 2, 0], [w / 2, top - 16]], shade(c, 1.5));
    if (kind === 'track' && p === A.L) { g.fillStyle = '#f2f2f2'; for (const x of [70, 119, 168]) g.fillRect(x, 0, 18, top - 14); }
  });
  inP(g, A.D, (w, h) => { g.fillStyle = shade(sc, 0.75); g.fillRect(0, 0, w, h); });
}

// ---- hair: rounded cap 1.32 x 0.30 x 1.30 on the top (covers ~25 % of the head) + style pieces, merged into 1 geometry per style ----
function put(geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  return g.applyMatrix4(new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V3(sx, sy, sz)));
}
function smoothNormals(g) {   // average the normals of vertices that share a position (sphere seams, poles)
  g.computeVertexNormals(); const P = g.attributes.position, N = g.attributes.normal, m = new Map();
  for (let i = 0; i < P.count; i++) { const k = `${P.getX(i).toFixed(3)},${P.getY(i).toFixed(3)},${P.getZ(i).toFixed(3)}`; m.has(k) ? m.get(k).push(i) : m.set(k, [i]); }
  const n = V3(); for (const a of m.values()) { n.set(0, 0, 0); for (const i of a) n.add(V3(N.getX(i), N.getY(i), N.getZ(i))); n.normalize(); for (const i of a) N.setXYZ(i, n.x, n.y, n.z); }
  return g;
}
function blob(seed, tip = 0) {   // lumpy sphere (sculpted hair tuft), pulled into a soft point toward +y
  const g = new THREE.SphereGeometry(1, 16, 12), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), r = 1 + 0.1 * Math.sin(5.1 * x + seed) * Math.sin(4.3 * y + 2 * seed) * Math.sin(4.7 * z + 3 * seed) + tip * Math.max(0, y) ** 7;
    P.setXYZ(i, x * r, y * r, z * r);
  }
  return smoothNormals(g);
}
const HAIRGEO = {};
const TUFT = new THREE.LatheGeometry([[0.001, -0.35], [0.62, -0.26], [0.92, -0.1], ...Array.from({ length: 9 }, (_, i) => [Math.max(0.001, (1 - i / 8) ** 0.75), i / 8])].map(([r, y]) => new THREE.Vector2(r, y)), 10);   // soft peak: rounded base, radius 1 at y 0, apex at y 1
function hairGeo(style) {   // the refs' hair: a thick visor wider than the head with a crisp fringe edge (y 0.88), temple slabs down to y 0.6, peaks on top
  if (style in HAIRGEO) return HAIRGEO[style];
  const P = [], rb = (w, h, d, x, y, z, r = 0.08, rx = 0, ry = 0, rz = 0) => P.push(put(new RoundedBoxGeometry(w, h, d, 2, r), x, y, z, rx, ry, rz));
  const cap = () => rb(1.38, 0.30, 1.36, 0, 1.03, 0.03, 0.1);   // overhangs the forehead by 0.1
  const back = () => { rb(1.34, 0.66, 0.14, 0, 0.85, -0.59, 0.06); for (const s of [-1, 1]) rb(0.14, 0.52, 0.92, s * 0.655, 0.86, -0.12, 0.06); };
  const peaks = (n, z, y, rx, r, h, seed) => { for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 1.2 / n, j = hash(i * 7.1 + seed);
    P.push(put(TUFT, x + (j - 0.5) * 0.06, y, z, rx + (j - 0.5) * 0.4, 0, -x * 0.5 + (j - 0.5) * 0.7, r * (0.9 + 0.25 * hash(i * 2.3 + seed)), h * (0.7 + 0.6 * hash(i + seed)), r)); } };
  const wave = (pts, radius, seed) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(q => V3(q[0], q[1], q[2])));
    P.push(new THREE.TubeGeometry(curve, 22, radius, 8, false).toNonIndexed());
    P.push(put(blob(seed, .15), pts[0][0], pts[0][1], pts[0][2], 0, 0, 0, radius*1.25, radius*1.25, radius*1.25));
  };
  switch (style) {
    case 'messy': cap(); back();   // 3 rows of broad sculpted peaks: the front row leans forward over the fringe
      peaks(5, 0.42, 1.08, 1.2, 0.3, 0.4, 2); peaks(5, 0.04, 1.12, 0.5, 0.3, 0.28, 9); peaks(4, -0.32, 1.08, -0.3, 0.28, 0.24, 17);
      break;
    case 'spiky': cap(); back();   // 4 broad cones in front + 3 behind, no spikes over the face
      for (let i = 0; i < 7; i++) { const r = i < 4 ? 0 : 1, n = r ? 3 : 4, x = ((r ? i - 4 : i) - (n - 1) / 2) * (r ? 0.36 : 0.32), h = r ? 0.6 : [0.62, 0.8, 0.72, 0.58][i];
        P.push(put(new THREE.ConeGeometry(0.27, h, 8), x, 1.06 + h / 2, 0.28 - r * 0.52, r ? -0.5 : 0.3, 0, -x * 0.6)); }
      break;
    case 'curly': cap(); back();
      for (let i = 0; i < 26; i++) { const ring = i < 6 ? 0 : i < 18 ? 1 : 2, k = ring === 0 ? i : ring === 1 ? i - 6 : i - 18, n = [6, 12, 8][ring], a = (k + 0.5 * ring) / n * Math.PI * 2;
        const rr = [0.3, 0.6, 0.64][ring], y = [1.24, 1.12, 0.84][ring], z = Math.cos(a) * rr * (ring === 2 ? -1 : 1) - (ring === 2 ? 0.08 : 0);
        if (ring === 2 && Math.abs(Math.sin(a)) > 0.95) continue;
        P.push(put(blob(i + 40), Math.sin(a) * rr * (ring === 2 ? 1.05 : 1), y, ring === 2 ? -Math.abs(z) : z + 0.03, 0, 0, 0, 0.2, 0.17, 0.2)); }
      break;
    case 'girl': cap(); rb(1.36, 1.62, 0.26, 0, 0.42, -0.64, 0.1); for (const s of [-1, 1]) rb(0.16, 1.3, 1.0, s * 0.69, 0.52, -0.1, 0.07);
      for (const k of [-1, 1]) P.push(put(blob(k + 61, 0.3), k * 0.33, 0.98, 0.66, 0, 0, k * 0.22, 0.38, 0.17, 0.12));   // fringe parted in the middle, swept to both sides
      break;
    case 'long': case 'bob': {
      cap(); rb(1.28, style === 'bob' ? .92 : 1.48, .18, 0, style === 'bob' ? .42 : .18, -.62, .08);
      for (const side of [-1,1]) {
        rb(.2, style === 'bob' ? .9 : 1.35, .82, side*.64, style === 'bob' ? .46 : .28, -.12, .08);
        if(style==='long'){
          wave([[side*.52,.92,.28],[side*.62,.68,.30],[side*.55,.40,.34],[side*.66,.18,.24],[side*.58,-.08,.20]],.105,101+side);
          wave([[side*.67,.86,-.05],[side*.73,.55,-.18],[side*.68,.26,-.22],[side*.75,.02,-.28]],.095,111+side);
          wave([[side*.48,.80,-.62],[side*.55,.48,-.70],[side*.48,.20,-.66],[side*.54,-.10,-.62]],.12,121+side);
        } else wave([[side*.55,.82,.22],[side*.66,.56,.25],[side*.58,.32,.28],[side*.64,.12,.20]],.10,131+side);
      }
      wave([[-.40,1.16,.48],[-.18,1.10,.64],[.12,1.02,.68],[.38,.88,.56]],.105,141);
      wave([[.02,1.18,.46],[.28,1.10,.62],[.46,.98,.60],[.50,.86,.48]],.085,142); break;
    }
    case 'ponytail': {
      cap(); back(); P.push(put(blob(150),0,1.15,-.48,0,0,0,.36,.28,.34));
      wave([[0,1.08,-.52],[.08,.82,-.72],[.02,.54,-.82],[.16,.26,-.78],[.10,-.04,-.72]],.16,151);
      wave([[.08,.78,-.72],[.24,.58,-.76],[.18,.30,-.72],[.28,.08,-.68]],.10,152);
      for(const side of [-1,1])wave([[side*.55,.90,.12],[side*.64,.58,.16],[side*.58,.30,.10]],.09,153+side); break;
    }
    case 'twin_tails': {
      cap(); back();
      for(const side of [-1,1]){
        P.push(put(blob(160+side),side*.62,.88,-.18,0,0,0,.20,.20,.20));
        wave([[side*.62,.88,-.18],[side*.78,.64,-.28],[side*.84,.38,-.34],[side*.74,.12,-.40],[side*.80,-.08,-.46]],.135,161+side);
        wave([[side*.64,.76,-.22],[side*.88,.54,-.34],[side*.78,.28,-.42]],.08,171+side);
      }
      wave([[-.40,1.16,.48],[-.12,1.12,.64],[.18,1.02,.66],[.42,.88,.52]],.09,180); break;
    }
    case 'braids': {
      cap(); back();
      for(const side of [-1,1]){
        for(let i=0;i<8;i++){const y=.82-i*.13,x=side*(.65+.035*Math.sin(i*1.4)),z=.08-.03*i;P.push(put(blob(190+i+side,.18),x,y,z,0,0,side*.2,.12,.16,.12))}
        wave([[side*.62,.88,.04],[side*.72,.62,.02],[side*.70,.34,-.06],[side*.72,.08,-.12]],.09,200+side);
      }
      wave([[-.38,1.16,.46],[-.12,1.12,.62],[.16,1.03,.64],[.38,.90,.50]],.09,210); break;
    }
    case 'bun': cap(); back(); P.push(put(blob(7), 0, 1.33, -0.3, 0, 0, 0, 0.33, 0.3, 0.33)); break;
    case 'side': cap(); back();   // side part: long strands combed from the part line, a swoop over the forehead
      for (let i = 0; i < 5; i++) P.push(put(blob(i + 80, 0.2), -0.42 + i * 0.22, 1.17 + (i === 1 ? 0.06 : 0.03), -0.02, 0, 0, (i < 1 ? 0.5 : -0.25), 0.16, 0.12, 0.66));
      P.push(put(blob(90, 0.3), 0.1, 1.0, 0.64, 0, 0, -0.18, 0.64, 0.17, 0.14));   // swoop in front of the visor
      break;
    case 'hat': cap(); back(); break;   // under a hat
    case 'buzz': rb(1.28, 0.16, 1.24, 0, 1.1, 0, 0.08); rb(1.29, 0.55, 0.1, 0, 0.85, -0.58, 0.05); for (const s of [-1, 1]) rb(0.08, 0.3, 0.8, s * 0.63, 0.92, -0.14, 0.03); break;
    case 'bald': for (const s of [-1, 1]) rb(0.1, 0.3, 0.7, s * 0.64, 0.74, -0.2, 0.04); rb(1.0, 0.26, 0.1, 0, 0.72, -0.61, 0.04); break;
  }
  return (HAIRGEO[style] = P.length ? mergeGeometries(P) : null);
}
const HAIR_ALIAS = { short: 'side', pigtails: 'twin_tails', twintail: 'twin_tails', pony: 'ponytail', straight_long: 'long', female_long: 'long' };
const hairMats = new Map(), hairMat = c => { if (!hairMats.has(c)) hairMats.set(c, plastic(c, { roughness: 0.45, envMapIntensity: 0.2 })); return hairMats.get(c); };

// ---- accessories (head space: bottom of the head at y 0; torso space: centre of the torso) ----
const GOLD = plastic('#e8b54a', { metalness: 1, roughness: 0.25, envMapIntensity: 1 }), GOLD2 = plastic('#e8b54a', { metalness: 1, roughness: 0.25, envMapIntensity: 1, side: THREE.DoubleSide });
const CYAN = plastic('#a4fcff', { roughness: 0.1 }), GLOSSY = plastic('#17171b', { roughness: 0.25 });
const HALFSPH = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
function addAcc(A, name) {
  const [k, c] = name.split(':'), h = A.head, T = A.torso, ey = 0.6625 + (A.spec.eyeY || 0) * 1.25;
  const m = (geo, mat, x, y, z, p = h) => mesh(geo, mat, x, y, z, p);
  switch (k) {
    case 'goggles': rbox(1.43, 0.13, 1.41, plastic(c || '#3b2b20'), 0, 0.97, 0.03, h, 0.06);
      for (const s of [-1, 1]) { m(new THREE.TorusGeometry(0.17, 0.05, 10, 28), GOLD, s * 0.25, 1.0, 0.76); const l = m(HALFSPH, CYAN, s * 0.25, 1.0, 0.74); l.scale.set(0.16, 0.16, 0.1); l.rotation.x = Math.PI / 2; }
      break;
    case 'headband': rbox(1.44, 0.22, 1.42, plastic(c || '#f4f4f2', { roughness: 0.95 }), 0, 0.92, 0.03, h, 0.08); break;   // on the fringe line, hair above
    case 'tophat': case 'tophat_gold': { const mt = k === 'tophat_gold' ? GOLD : plastic(c || '#1d1d22', { roughness: 0.45 });
      cyl(0.86, 0.86, 0.07, mt, 0, 1.2, 0, h, 32); cyl(0.56, 0.58, 0.95, mt, 0, 1.7, 0, h, 32); cyl(0.59, 0.59, 0.16, k === 'tophat_gold' ? GLOSSY : plastic('#b8232c'), 0, 1.32, 0, h, 32); break; }
    case 'police': { const nv = plastic(c || '#1f2d55'); cyl(0.74, 0.66, 0.36, nv, 0, 1.3, 0, h, 28); cyl(0.67, 0.67, 0.14, GLOSSY, 0, 1.12, 0, h, 28);
      const v = m(new THREE.CylinderGeometry(0.55, 0.55, 0.04, 24, 1, false, -Math.PI / 2, Math.PI), GLOSSY, 0, 1.07, 0.42); v.scale.z = 0.8; v.rotation.x = 0.15;
      rbox(0.18, 0.2, 0.05, GOLD, 0, 1.3, 0.71, h, 0.03); break; }
    case 'hardhat': { const y = plastic(c || '#f5c21b', { roughness: 0.45 }); const d = m(HALFSPH, y, 0, 1.0, 0); d.scale.set(0.74, 0.62, 0.72); const b = cyl(0.82, 0.82, 0.05, y, 0, 1.02, 0.08, h, 32); b.scale.z = 1.1; rbox(0.16, 0.1, 1.2, y, 0, 1.55, 0, h, 0.04); break; }
    case 'crown': m(new THREE.CylinderGeometry(0.7, 0.66, 0.3, 28, 1, true), GOLD2, 0, 1.32, 0);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; m(new THREE.ConeGeometry(0.09, 0.3, 8), GOLD, Math.sin(a) * 0.69, 1.6, Math.cos(a) * 0.69); }
      for (const a of [0, 0.8, -0.8]) ball(0.07, plastic('#d8202c', { roughness: 0.2 }), Math.sin(a) * 0.7, 1.32, Math.cos(a) * 0.7, h);
      break;
    case 'chain': { const pts = []; for (let i = 0; i <= 16; i++) { const a = -Math.PI / 2 + i / 16 * Math.PI; pts.push(new THREE.SphereGeometry(0.075, 10, 8).translate(0.56 * Math.sin(a), 0.2 + 0.75 * (1 - Math.cos(a)), 0.53)); }
      pts.push(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 20).rotateX(Math.PI / 2).translate(0, 0.0, 0.54)); m(mergeGeometries(pts), GOLD, 0, 0, 0, T); break; }
    case 'sash': box(0.34, 2.5, 1.06, plastic(c || '#c8202c'), 0, 0, 0, T).rotation.z = 0.72; break;
    case 'bow': {
      const b=plastic(c||'#e85b91',{roughness:.48});
      for(const side of [-1,1]) { const q=m(new THREE.SphereGeometry(.19,18,12),b,side*.17,1.02,.60); q.scale.set(.95,.68,.32); q.rotation.z=side*.35; }
      m(new THREE.SphereGeometry(.085,16,12),plastic('#f6d58c'),0,1.02,.67).scale.set(1,1,.5); break;
    }
    case 'flower': {
      const f=plastic(c||'#f6a6c8',{roughness:.5});
      for(let i=0;i<5;i++){const a=i*Math.PI*2/5,q=m(new THREE.SphereGeometry(.105,14,10),f,Math.cos(a)*.16,1.0+Math.sin(a)*.16,.62);q.scale.set(1,.72,.35)}
      m(new THREE.SphereGeometry(.07,12,10),plastic('#f3ce55'),0,1,.69); break;
    }
    case 'earrings': {
      const e=plastic(c||'#e8c16a',{metalness:.75,roughness:.28});
      for(const side of [-1,1]) { const q=m(new THREE.TorusGeometry(.09,.025,8,20),e,side*.67,.36,.08); q.rotation.x=Math.PI/2; } break;
    }
    case 'hairclip': {
      const cl=plastic(c||'#f3c66c',{metalness:.35,roughness:.3});
      rbox(.34,.09,.05,cl,.43,.79,.61,h,.025); ball(.045,plastic('#fff1cf'),.55,.79,.65,h); break;
    }
    case 'scarf': {
      const sc=plastic(c||'#c95d7e',{roughness:.9});
      rbox(.72,.18,.16,sc,0,.83,.48,T,.06); rbox(.18,.62,.13,sc,.28,.52,.50,T,.04); break;
    }
    case 'backpack': {
      const bp=plastic(c||'#4b6f9f',{roughness:.85});
      rbox(.92,1.12,.34,bp,0,.05,-.58,T,.12);
      rbox(.52,.24,.38,plastic('#344d72'),0,-.25,-.55,T,.06); break;
    }
    case 'tie': { const t = plastic(c || '#c62a35'); box(0.2, 0.16, 0.06, t, 0, 0.88, 0.52, T); box(0.2, 0.86, 0.04, t, 0, 0.38, 0.52, T); box(0.15, 0.15, 0.04, t, 0, -0.05, 0.52, T).rotation.z = Math.PI / 4; break; }
    case 'bowtie': { const t = plastic(c || '#1d1d22'); for (const s of [-1, 1]) m(new THREE.ConeGeometry(0.12, 0.22, 4), t, s * 0.12, 0.88, 0.54, T).rotation.z = s * Math.PI / 2; box(0.08, 0.1, 0.08, t, 0, 0.88, 0.55, T); break; }
    case 'glasses': { const b = plastic(c || '#1b1b1f', { roughness: 0.3 }); for (const s of [-1, 1]) m(new THREE.TorusGeometry(0.13, 0.022, 8, 28), b, s * 0.194, ey, 0.62); box(0.13, 0.03, 0.03, b, 0, ey + 0.03, 0.625, h); break; }
    case 'sunglasses': for (const s of [-1, 1]) rbox(0.34, 0.2, 0.05, GLOSSY, s * 0.2, ey, 0.63, h, 0.04); box(0.12, 0.04, 0.04, GLOSSY, 0, ey + 0.05, 0.63, h); break;
  }
}

// ---- avatar ----
const ACTORS = [];
function makeR6(spec) {
  if (spec && spec.outfit && R6.outfits[spec.outfit]) { const o = R6.outfits[spec.outfit]; spec = { ...o, ...spec, acc: [...(o.acc || []), ...(spec.acc || [])] }; }   // spec.outfit: wardrobe preset, explicit fields win
  const s = { h: 5.2, skin: R6.skins[1], top: 'tee', topCol: '#3c7be0', top2: '#f1f3f5', pants: 'jeans', pantsCol: '#36589a', shoes: 'white', hair: 'messy', hairCol: R6.hairCols[0], acc: [], face: 'neutre_ovales', overlays: [], eyeY: 0, ...spec };
  if (s.shirt) s.topCol = s.shirt;                                     // old spec fields
  if (/^#/.test(s.pants)) { s.pantsCol = s.pants; s.pants = 'plain'; }
  if (/^#/.test(s.shoes)) s.shoes = s.shoes.toLowerCase();
  if (s.hat) s.acc = [...s.acc, s.hat];
  s.hair = HAIR_ALIAS[s.hair] || s.hair;
  const fem = s.gender === 'female';
  const pants = s.top === 'dress' ? 'skirt' : s.top === 'overalls' ? 'jeans' : s.pants, pantsCol = s.top === 'dress' ? s.topCol : s.pantsCol, c2 = s.top === 'overalls' ? pantsCol : s.top2;
  const tA = atlas(2, 2, 1), lA_ = atlas(1, 2, 1), sl = SLEEVE[s.top] || 'long';
  const tk = `top|${s.top}|${s.topCol}|${c2}|sk2`, ak = `arm|${sl}|${s.topCol}|${s.top === 'plaid'}|sk2`, lk = `leg|${pants}|${pantsCol}|${s.shoes}|sk2`;
  const torsoM = bodyMat(s.skin, tk, rtex(tk, tA.W, tA.H, g => { skinShade(g, tA, 'torso'); paintTop(g, tA, s.top, s.topCol, c2); }));
  const armM = bodyMat(s.skin, ak, rtex(ak, lA_.W, lA_.H, g => { skinShade(g, lA_, 'limb'); paintSleeve(g, lA_, sl, s.topCol, s.top === 'plaid'); }));
  const legM = bodyMat(s.skin, lk, rtex(lk, lA_.W, lA_.H, g => { skinShade(g, lA_, 'limb'); paintLegs(g, lA_, pants, pantsCol, s.shoes); }));

  const root = new THREE.Group(); scene.add(root);
  const body = new THREE.Group(); body.position.y = 2; root.add(body);   // hip level: lean, bob
  const torso = mesh(fem ? femTorsoGeo() : atlasGeo(2, 2, 1, 0.10), torsoM, 0, 1, 0, body);
  const neck = new THREE.Group(); neck.position.y = 2; body.add(neck);   // bottom of the head on the top of the torso, no gap
  const head = new THREE.Group(); neck.add(head);
  const hs = s.acc.some(a => /^(tophat|police|hardhat)/.test(a)) && !['buzz', 'bald', 'girl'].includes(s.hair) ? 'hat' : s.hair;   // a hat flattens the hair to visor + sides
  const fr = { bald: 0, buzz: 1.02 }[hs] ?? 0.88;   // fringe line (y studs) for the baked shade
  const headM = skinMat(s.skin, faceTex(s.face, 0, 0, s.overlays, s.eyeY, fr));
  const face = mesh(headGeo, headM, 0, HEAD.h / 2, 0, head);
  const limb = (x, y, parent, mat, mirror) => { const p = new THREE.Group(); p.position.set(x, y, 0); parent.add(p); const m = mesh(atlasGeo(1, 2, 1, 0.07), mat, 0, parent === body ? -0.5 : -1, 0, p); if (mirror) m.scale.x = -1; return p; };
  const ax = fem ? 1.26 : 1.5, lA = limb(ax, 1.5, body, armM, true), rA = limb(-ax, 1.5, body, armM, false);
  if (fem) { for (const l of [lA, rA]) { l.children[0].scale.x *= 0.82; l.children[0].scale.z = 0.86; } for (const l of [] ) l; head.scale.set(0.96, 1.015, 0.98); }   // shoulders 0.5 under the top of the torso
  const lL = limb(0.5, 2, root, legM, true), rL = limb(-0.5, 2, root, legM, false);       // hips at the top of the legs
  if (fem) for (const l of [lL, rL]) { l.children[0].scale.x *= 0.95; l.children[0].scale.z = 0.97; }
  const spec_ = hs !== 'hat' && R6.hairSpecs[hs], hg = hairGeo(spec_ ? (spec_.base || 'bald') : hs); if (hg) { const hm = mesh(hg, hairMat(s.hairCol), 0, 0, 0, head); hm.castShadow = false; }
  if (spec_) { const sg = strandHairGeo(hs, s.hairCol, s.seed || 0); if (sg) { const sm = mesh(sg, strandMat, 0, 0, 0, head); sm.castShadow = false; } }
  const A = { spec: s, root, body, torso, neck, head, face, lA, rA, lL, rL, keys: [], talk: [], seed: ACTORS.length * 7.31 + 1 + (s.seed || 0) };
  for (const a of s.acc) addAcc(A, a);
  head.traverse(o => { if (o.isMesh && o !== face) o.castShadow = false; });   // hair and hats cast no shadow on the face (reads as dirt)
  root.scale.setScalar(s.h / 5.2 * (fem ? 0.97 : 1));
  A.blinks = []; for (let tb = 1 + 3 * hash(A.seed), i = 0; tb < 1200; i++) { A.blinks.push(tb); tb += 4 + 6 * hash(A.seed * 3.7 + i * 1.31); }
  A.setFace = (name, blink = 0, open = false) => {
    const u = headM.userData.u, a = faceTex(name, 0, open, s.overlays, s.eyeY, fr); blink = +blink;
    headM.map = a; u.mapB.value = blink > 0 ? faceTex(name, 1, open, s.overlays, s.eyeY, fr) : a; u.fmix.value = blink;
  };
  A.visible = v => { root.visible = v; };
  ACTORS.push(A);
  return A;
}

// ---- poses (radians). fwd > 0 swings a limb forward (+z), out > 0 lifts an arm sideways; bt = blend time (s) into the pose ----
const POSES = {
  idle: {}, stand: { rAo: 0.11, lAo: 0.11 }, talk: { rAf: 0.55, lAf: 0.12 }, point: { rAf: 1.5 }, wave: { rAo: 2.55, bt: 0.13 }, cheer: { rAo: 2.7, lAo: 2.7, hop: 1, bt: 0.13 },
  armsUp: { rAo: 2.8, lAo: 2.8, bt: 0.13 }, fwd: { rAf: 1.45, lAf: 1.45 }, lift: { rAf: 2.5, lAf: 2.5, lean: 0.15 }, push: { rAf: 1.6, lAf: 1.6, lean: 0.3, lLf: -0.45, rLf: 0.25 },
  kick: { rLf: 1.25, lean: -0.22, rAo: 0.7, lAo: 0.7 }, hopToe: { rLf: 0.5, rAf: 1.1, lAf: 1.1, lean: 0.25, hop: 1 },
  sneezeIn: { lean: -0.38, rAf: 0.5, lAf: 0.5, hX: -0.35 }, sneezeOut: { lean: 0.42, rAf: 0.2, lAf: 0.2, hX: 0.3, rAo: 0.3 },
  shrug: { rAo: 0.85, lAo: 0.85, rAf: 0.4, lAf: 0.4 }, cover: { rAf: 2.7, lAf: 2.7, rAo: -0.35, lAo: -0.35, hX: 0.1 },
  hug: { rAf: 1.35, lAf: 1.35, rAo: -0.45, lAo: -0.45, lean: 0.12 }, drag: { rAf: 1.3, lAf: 1.3, lean: -0.5, lLf: 0.4, rLf: -0.3 },
  climb: { climb: 1 }, sit: { rLf: 1.57, lLf: 1.57, rAf: 0.3, lAf: 0.3 }, sad: { hX: 0.32, rAo: -0.05, lAo: -0.05, lean: 0.06 },
  lookUp: { hX: -0.55 }, lookDown: { hX: 0.45 }, duck: { lean: 0.6, hX: -0.4, rAf: 0.3, lAf: 0.3 }, walk: { walk: 1 }, run: { run: 1 },
  pull: { rAf: 1.4, lAf: 1.4, lean: -0.35, lLf: 0.35, rLf: -0.2 }, hold: { rAf: 1.0 }, holdUp: { rAf: 2.0, lAf: 0.3 }, hands: { rAf: 1.0, lAf: 1.0, rAo: -0.3, lAo: -0.3 },
  staff: { rAf: 2.9, rAo: 0.2, lAo: 0.15 }, glass: { rAf: 2.1, lAf: 2.1, rAo: -0.15, lAo: -0.15 }, turnKey: { rAf: 2.6, lAf: 2.6, lean: -0.1 },
};
const JOINTS = ['rAf', 'lAf', 'rAo', 'lAo', 'rLf', 'lLf', 'lean', 'hX', 'hY', 'turn'];
const poseVal = (p, j) => (POSES[p] || {})[j] || 0;

// keys: [{t, at:[x,y,z], ry, pose, face, ease}] sorted by t. A key with ease smooth|linear|in|out is reached by a move from the
// previous key; without ease the actor jumps there at its t (shot changes). Pose blends in POSES[p].bt (0.28 s); face swaps hard.
function key(A, t, o) { A.keys.push({ t, ...o }); A.keys.sort((a, b) => a.t - b.t); return A; }
// a step key set "just before the cut" (t0 - 0.01) shows on the old shot's last frame whenever a 60 fps frame falls between the
// two: a character vanishes or twitches for one frame. Call once in 90_render.js after the shots: every step key less than 20 ms
// before a cut moves onto the cut itself (shot changes and stateAt both use t0 <= t).
function snapKeysToCuts(shots) {
  const cuts = shots.slice(1).map(s => s.t0);
  for (const A of ACTORS) {
    for (const k of A.keys) if (!k.ease || k.ease === 'step') { const c = cuts.find(c => k.t >= c - 0.02 && k.t < c); if (c !== undefined) k.t = c; }
    A.keys.sort((a, b) => a.t - b.t);
  }
}
function stateAt(A, t) {
  const K = A.keys; let i = -1;
  for (let k = 0; k < K.length; k++) if (K[k].t <= t) i = k;
  const st = { at: null, ry: 0, pose: 'idle', prevPose: 'idle', poseT: -9, face: A.spec.face, visible: true, scale: null, speed: 0 };
  let lastAt = null, lastRy = 0;
  for (let k = 0; k <= i; k++) {
    const kk = K[k];
    if (kk.at) lastAt = kk.at; if (kk.ry !== undefined) lastRy = kk.ry;
    if (kk.pose && kk.pose !== st.pose) { st.prevPose = st.pose; st.pose = kk.pose; st.poseT = kk.t; }
    if (kk.face) st.face = kk.face;
    if (kk.visible !== undefined) st.visible = kk.visible;
  }
  // position / rotation: ease toward the next key that sets them
  let nAt = null, nRy = null, nT = 0, nEase = 'step', pAt = lastAt, pRy = lastRy, pT = i >= 0 ? K[i].t : 0;
  for (let k = i + 1; k < K.length; k++) if (K[k].at || K[k].ry !== undefined) { nAt = K[k].at || null; nRy = K[k].ry ?? null; nT = K[k].t; nEase = K[k].ease || 'step'; break; }
  for (let k = i; k >= 0; k--) if (K[k].at || K[k].ry !== undefined) { pT = K[k].t; break; }
  const e = nEase === 'linear' ? clamp : nEase === 'out' ? easeOut : nEase === 'in' ? easeIn : nEase === 'smooth' ? smooth : () => 0;   // default 'step': teleport at the next key (shot changes)
  const u = nT > pT ? e((t - pT) / (nT - pT)) : 0;
  st.at = pAt && nAt ? pAt.map((v, j) => lerp(v, nAt[j], u)) : pAt || nAt || [0, 0, 0];
  if (!pAt) st.visible = false;                                  // never keyed / not on stage yet
  st.ry = nRy !== null ? lerp(pRy, nRy, u) : pRy;
  const dist = nAt && pAt ? Math.hypot(nAt[0] - pAt[0], nAt[2] - pAt[2]) : 0;
  st.moving = nEase !== 'step' && nT > pT && t > pT && t < nT && dist > 0.05;
  st.speed = st.moving ? dist / (nT - pT) : 0;
  // scale animates the same way (grow / shrink)
  let pS = null, nS = null, pST = 0, nST = 0;
  for (let k = 0; k <= i; k++) if (K[k].scale !== undefined) { pS = K[k].scale; pST = K[k].t; }
  for (let k = i + 1; k < K.length; k++) if (K[k].scale !== undefined) { nS = K[k].scale; nST = K[k].t; break; }
  st.scale = pS !== null && nS !== null ? lerp(pS, nS, smooth((t - pST) / (nST - pST))) : pS ?? A.spec.h;
  return st;
}
function poseActor(A, t) {
  const st = stateAt(A, t);
  A.root.visible = st.visible; if (!st.visible) return;
  A.root.position.set(...st.at); A.root.rotation.y = st.ry; A.root.scale.setScalar(st.scale / 5.2);
  const P = POSES[st.pose] || {}, b = smooth((t - st.poseT) / (P.bt || 0.28)), J = {}, sd = A.seed;
  for (const j of JOINTS) J[j] = lerp(poseVal(st.prevPose, j), poseVal(st.pose, j), b);
  J.hY += 0.02 * Math.sin(t * 0.6 + sd);                          // idle: almost still (FORMAT_SPEC §9.5): slow breath + head drift only
  let hip = 2;
  const run = P.run || (st.moving && st.speed > 11), walk = P.walk || st.moving;
  if (run || walk) {                                              // walk 0.53 s +-35 deg; run 0.4 s, arms to 85 deg forward, legs +-60, lean 12
    const k = P.run || P.walk ? b : 1, ph = 2 * Math.PI * t / (run ? 0.4 : 0.53) + sd, s = Math.sin(ph), leg = (run ? 1.05 : 0.61) * s * k;
    J.rLf += leg; J.lLf -= leg;
    if (run) { J.rAf += (0.3 - 1.15 * s) * k; J.lAf += (0.3 + 1.15 * s) * k; J.lean += 0.21 * k; J.rAo += 0.12 * k; J.lAo += 0.12 * k; }
    else { J.rAf -= 0.61 * s * k; J.lAf += 0.61 * s * k; J.lean += 0.03 * k; }
    hip -= 1.6 * (1 - Math.cos(leg)) - (run ? 0.22 * Math.cos(ph) ** 2 * k : 0);   // a foot stays on the ground; small hop at mid-stride when running
  }
  if (P.hop) hip += 0.5 * Math.abs(Math.sin(t * 7 + sd)) * b;
  if (P.climb) { const ph = t * 7 + sd; J.rAf = 2.7 + 0.35 * Math.sin(ph); J.lAf = 2.7 - 0.35 * Math.sin(ph); J.rLf = 0.6 + 0.5 * Math.sin(ph); J.lLf = 0.6 - 0.5 * Math.sin(ph); }
  A.body.position.y = hip; A.lL.position.y = hip; A.rL.position.y = hip;
  A.body.rotation.x = J.lean; A.body.rotation.y = J.turn;
  A.rA.rotation.set(-J.rAf, 0, -J.rAo); A.lA.rotation.set(-J.lAf, 0, J.lAo);
  A.rL.rotation.x = -J.rLf; A.lL.rotation.x = -J.lLf;
  A.neck.rotation.set(J.hX, J.hY, 0);
  A.torso.scale.y = 1 + 0.006 * Math.sin(t * 2.2 + sd);
  // face: blink = closed version 5 frames + 1 half frame each side, every 4-10 s; talk = mouth variant at ~5.5 Hz inside A.talk
  let tb = -9; for (const x of A.blinks) { if (x > t) break; tb = x; }
  const f = (t - tb) * 60, blink = f < 1 ? 0.5 : f < 6 ? 1 : f < 7 ? 0.5 : 0;
  const talking = A.talk.some(([a, z]) => t >= a && t < z), n = Math.floor(t * 11 + 0.7 * Math.sin(t * 2.3 + sd));
  A.setFace(st.face, blink, talking && n % 2 === 0);
}
function kid(seed, o = {}) {   // random townsperson (FORMAT_SPEC §9.3): skin x6 (cream twice), hair x8 x colour x6, top x9 x colour, pants x4, crowd faces
  const r = k => hash(seed * 13.7 + k * 3.1), pick = (a, k) => a[Math.floor(r(k) * a.length) % a.length];
  const hair = pick(['messy', 'spiky', 'curly', 'girl', 'bun', 'side', 'buzz', 'messy', 'side', 'girl', 'bald'], 4), girl = hair === 'girl' || hair === 'bun';
  const top = pick(girl ? ['dress', 'hoodie', 'jacket', 'tee', 'plaid', 'overalls'] : ['hoodie', 'jacket', 'plaid', 'track', 'tee', 'overalls', 'hoodie', 'jacket', 'suit', 'tee'], 2);
  const face = pick(['surpris_cercles_o', 'sourire_arc', 'neutre_ovales', 'inquiet_vague', 'sourire_arc'], 10);
  const overlays = [...(face === 'inquiet_vague' ? ['sueur'] : []), ...(r(11) < 0.18 ? ['rousseur'] : []), ...(r(12) < 0.1 ? ['rougeurs'] : [])];
  return makeR6({
    skin: pick([...R6.skins, R6.skins[5]], 1), hair, hairCol: pick(hair === 'bald' ? R6.hairCols.slice(4) : [0, 1, 2, 3, 0, 1, 4].map(i => R6.hairCols[i]), 5),
    top, topCol: pick(top === 'suit' ? ['#2b2f3a', '#6b1f2a', '#3a3f4a'] : R6.topCols, 3), top2: pick(['#f1f3f5', '#26262b', '#f1f3f5'], 6),
    pants: top === 'track' ? 'track' : pick(['jeans', 'jeans', 'plain', 'shorts'], 7), pantsCol: top === 'track' ? '#26262b' : pick(R6.pantsCols, 8),
    shoes: pick(['white', 'white', 'white', 'red', 'black'], 9), face, overlays, eyeY: (r(13) - 0.5) * 0.06, seed, ...o,
  });
}

// ---- background crowd (FORMAT_SPEC §9.3): one InstancedMesh of a merged low-poly R6 (no bevel, no face), 4 colours per instance, cheering arms in the shader ----
function makeCrowd(spots, o = {}) {   // spots: [[x, y, z, ry, scale?], ...]
  const parts = [], add = (w, h, d, x, y, z, part, arm = 0) => {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z), n = g.attributes.position.count;
    g.setAttribute('part', new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1)); g.setAttribute('arm', new THREE.Float32BufferAttribute(new Float32Array(n).fill(arm), 1)); parts.push(g);
  };
  add(2, 2, 1, 0, 3, 0, 1); add(1.25, 1.15, 1.2, 0, 4.575, 0, 0); add(1.32, 0.3, 1.3, 0, 5.04, 0, 3);
  // arms 0.9 deep and offset in z: the raised arms of neighbours are never coplanar (z-fighting)
  for (const s of [-1, 1]) { add(1, 1.6, 0.9, 1.5 * s, 3.2, 0.04 * s, 1, s); add(1, 0.4, 0.9, 1.5 * s, 2.2, 0.04 * s, 0, s); add(1, 1.46, 1, 0.5 * s, 1.27, 0, 2); add(1, 0.54, 1, 0.5 * s, 0.27, 0, 4); }
  const geo = mergeGeometries(parts), n = spots.length, sd = o.seed || 0, u = { time: { value: 0 }, cheer: { value: o.cheer ?? 0 } };
  const HEAD = 'attribute float part, arm, phase; attribute vec3 cSkin, cTop, cPants, cHair; uniform float time, cheer; varying vec3 vC;\n'
    + 'vec2 rotA(vec2 p) { float a = arm * cheer * (1.9 + 0.8 * sin(time * 9. + phase)); return vec2(cos(a) * p.x - sin(a) * p.y, sin(a) * p.x + cos(a) * p.y); }\n';
  const arms = `#include <begin_vertex>
    vC = part < .5 ? cSkin : part < 1.5 ? cTop : part < 2.5 ? cPants : part < 3.5 ? cHair : vec3(.8, .87, .96);
    if (arm != 0.) transformed.xy = rotA(transformed.xy - vec2(1.5 * arm, 3.5)) + vec2(1.5 * arm, 3.5);`;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.75, envMapIntensity: 0.4 }), dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = HEAD + s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal.xy = rotA(objectNormal.xy);').replace('#include <begin_vertex>', arms);
    s.fragmentShader = 'varying vec3 vC;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= vC;');
  };
  dm.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = HEAD + s.vertexShader.replace('#include <begin_vertex>', arms); };   // shadows see the raised arms
  dm.customProgramCacheKey = () => 'r6crowdDepth';
  m.customProgramCacheKey = () => 'r6crowd';
  const im = new THREE.InstancedMesh(geo, m, n); im.customDepthMaterial = dm; const M = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
  const att = (name, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k); geo.setAttribute(name, a); return a.array; };
  const cS = att('cSkin', 3), cT = att('cTop', 3), cP = att('cPants', 3), cH = att('cHair', 3), ph = att('phase', 1);
  for (let i = 0; i < n; i++) {
    const [x, y, z, ry = 0, sc = 1] = spots[i], r = k => hash(i * 17.3 + sd * 5.1 + k * 3.7), pick = (a, k) => a[Math.floor(r(k) * a.length) % a.length];
    im.setMatrixAt(i, M.compose(V3(x, y, z), q.setFromAxisAngle(V3(0, 1, 0), ry), V3(sc, sc, sc)));
    c.set(pick(R6.skins, 1)).toArray(cS, i * 3); c.set(pick(R6.topCols, 2)).toArray(cT, i * 3); c.set(pick(R6.pantsCols, 3)).toArray(cP, i * 3); c.set(pick(R6.hairCols, 4)).toArray(cH, i * 3);
    ph[i] = r(5) * 6.283;
  }
  im.castShadow = im.receiveShadow = true; scene.add(im);
  return { mesh: im, update: t => { u.time.value = t; } };
}

/* ===== UPGRADE: soft-shaded textures, new tops / sleeves / legs, new accessories ===== */
const SOFTR = (g, rects) => {
  g.save(); g.globalCompositeOperation = 'source-atop';
  for (const p of rects) inP(g, p, (w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.11)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(20,10,30,0.17)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const gx = g.createLinearGradient(0, 0, w, 0); gx.addColorStop(0, 'rgba(20,10,30,0.13)'); gx.addColorStop(0.2, 'rgba(0,0,0,0)'); gx.addColorStop(0.8, 'rgba(0,0,0,0)'); gx.addColorStop(1, 'rgba(20,10,30,0.13)'); g.fillStyle = gx; g.fillRect(0, 0, w, h);
    g.globalAlpha = 0.045; g.fillStyle = '#000'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1); g.globalAlpha = 1;
  });
  g.restore();
};
const star5 = (g, x, y, R, fill, stroke, lw) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? R * 0.42 : R; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 3; g.lineJoin = 'round'; g.stroke(); } };
const scallop = (g, x0, x1, y, r, fill, up) => { g.fillStyle = fill; for (let x = x0; x < x1; x += r * 2) { g.beginPath(); g.arc(x + r, y, r, 0, Math.PI, !!up); g.fill(); } };
const cobweb = (g, cx, cy, R, colr) => {
  g.save(); g.strokeStyle = colr; g.lineWidth = 3; g.lineCap = 'round'; const n = 9;
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke(); }
  for (let k = 1; k <= 5; k++) { const r = R * k / 5; g.beginPath(); for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; if (!i) g.moveTo(x, y); else { const am = (i - 0.5) / n * Math.PI * 2; g.quadraticCurveTo(cx + Math.cos(am) * r * 0.8, cy + Math.sin(am) * r * 0.8, x, y); } } g.stroke(); }
  g.restore();
};
Object.assign(SLEEVE, { corset: 'offshoulder', cropstar: 'offshoulder', bowcrop: 'offshoulder', webtee: 'short', starhoodie: 'long', tank: 'bare' });
const _pt = paintTop;
paintTop = function (g, A, kind, c, c2) {
  const rects = [A.F, A.B, A.L, A.R];
  const bodiceSides = (top, bot) => { for (const p of [A.L, A.R, A.B]) inP(g, p, (w) => { g.fillStyle = c; g.fillRect(0, top, w, bot - top); g.strokeStyle = shade(c, 0.84); g.lineWidth = 3; for (let x = 40; x < w; x += 80) { g.beginPath(); g.moveTo(x, top + 14); g.lineTo(x, bot - 10); g.stroke(); } }); };
  if (kind === 'webtee') {
    _pt(g, A, 'tee', c, c2);
    inP(g, A.F, () => { cobweb(g, 256, 270, 122, '#d7dbe4'); g.fillStyle = '#d7dbe4'; star5(g, 392, 150, 14, '#d7dbe4'); star5(g, 128, 370, 10, '#d7dbe4'); });
  } else if (kind === 'starhoodie') {
    _pt(g, A, 'hoodie', c, c2);
    inP(g, A.F, () => { star5(g, 394, 232, 34, '#aeb4c0', '#8d94a1', 4); stitch(g, [[394, 192], [430, 232], [394, 272], [358, 232]], '#8d94a1', true, 2); });
  } else if (kind === 'corset') {
    g.clearRect(0, 0, A.W, A.H);
    inP(g, A.F, () => {
      const sh = shade(c, 0.86); g.fillStyle = c; g.fillRect(118, 0, 26, 130); g.fillRect(368, 0, 26, 130);
      g.beginPath(); g.moveTo(84, 118); g.quadraticCurveTo(170, 86, 256, 124); g.quadraticCurveTo(342, 86, 428, 118); g.lineTo(438, 340); g.lineTo(74, 340); g.closePath(); g.fillStyle = c; g.fill();
      g.strokeStyle = sh; g.lineWidth = 3; for (const x of [118, 168, 344, 394]) { g.beginPath(); g.moveTo(x, 140); g.lineTo(x + (x < 256 ? -5 : 5), 332); g.stroke(); }
      g.fillStyle = sh; g.fillRect(224, 134, 5, 200); g.fillRect(283, 134, 5, 200);
      g.strokeStyle = '#aab0bd'; g.lineWidth = 3.5; g.lineCap = 'round'; for (let y = 150; y < 318; y += 26) { g.beginPath(); g.moveTo(232, y); g.lineTo(280, y + 24); g.moveTo(280, y); g.lineTo(232, y + 24); g.stroke(); }
      scallop(g, 74, 438, 338, 11, '#eceff6', 0); g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.beginPath(); g.moveTo(84, 120); g.quadraticCurveTo(170, 88, 256, 126); g.quadraticCurveTo(342, 88, 428, 120); g.stroke();
    });
    bodiceSides(112, 338);
  } else if (kind === 'cropstar') {
    g.clearRect(0, 0, A.W, A.H);
    inP(g, A.F, () => {
      g.fillStyle = c; g.fillRect(122, 0, 34, 150); g.fillRect(356, 0, 34, 150);
      g.beginPath(); g.moveTo(96, 146); g.lineTo(416, 146); g.lineTo(424, 312); g.lineTo(88, 312); g.closePath(); g.fill();
      g.fillStyle = shade(c, 1.35); g.fillRect(96, 146, 320, 8);
      star5(g, 256, 232, 54, null, '#eceef4', 6); star5(g, 256, 232, 24, '#eceef4');
      scallop(g, 88, 424, 310, 9, shade(c, 1.25), 0);
    });
    bodiceSides(146, 312);
  } else if (kind === 'bowcrop') {
    g.clearRect(0, 0, A.W, A.H);
    inP(g, A.F, () => {
      const lt = shade(c, 1.12); g.fillStyle = c; g.fillRect(122, 0, 30, 140); g.fillRect(360, 0, 30, 140);
      g.beginPath(); g.moveTo(88, 132); g.quadraticCurveTo(172, 100, 256, 134); g.quadraticCurveTo(340, 100, 424, 132); g.lineTo(432, 322); g.lineTo(80, 322); g.closePath(); g.fillStyle = c; g.fill();
      scallop(g, 88, 424, 128, 9, '#fff3f7', 1); scallop(g, 80, 432, 320, 10, '#fff3f7', 0);
      g.fillStyle = shade(c, 1.28); for (const s of [-1, 1]) { g.save(); g.translate(256 + s * 40, 214); g.rotate(s * 0.35); g.beginPath(); g.ellipse(0, 0, 44, 27, 0, 0, 7); g.fill(); g.strokeStyle = shade(c, 0.85); g.lineWidth = 3; g.stroke(); g.restore(); }
      g.fillStyle = shade(c, 0.9); g.beginPath(); g.arc(256, 214, 15, 0, 7); g.fill(); g.fillStyle = shade(c, 1.2); g.beginPath(); g.moveTo(246, 224); g.lineTo(224, 276); g.lineTo(252, 262); g.closePath(); g.fill(); g.beginPath(); g.moveTo(266, 224); g.lineTo(288, 276); g.lineTo(260, 262); g.closePath(); g.fill();
    });
    bodiceSides(130, 322);
  } else _pt(g, A, kind, c, c2);
  SOFTR(g, rects);
};
const _ps = paintSleeve;
paintSleeve = function (g, A, style, c, plaid) {
  const rects = [A.L, A.F, A.R, A.B];
  if (style === 'offshoulder') {
    g.clearRect(0, 0, A.W, A.H);
    for (const p of rects) inP(g, p, (w, h) => {
      const top = h * 0.17, cuff = h * 0.84;
      g.fillStyle = c; g.fillRect(0, top, w, cuff - top); g.fillStyle = shade(c, 0.88); g.fillRect(0, top, w, 12);
      folds(g, w, top + 30, cuff - 24, 3, p[0] + 5);
      g.fillStyle = shade(c, 1.1); g.fillRect(0, cuff - 6, w, 14); scallop(g, 0, w, cuff + 6, w / 6, shade(c, 1.12), 0);
    });
  } else if (style === 'bare') { g.clearRect(0, 0, A.W, A.H); }
  else _ps(g, A, style, c, plaid);
  SOFTR(g, rects);
};
SHOES.warm_white = ['#eef2f8', '#a6b0bc']; SHOES.warm_pink = ['#f6e4ec', '#d3a5bb'];
const _pl = paintLegs;
paintLegs = function (g, A, kind, c, shoe) {
  const base = { cargo: 'jeans', starjeans: 'jeans', denimshorts: 'shorts' }[kind] || kind, warm = /^warm_/.test(String(shoe));
  _pl(g, A, base, c, warm ? 'white' : shoe);
  const dark = col(c).getHSL({}).l < 0.25;
  for (const p of [A.L, A.F, A.R, A.B]) inP(g, p, (w, h) => {
    if (kind === 'cargo') {
      g.fillStyle = '#0b0b0e'; g.fillRect(0, 0, w, 24); g.fillStyle = '#b9bec9'; for (let x = 20; x < w; x += 44) { g.beginPath(); g.arc(x, 12, 4, 0, 7); g.fill(); }
      if (p === A.L || p === A.R) { g.fillStyle = shade(c, 1.22); g.fillRect(36, 120, w - 72, 86); g.strokeStyle = shade(c, 1.9); g.lineWidth = 3; g.setLineDash([9, 7]); g.strokeRect(40, 124, w - 80, 78); g.setLineDash([]); g.fillStyle = '#9aa0ac'; g.fillRect(w / 2 - 8, 196, 16, 10); }
      g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 2.5; g.lineCap = 'round'; for (let i = 0; i < 7; i++) { const x = 20 + hash(p[0] + i * 7) * (w - 40), y = 240 + hash(p[1] + i * 3 + 1) * 110; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 18 * hash(i + 9), y + 10 * hash(i + 4)); g.stroke(); }
      if (p === A.F) { g.save(); g.setLineDash([7, 5]); g.strokeStyle = '#d5d9e0'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(10, 28); g.quadraticCurveTo(30, 170, 108, 96); g.stroke(); g.restore(); }
    }
    if (kind === 'starjeans') {
      g.fillStyle = 'rgba(255,255,255,0.20)'; g.fillRect(0, 190, w, 120);
      star5(g, 70, 150, 26, '#e7eef9', '#a9bfdc', 3); star5(g, 168, 292, 20, '#e7eef9', '#a9bfdc', 3); star5(g, 90, 330, 14, '#e7eef9', '#a9bfdc', 2);
    }
    if (kind === 'denimshorts') { star5(g, 80, 110, 18, '#e8f0fb', '#a3b9d6', 3); g.fillStyle = shade(c, 1.2); g.fillRect(0, 172, w, 10); scallop(g, 0, w, 186, 6, shade(c, 1.1), 0); }
    if (warm) {
      const [wc] = SHOES[shoe]; g.fillStyle = wc; g.fillRect(0, 232, w, 160); g.fillStyle = shade(wc, 0.9); for (let y = 250; y < 390; y += 14) g.fillRect(0, y, w, 3);
      scallop(g, 0, w, 234, w / 8, wc, 1); g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(0, 372, w, 20);
    }
  });
  SOFTR(g, [A.L, A.F, A.R, A.B]);
};
const _aa = addAcc;
addAcc = function (A, name) {
  const [k, c] = name.split(':'), h = A.head, T = A.torso, M2 = (geo, mat, x, y, z, p = h) => mesh(geo, mat, x, y, z, p);
  const silver = plastic('#d9dde6', { metalness: 1, roughness: 0.28 });
  switch (k) {
    case 'headphones': {
      const hm = plastic(c || '#f2f2f4', { roughness: 0.35 }), pad = plastic('#26262c', { roughness: 0.85 });
      const b = M2(new THREE.TorusGeometry(0.72, 0.075, 12, 36, Math.PI), hm, 0, 0.56, 0); b.scale.y = 0.9;
      for (const s of [-1, 1]) { const cup = M2(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 28), hm, s * 0.74, 0.56, 0); cup.rotation.z = Math.PI / 2;
        const pd = M2(new THREE.CylinderGeometry(0.25, 0.25, 0.1, 24), pad, s * 0.65, 0.56, 0); pd.rotation.z = Math.PI / 2; const ring = M2(new THREE.TorusGeometry(0.22, 0.03, 8, 24), silver, s * 0.85, 0.56, 0); ring.rotation.y = Math.PI / 2; }
      return; }
    case 'flowerclip': {
      const pet = plastic(c || '#ffffff', { roughness: 0.5 });
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, p = M2(new THREE.SphereGeometry(0.13, 14, 10), pet, -0.46 + Math.cos(a) * 0.17, 0.98 + Math.sin(a) * 0.17, 0.52); p.scale.set(1.15, 1, 0.45); p.rotation.z = a; }
      M2(new THREE.SphereGeometry(0.08, 12, 10), plastic('#f4d35a', { roughness: 0.6 }), -0.46, 0.98, 0.57); return; }
    case 'hairclips': {
      for (const [x, y] of [[0.43, 0.96], [0.5, 0.80]]) for (const r of [0.6, -0.6]) { const cl = M2(new THREE.BoxGeometry(0.3, 0.055, 0.05), silver, x, y, 0.6); cl.rotation.z = r; }
      return; }
    case 'cross': {
      for (let i = 0; i <= 12; i++) { const t = i / 12, x = (t < 0.5 ? -1 : 1) * 0.42 * (1 - Math.abs(t - 0.5) * 2) * 1, side = t < 0.5 ? -1 : 1, u = 1 - Math.abs(t - 0.5) * 2; M2(new THREE.SphereGeometry(0.035, 8, 6), silver, side * 0.42 * u, 0.98 - 0.5 * u, 0.53, T); }
      M2(new THREE.BoxGeometry(0.06, 0.26, 0.04), silver, 0, 0.36, 0.54, T); M2(new THREE.BoxGeometry(0.17, 0.05, 0.04), silver, 0, 0.42, 0.54, T); return; }
    case 'bowhair': {
      const bm = plastic(c || '#f58db4', { roughness: 0.45 });
      for (const s of [-1, 1]) { const lp = M2(new THREE.SphereGeometry(0.2, 14, 10), bm, s * 0.2, 1.2, 0.1); lp.scale.set(1.2, 0.8, 0.55); lp.rotation.z = s * 0.3; }
      M2(new THREE.SphereGeometry(0.09, 10, 8), plastic('#d96a94'), 0, 1.2, 0.12); return; }
    case 'legwarmers': { if (!A.lL) return;   // knitted scrunch over the lower legs (ref sheet: white / pink bow leg warmers)
      const wm = plastic(c || '#f4f1f4', { roughness: 0.95 });
      for (const L of [A.lL, A.rL]) for (let i = 0; i < 4; i++) rbox(i % 2 ? 1.05 : 1.1, 0.2, i % 2 ? 1.05 : 1.1, wm, 0, -0.78 - i * 0.18, 0, L, 0.09);
      return; }
  }
  return _aa(A, name);
};


/* ===== PORTED FROM THE EDITOR: wardrobe presets, ready-made characters, hair names =====
   makeR6({ outfit: 'goth_web', hair: 'long', face: 'deadpan' }) | castR6('goth_girl', { face: 'wink' }) | R6.outfits / R6.cast list the names.
   The editor (index.html) embeds THIS file, so the same hair / tops / accessories / faces exist in both (run town/sync-r6.mjs after editing). */
const _O = (top, topCol, pantsCol, x) => ({ top, topCol, top2: '#f1f3f5', pants: 'jeans', pantsCol, shoes: 'white', acc: [], ...x });
R6.outfits = {
  tee: _O('tee', '#e2383f', '#36589a'), hoodie: _O('hoodie', '#f5823c', '#283c6a'), jacket: _O('jacket', '#3aa65a', '#36589a'), plaid: _O('plaid', '#e2383f', '#283c6a'),
  track: _O('track', '#1fc3cf', '#2a2a30', { pants: 'track' }), suit: _O('suit', '#2b2f3a', '#2a2a30', { pants: 'plain', shoes: 'black' }),
  uniform: _O('uniform', '#7cc9f2', '#283c6a', { pants: 'plain', shoes: 'black' }), dress: _O('dress', '#f175ae', '#f175ae'), overalls: _O('overalls', '#f1f3f5', '#36589a'),
  lab: _O('lab', '#f1f3f5', '#767c86', { pants: 'plain' }), cardigan: _O('cardigan', '#d9a9bb', '#514b68'), sweater: _O('sweater', '#b9c7b4', '#4d5265'),
  blouse_skirt: _O('blouse', '#f4d9d5', '#9b6384', { pants: 'skirt' }), coat: _O('coat', '#7d8da8', '#353e55', { pants: 'plain', shoes: 'black' }),
  varsity: _O('varsity', '#36527d', '#30394f'), summer_dress: _O('dress', '#e78fb3', '#e78fb3', { pants: 'skirt' }),
  pastel_hoodie: _O('hoodie', '#c9b4e8', '#6b7898', { pants: 'plain' }), denim_overalls: _O('overalls', '#e5e9f0', '#42658d'),
  street_zip: _O('jacket', '#17171b', '#26262c', { top2: '#cdbdea', pants: 'cargo' }),
  goth_web: _O('webtee', '#141418', '#1d1d22', { pants: 'cargo', acc: ['cross', 'headphones:#1b1b20'] }),
  star_hoodie: _O('starhoodie', '#d8dbe2', '#93b3da', { pants: 'starjeans' }),
  corset_denim: _O('corset', '#f6f6f9', '#9fc2e8', { pants: 'denimshorts', shoes: 'warm_white', acc: ['flowerclip', 'cross', 'legwarmers:#f4f1f4'] }),
  black_star: _O('cropstar', '#17171b', '#202025', { pants: 'cargo', acc: ['headphones:#f2f2f5', 'hairclips', 'cross'] }),
  pink_bow: _O('bowcrop', '#f7a9c6', '#bad6ee', { pants: 'skirt', shoes: 'warm_pink', acc: ['bowhair:#f58db4', 'legwarmers:#f9d6e2'] }),
};
// the editor's strand-hair preset names resolve to the nearest R6 hair
Object.assign(HAIR_ALIAS, { spiky_tall: 'spiky', zenitsu: 'messy', side_part: 'side', afro: 'curly' });
R6.cast = {   // ready-made characters: outfit + hair + skin + resting face + gender (body shape); any field can be overridden
  street_kid: { gender: 'male', outfit: 'street_zip', hair: 'messy_fringe_boy', hairCol: R6.hairCols[1], skin: R6.skins[0], face: 'cutesmile' },
  goth_boy: { gender: 'male', outfit: 'goth_web', hair: 'emo_fringe', hairCol: R6.hairCols[1], skin: R6.skins[5], face: 'deadpan' },
  star_boy: { gender: 'male', outfit: 'star_hoodie', hair: 'fluffy_boy', hairCol: '#8a4e3a', skin: R6.skins[0], face: 'cutesmile' },
  denim_girl: { gender: 'female', outfit: 'corset_denim', hair: 'wavy_flower', hairCol: '#7a4636', skin: R6.skins[0], face: 'cutesmile' },
  goth_girl: { gender: 'female', outfit: 'black_star', hair: 'wavy_flower', hairCol: R6.hairCols[1], skin: R6.skins[5], face: 'deadpan' },
  pinky: { gender: 'female', outfit: 'pink_bow', hair: 'high_bun_wisps', hairCol: R6.hairCols[3], skin: R6.skins[5], face: 'laugh' },
  cosmo: { gender: 'female', outfit: 'star_hoodie', hair: 'twin_buns', hairCol: R6.hairCols[4], skin: R6.skins[5], face: 'starry' },
  emo: { gender: 'male', outfit: 'black_star', hair: 'emo_fringe', hairCol: R6.hairCols[1], skin: R6.skins[2], face: 'annoyed' },
  street_kid2: { gender: 'male', outfit: 'street_zip', hair: 'messy', hairCol: R6.hairCols[1], skin: R6.skins[1], face: 'smug' },
  jock: { gender: 'male', outfit: 'varsity', hair: 'buzz', hairCol: R6.hairCols[1], skin: R6.skins[3], face: 'determine' },
  cozy: { gender: 'female', outfit: 'sweater', hair: 'bob_bangs', hairCol: R6.hairCols[2], skin: R6.skins[0], face: 'shy' },
  nerd: { gender: 'male', outfit: 'lab', hair: 'messy', hairCol: R6.hairCols[2], skin: R6.skins[5], face: 'nervous', overlays: ['lunettes_rondes'] },
  sundress: { gender: 'female', outfit: 'summer_dress', hair: 'braids', hairCol: R6.hairCols[0], skin: R6.skins[2], face: 'joy' },
};
function castR6(name, over = {}) { return makeR6({ ...(R6.cast[name] || {}), ...over }); }


/* ===== PORTED FROM THE EDITOR: strand hair (tapered clumps combed along curves, vertex-coloured) =====
   Spec coordinates are in head-widths, origin = middle of the head. R6.hairSpecs[name] = { base: 'long' (a block hair under the strands), parts: [...] }.
   Part types: strand {pts, mirror, w, th} | crown {n,r,y,len,out,w,curl} | fringe {n,span,len,sweep,w} | sideLocks {len,w,front} | backSheet {len,n} | sphere {r,pos} */
const strandMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.02, envMapIntensity: 0.3 });
const mixc = (a, b, k) => '#' + col(a).lerp(col(b), k).getHexString();
function strandPiece(pts, w0, th, hint, cRoot, cTip, seg = 10) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => V3(p[0], p[1], p[2]))), P = curve.getPoints(seg), N = P.length, ring = 6;
  const pos = [], colr = [], idx = [], hv = V3(hint[0], hint[1], hint[2]), c0 = col(cRoot), c1 = col(cTip), c = col('#000');
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1), tan = curve.getTangent(t), sd = V3().crossVectors(tan, hv); if (sd.lengthSq() < 1e-4) sd.set(1, 0, 0); sd.normalize();
    const u = V3().crossVectors(sd, tan).normalize(), k = Math.pow(1 - t, 0.75) * (t < 0.1 ? 0.55 + t * 4.5 : 1) + (i == N - 1 ? 0 : 0.02), w = w0 * k, h = th * Math.max(k, 0.05);
    c.copy(c0).lerp(c1, Math.pow(t, 1.15));
    for (let j = 0; j < ring; j++) { const a = j / ring * Math.PI * 2; pos.push(P[i].x + sd.x * Math.cos(a) * w + u.x * Math.sin(a) * h, P[i].y + sd.y * Math.cos(a) * w + u.y * Math.sin(a) * h, P[i].z + sd.z * Math.cos(a) * w + u.z * Math.sin(a) * h); colr.push(c.r, c.g, c.b); }
  }
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < ring; j++) { const a = i * ring + j, b = i * ring + (j + 1) % ring, d = (i + 1) * ring + j, e = (i + 1) * ring + (j + 1) % ring; idx.push(a, d, b, b, d, e); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const sdRnd = seed => { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const STRANDGEO = {};
function strandHairGeo(style, color, seed = 0) {
  const key = style + '|' + color + '|' + seed; if (key in STRANDGEO) return STRANDGEO[key];
  const spec = R6.hairSpecs[style]; if (!spec) return null;
  const out = [], R = sdRnd(seed * 31 + 13), tip = spec.tip || mixc(color, '#ffffff', 0.07);
  const add = (pts, w0, th, hint, cr, ct, seg) => out.push(strandPiece(pts, w0, th, hint, cr, ct, seg));
  for (const p of (spec.parts || []).slice(0, 80)) {
    const c0 = p.color || color, ct = p.tip || (p.color ? mixc(p.color, '#ffffff', 0.18) : tip), cr = shade(c0, 0.7);
    if (p.type === 'crown') {
      for (let i = 0; i < Math.min(p.n || 8, 40); i++) {
        const a = i / p.n * Math.PI * 2 + (R() - 0.5) * (p.jit || 0.3), r = p.r || 0.36, by = p.y || 0.4, bx = Math.cos(a) * r, bz = Math.sin(a) * r * 0.95 - 0.03; if (bz > 0.28 && by < 0.5) continue;
        const L = p.len * (1 + (R() - 0.5) * (p.lv || 0.35)), o = (p.out || 0.25) * (1 + (R() - 0.5) * 0.4), curl = (p.curl || 0) * (R() < 0.5 ? -1 : 1);
        add([[bx * 0.8, by - 0.08, bz * 0.8], [bx, by, bz], [bx + Math.cos(a) * o * 0.45 + curl * 0.3, by + L * 0.55, bz + Math.sin(a) * o * 0.45], [bx + Math.cos(a) * o + curl, by + L, bz + Math.sin(a) * o]], p.w || 0.2, (p.w || 0.2) * 0.65, [Math.cos(a), 0, Math.sin(a)], cr, ct);
      }
    } else if (p.type === 'fringe') {
      const n = Math.min(p.n || 5, 24);
      for (let i = 0; i < n; i++) { const t = n == 1 ? 0.5 : i / (n - 1), x = (t - 0.5) * 2 * (p.span || 0.4), sw = (p.sweep || 0) + (R() - 0.5) * (p.jit || 0.05), L = p.len || 0.4; add([[x * 0.9, 0.4, 0.3], [x, 0.34, 0.43], [x + sw * 0.5, 0.34 - L * 0.45, 0.5], [x + sw, 0.34 - L, 0.5]], p.w || 0.2, 0.06, [0, 0, 1], cr, ct, 8); }
    } else if (p.type === 'sideLocks') {
      for (const sg of [-1, 1]) add([[sg * 0.46, 0.3, 0.15], [sg * 0.53, 0.05, 0.3], [sg * 0.55, -0.15, p.front || 0.38], [sg * 0.5, -0.1 - (p.len ?? 0.4), p.front || 0.4]], p.w || 0.16, 0.07, [sg, 0, 0], cr, ct, 9);
    } else if (p.type === 'backSheet') {
      const n = Math.min(p.n || 7, 20), len = p.len ?? 0.6;
      for (let i = 0; i < n; i++) { const x = (i / (n - 1) - 0.5) * 0.9; add([[x, 0.3, -0.3], [x * 1.05, -0.05, -0.52], [x * 1.04, -0.35, -0.56], [x, -0.35 - len, -0.5]], 0.17, 0.07, [0, 0, -1], cr, ct, 10); }
    } else if (p.type === 'strand' && Array.isArray(p.pts) && p.pts.length >= 2) {
      const h = p.hint || [0, 0, 1]; add(p.pts, p.w || 0.2, p.th || 0.08, h, cr, ct, p.seg || 10);
      if (p.mirror) add(p.pts.map(q => [-q[0], q[1], q[2]]), p.w || 0.2, p.th || 0.08, [-h[0], h[1], h[2]], cr, ct, p.seg || 10);
    } else if (p.type === 'sphere') {
      const g = new THREE.SphereGeometry(p.r || 0.25, 16, 12), pp = g.attributes.position, cs = [], a = col(cr), b = col(ct), t = col('#000');
      for (let i = 0; i < pp.count; i++) { t.copy(a).lerp(b, clamp((pp.getY(i) / (p.r || 0.25) + 1) / 2)); cs.push(t.r, t.g, t.b); }
      g.setAttribute('color', new THREE.Float32BufferAttribute(cs, 3)); const q = p.pos || [0, 0.6, -0.1]; g.translate(q[0], q[1], q[2]); if (p.scale) g.scale(...p.scale); out.push(g);
    }
  }
  if (!out.length) return (STRANDGEO[key] = null);
  const g = mergeGeometries(out); g.applyMatrix4(new THREE.Matrix4().makeScale(HEAD.w, HEAD.w, HEAD.w).premultiply(new THREE.Matrix4().makeTranslation(0, HEAD.h / 2, 0)));
  return (STRANDGEO[key] = g);
}
R6.hairSpecs = {
  messy_fringe_boy: { base: 'messy', parts: [{ type: 'crown', n: 14, r: 0.4, y: 0.46, len: 0.2, out: 0.24, w: 0.14, curl: 0.14, lv: 0.5 }, { type: 'fringe', n: 11, span: 0.44, len: 0.34, sweep: 0.14, w: 0.14, jit: 0.12 }, { type: 'sideLocks', len: 0.14, w: 0.12 }] },
  emo_fringe: { base: 'side', parts: [{ type: 'fringe', n: 12, span: 0.46, len: 0.5, sweep: -0.18, w: 0.14, jit: 0.08 }, { type: 'sideLocks', len: 0.34, w: 0.13 }, { type: 'backSheet', len: 0.08, n: 8 }, { type: 'crown', n: 8, r: 0.36, y: 0.46, len: 0.14, out: 0.2, w: 0.12, curl: 0.1 }] },
  fluffy_boy: { base: 'curly', parts: [{ type: 'crown', n: 16, r: 0.4, y: 0.42, len: 0.16, out: 0.28, w: 0.15, curl: 0.22, lv: 0.6 }, { type: 'fringe', n: 9, span: 0.42, len: 0.28, sweep: -0.1, w: 0.15, jit: 0.14 }] },
  wavy_long_bangs: { base: 'long', parts: [
    { type: 'strand', pts: [[0.02, 0.44, 0.35], [0.1, 0.34, 0.5], [0.3, 0.04, 0.54], [0.42, -0.26, 0.46]], mirror: true, w: 0.15 },
    { type: 'strand', pts: [[0.04, 0.44, 0.34], [0.18, 0.36, 0.5], [0.36, 0.1, 0.54], [0.48, -0.16, 0.44]], mirror: true, w: 0.14 },
    { type: 'sideLocks', len: 0.75, w: 0.14, front: 0.4 },
    ...[-0.3, -0.15, 0, 0.15, 0.3].map(x => ({ type: 'strand', pts: [[x, 0.2, -0.32], [x + 0.07, -0.1, -0.52], [x - 0.07, -0.4, -0.56], [x + 0.06, -0.7, -0.5], [x, -0.98, -0.46]], w: 0.12 }))] },
  long_straight_part: { base: 'long', parts: [{ type: 'strand', pts: [[0.02, 0.46, 0.33], [0.14, 0.36, 0.5], [0.34, 0.02, 0.54], [0.46, -0.38, 0.44]], mirror: true, w: 0.16 }, { type: 'sideLocks', len: 0.85, w: 0.14, front: 0.42 }, { type: 'backSheet', len: 0.6, n: 12 }] },
  high_bun_wisps: { base: 'bun', parts: [{ type: 'fringe', n: 9, span: 0.42, len: 0.3, sweep: 0.2, w: 0.12, jit: 0.1 }, { type: 'strand', pts: [[0.46, 0.3, 0.2], [0.52, 0.1, 0.3], [0.5, -0.1, 0.36], [0.45, -0.32, 0.36]], mirror: true, w: 0.05, th: 0.04 }, ] },
  bob_bangs: { base: 'bob', parts: [{ type: 'fringe', n: 10, span: 0.44, len: 0.3, sweep: 0, w: 0.14, jit: 0.05 }, { type: 'sideLocks', len: 0.3, w: 0.15, front: 0.34 }] },
  twin_buns: { base: 'twin_tails', parts: [{ type: 'fringe', n: 9, span: 0.42, len: 0.3, sweep: 0.08, w: 0.13 }, { type: 'sphere', r: 0.2, pos: [-0.4, 0.74, -0.06] }, { type: 'sphere', r: 0.2, pos: [0.4, 0.74, -0.06] }] },
  // new: the reference sheet's long dark waves with curtain bangs, wavy locks falling over both shoulders and down the back
  wavy_flower: { base: 'long', parts: [
    { type: 'crown', n: 10, r: 0.3, y: 0.44, len: 0.1, out: 0.16, w: 0.2, curl: 0.05, lv: 0.4 },
    { type: 'strand', pts: [[0.02, 0.46, 0.34], [0.12, 0.38, 0.54], [0.3, 0.1, 0.58], [0.44, -0.2, 0.54]], mirror: true, w: 0.2, th: 0.1 },
    { type: 'strand', pts: [[0.05, 0.45, 0.34], [0.2, 0.38, 0.54], [0.4, 0.16, 0.58], [0.52, -0.08, 0.54]], mirror: true, w: 0.2, th: 0.1 },
    { type: 'strand', pts: [[0.0, 0.46, 0.34], [0.07, 0.38, 0.52], [0.14, 0.2, 0.56], [0.22, 0.02, 0.54]], mirror: true, w: 0.12 },
    { type: 'strand', pts: [[0.5, 0.22, 0.2], [0.62, -0.1, 0.4], [0.5, -0.46, 0.5], [0.66, -0.86, 0.5], [0.56, -1.22, 0.5]], mirror: true, w: 0.22, th: 0.1 },
    { type: 'strand', pts: [[0.46, 0.1, 0.1], [0.56, -0.3, 0.42], [0.44, -0.62, 0.52], [0.6, -1.0, 0.52], [0.5, -1.3, 0.5]], mirror: true, w: 0.2, th: 0.1 },
    { type: 'strand', pts: [[0.38, 0.0, 0.2], [0.46, -0.34, 0.5], [0.36, -0.7, 0.54], [0.5, -1.05, 0.54]], mirror: true, w: 0.17, th: 0.09 },
    ...[-0.36, -0.22, -0.08, 0.08, 0.22, 0.36].map((x, i) => ({ type: 'strand', pts: [[x, 0.2, -0.32], [x + 0.08, -0.1, -0.56], [x - 0.08, -0.45, -0.6], [x + 0.08, -0.8, -0.54], [x - 0.02, -1.12 - (i % 2) * 0.1, -0.5]], w: 0.14 }))] },
};
const femTorsoGeo = () => {   // hourglass: shoulders 0.95, waist 0.80, hips 0.98 of the straight torso
  if (geoCache.has('femTorso')) return geoCache.get('femTorso');
  const g = atlasGeo(2, 2, 1, 0.10).clone(), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { const y = P.getY(i); P.setX(i, P.getX(i) * (0.70 + 0.14 * Math.min(1, Math.abs(y) * 1.1) + 0.02 * Math.max(0, -y))); }
  P.needsUpdate = true; g.computeVertexNormals(); geoCache.set('femTorso', g); return g;
};
function skinShade(g, A, kind) {   // soft baked shading under the clothes (the reference sheets' skin is smooth with warm joints and gentle edge falloff)
  const sides = kind === 'torso' ? [A.L, A.F, A.R, A.B] : [A.L, A.F, A.R, A.B];
  for (const r of sides) {
    g.save(); g.translate(r[0], r[1]); g.beginPath(); g.rect(0, 0, r[2], r[3]); g.clip();
    const hz = g.createLinearGradient(0, 0, r[2], 0); hz.addColorStop(0, 'rgba(120,50,30,0.24)'); hz.addColorStop(0.2, 'rgba(120,50,30,0.03)'); hz.addColorStop(0.8, 'rgba(120,50,30,0.03)'); hz.addColorStop(1, 'rgba(120,50,30,0.24)'); g.fillStyle = hz; g.fillRect(0, 0, r[2], r[3]);
    const vt = g.createLinearGradient(0, 0, 0, r[3]); vt.addColorStop(0, 'rgba(120,50,30,0.10)'); vt.addColorStop(0.12, 'rgba(120,50,30,0)'); vt.addColorStop(0.9, 'rgba(120,50,30,0)'); vt.addColorStop(1, 'rgba(120,50,30,0.14)'); g.fillStyle = vt; g.fillRect(0, 0, r[2], r[3]);
    if (kind === 'limb') { for (const [cy, k] of [[0.5, 0.16], [0.97, 0.1]]) { const rg = g.createRadialGradient(r[2] / 2, r[3] * cy, 0, r[2] / 2, r[3] * cy, r[2] * 0.5); rg.addColorStop(0, `rgba(235,95,110,${k})`); rg.addColorStop(1, 'rgba(235,95,110,0)'); g.fillStyle = rg; g.fillRect(0, 0, r[2], r[3]); } }
    g.restore();
  }
}
