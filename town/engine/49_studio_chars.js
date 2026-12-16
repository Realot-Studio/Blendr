// Blendr Studio character features bridged into the Town R6 engine.
// Keeps the Town body/animation system, but adds the editor's richer face painter,
// expanded wardrobe presets, character recipes, and familiar hair-style aliases.
// The original R6 face remains the default; opt in with faceStyle: 'studio'.

const STUDIO_FACE_DEFAULT = {
  eyeStyle: 'anime', eyeOpen: 1, eyeSize: 1, eyeSpacing: 1, eyeY: 0, eyeTilt: 0,
  pupil: .55, iris: '#4a3426', lash: true, highlight: true,
  browY: 0, browTilt: 0, browThick: 1, browOn: true,
  mouthStyle: 'smile', curve: .5, open: 0, width: 1, teeth: true, tongue: false, mouthY: 0,
  blush: 0, tear: 0, sweat: false, gloom: false, fang: false, vein: false,
  eyeRoll: 0, eyeLookX: 0
};
const studioFaceParams = o => Object.assign({}, STUDIO_FACE_DEFAULT, o || {});
const STUDIO_FACE_PRESETS = {
  neutral: studioFaceParams({ curve: .08, open: 0, mouthStyle: 'line' }),
  smile: studioFaceParams({ curve: .55 }),
  happy: studioFaceParams({ curve: .7, open: .25, blush: .35, browY: .15, eyeSize: 1.05 }),
  laugh: studioFaceParams({ eyeStyle: 'squint', curve: .9, open: .8, teeth: true, tongue: true, blush: .5, browY: .3 }),
  grin: studioFaceParams({ curve: .8, open: .35, teeth: true, browY: .1, eyeTilt: -.08 }),
  joy: studioFaceParams({ eyeStyle: 'happyArc', curve: .85, open: .45, blush: .6, browY: .3 }),
  sparkle: studioFaceParams({ eyeStyle: 'sparkle', curve: .7, open: .3, blush: .5, browY: .3 }),
  love: studioFaceParams({ eyeStyle: 'heart', curve: .6, open: .2, blush: .8, browY: .25 }),
  sad: studioFaceParams({ curve: -.5, browTilt: .8, browY: .1, eyeTilt: .12, eyeOpen: .85, pupil: .7 }),
  cry: studioFaceParams({ curve: -.7, open: .55, browTilt: 1, eyeTilt: .15, tear: 1, blush: .3, eyeOpen: .8, pupil: .75 }),
  sob: studioFaceParams({ eyeStyle: 'closed', curve: -.8, open: .7, browTilt: 1, tear: 1, blush: .4 }),
  angry: studioFaceParams({ curve: -.5, open: .2, browTilt: -1, browY: -.2, eyeTilt: -.18, eyeOpen: .78, pupil: .35, vein: true }),
  furious: studioFaceParams({ curve: -.7, open: .75, teeth: true, browTilt: -1, browY: -.3, eyeTilt: -.22, eyeOpen: .7, pupil: .25, vein: true, fang: true }),
  worried: studioFaceParams({ curve: -.25, browTilt: .9, browY: .25, eyeTilt: .1, sweat: true, pupil: .6, mouthStyle: 'wave' }),
  scared: studioFaceParams({ curve: -.2, open: .5, browTilt: .8, browY: .5, eyeSize: 1.18, pupil: .3, sweat: true }),
  shock: studioFaceParams({ mouthStyle: 'o', open: .7, browY: .7, eyeSize: 1.25, pupil: .28, eyeOpen: 1.05 }),
  surprised: studioFaceParams({ mouthStyle: 'o', open: .4, browY: .5, eyeSize: 1.12, pupil: .4 }),
  smug: studioFaceParams({ mouthStyle: 'smirk', curve: .6, browTilt: -.4, browY: .1, eyeOpen: .6 }),
  evil: studioFaceParams({ curve: .9, open: .5, teeth: true, fang: true, browTilt: -.9, eyeOpen: .65, pupil: .3, eyeTilt: -.15 }),
  sleepy: studioFaceParams({ eyeOpen: .35, curve: .05, mouthStyle: 'line', browY: -.1 }),
  tired: studioFaceParams({ eyeOpen: .55, curve: -.2, browTilt: .4, mouthStyle: 'wave', gloom: true }),
  deadpan: studioFaceParams({ eyeOpen: .7, mouthStyle: 'line', curve: 0, pupil: .3, eyeStyle: 'dot' }),
  blank: studioFaceParams({ eyeStyle: 'dot', mouthStyle: 'line', curve: 0, browOn: false }),
  wink: studioFaceParams({ eyeStyle: 'wink', curve: .7, open: .2, blush: .3 }),
  embarrassed: studioFaceParams({ curve: .2, mouthStyle: 'wave', blush: 1, sweat: true, browTilt: .6, eyeTilt: .05 }),
  determined: studioFaceParams({ curve: .3, browTilt: -.8, browY: -.1, eyeOpen: .9, pupil: .45, eyeTilt: -.1 }),
  gloom: studioFaceParams({ curve: -.3, mouthStyle: 'wave', gloom: true, eyeOpen: .6, browTilt: .5 }),
  cat: studioFaceParams({ mouthStyle: 'cat', curve: .5, eyeStyle: 'anime', blush: .3 }),
  closed: studioFaceParams({ eyeStyle: 'closed', curve: .4 }),
  dizzy: studioFaceParams({ eyeStyle: 'spiral', mouthStyle: 'wave', curve: 0, open: .3 }),
  shy: studioFaceParams({ curve: .25, mouthStyle: 'smile', blush: .85, eyeOpen: .72, eyeLookX: -.25, browTilt: .55 }),
  pout: studioFaceParams({ curve: -.65, mouthStyle: 'smile', open: .04, browTilt: .55, eyeOpen: .8 }),
  kiss: studioFaceParams({ eyeStyle: 'closed', mouthStyle: 'o', open: .18, blush: .35 }),
  uwu: studioFaceParams({ eyeStyle: 'closed', mouthStyle: 'cat', curve: .6, blush: .55 }),
  proud: studioFaceParams({ curve: .48, browTilt: -.25, eyeOpen: .72, eyeLookX: .15 }),
  yawn: studioFaceParams({ eyeOpen: .3, mouthStyle: 'o', open: .8, browY: -.1 }),
  teary: studioFaceParams({ curve: -.3, tear: .55, eyeOpen: .8, browTilt: .65, blush: .25 }),
  starry: studioFaceParams({ eyeStyle: 'sparkle', curve: .55, open: .3, blush: .3 }),
  annoyed: studioFaceParams({ curve: -.25, browTilt: -.9, eyeOpen: .7, eyeTilt: -.1, mouthStyle: 'line' }),
  nervous: studioFaceParams({ curve: -.1, browTilt: .7, sweat: true, eyeOpen: .9, eyeLookX: .55, mouthStyle: 'wave' }),
  cutesmile: studioFaceParams({ curve: .55, blush: .45, eyeSize: 1.12, eyeOpen: .95 }),
  serious: studioFaceParams({ curve: 0, mouthStyle: 'line', browTilt: -.5, eyeOpen: .85, blush: 0 })
};
const STUDIO_FACE_ALIASES = {
  neutre_ovales: 'neutral', sourire_arc: 'smile', joie_D: 'joy', yeux_fermes_sourire: 'closed',
  rire_yeux_fermes: 'laugh', triste_paupiere: 'sad', triste_sourcils: 'sad', blase_en_coin: 'smug',
  determine: 'determined', colere_dents: 'angry', effort_dents: 'angry', surpris_cercles_o: 'surprised',
  choc: 'shock', inquiet_vague: 'worried', cris: 'furious', coeur: 'love', fille_cils: 'cutesmile',
  parle_o: 'shock', talk: 'smile', pain: 'sad', sneeze: 'surprised'
};

function studioShade(c, k) {
  try { return '#' + new THREE.Color(c || '#4a3426').multiplyScalar(k).getHexString(); }
  catch (e) { return c || '#4a3426'; }
}
function studioStar(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * .38 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fill();
}
function studioHeart(g, x, y, s) {
  g.beginPath(); g.moveTo(x, y + s * .9);
  g.bezierCurveTo(x - s * 1.4, y, x - s * .7, y - s * 1.1, x, y - s * .35);
  g.bezierCurveTo(x + s * .7, y - s * 1.1, x + s * 1.4, y, x, y + s * .9); g.fill();
}
function studioPaintEye(g, cx, cy, side, p) {
  const sz = p.eyeSize, open = clamp(p.eyeOpen, .02, 1.1), rx = 17 * sz, ry = 22 * sz * open;
  g.save(); g.translate(cx, cy); g.rotate(p.eyeTilt * side * -1); g.lineCap = 'round'; g.lineJoin = 'round';
  const st = p.eyeStyle, dark = '#2a1b18';
  if (st === 'closed' || (st === 'wink' && side < 0)) {
    g.strokeStyle = dark; g.lineWidth = 7; g.beginPath(); g.arc(0, 2, rx * .85, Math.PI * .15, Math.PI * .85); g.stroke();
    if (p.lash) { g.lineWidth = 5; g.beginPath(); g.moveTo(rx * .8 * side * -1, 8); g.lineTo(rx * 1.15 * side * -1, 14); g.stroke(); }
  } else if (st === 'happyArc') {
    g.strokeStyle = dark; g.lineWidth = 8; g.beginPath(); g.arc(0, 10, rx * .9, Math.PI * 1.12, Math.PI * 1.88); g.stroke();
  } else if (st === 'squint') {
    g.strokeStyle = dark; g.lineWidth = 9; g.beginPath(); g.moveTo(-rx * side * .9, -14); g.lineTo(rx * side * .7, 2); g.lineTo(-rx * side * .9, 18); g.stroke();
  } else if (st === 'sparkle' || st === 'heart') {
    g.fillStyle = st === 'heart' ? '#ff5a7a' : '#fff'; g.strokeStyle = dark; g.lineWidth = 5;
    g.beginPath(); g.ellipse(0, 0, rx * 1.05, ry * 1.1, 0, 0, 7); g.fill(); g.stroke();
    g.fillStyle = st === 'heart' ? '#ff5a7a' : p.iris;
    if (st === 'heart') studioHeart(g, 0, 2, rx * .8);
    else { g.beginPath(); g.ellipse(0, 2, rx * .75, ry * .85, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; studioStar(g, -4, -6, 7); studioStar(g, 6, 8, 4); }
  } else if (st === 'spiral') {
    g.strokeStyle = dark; g.lineWidth = 4; g.beginPath(); for (let a = 0; a < 14; a += .2) { const r = a * 1.4; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.stroke();
  } else if (st === 'dot') {
    g.fillStyle = dark; g.beginPath(); g.ellipse(0, 0, rx * .55, Math.max(5, ry * .62), 0, 0, 7); g.fill();
    if (p.highlight) { g.fillStyle = '#fff'; g.beginPath(); g.arc(-4, -5, 3.4, 0, 7); g.fill(); }
  } else {
    g.save(); g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, 7); g.clip();
    g.fillStyle = '#fff'; g.fillRect(-30, -30, 60, 60);
    const ix = clamp(p.eyeLookX, -1, 1) * 5 + (p.eyeRoll || 0), pr = p.pupil;
    const irx = rx * (.62 + pr * .25), iry = Math.min(ry * 1.02, 24 * sz * (.62 + pr * .22));
    const gr = g.createLinearGradient(0, -iry, 0, iry); gr.addColorStop(0, studioShade(p.iris, .55)); gr.addColorStop(.55, p.iris); gr.addColorStop(1, studioShade(p.iris, 1.55));
    g.fillStyle = gr; g.beginPath(); g.ellipse(ix, 2, irx, iry, 0, 0, 7); g.fill();
    const rg = g.createRadialGradient(ix, iry * .55, 1, ix, iry * .1, irx * 1.1);
    rg.addColorStop(0, 'rgba(255,255,255,.42)'); rg.addColorStop(.6, 'rgba(255,255,255,.06)'); rg.addColorStop(1, 'rgba(0,0,0,.22)');
    g.fillStyle = rg; g.beginPath(); g.ellipse(ix, 2, irx, iry, 0, 0, 7); g.fill();
    g.fillStyle = '#120b0a'; g.beginPath(); g.ellipse(ix, 1, irx * (.3 + pr * .5), iry * (.34 + pr * .5), 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(-30, -ry, 60, ry * .4);
    if (p.highlight) { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(ix - irx * .35, -iry * .38, irx * .3, iry * .26, 0, 0, 7); g.fill(); g.beginPath(); g.arc(ix + irx * .38, iry * .42, irx * .14, 0, 7); g.fill(); }
    g.restore();
    g.strokeStyle = dark; g.lineWidth = 6.5; g.beginPath(); g.ellipse(0, 0, rx, ry, 0, Math.PI * 1.04, Math.PI * 1.96); g.stroke();
    g.lineWidth = 2.5; g.beginPath(); g.ellipse(0, 0, rx, ry, 0, Math.PI * .1, Math.PI * .9); g.stroke();
    if (p.lash) { g.lineWidth = 7; g.beginPath(); g.moveTo(rx * .9 * side * -1, -ry * .3); g.lineTo(rx * 1.38 * side * -1, -ry * .86); g.stroke(); g.lineWidth = 4; g.beginPath(); g.moveTo(rx * .95 * side * -1, ry * .1); g.lineTo(rx * 1.3 * side * -1, -ry * .18); g.stroke(); g.lineWidth = 2.2; g.globalAlpha = .7; g.beginPath(); g.moveTo(-rx * .6, ry * .95); g.quadraticCurveTo(0, ry * 1.12, rx * .6, ry * .95); g.stroke(); g.globalAlpha = 1; }
  }
  g.restore();
}
function studioPaintBrow(g, cx, cy, side, p, hair) {
  if (!p.browOn) return;
  const by = cy - 37 - p.browY * 16; g.save(); g.strokeStyle = studioShade(hair, .72); g.lineWidth = 7 * p.browThick; g.lineCap = 'round';
  const inward = -side, tilt = p.browTilt * 13, xi = cx + inward * 17, xo = cx - inward * 17;
  g.beginPath(); g.moveTo(xi, by - tilt); g.quadraticCurveTo(cx, by - 6 - tilt * .3, xo, by + tilt * .55); g.stroke(); g.restore();
}
function studioPaintMouth(g, p) {
  const cx = 128, y0 = 180 + p.mouthY * 8, w = 26 * p.width, dark = '#2a1b18';
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = dark; g.lineWidth = 6;
  const st = p.mouthStyle, c = p.curve, open = clamp(p.open, 0, 1);
  if (st === 'o') {
    g.fillStyle = '#5a1f27'; g.beginPath(); g.ellipse(cx, y0 + 6, 9 + open * 8, 10 + open * 18, 0, 0, 7); g.fill(); g.lineWidth = 4.5; g.stroke();
    g.fillStyle = '#e0687a'; g.beginPath(); g.ellipse(cx, y0 + 16 + open * 10, 6 + open * 3, 4 + open * 4, 0, 0, 7); g.fill();
  } else if (st === 'cat') {
    g.beginPath(); g.moveTo(cx - w * .9, y0 - 3); g.quadraticCurveTo(cx - w * .5, y0 + 16, cx, y0 + 3); g.quadraticCurveTo(cx + w * .5, y0 + 16, cx + w * .9, y0 - 3); g.stroke();
  } else if (st === 'smirk') {
    g.beginPath(); g.moveTo(cx - w * .7, y0 + 6); g.quadraticCurveTo(cx + w * .1, y0 + 10 + c * 8, cx + w * .95, y0 - 8 - c * 6); g.stroke();
  } else if (st === 'wave') {
    g.beginPath(); g.moveTo(cx - w * .9, y0 + 2); for (let i = 1; i <= 6; i++) g.lineTo(cx - w * .9 + i * w * .3, y0 + 2 + (i % 2 ? -5 : 5) * (1 - c * .2)); g.stroke();
  } else if (st === 'line' || (open < .02 && Math.abs(c) < .12)) {
    g.beginPath(); g.moveTo(cx - w * .6, y0 + 2); g.lineTo(cx + w * .6, y0 + 2 + c * 4); g.stroke();
  } else {
    const drop = c * 22, x0 = cx - w, x1 = cx + w;
    if (open > .04) {
      const lower = drop + open * 34 + 8; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, y0 + drop * 2, x1, y0); g.quadraticCurveTo(cx, y0 + lower * 2 + (c < 0 ? -6 : 0), x0, y0); g.closePath();
      g.fillStyle = '#5a1f27'; g.fill(); g.save(); g.clip();
      if (p.teeth) { g.fillStyle = '#fff'; g.fillRect(x0, y0 - 6, w * 2, 10 + open * 8); }
      if (p.tongue) { g.fillStyle = '#e0687a'; g.beginPath(); g.ellipse(cx, y0 + lower * .9, w * .55, 9 + open * 10, 0, 0, 7); g.fill(); }
      g.restore(); g.strokeStyle = dark; g.lineWidth = 5.5; g.stroke();
      if (p.fang) { g.fillStyle = '#fff'; g.strokeStyle = dark; g.lineWidth = 2; [x0 + w * .35, x1 - w * .35].forEach(fx => { g.beginPath(); g.moveTo(fx - 4, y0 + drop * .6); g.lineTo(fx + 4, y0 + drop * .6); g.lineTo(fx, y0 + drop * .6 + 11); g.closePath(); g.fill(); g.stroke(); }); }
    } else { g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, y0 + drop * 2, x1, y0); g.stroke(); g.lineWidth = 4; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 - 3 * Math.sign(c || 1), y0 + (c > 0 ? -4 : 5)); g.moveTo(x1, y0); g.lineTo(x1 + 3 * Math.sign(c || 1), y0 + (c > 0 ? -4 : 5)); g.stroke(); }
  }
  g.restore();
}
function studioPaintFace(g, params, skin, hair) {
  const p = studioFaceParams(params); skin = skin || '#f3cfa6'; hair = hair || '#3a2a22';
  g.clearRect(0, 0, 256, 256);
  if (p.blush < .25 && !p.gloom && !p.vein) p.blush = .25;
  const ey = 112 + p.eyeY * 10, ex = 46 * p.eyeSpacing;
  if (p.blush > 0) [-1, 1].forEach(s => {
    const gr = g.createRadialGradient(128 + s * 70, 150, 2, 128 + s * 70, 150, 30); gr.addColorStop(0, `rgba(255,96,110,${.55 * p.blush})`); gr.addColorStop(1, 'rgba(255,96,110,0)'); g.fillStyle = gr; g.fillRect(128 + s * 70 - 34, 116, 68, 68);
    if (p.blush > .7) { g.strokeStyle = `rgba(230,60,80,${.5 * p.blush})`; g.lineWidth = 3; g.lineCap = 'round'; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(128 + s * 70 - 10 + i * 8, 142); g.lineTo(128 + s * 70 - 4 + i * 8, 156); g.stroke(); } }
  });
  if (p.gloom) { g.fillStyle = 'rgba(60,70,120,.35)'; for (let i = 0; i < 4; i++) g.fillRect(70 + i * 32, 28, 7, 50 - i % 2 * 10); }
  studioPaintEye(g, 128 - ex, ey, -1, p); studioPaintEye(g, 128 + ex, ey, 1, p);
  studioPaintBrow(g, 128 - ex, ey, -1, p, hair); studioPaintBrow(g, 128 + ex, ey, 1, p, hair);
  studioPaintMouth(g, p);
  if (p.tear > 0) {
    g.fillStyle = 'rgba(120,190,255,.9)'; g.strokeStyle = 'rgba(60,130,220,.9)'; g.lineWidth = 2;
    [-1, 1].forEach(s => { const x = 128 + s * ex + s * 8, y = ey + 22; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + s * 6, y + 30, x + s * 2, y + 50 * p.tear + 10); g.quadraticCurveTo(x - s * 10, y + 30, x, y); g.fill(); g.stroke(); });
    g.fillStyle = 'rgba(150,205,255,.7)'; g.fillRect(128 - ex - 9, ey + 14, 6, 26); g.fillRect(128 + ex + 3, ey + 14, 6, 26);
  }
  if (p.sweat) { g.fillStyle = 'rgba(140,200,255,.95)'; g.strokeStyle = '#4a90d9'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(204, 54); g.quadraticCurveTo(220, 76, 204, 84); g.quadraticCurveTo(188, 76, 204, 54); g.fill(); g.stroke(); }
  if (p.vein) { g.strokeStyle = '#e0303c'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(194, 48); g.lineTo(201, 51); g.moveTo(218, 48); g.lineTo(211, 51); g.moveTo(194, 68); g.lineTo(201, 64); g.moveTo(218, 68); g.lineTo(211, 64); g.stroke(); }
}
function studioFaceTexture(name, blink = 0, talking = false, skin = '#f3cfa6', hair = '#3a2a22') {
  let p;
  if (name && typeof name === 'object') p = studioFaceParams(name);
  else { const key = STUDIO_FACE_ALIASES[name] || name || 'neutral'; p = studioFaceParams(STUDIO_FACE_PRESETS[key] || STUDIO_FACE_PRESETS.neutral); }
  if (talking) { p.open = Math.max(p.open || 0, .36); if (p.mouthStyle === 'line') p.mouthStyle = 'smile'; }
  if (blink > 0) p.eyeOpen = Math.max(.025, p.eyeOpen * (1 - clamp(blink)));
  const key = `studio-face|${JSON.stringify(p)}|${skin}|${hair}`;
  return rtex(key, 256, 256, g => studioPaintFace(g, p, skin, hair));
}

// These are closest-fit mappings to the editor's custom hair names. They use the
// Town engine's real meshes, not a claim that the separate editor strand meshes are identical.
Object.assign(HAIR_ALIAS, {
  messy_fringe_boy: 'messy', emo_fringe: 'side', fluffy_boy: 'curly',
  wavy_long_bangs: 'long', long_straight_part: 'long', high_bun_wisps: 'bun',
  bob_bangs: 'bob', twin_buns: 'twin_tails', short_messy: 'messy'
});
R6.hairs = [...new Set([...R6.hairs, 'long', 'bob', 'ponytail', 'twin_tails', 'braids', 'messy_fringe_boy', 'emo_fringe', 'fluffy_boy', 'wavy_long_bangs', 'long_straight_part', 'high_bun_wisps', 'bob_bangs', 'twin_buns'])];
R6.tops = [...new Set([...R6.tops, 'cardigan', 'sweater', 'coat', 'blouse', 'varsity', 'webtee', 'starhoodie', 'corset', 'cropstar', 'bowcrop', 'tank'])];
R6.pants = [...new Set([...R6.pants, 'cargo', 'starjeans', 'denimshorts'])];

const STUDIO_ACCESSORIES = [
  'goggles', 'headband', 'tophat', 'tophat_gold', 'police', 'hardhat', 'crown', 'chain', 'sash',
  'bow', 'flower', 'earrings', 'hairclip', 'scarf', 'backpack', 'tie', 'bowtie', 'glasses',
  'sunglasses', 'headphones', 'flowerclip', 'hairclips', 'cross', 'bowhair'
];

const STUDIO_OUTFITS = {
  street_zip: { top: 'jacket', topCol: '#24242d', top2: '#c8b7e8', pants: 'cargo', pantsCol: '#262632', shoes: 'white', acc: ['chain'] },
  goth_web: { top: 'webtee', topCol: '#17171d', top2: '#292936', pants: 'cargo', pantsCol: '#25232c', shoes: 'black', acc: ['cross', 'chain'] },
  star_hoodie: { top: 'starhoodie', topCol: '#d9e0ef', top2: '#91b5e2', pants: 'starjeans', pantsCol: '#8caedb', shoes: 'white', acc: ['headphones'] },
  corset_denim: { top: 'corset', topCol: '#f4edf0', top2: '#9fc2e8', pants: 'denimshorts', pantsCol: '#91b7df', shoes: 'white', acc: ['flowerclip', 'cross'] },
  black_star: { top: 'cropstar', topCol: '#19191f', top2: '#363344', pants: 'cargo', pantsCol: '#292832', shoes: 'white', acc: ['headphones:#f0e7fa', 'hairclip', 'cross'] },
  pink_bow: { top: 'bowcrop', topCol: '#f4a9c8', top2: '#b8d3ef', pants: 'denimshorts', pantsCol: '#aac8e8', shoes: 'warm_pink', acc: ['bowhair:#ef91b5'] },
  pastel_cardigan: { top: 'cardigan', topCol: '#d9c8f3', top2: '#f7e7ee', pants: 'jeans', pantsCol: '#9bb9de', shoes: 'white', acc: ['flowerclip'] },
  cozy_sweater: { top: 'sweater', topCol: '#d99a86', top2: '#f2d4bd', pants: 'jeans', pantsCol: '#3e5e91', shoes: 'warm_white' },
  varsity: { top: 'varsity', topCol: '#344f88', top2: '#f3f0e9', pants: 'jeans', pantsCol: '#293e69', shoes: 'white' },
  long_coat: { top: 'coat', topCol: '#3d4657', top2: '#c4c9d3', pants: 'plain', pantsCol: '#292b34', shoes: 'black' },
  blouse_skirt: { top: 'blouse', topCol: '#f3e6df', top2: '#d99ab5', pants: 'denimshorts', pantsCol: '#a4bce1', shoes: 'white', acc: ['bowhair'] },
  summer_dress: { top: 'dress', topCol: '#ee9fb9', top2: '#f6d9e3', pants: 'shorts', pantsCol: '#e9a7c3', shoes: 'white', acc: ['flowerclip'] },
  denim_overalls: { top: 'overalls', topCol: '#a0badb', top2: '#f5eee5', pants: 'jeans', pantsCol: '#456b9f', shoes: 'white' },
  science_coat: { top: 'lab', topCol: '#e6eaf0', top2: '#9ec9e8', pants: 'plain', pantsCol: '#303e56', shoes: 'white', acc: ['glasses'] }
};

const STUDIO_CHARACTERS = {
  anime_hero: { skin: '#FFBC9E', hair: 'messy_fringe_boy', hairCol: '#2B2626', face: 'determined', faceStyle: 'studio', outfit: 'street_zip' },
  anime_heroine: { skin: '#FFBC9E', hair: 'long_straight_part', hairCol: '#6e3f37', face: 'cutesmile', faceStyle: 'studio', outfit: 'pink_bow' },
  best_friend: { skin: '#ECA589', hair: 'bob_bangs', hairCol: '#F27F45', face: 'happy', faceStyle: 'studio', outfit: 'pastel_cardigan' },
  rival: { skin: '#BA6134', hair: 'emo_fringe', hairCol: '#1e1d25', face: 'smug', faceStyle: 'studio', outfit: 'goth_web' },
  school_student: { skin: '#FFDCB6', hair: 'twin_buns', hairCol: '#4b322b', face: 'smile', faceStyle: 'studio', outfit: 'varsity' },
  scientist: { skin: '#ECA589', hair: 'high_bun_wisps', hairCol: '#573b32', face: 'serious', faceStyle: 'studio', outfit: 'science_coat' },
  cozy_friend: { skin: '#FFAA60', hair: 'wavy_long_bangs', hairCol: '#7b4733', face: 'shy', faceStyle: 'studio', outfit: 'cozy_sweater' },
  fantasy_guardian: { skin: '#7B4034', hair: 'braids', hairCol: '#17171d', face: 'determined', faceStyle: 'studio', outfit: 'long_coat' }
};

// Add outfit / character lists to the catalog used by the Town tools.
R6.outfits = STUDIO_OUTFITS;
R6.accessories = STUDIO_ACCESSORIES;
R6.studioCharacters = STUDIO_CHARACTERS;

const studioMakeR6Base = makeR6;
makeR6 = function (spec = {}) {
  const characterName = typeof spec.character === 'string' ? spec.character : null;
  const character = characterName ? (STUDIO_CHARACTERS[characterName] || {}) : (spec.character && typeof spec.character === 'object' ? spec.character : {});
  const requestedOutfit = spec.outfit !== undefined ? spec.outfit : character.outfit;
  const outfitName = typeof requestedOutfit === 'string' ? requestedOutfit : null;
  const outfit = outfitName ? (STUDIO_OUTFITS[outfitName] || {}) : (requestedOutfit && typeof requestedOutfit === 'object' ? requestedOutfit : {});
  const resolved = { ...character, ...outfit, ...spec };
  delete resolved.character; delete resolved.outfit;
  resolved.studioCharacter = characterName || undefined;
  resolved.studioOutfit = outfitName || undefined;
  const A = studioMakeR6Base(resolved);
  const useStudioFace = resolved.faceStyle === 'studio' || resolved.faceStyle === 'anime' || resolved.studioFace === true;
  if (useStudioFace) {
    const material = A.face.material, uniforms = material.userData.u;
    A.setFace = (name, blink = 0, open = false) => {
      const base = studioFaceTexture(name, 0, open, resolved.skin, resolved.hairCol);
      const blinkTex = blink > 0 ? studioFaceTexture(name, blink, open, resolved.skin, resolved.hairCol) : base;
      material.map = base; uniforms.mapB.value = blinkTex; uniforms.fmix.value = +blink;
      return A;
    };
    A.setFace(resolved.face || 'neutral', 0, false);
  }
  A.spec.studioCharacter = characterName || undefined;
  A.spec.studioOutfit = outfitName || undefined;
  A.spec.faceStyle = useStudioFace ? 'studio' : (resolved.faceStyle || 'classic');
  return A;
};
