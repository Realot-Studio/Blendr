// ---------- 52_weather.js: props for the story "In this town, the mayor sells the weather every Monday" ----------
// This file builds the props without placing them: each function returns an object that the shot list places
// (group.position / rotation / scale then scene.add or parent.add) and animates with update(t), a pure function of t
// (no Math.random or Date: everything comes from hash). Units = studs (adult R6 5.2). Origin of each group = its foot
// on the ground (y = 0), front facing +z. Emissives (sun, screen, flash, coin, dust) on GLOW_LAYER for the bloom;
// rain, snow, leaves, debris and bunting as InstancedMesh. Text in Poppins 700, redrawn when the font arrives.
//   auctionStage()             -> {group, gavel, top, spot, mayorAt, setText(price, label), strike(t0), update(t)}
//        platform, podium, banner "WEATHER AUCTION / EVERY MONDAY", price screen, gavel, bunting.
//        top = floor height; spot = top of the central plinth (put a weatherLot there); mayorAt = the mayor's place
//        behind the podium (group-local coordinates). strike(t0): the gavel strikes at t0 (can be called several times).
//        Pose 'gavel' (added to POSES): a 5.2 R6 placed at mayorAt, turned like the stage, holds the handle in its right hand.
//   weatherLot(kind, price?)   -> {group, tag, update(t)}   kind 'sun' | 'snow' | 'tornado' | 'rain'; hanging price tag.
//   priceTag(text)             -> {group, setText}          yellow tag; origin = top of the string.
//   moneyPill(text, {h, t0})   -> {group, setText, update(t)}  §10.6 pill as sprites (always faces the camera), pops at t0.
//   bidPaddle(n, actor?)       -> {group}                   numbered paddle; with an actor: in its right hand (pose 'bid').
//   greyCloud({w, y, n})       -> {group, cloud, update(t)} small grey cloud + rain over a house (origin on the ground).
//   yardTornado({h, t0, dur})  -> {group, update(t)}        mini tornado sweeping a leaf pile (the pile melts from t0 to t0+dur).
//   photographer()             -> {group, rig, sign, flash(t0), update(t)}  tripod + camera + "PICTURE DAY" sign.
//   sunBeam({r, h, t0, light}) -> {group, light, update(t)} additive sun cone + ground spot + dust, appears at t0.

// ---- shared helpers (prefix wx: the page is one big script) ----
const wxFract = x => x - Math.floor(x);
const WX_TEX = [];   // canvas textures with text, redrawn once Poppins is loaded (props are built before the font arrives)
function wxTex(w, h, draw) { const t = canTex(w, h, draw); t.draw = draw; WX_TEX.push(t); return t; }
function wxRedraw(t, draw = t.draw) { t.draw = draw; const c = t.image, g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); draw(g, c.width, c.height); t.needsUpdate = true; }
document.fonts.load('700 64px Poppins').then(() => WX_TEX.forEach(t => wxRedraw(t)));
function wxText(g, s, x, y, size, maxW, fill, stroke = null, lw = 0) {   // bold text centred on (x, y), shrunk to fit maxW
  g.font = `700 ${size}px Poppins`; const k = Math.min(1, maxW / g.measureText(s).width);
  g.font = `700 ${size * k}px Poppins`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  y += size * k * 0.07;                                         // Poppins sits high on 'middle'
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw * k; g.strokeText(s, x, y); }
  g.fillStyle = fill; g.fillText(s, x, y);
}
const wxRR = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
const wxGlow = o => { o.traverse(m => m.layers.enable(GLOW_LAYER)); return o; };
const wxGrad = stops => canTex(128, 128, (g, w) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([k, a]) => r.addColorStop(k, `rgba(255,255,255,${a})`)); g.fillStyle = r; g.fillRect(0, 0, w, w); });
const WX_HALO = wxGrad([[0, 1], [0.3, 0.4], [1, 0]]), WX_SPOT = wxGrad([[0, 1], [0.55, 0.75], [1, 0]]);
function wxHalo(color, size, opacity = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: WX_HALO, color, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  s.scale.setScalar(size); return s;
}
function wxStick(a, b, r, mat, parent, seg = 8) {   // cylinder from point a to point b (parent-local)
  const d = b.clone().sub(a), m = mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), mat, 0, 0, 0, parent);
  m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize()); return m;
}
// instancing: one matrix per particle per frame (cheap: a few hundred per prop)
const WX_M = new THREE.Matrix4(), WX_Q = new THREE.Quaternion(), WX_E = new THREE.Euler(0, 0, 0, 'YXZ'), WX_P = V3(), WX_S = V3();
function wxInst(geo, mat, n, palette, cyclic = false) {
  const im = new THREE.InstancedMesh(geo, mat, n); im.frustumCulled = false;   // instances move: the cached bounds would be wrong
  if (palette) for (let i = 0; i < n; i++) im.setColorAt(i, col(palette[cyclic ? i % palette.length : Math.floor(hash(i * 4.7 + n) * palette.length)]));
  return im;
}
function wxSet(im, i, x, y, z, s = 1, rx = 0, ry = 0, rz = 0, sy = s) {
  WX_P.set(x, y, z); WX_Q.setFromEuler(WX_E.set(rx, ry, rz)); WX_S.set(s, sy, s); im.setMatrixAt(i, WX_M.compose(WX_P, WX_Q, WX_S));
}

const WX = {
  drop: new THREE.BoxGeometry(0.04, 1, 0.04),
  flake: new THREE.IcosahedronGeometry(0.1, 1),
  leaf: (() => { const g = new THREE.BufferGeometry().setFromPoints([V3(-0.22, 0, 0), V3(0, 0.14, 0.03), V3(0.22, 0, 0), V3(0, -0.14, 0.03)]); g.setIndex([0, 2, 1, 0, 3, 2]); g.computeVertexNormals(); return g; })(),
  flag: (() => { const g = new THREE.BufferGeometry().setFromPoints([V3(-0.42, 0, 0), V3(0.42, 0, 0), V3(0, -0.85, 0)]); g.computeVertexNormals(); return g; })(),
  ring: new THREE.CylinderGeometry(1, 0.8, 1, 24, 1, true),   // one funnel ring: top radius 1, bottom 0.8, height 1
  rain: new THREE.MeshBasicMaterial({ color: '#b4c8e4', transparent: true, opacity: 0.8, depthWrite: false }),   // grey-blue: reads on white walls and on sky
  snow: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, emissive: '#d6e6fa', emissiveIntensity: 0.5 }),
  cloud: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, emissive: '#cddff3', emissiveIntensity: 0.4, envMapIntensity: 0.4 }),
  storm: new THREE.MeshStandardMaterial({ color: '#5a6984', roughness: 0.4, envMapIntensity: 0.8 }),
  thin: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, side: THREE.DoubleSide }),   // leaves, flags (instance colours)
  // light cloud-grey wind; the emissive cancels the green grass bounce on the vertical rings
  wind: new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide, envMapIntensity: 0.3, emissive: '#aab6c8', emissiveIntensity: 0.3, map: canTex(256, 128, (g, w, h) => {
    g.fillStyle = '#dfe6ef'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) {
      g.strokeStyle = hash(i * 3.3) > 0.5 ? 'rgba(255,255,255,0.8)' : 'rgba(110,126,152,0.4)'; g.lineWidth = 5 + hash(i * 1.7) * 12;
      const x = hash(i * 5.1) * w; for (const o of [-w, 0, w]) { g.beginPath(); g.moveTo(x + o - 50, h); g.lineTo(x + o + 50, 0); g.stroke(); }   // wraps round
    }
  }, 3, 1) }),
};

// puffy cloud: a row of spheres, bigger in the middle, + 3 top puffs, merged into one mesh (bottom near y = 0)
function wxCloud(w, mat, seed, n = 12) {
  const parts = [], nb = n - 3;
  for (let i = 0; i < nb; i++) {
    const k = i / (nb - 1) - 0.5, r = w * (0.2 - 0.12 * Math.abs(k)) * (0.85 + 0.3 * hash(i * 3.1 + seed));
    parts.push(new THREE.SphereGeometry(r, 22, 14).translate(k * w * 0.74, r * 0.55, (hash(i * 7.9 + seed) - 0.5) * w * 0.2));
  }
  for (const [x, y, z, r] of [[-0.13, 0.24, 0.03, 0.2], [0.13, 0.22, -0.04, 0.18], [0.01, 0.33, 0.05, 0.15]])
    parts.push(new THREE.SphereGeometry(w * r * (0.9 + 0.2 * hash(seed + x * 7)), 22, 14).translate(w * x, w * y, w * z));
  const m = mesh(mergeGeometries(parts), mat); m.receiveShadow = false; return m;
}
// n particles falling in an ellipse (rx, rz) from y = top to y = 0 at v studs/s; stretch: length varies (rain), else size (snow)
function wxFall(geo, mat, n, rx, rz, top, v, seed, o = {}) {
  const im = wxInst(geo, mat, n), P = [];
  for (let i = 0; i < n; i++) { const a = hash(i * 1.37 + seed) * 6.283, r = Math.sqrt(hash(i * 2.11 + seed)); P.push([Math.cos(a) * r * rx, Math.sin(a) * r * rz, hash(i * 3.7 + seed), v * (0.8 + 0.4 * hash(i * 5.3 + seed)), 0.6 + 0.8 * hash(i * 6.1 + seed)]); }
  im.update = t => {
    P.forEach(([x, z, ph, vv, sc], i) => {
      const y = top * (1 - wxFract(ph + t * vv / top)), w = (o.sway || 0) * Math.sin(t * 1.7 + i * 1.3);
      if (o.stretch) wxSet(im, i, x + w, y, z, o.thick || 1, 0, 0, 0, sc * (o.thick || 1)); else wxSet(im, i, x + w, y, z + w * 0.5, sc);
    });
    im.instanceMatrix.needsUpdate = true;
  };
  return im;
}
// funnel of stacked spinning tapered rings; off(y, t) = sideways snake of the funnel at height y (its foot stays put)
function wxFunnel(h, r0, r1, n = 12, sway = 0.5) {
  const g = new THREE.Group(), rings = [], rAt = y => lerp(r0, r1, clamp(y / h) ** 1.5);
  for (let i = 0; i < n; i++) { const y = (i + 0.5) * h / n, r = rAt(y), m = mesh(WX.ring, WX.wind, 0, y, 0, g); m.scale.set(r, h / n * 1.3, r); rings.push(m); }
  const off = (y, t) => { const k = y / h; return [sway * k * Math.sin(t * 2.3 - k * 2.5), sway * k * Math.cos(t * 1.9 - k * 2.2)]; };
  const update = t => rings.forEach((m, i) => { const [x, z] = off(m.position.y, t); m.position.x = x; m.position.z = z; m.rotation.y = -t * (7 - 3 * i / n); });
  return { g, rAt, off, update };
}
// things orbiting a funnel and rising through it (debris, leaves)
function wxSwirl(im, f, h, t, seed, rise, size, out = 1.25) {
  for (let i = 0; i < im.count; i++) {
    const u = wxFract(hash(i * 1.9 + seed) + t * rise * (0.7 + 0.6 * hash(i * 2.7 + seed))), y = u * h;
    const a = hash(i * 3.3 + seed) * 6.283 + t * (4 + 4 * (1 - u)), r = f.rAt(y) * out + 0.15, [ox, oz] = f.off(y, t);
    const s = size * (0.6 + 0.8 * hash(i * 4.1 + seed)) * Math.min(1, u * 8, (1 - u) * 8);
    wxSet(im, i, ox + Math.cos(a) * r, y, oz + Math.sin(a) * r, s, t * 3 + i, t * 2 + i * 0.7, 0);
  }
  im.instanceMatrix.needsUpdate = true;
}
// bunting: flags hanging under sagging strings; spans = [[a, b, sag, n]] (parent-local points)
function wxBunting(spans, parent) {
  const F = [], line = plastic('#fbfbf6');
  for (const [a, b, sag, n] of spans) {
    const at = k => V3(lerp(a.x, b.x, k), lerp(a.y, b.y, k) - sag * 4 * k * (1 - k), lerp(a.z, b.z, k));
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 0.25, 0.5, 0.75, 1].map(at)), 24, 0.035, 4), line, 0, 0, 0, parent).castShadow = false;
    for (let i = 0; i < n; i++) { const p = at((i + 0.5) / n); F.push([p.x, p.y, p.z, Math.atan2(-(b.z - a.z), b.x - a.x)]); }
  }
  const im = wxInst(WX.flag, WX.thin, F.length, ['#e94e4e', '#ffd23a', '#3c7be0', '#3fbf6f', '#f06ab0', '#fbfbf6'], true); parent.add(im);
  im.update = t => { F.forEach(([x, y, z, ry], i) => wxSet(im, i, x, y, z, 1, 0.2 * Math.sin(t * 3.1 + i * 0.8), ry)); im.instanceMatrix.needsUpdate = true; };
  return im;
}
// the sun: ball with a cute face (front = +z), spinning rays, soft halo; all unlit + on the glow layer
function wxSun(r) {
  const g = new THREE.Group();
  const face = canTex(512, 256, (c, w, h) => {   // equirect: u = 0.25 is the +z side of a SphereGeometry
    c.fillStyle = '#ffd23a'; c.fillRect(0, 0, w, h);
    const x = w * 0.25, y = h * 0.5;
    c.fillStyle = 'rgba(255,120,110,0.6)'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(x + s * 44, y + 14, 13, 9, 0, 0, 7); c.fill(); }
    c.fillStyle = '#140e0a'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(x + s * 24, y - 12, 9, 15, 0, 0, 7); c.fill(); }
    c.fillStyle = '#fff'; for (const s of [-1, 1]) { c.beginPath(); c.arc(x + s * 24 + 3, y - 18, 4, 0, 7); c.fill(); }
    c.strokeStyle = '#140e0a'; c.lineWidth = 7; c.lineCap = 'round'; c.beginPath(); c.arc(x, y + 4, 18, 0.18 * Math.PI, 0.82 * Math.PI); c.stroke();
  });
  const ball = mesh(new THREE.SphereGeometry(r, 48, 24), new THREE.MeshBasicMaterial({ map: face }), 0, 0, 0, g); ball.castShadow = false;
  const rays = new THREE.Group(), rm = new THREE.MeshBasicMaterial({ color: '#ffb52e' }), rg = new THREE.ConeGeometry(r * 0.2, r * 0.55, 12); g.add(rays);
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, L = i % 2 ? 0.75 : 1, m = mesh(rg, rm, Math.cos(a) * r * (1.25 + 0.27 * L), Math.sin(a) * r * (1.25 + 0.27 * L), -r * 0.3, rays); m.scale.set(1, L, 1); m.rotation.z = a - Math.PI / 2; m.castShadow = false; }
  const halo = wxHalo('#ffc23a', r * 6, 0.55); g.add(halo);
  wxGlow(ball); wxGlow(rays);
  g.update = t => { rays.rotation.z = t * 0.5; ball.rotation.y = 0.18 * Math.sin(t * 1.4); halo.material.opacity = 0.5 + 0.08 * Math.sin(t * 3); };
  return g;
}

// ---- in-world UI ----
function priceTag(text) {
  const group = new THREE.Group(), W = 2.4, H = 1.5;
  const draw = s => (c, w, h) => {   // a label: body + pointed top, punched hole, white rim
    c.beginPath(); c.moveTo(24, 110); c.lineTo(w / 2, 14); c.lineTo(w - 24, 110); c.lineTo(w - 24, h - 20); c.lineTo(24, h - 20); c.closePath();
    c.lineJoin = 'round'; c.lineWidth = 28; c.strokeStyle = '#ffffff'; c.stroke(); c.fillStyle = '#ffd23a'; c.fill();
    c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(w / 2, 74, 20, 0, 7); c.fill(); c.globalCompositeOperation = 'source-over';
    c.strokeStyle = '#c99a10'; c.lineWidth = 6; c.beginPath(); c.arc(w / 2, 74, 23, 0, 7); c.stroke();
    wxText(c, s, w / 2, 245, 165, w - 110, '#1b2340');
  };
  const tex = wxTex(640, 400, draw(text)), mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.6, envMapIntensity: 0.4 });
  const hole = -0.75, card = new THREE.Group(); card.position.y = hole - (200 - 74) / 400 * H; group.add(card);   // card centre below the hole
  for (const ry of [0, Math.PI]) { const p = mesh(new THREE.PlaneGeometry(W, H), mat, 0, 0, ry ? -0.01 : 0.01, card); p.rotation.y = ry; p.castShadow = false; }
  wxStick(V3(0, 0, 0), V3(0, hole, 0), 0.025, plastic('#5a4636'), group, 5).castShadow = false;
  return { group, setText: s => wxRedraw(tex, draw(s)) };
}
// "+$1,000" pill (FORMAT_SPEC §10.6, the refs' frames): thick white frame with small round corners, flat mint bar, a flat gold coin
// inside the left end (over bar and frame), white bold text. One sprite: always faces the camera; h = height in studs
// (width 4 h: keep it under ~60 % of the frame width, like the refs). Pops in with the caption spring at t0, then bobs.
function moneyPill(text, o = {}) {
  const h = o.h ?? 1.2, t0 = o.t0 ?? -1e9, group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const draw = s => (c, w, H) => {
    wxRR(c, 6, 18, w - 12, H - 36, 22); c.fillStyle = '#ffffff'; c.fill();
    wxRR(c, 40, 50, w - 80, H - 100, 6); c.fillStyle = '#3ee0a6'; c.fill();
    const gr = c.createRadialGradient(80, 100, 10, 100, 128, 92); gr.addColorStop(0, '#fff47a'); gr.addColorStop(0.6, '#ffe23a'); gr.addColorStop(1, '#ffc81e');
    c.fillStyle = gr; c.beginPath(); c.arc(100, 128, 90, 0, 7); c.fill();
    c.shadowColor = 'rgba(0,90,60,0.3)'; c.shadowOffsetY = 5; c.shadowBlur = 6;
    wxText(c, s, 590, H / 2, 128, 700, '#ffffff'); c.shadowColor = 'transparent';
  };
  const tex = wxTex(1024, 256, draw(text)); tex.text = text;
  const pill = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, fog: false })); pill.scale.set(4 * h, h, 1); body.add(pill);
  return {
    group, setText: s => { if (s !== tex.text) { tex.text = s; wxRedraw(tex, draw(s)); } },
    update(t) { const k = popScale((t - t0) / 0.55); body.visible = k > 0.002; body.scale.setScalar(Math.max(k, 0.002)); body.position.y = 0.06 * h * Math.sin(t * 2.2); },
  };
}
const WX_PADDLE = new THREE.CylinderGeometry(0.75, 0.75, 0.1, 32);
POSES.bid ??= { rAo: 2.75, rAf: 0.3, bt: 0.13 };   // arm up holding a bid paddle (added here: the paddle is ours; harmless if 20_r6 defines it)
POSES.gavel ??= { rAf: 1.53, lAf: 0.12, bt: 0.2 };  // right hand on the gavel grip of auctionStage() (mayor at mayorAt)
function bidPaddle(n, A = null) {
  const group = new THREE.Group(), c = ['#e94e4e', '#3c7be0', '#3fbf6f', '#f2a12e', '#9b59d0', '#f06ab0'][n % 6];
  const face = flip => new THREE.MeshStandardMaterial({ roughness: 0.6, envMapIntensity: 0.4, map: wxTex(256, 256, (g, w) => {   // the 2 caps: one turned 180 deg
    if (flip) { g.translate(w, w); g.scale(-1, -1); }
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, w); g.strokeStyle = c; g.lineWidth = 30; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 15, 0, 7); g.stroke();
    wxText(g, String(n), w / 2, w / 2, 140, 160, '#1b2340'); g.setTransform(1, 0, 0, 1, 0, 0);
  }) });
  const disc = mesh(WX_PADDLE, [plastic(c), face(true), face(false)], 0, 2.05, 0, group); disc.rotation.set(Math.PI / 2, 0, 0); disc.rotation.order = 'XYZ';
  disc.rotateY(-Math.PI / 2);                                    // number upright on the +z face
  cyl(0.08, 0.1, 1.5, plastic('#c58a4a'), 0, 0.75, 0, group, 10);
  if (A) { A.rA.add(group); group.position.set(0, -1.45, 0.05); group.rotation.z = Math.PI; }   // grip in the right hand; up when the arm is up
  return { group };
}

// ---- the auction stage ----
function auctionStage() {
  const group = new THREE.Group(), T = 1.45, S = [];
  const blue = plastic('#3c7be0'), white = plastic('#fbfbf6'), wood = plastic('#a8683a'), dark = plastic('#2b2f36', { roughness: 0.5 });
  const gold = plastic('#f2c84b', { metalness: 1, roughness: 0.3, envMapIntensity: 1 });
  // coloured deck + red carpet: a white stage on a white plaza in front of a white hall washed every lot out
  rbox(18, 1.2, 9, blue, 0, 0.6, -4.5, group); rbox(18.6, 0.25, 9.4, plastic('#d99a5e'), 0, 1.32, -4.5, group, 0.08);
  rbox(6, 0.95, 0.9, white, 0, 0.475, 0.45, group); rbox(6, 0.48, 0.9, white, 0, 0.24, 1.35, group);   // steps
  const carpet = plastic('#d8343c', { roughness: 0.95 });
  rbox(3.2, 0.05, 3.1, carpet, 0, T + 0.02, -1.5, group, 0.02); rbox(3.2, 0.05, 0.9, carpet, 0, 0.97, 0.45, group, 0.02); rbox(3.2, 0.05, 0.9, carpet, 0, 0.5, 1.35, group, 0.02);
  // podium with our emblem (sun behind a cloud); waist high so the mayor's arm clears it
  const P = V3(-5.2, T, -2.6);
  rbox(2.8, 2.7, 1.8, plastic('#f6e7b0'), P.x, T + 1.35, P.z, group); rbox(3.2, 0.25, 2.2, wood, P.x, T + 2.82, P.z, group);
  const emblem = wxTex(256, 256, (c, w) => {
    c.fillStyle = '#f2c84b'; c.beginPath(); c.arc(128, 128, 124, 0, 7); c.fill(); c.fillStyle = '#2f7cf6'; c.beginPath(); c.arc(128, 128, 108, 0, 7); c.fill();
    c.fillStyle = '#ffd23a'; c.beginPath(); c.arc(150, 100, 42, 0, 7); c.fill();
    c.strokeStyle = '#ffd23a'; c.lineWidth = 10; c.lineCap = 'round'; for (let i = 0; i < 8; i++) { const a = i * 0.785; c.beginPath(); c.moveTo(150 + Math.cos(a) * 54, 100 + Math.sin(a) * 54); c.lineTo(150 + Math.cos(a) * 70, 100 + Math.sin(a) * 70); c.stroke(); }
    c.fillStyle = '#ffffff'; for (const [x, y, r] of [[80, 150, 30], [118, 132, 38], [158, 152, 30], [120, 165, 26]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
  });
  mesh(new THREE.CircleGeometry(0.9, 40), new THREE.MeshStandardMaterial({ map: emblem, roughness: 0.6 }), P.x, T + 1.45, P.z + 0.91, group).castShadow = false;
  // sound block + gavel; gavel pivot = the grip = the right hand of an R6 at mayorAt in pose 'gavel' (shoulder (-1.5, 3.5),
  // hand 1.75 down the arm, arm 1.53 rad forward), head on the block at rest, raise = +rotation.z
  const B = V3(P.x - 0.2, T + 2.95, P.z + 0.05);
  cyl(0.42, 0.45, 0.22, wood, B.x, B.y + 0.11, B.z, group);
  const gavel = new THREE.Group(); gavel.position.set(B.x - 1.3, B.y + 0.22 + 0.26, B.z); group.add(gavel);
  const gw = plastic('#7a3f22', { roughness: 0.45 });
  cyl(0.07, 0.09, 1.45, gw, 0.66, 0, 0, gavel, 10).rotation.z = Math.PI / 2;
  const head = new THREE.Group(); head.position.x = 1.3; head.rotation.x = Math.PI / 2; gavel.add(head);
  cyl(0.26, 0.26, 0.95, gw, 0, 0, 0, head, 20); for (const s of [-1, 1]) cyl(0.275, 0.275, 0.09, gold, 0, s * 0.3, 0, head, 20);
  // display plinth for the lot on sale
  const spot = V3(0.6, T + 1.1, -3.0);   // navy plinth: snow, puddle, dust and the sun glow all read on it
  cyl(1.5, 1.6, 1.1, plastic('#2a3f7a'), spot.x, T + 0.55, spot.z, group, 40); cyl(1.62, 1.62, 0.16, gold, spot.x, T + 0.95, spot.z, group, 40);
  // price screen
  const screenTex = wxTex(1024, 576, (c, w, h) => {});
  const setText = (price, label = 'CURRENT BID') => {
    const key = price + '|' + label; if (screenTex.text === key) return; screenTex.text = key;
    wxRedraw(screenTex, (c, w, h) => {
      const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#16285a'); gr.addColorStop(1, '#0b1636'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
      wxRR(c, 22, 22, w - 44, h - 44, 30); c.strokeStyle = '#34e1ff'; c.lineWidth = 8; c.stroke();
      wxText(c, label, w / 2, 110, 84, w - 140, '#ffffff');
      wxText(c, price, w / 2, 330, 250, w - 120, '#ffd23a');
      c.fillStyle = '#34e1ff'; wxRR(c, w / 2 - 160, 470, 320, 14, 7); c.fill();
    });
  };
  setText('$0');
  const SC = V3(6.3, T + 5.0, -5.2);
  for (const s of [-1, 1]) cyl(0.12, 0.12, 3.3, dark, SC.x + s * 2.0, T + 1.65, SC.z - 0.1, group, 10);
  rbox(6.7, 3.95, 0.35, dark, SC.x, SC.y, SC.z - 0.1, group, 0.1);
  wxGlow(mesh(new THREE.PlaneGeometry(6.2, 3.49), new THREE.MeshBasicMaterial({ map: screenTex }), SC.x, SC.y, SC.z + 0.09, group)).castShadow = false;
  // banner + posts + bunting
  const bannerTex = wxTex(1170, 300, (c, w, h) => {
    const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#3f8cff'); gr.addColorStop(1, '#2565de');
    wxRR(c, 8, 8, w - 16, h - 16, 40); c.fillStyle = gr; c.fill(); c.lineWidth = 14; c.strokeStyle = '#ffffff'; c.stroke();
    wxText(c, 'WEATHER AUCTION', w / 2, 112, 132, 880, '#ffffff', '#132a66', 20);
    wxRR(c, w / 2 - 270, 186, 540, 82, 41); c.fillStyle = '#ffd23a'; c.fill();
    wxText(c, 'EVERY MONDAY', w / 2, 227, 64, 480, '#132a66');
    c.fillStyle = '#ffd23a'; c.beginPath(); c.arc(92, 150, 40, 0, 7); c.fill();                       // little sun, left
    c.strokeStyle = '#ffd23a'; c.lineWidth = 9; c.lineCap = 'round'; for (let i = 0; i < 8; i++) { const a = i * 0.785; c.beginPath(); c.moveTo(92 + Math.cos(a) * 50, 150 + Math.sin(a) * 50); c.lineTo(92 + Math.cos(a) * 64, 150 + Math.sin(a) * 64); c.stroke(); }
    c.fillStyle = '#ffffff'; for (const [x, y, r] of [[1052, 140, 28], [1082, 126, 34], [1112, 142, 26]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }   // cloud + rain, right
    c.strokeStyle = '#bfe3ff'; c.lineWidth = 7; for (const x of [1056, 1080, 1104]) { c.beginPath(); c.moveTo(x, 178); c.lineTo(x - 8, 200); c.stroke(); }
  });
  const BY = T + 9.6, BZ = -8.4;
  for (const s of [-1, 1]) { cyl(0.24, 0.28, 14, white, s * 8.6, T + 7, BZ, group, 16); ball(0.42, gold, s * 8.6, T + 14.15, BZ, group); }
  rbox(16.4, 4.2, 0.35, white, 0, BY, BZ, group, 0.12);
  mesh(new THREE.PlaneGeometry(16.1, 4.13), new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.6, envMapIntensity: 0.4 }), 0, BY, BZ + 0.18, group).castShadow = false;
  const flags = wxBunting([[V3(-8.6, T + 13.8, BZ + 0.3), V3(8.6, T + 13.8, BZ + 0.3), 0.6, 18], [V3(-9.2, 1.32, 0.25), V3(-3.2, 1.32, 0.25), 0.15, 7], [V3(3.2, 1.32, 0.25), V3(9.2, 1.32, 0.25), 0.15, 7]], group);
  const gavelAt = t => {   // anticipation up (0.33 s), slam (0.12 s), small bounce
    for (const s of S) {
      const L = t - s;
      if (L > -0.45 && L < -0.12) return 1.05 * easeOut((L + 0.45) / 0.33);
      if (L >= -0.12 && L < 0) return 1.05 * (1 - easeIn((L + 0.12) / 0.12));
      if (L >= 0 && L < 0.18) return 0.14 * Math.sin(Math.PI * L / 0.18);
    }
    return 0;
  };
  return {
    group, gavel, top: T, spot, mayorAt: V3(P.x, T, P.z - 1.7), setText,
    strike(t0) { S.push(t0); S.sort((a, b) => a - b); return this; },
    update(t) { gavel.rotation.z = gavelAt(t); flags.update(t); },
  };
}

// ---- lots: the weather for sale. Origin = the lot's foot (stage plinth or ground); the weather floats ~4.8 above ----
function weatherLot(kind, price = { sun: '$1,000', snow: '$5,000', tornado: '$3,000', rain: '$10' }[kind]) {
  const group = new THREE.Group(), ups = [], Y = 4.8;
  let anchor = V3(1.6, Y - 1.0, 0.6);
  if (kind === 'sun') {
    const s = wxSun(1.7); group.add(s); ups.push(t => { s.position.y = Y + 0.15 * Math.sin(t * 1.6); s.update(t); });
    const glow = mesh(new THREE.CircleGeometry(1.6, 40), new THREE.MeshBasicMaterial({ map: WX_SPOT, color: '#ffd76a', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.5 }), 0, 0.03, 0, group);
    glow.rotation.x = -Math.PI / 2; glow.castShadow = glow.receiveShadow = false;
    anchor = V3(1.9, Y - 1.2, 0.7);
  } else if (kind === 'snow' || kind === 'rain') {
    const snow = kind === 'snow', cl = wxCloud(5.2, snow ? WX.cloud : WX.storm, snow ? 3 : 9); group.add(cl);
    const fall = snow ? wxFall(WX.flake, WX.snow, 150, 2.0, 0.9, Y - 0.4, 1.5, 5, { sway: 0.22 }) : wxFall(WX.drop, WX.rain, 120, 2.0, 0.8, Y - 0.4, 13, 7, { stretch: true });
    group.add(fall);
    ups.push(t => { cl.position.y = Y - 0.5 + 0.12 * Math.sin(t * 1.3); fall.update(t); });
    if (snow) { const mo = mesh(new THREE.SphereGeometry(1.5, 28, 10, 0, 6.283, 0, Math.PI / 2), WX.snow, 0, 0, 0, group); mo.scale.y = 0.3; }
    else {
      const pd = mesh(new THREE.CircleGeometry(1.6, 40), plastic('#6fb8f2', { roughness: 0.12 }), 0, 0.03, 0, group); pd.rotation.x = -Math.PI / 2; pd.castShadow = false;
      const rings = [0, 1, 2, 3].map(() => { const m = mesh(new THREE.RingGeometry(0.85, 1, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false }), 0, 0.05, 0, group); m.rotation.x = -Math.PI / 2; m.castShadow = false; return m; });
      ups.push(t => rings.forEach((m, i) => {   // ripples: each ring restarts at a seeded spot every cycle
        const c = t * 1.3 + i / 4, k = wxFract(c), n = Math.floor(c) * 4 + i, a = hash(n * 1.7) * 6.283, r = Math.sqrt(hash(n * 2.9)) * 1.1;
        m.position.set(Math.cos(a) * r, 0.05, Math.sin(a) * r); m.scale.setScalar(0.08 + 0.38 * k); m.material.opacity = 0.7 * (1 - k);
      }));
    }
    anchor = V3(1.7, Y - 0.5, 0.7);
  } else if (kind === 'tornado') {
    const h = 6.6, f = wxFunnel(h, 0.32, 2.1, 12, 0.4); group.add(f.g);
    const planks = wxInst(new THREE.BoxGeometry(0.8, 0.12, 0.26), plastic('#a8683a'), 14), leaves = wxInst(WX.leaf, WX.thin, 36, ['#e8762b', '#f2b134', '#9bc53d', '#d9452b']);
    const dust = wxInst(new THREE.SphereGeometry(0.5, 14, 10), plastic('#d3d9e2', { roughness: 1 }), 10); group.add(planks, leaves, dust);   // dust puffs that swell as they circle
    ups.push(t => {
      f.update(t); wxSwirl(planks, f, h, t, 3, 0.18, 1, 1.35); wxSwirl(leaves, f, h, t, 8, 0.3, 1.3, 1.2);
      for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 - t * 3, u = wxFract(t * 0.9 + i * 0.37), s = 0.5 + 0.8 * Math.sin(Math.PI * u); wxSet(dust, i, Math.cos(a) * 1.05, 0.2 + 0.35 * u, Math.sin(a) * 1.05, s); }
      dust.instanceMatrix.needsUpdate = true;
    });
    const k = plastic('#7a4a2a');   // short tag post: its foot stays on a 1.5 plinth, its arm clears the funnel
    wxStick(V3(1.25, 0, 0.6), V3(1.25, 3.4, 0.6), 0.08, k, group); wxStick(V3(1.25, 3.3, 0.6), V3(2.65, 3.3, 0.6), 0.06, k, group);
    anchor = V3(2.6, 3.27, 0.6);
  }
  const tag = priceTag(price); tag.group.position.copy(anchor); group.add(tag.group);
  ups.push(t => { tag.group.rotation.z = 0.09 * Math.sin(t * 1.9); tag.group.rotation.y = 0.12 * Math.sin(t * 1.1); });
  return { group, tag, update: t => ups.forEach(f => f(t)) };
}

// ---- the hero's house: a small grey rain cloud that never leaves (origin on the ground under it, cloud at y) ----
function greyCloud(o = {}) {
  const w = o.w ?? 15, y = o.y ?? 24, group = new THREE.Group();
  const cloud = wxCloud(w, WX.storm, 11, 13); group.add(cloud);
  const rain = wxFall(WX.drop, WX.rain, o.n ?? 320, w * 0.36, w * 0.17, y, 30, 13, { stretch: true, thick: 2 }); group.add(rain);
  return { group, cloud, update(t) { cloud.position.y = y - 0.6 + 0.3 * Math.sin(t * 0.9); cloud.rotation.y = 0.04 * Math.sin(t * 0.4); rain.update(t); } };
}

// ---- my neighbour's tornado: a small funnel wandering round a leaf pile; the pile melts from t0 to t0 + dur ----
function yardTornado(o = {}) {
  const h = o.h ?? 7, t0 = o.t0 ?? 0, dur = o.dur ?? 6, group = new THREE.Group();
  const f = wxFunnel(h, 0.3, 2.2, 12, 0.5); group.add(f.g);
  const pile = mesh(new THREE.SphereGeometry(1.8, 24, 10, 0, 6.283, 0, Math.PI / 2), plastic('#d77a2a', { roughness: 0.9 }), 0, 0, 0, group);
  const PAL = ['#e8762b', '#f2b134', '#d9452b', '#a8c43a', '#c9622a', '#f29a2e'], NP = 70, NF = 90;
  const lying = wxInst(WX.leaf, WX.thin, NP, PAL), flying = wxInst(WX.leaf, WX.thin, NF, PAL); group.add(lying, flying);
  const L = [...Array(NP)].map((_, i) => { const a = hash(i * 1.3 + 2) * 6.283, r = Math.sqrt(hash(i * 2.7 + 2)); return [Math.cos(a) * r * 1.75, Math.sin(a) * r * 1.75, Math.sqrt(1 - r * r) * 1.8, hash(i * 5.9) * 6]; });
  const foot = t => [1.7 * Math.sin(t * 1.1), 0.9 * Math.sin(t * 1.9 + 1)];   // the funnel foot circles the pile
  return {
    group,
    update(t) {
      const k = clamp((t - t0) / dur), sc = 1 - 0.8 * k, [bx, bz] = foot(t);
      f.g.position.set(bx, 0, bz); f.update(t);
      pile.scale.set(sc, 0.7 * sc, sc); pile.visible = sc > 0.21;   // a heap, not a pancake
      L.forEach(([x, z, y, r], i) => wxSet(lying, i, x * sc, y * sc * 0.7 + 0.04, z * sc, hash(i * 7.3) < k ? 0 : 1.3, -1.4 + 0.3 * Math.sin(r), r));
      for (let i = 0; i < NF; i++) {   // pile -> spiral up round the funnel -> flung out at the top, shrinking
        const u = wxFract(hash(i * 1.9 + 4) + t * 0.42 * (0.8 + 0.4 * hash(i * 2.3))), a0 = hash(i * 3.1) * 6.283, s = 1.3 * (0.7 + 0.6 * hash(i * 4.4));
        let x, y, z;
        if (u < 0.12) { const e = smooth(u / 0.12), [ox, oz] = f.off(0.3, t); x = lerp(Math.cos(a0) * 1.4 * sc, bx + ox + Math.cos(a0 + t * 6) * 0.6, e); z = lerp(Math.sin(a0) * 1.4 * sc, bz + oz + Math.sin(a0 + t * 6) * 0.6, e); y = lerp(0.3, 0.6, e); }
        else if (u < 0.85) { const e = (u - 0.12) / 0.73; y = 0.3 + e * h; const a = a0 + t * 6 + e * 9, r = f.rAt(y) * 1.2 + 0.2, [ox, oz] = f.off(y, t); x = bx + ox + Math.cos(a) * r; z = bz + oz + Math.sin(a) * r; }
        else { const e = (u - 0.85) / 0.15, a = a0 + t * 6 + 9, [ox, oz] = f.off(h, t), r = f.rAt(h) * 1.2 + 0.2 + e * 5; y = h + 0.3 + e * 1.5 - e * e * 3; x = bx + ox + Math.cos(a) * r; z = bz + oz + Math.sin(a) * r; }
        wxSet(flying, i, x, y, z, u > 0.85 ? s * (1 - (u - 0.85) / 0.15) : s, t * 4 + i, t * 3 + i * 0.5, 0);
      }
      lying.instanceMatrix.needsUpdate = flying.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---- picture day: tripod camera (looks along +z) + an A-frame sign beside it ----
function photographer() {
  const group = new THREE.Group(), rig = new THREE.Group(), F = [];
  rig.position.y = 4.3; group.add(rig);
  const k = plastic('#2b2f36', { roughness: 0.5 });
  for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283 + Math.PI; wxStick(V3(0, 4.3, 0), V3(Math.sin(a) * 1.4, 0, Math.cos(a) * 1.4), 0.06, k, group); }
  rbox(1.5, 1.0, 0.9, k, 0, 0.55, 0, rig, 0.12);
  cyl(0.36, 0.42, 0.7, plastic('#1b1d22', { roughness: 0.4 }), 0.15, 0.5, 0.75, rig, 24).rotation.x = Math.PI / 2;
  cyl(0.28, 0.28, 0.05, plastic('#3681f0', { roughness: 0.15 }), 0.15, 0.5, 1.11, rig, 24).rotation.x = Math.PI / 2;
  rbox(0.6, 0.4, 0.42, plastic('#e9eaee'), -0.35, 1.25, 0.1, rig, 0.06);
  const lamp = new THREE.MeshBasicMaterial({ color: '#cfd5de' });
  const flashFace = mesh(new THREE.PlaneGeometry(0.46, 0.27), lamp, -0.35, 1.25, 0.32, rig); flashFace.castShadow = false; wxGlow(flashFace);
  wxGlow(ball(0.07, new THREE.MeshBasicMaterial({ color: '#ff3b30' }), 0.55, 0.85, 0.46, rig));
  // flash = 4-branch star (FORMAT_SPEC §10.6): a white halo vanished on a bright day scene, a yellow star with a white core reads on any
  const star = new THREE.Sprite(new THREE.SpriteMaterial({ fog: false, depthTest: false, map: canTex(256, 256, (c, w) => {
    const pts = (r0, r1) => { c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? r1 : r0; c.lineTo(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r); } c.closePath(); };
    pts(124, 22); c.fillStyle = '#ffd23a'; c.fill(); pts(84, 14); c.fillStyle = '#fff6b0'; c.fill();
    const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, 40); g.addColorStop(0, '#ffffff'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, w);
  }) }));
  star.position.set(-0.35, 1.25, 0.6); star.renderOrder = 3; rig.add(wxGlow(star));
  // A-frame sign
  const sign = new THREE.Group(); sign.position.set(-3.4, 0, 0.8); sign.rotation.y = 0.25; group.add(sign);
  const tex = wxTex(680, 500, (c, w, h) => {
    wxRR(c, 8, 8, w - 16, h - 16, 44); c.fillStyle = '#2f8df5'; c.fill(); c.lineWidth = 16; c.strokeStyle = '#ffffff'; c.stroke();
    wxText(c, 'PICTURE', w / 2, 170, 140, w - 90, '#ffffff', '#132a66', 18);
    wxText(c, 'DAY', w / 2, 330, 180, w - 120, '#ffd23a', '#132a66', 20);
    c.fillStyle = '#ffd23a'; for (const [x, y, r] of [[70, 420, 22], [610, 420, 22], [600, 70, 16]]) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.fill(); }
  });
  const board = new THREE.Group(); board.position.y = 2.6; board.rotation.x = -0.14; sign.add(board);
  rbox(3.5, 2.6, 0.14, plastic('#fbfbf6'), 0, 0, 0, board, 0.05);
  const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, envMapIntensity: 0.4 });
  mesh(new THREE.PlaneGeometry(3.4, 2.5), face, 0, 0, 0.075, board).castShadow = false;
  const back = board.clone(); back.position.z = -0.38; back.rotation.set(0.14, Math.PI, 0); sign.add(back);   // A-frame: same face on the back
  const wood = plastic('#c58a4a');
  for (const s of [-1, 1]) for (const z of [0.45, -0.85]) wxStick(V3(s * 1.55, 4.0, -0.2), V3(s * 1.65, 0, z), 0.07, wood, sign);
  return {
    group, rig, sign,
    flash(t0) { F.push(t0); return this; },
    update(t) {
      let v = 0, u = 0; for (const f of F) if (t >= f && t < f + 0.25) { u = (t - f) / 0.25; v = 1 - u; }
      lamp.color.set(v > 0 ? '#ffffff' : '#cfd5de'); star.visible = v > 0;
      star.scale.setScalar(4.5 * Math.sin(Math.PI * Math.min(1, u * 1.6 + 0.15))); star.material.rotation = 0.6 * u;
    },
  };
}

// ---- sunshine bought for picture day: additive cone from the sky onto a group (origin = centre of the lit spot) ----
function sunBeam(o = {}) {
  const r = o.r ?? 4.5, h = o.h ?? 30, t0 = o.t0 ?? -1e9, lean = o.lean ?? [SUN_DIR.x * 0.35, SUN_DIR.z * 0.35], group = new THREE.Group();
  const geo = new THREE.CylinderGeometry(r * 0.4, r, h, 48, 1, true).translate(0, h / 2, 0), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + y * lean[0]); p.setZ(i, p.getZ(i) + y * lean[1]); }
  geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    uniforms: { color: { value: col('#fff1b8') }, k: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vN, vV; varying float vY; void main(){ vY = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    // even shaft with soft sides (a centre-bright cone read as haze over the whole frame); front + back faces add up
    fragmentShader: 'uniform vec3 color; uniform float k; varying vec3 vN, vV; varying float vY; void main(){ float f = smoothstep(0.05, 0.5, abs(dot(normalize(vN), normalize(vV)))); float a = k * 0.2 * f * (1. - 0.35 * vY) * (1. - smoothstep(0.75, 1., vY)) * smoothstep(0., 0.03, vY); gl_FragColor = vec4(color * a, 1.); }',
  });
  const cone = mesh(geo, mat, 0, 0, 0, group); cone.castShadow = cone.receiveShadow = false; cone.renderOrder = 2;
  const spotMat = new THREE.MeshBasicMaterial({ map: WX_SPOT, color: '#fff0b8', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false });
  const spot = mesh(new THREE.CircleGeometry(r * 1.1, 48), spotMat, 0, 0.05, 0, group); spot.rotation.x = -Math.PI / 2; spot.castShadow = spot.receiveShadow = false;
  const N = 60, motes = wxGlow(wxInst(new THREE.IcosahedronGeometry(0.06, 0), new THREE.MeshBasicMaterial({ color: '#fff7d6' }), N)); group.add(motes);
  const light = new THREE.SpotLight('#fff0c8', 0, 0, Math.atan(r * 1.15 / h), 0.6, 0);
  light.position.set(lean[0] * h, h, lean[1] * h); group.add(light, light.target);
  return {
    group, light,
    update(t) {
      const k = smooth((t - t0) / 0.8); group.visible = k > 0;
      mat.uniforms.k.value = k; spotMat.opacity = 0.6 * k; light.intensity = (o.light ?? 2.5) * k;
      for (let i = 0; i < N; i++) {
        const y = wxFract(hash(i * 1.1) + t * 0.05 * (0.6 + 0.8 * hash(i * 2.2))) * h * 0.55, a = hash(i * 3.3) * 6.283 + t * 0.25, rr = Math.sqrt(hash(i * 4.4)) * lerp(r, r * 0.4, y / h) * 0.85;
        wxSet(motes, i, Math.cos(a) * rr + y * lean[0], y + 0.3, Math.sin(a) * rr + y * lean[1], k * (0.6 + 0.6 * Math.abs(Math.sin(t * 2.5 + i))));
      }
      motes.instanceMatrix.needsUpdate = true;
    },
  };
}
