// ---------- 60_library.js: "In this town, the library charges by the word": an open-front library set on the town-hall plaza ----------
// Local frame: origin = middle of the open front on the floor, +z toward the street (camera side), room x -15..15, z -18..0, walls 14 high.
// Visual-only test: words.json timings are ESTIMATES (no voice yet).
const LIB_P = [148, G, -4], LIB_RY = -Math.PI / 2;
const LP = (lx, ly, lz) => V3(LIB_P[0] - lz, LIB_P[1] + ly, LIB_P[2] + lx);   // local -> world (group rotated -90 deg about y)
const LA = (lx, lz, ly = 0.25) => { const p = LP(lx, ly, lz); return [p.x, p.y, p.z]; };
const LIB = new THREE.Group(); LIB.position.set(...LIB_P); LIB.rotation.y = LIB_RY; scene.add(LIB);
const lm = (c, o = {}) => plastic(c, o);
const L_WOOD = richMat('wood', ['#c58a56', '#8a5230', 4], 1, 1, { bump: 0.4 }), L_WOOD2 = richMat('wood', ['#8f5a36', '#5e3520', 5], 1, 1, { bump: 0.5 }), L_CREAM = lm('#fff1d6'), L_TEAL = lm('#e8a838'), L_RED = lm('#d9484a'), L_NAVY = lm('#2e3a6e'), L_GOLD = lm('#f6b21b');
// floor (planks) + lb_rug
const lb_plank = richMat('wood', ['#d09560', '#9a6038', 9], 3, 2, { bump: 0.5, roughness: 0.55 });
box(32, 0.5, 20.4, lb_plank, 0, 0, -9, LIB);
box(12.6, 0.12, 8.6, richMat('carpet', ['#a8323a', '#f4d58a'], 1, 1, { bump: 0.3, roughness: 0.95 }), 0, 0.31, -6.5, LIB);
// walls
const wallTex = richMat('wallpaper', ['#efd9b0', '#dcbf84'], 5, 2.5, { bump: 0.25, roughness: 0.9 });
box(31, 14, 0.9, wallTex, 0, 7.2, -18.2, LIB);
for (const s of [-1, 1]) box(0.9, 14, 19.4, wallTex, s * 15.6, 7.2, -9, LIB);
// wainscot panelling + baseboard + crown moulding all round
{ const pan = richMat('wood', ['#7a4a2c', '#4e2c18', 3], 3, 1, { bump: 0.5 });
  box(31, 3.2, 0.4, pan, 0, 1.9, -17.55, LIB); box(31, 0.35, 0.6, L_WOOD2, 0, 3.6, -17.5, LIB); box(31, 0.5, 0.6, L_WOOD2, 0, 0.45, -17.5, LIB); box(31, 0.6, 0.7, L_WOOD2, 0, 13.7, -17.5, LIB);
  for (const sx of [-1, 1]) { box(0.4, 3.2, 19.4, pan, sx * 15.05, 1.9, -9, LIB); box(0.5, 0.35, 19.4, L_WOOD2, sx * 15.0, 3.6, -9, LIB); box(0.6, 0.6, 19.4, L_WOOD2, sx * 15.0, 13.7, -9, LIB); } }
// tall arched windows on the side walls with warm daylight panes
for (const sx of [-1, 1]) for (const z of [-5, -13]) { const w = new THREE.Group(); w.position.set(sx * 15.12, 8.4, z); w.rotation.y = -sx * Math.PI / 2; LIB.add(w);
  box(3.4, 5.4, 0.2, lm('#ffe9b8', { emissive: '#ffd990', emissiveIntensity: 0.55 }), 0, 0, 0, w).userData = {}; for (const [ww, hh, x, y] of [[3.8, 0.3, 0, 2.8], [3.8, 0.3, 0, -2.8], [0.3, 5.8, -1.85, 0], [0.3, 5.8, 1.85, 0], [0.18, 5.4, 0, 0], [3.4, 0.18, 0, 0]]) box(ww, hh, 0.4, L_WOOD2, x, y, 0.1, w); }
// front: two pillars + lintel with the sign
for (const s of [-1, 1]) { rbox(2.2, 14.4, 2.2, L_CREAM, s * 14.6, 7.2, 0.4, LIB); rbox(3, 0.8, 3, L_WOOD2, s * 14.6, 0.5, 0.4, LIB); rbox(3, 0.8, 3, L_WOOD2, s * 14.6, 14.2, 0.4, LIB); }
rbox(31, 3.6, 1.6, L_NAVY, 0, 15.2, 0.4, LIB); rbox(32, 0.7, 2.2, L_WOOD2, 0, 17.2, 0.4, LIB);
const lb_signTexL = wxTex(1024, 140, (g, w, h) => { g.fillStyle = '#2e3a6e'; g.fillRect(0, 0, w, h); wxText(g, 'TOWN LIBRARY', w / 2, h / 2, 96, 960, '#ffd23f', '#14183a', 10); });
mesh(new THREE.PlaneGeometry(26, 3.5), new THREE.MeshStandardMaterial({ map: lb_signTexL, roughness: 0.6 }), 0, 15.2, 1.22, LIB);
// price board on the back wall: header + 3 rows, one lit at a time
const lb_BOARD = { row: -1 };
const lb_boardDraw = row => (g, w, h) => {
  g.fillStyle = '#17306e'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f6b21b'; g.lineWidth = 14; g.strokeRect(12, 12, w - 24, h - 24);
  wxText(g, 'LIBRARY RATES', w / 2, 92, 92, 900, '#ffd23f'); wxText(g, 'PRICE PER WORD', w / 2, 176, 56, 800, '#9fd4ff');
  [['WHISPER', '$5'], ['SNEEZE', '$10'], ['LAUGH', '$100']].forEach(([a, b], i) => {
    const y = 250 + i * 150; g.fillStyle = i === row ? '#ffd23f' : 'rgba(255,255,255,0.08)'; wxRR(g, 60, y, w - 120, 124, 24); g.fill();
    g.textAlign = 'left'; g.font = '700 84px Poppins'; g.fillStyle = i === row ? '#17306e' : '#fff'; g.textBaseline = 'middle'; g.fillText(a, 100, y + 66);
    g.textAlign = 'right'; g.fillText(b, w - 100, y + 66);
  });
};
const lb_boardTex = wxTex(1024, 768, lb_boardDraw(-1));
mesh(new THREE.PlaneGeometry(11, 8.25), new THREE.MeshStandardMaterial({ map: lb_boardTex, roughness: 0.5, emissive: '#ffffff', emissiveMap: lb_boardTex, emissiveIntensity: 0.25 }), 0, 8.3, -17.65, LIB);
const lb_setBoard = r => { if (r !== lb_BOARD.row) { lb_BOARD.row = r; wxRedraw(lb_boardTex, lb_boardDraw(r)); } };
// shelves with instanced books
const lb_BOOKS = [], lb_BCOL = ['#e8453c', '#2f7fe8', '#2bb673', '#f6b21b', '#8a5ae0', '#ef6aa8', '#22b8d8', '#ff8a3c', '#f4f0e6'];
function lb_shelf(x, z, ry, w, h) {   // origin on the floor, front toward local +z (rotated by ry), books along the front
  const g = new THREE.Group(); g.position.set(x, 0.25, z); g.rotation.y = ry; LIB.add(g);
  box(w, h, 0.3, L_WOOD2, 0, h / 2, -0.95, g); for (const sx of [-1, 1]) box(0.35, h, 2.2, L_WOOD2, sx * (w / 2 - 0.17), h / 2, 0, g); box(w, 0.4, 2.2, L_WOOD2, 0, h, 0, g); const lv = 5;
  for (let i = 0; i < lv; i++) {
    const y = 0.5 + i * (h - 0.8) / lv; box(w - 0.6, 0.18, 2.0, L_WOOD, 0, y, 0, g);
    let px = -w / 2 + 0.5, k = i * 17 + x * 3;
    while (px < w / 2 - 0.9) { const bw = 0.35 + hash(k++) * 0.45, bh = 1.2 + hash(k * 2.3) * 0.7; lb_BOOKS.push([g, px + bw / 2, y + 0.09 + bh / 2, -0.05, bw, bh, 1.5, lb_BCOL[Math.floor(hash(k * 5.1) * lb_BCOL.length)]]); px += bw + 0.03; }
  }
  return g;
}
lb_shelf(-9.5, -16.9, 0, 9, 12); lb_shelf(9.5, -16.9, 0, 9, 12); lb_shelf(-14.3, -9, Math.PI / 2, 12, 9); lb_shelf(14.3, -9, -Math.PI / 2, 12, 9);
{
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.7, envMapIntensity: 0.4 }), lb_BOOKS.length); im.castShadow = true; im.frustumCulled = false;
  LIB.updateMatrixWorld(true);
  const m4 = new THREE.Matrix4(), _p = V3(), _q = new THREE.Quaternion(), _s = V3(), _w = V3();
  lb_BOOKS.forEach(([g, x, y, z, w, h, d, c], i) => { g.updateMatrixWorld(true); _p.set(x, y, z); _s.set(w, h, d); m4.compose(_p, _q.identity(), _s); m4.premultiply(g.matrixWorld); im.setMatrixAt(i, m4); im.setColorAt(i, col(c)); });
  scene.add(im);
}
// circulation lb_desk
const lb_desk = new THREE.Group(); lb_desk.position.set(0, 0.25, -11); LIB.add(lb_desk);
rbox(14, 2.6, 3.2, L_WOOD2, 0, 1.3, 0, lb_desk); rbox(14.8, 0.4, 3.8, L_WOOD, 0, 2.8, 0.1, lb_desk); box(13, 0.15, 0.1, L_GOLD, 0, 1.9, 1.62, lb_desk);
rbox(1.6, 0.5, 1.2, L_RED, -4, 3.25, 0.1, lb_desk); rbox(1.6, 0.4, 1.2, L_TEAL, -4, 3.7, 0.1, lb_desk);   // stamp pad + book stack
const lb_bell = mesh(new THREE.SphereGeometry(0.7, 16, 8, 0, 7, 0, 1.57), lm('#e8b54a', { metalness: 1, roughness: 0.3 }), 4.5, 3.0, 0.4, lb_desk);
// "SHHH" poster + clock
const lb_shhh = wxTex(512, 640, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8453c'; g.fillRect(24, 24, w - 48, h - 48); wxText(g, 'SHHH!', w / 2, 250, 150, 440, '#fff'); wxText(g, 'ONE WORD', w / 2, 400, 78, 440, '#ffd23f'); wxText(g, 'AT A TIME', w / 2, 490, 78, 440, '#ffd23f'); });
mesh(new THREE.PlaneGeometry(4.2, 5.25), new THREE.MeshStandardMaterial({ map: lb_shhh, roughness: 0.6 }), -11.2, 8.5, -17.65, LIB);
const lb_clk = new THREE.Group(); lb_clk.position.set(11.2, 9.6, -17.6); LIB.add(lb_clk);
cyl(1.6, 1.6, 0.3, lm('#ffffff'), 0, 0, 0, lb_clk).rotation.x = Math.PI / 2; for (const [l, r] of [[1.1, 0.6], [0.8, 3.9]]) { const h = box(0.16, l, 0.1, lm('#1c1c24'), 0, 0, 0.22, lb_clk); h.geometry.translate(0, l / 2, 0); h.rotation.z = r; }
// hanging lamps
for (const x of [-11, 11]) { cyl(0.04, 0.04, 2, lm('#333'), x, 13, -12, LIB); cyl(0.5, 1.8, 1.2, lm('#e8a838'), x, 11.8, -12, LIB); }
// speech lb_bubble over the hero's head: a golden "1 WORD" tile (glows, pops in near the end)
const lb_bubTex = wxTex(512, 256, (g, w, h) => { g.fillStyle = '#ffe23a'; wxRR(g, 10, 10, w - 20, h - 50, 40); g.fill(); g.beginPath(); g.moveTo(230, h - 42); g.lineTo(256, h - 6); g.lineTo(290, h - 42); g.fill(); g.lineWidth = 12; g.strokeStyle = '#c98a00'; wxRR(g, 10, 10, w - 20, h - 50, 40); g.stroke(); wxText(g, '1 WORD', w / 2, 100, 96, 420, '#7a4a00'); });
const lb_bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: lb_bubTex, fog: false })); lb_bubble.scale.set(5.6, 2.8, 1); lb_bubble.layers.enable(GLOW_LAYER); scene.add(lb_bubble);

const PROPS = [];
PROPS.push({ update(t) { const k = popScale((t - T_BUB) / 0.55); lb_bubble.visible = k > 0.002; lb_bubble.scale.set(5.6 * Math.max(k, 0.002), 2.8 * Math.max(k, 0.002), 1); lb_bubble.position.set(...HERO_HEAD).y += 0.1 * Math.sin(t * 3); } });
