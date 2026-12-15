// ---------- camera (FORMAT_SPEC §7.2): one framing per shot, one smoothstep over the whole shot, always moving; captions (§8) ----------
// shot: {t0, t1, at:[x,y,z], dist, yaw, pitch, fov?, move?, amt?, roll?, follow?}
//   yaw 0 = camera on +z looking at -z; pitch > 0 = camera above the target.
//   move: push (default) | pushDrift | punch | craneUp | craneDown | truck | orbit | pull | reveal | opener | static
//   amt scales the move (1 = the refs' median). The focal length never changes inside a shot: the camera moves (dolly), no zoom.
const sph = (at, d, yaw, pitch) => V3(at[0] + d * Math.sin(yaw) * Math.cos(pitch), at[1] + d * Math.sin(pitch), at[2] + d * Math.cos(yaw) * Math.cos(pitch));
// Cinematic camera upgrade: every shot can FLY. `path` = waypoints [{at, dist, yaw, pitch, fov?, roll?}] flown with a Catmull-Rom curve
// (one long take that moves through the scene instead of cut -> zoom -> cut), more moves (arc, sweep, rise, dive, spiral, through),
// a handheld sway on everything (sh.sway, default 0.5, 0 = locked off) and an optional fov breath (fov0 -> fov1).
//   path eases: sh.ease 'smooth' (default) | 'linear' | 'inout' (stronger) | 'out'.  Waypoints may carry u (0..1) to time them.
const catmull = (a, b, c, d, u) => 0.5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
const angLerp = (a, b, k) => a + (b - a) * k;
function pathAt(P, u) {
  const n = P.length; if (n === 1) return P[0];
  const us = P.map((w, i) => w.u ?? i / (n - 1)); let i = 0; while (i < n - 2 && u > us[i + 1]) i++;
  const k = clamp((u - us[i]) / Math.max(1e-6, us[i + 1] - us[i])), g = j => P[clamp(j, 0, n - 1)];
  const f = (key, def = 0) => catmull(g(i - 1)[key] ?? def, g(i)[key] ?? def, g(i + 1)[key] ?? def, g(i + 2)[key] ?? def, k);
  const v = j => g(j).at, at = [0, 1, 2].map(c => catmull(v(i - 1)[c], v(i)[c], v(i + 1)[c], v(i + 2)[c], k));
  const fov = [0, 1, 2, 3].every(j => g(i + j - 1).fov !== undefined) || P.some(w => w.fov !== undefined) ? f('fov', 60) : undefined;
  return { at, dist: f('dist', 20), yaw: f('yaw'), pitch: f('pitch'), roll: f('roll'), fov };
}
const NOISE = (t, f, p) => Math.sin(t * f + p) + 0.6 * Math.sin(t * f * 2.13 + p * 1.7) + 0.35 * Math.sin(t * f * 3.7 + p * 2.9);
function shotCam(sh, t) {
  window.__t = t;
  const dur = Math.max(0.01, sh.t1 - sh.t0), uu = clamp((t - sh.t0) / dur), a = sh.amt ?? 1;
  const e = sh.ease === 'linear' ? uu : sh.ease === 'inout' ? smooth(smooth(uu)) : sh.ease === 'out' ? easeOut(uu) : smooth(uu);
  let d = sh.dist, yaw = sh.yaw || 0, pitch = sh.pitch || 0, at = [...(sh.at ?? [0, 0, 0])], lift = 0, side = 0, aim = 0, fwd = 0, roll0 = 0, fov = sh.fov || 60;
  if (sh.path) { const q = pathAt(sh.path, e); d = q.dist; yaw = q.yaw; pitch = q.pitch; at = q.at; roll0 = q.roll || 0; if (q.fov !== undefined) fov = q.fov; }
  const dir = sh.dir ?? 1;
  switch (sh.move || (sh.path ? 'static' : 'push')) {
    case 'push': d /= 1 + 0.12 * a * e; break;
    case 'pushDrift': d /= 1 + 0.10 * a * e; side = lerp(-1, 1, e) * 0.06 * d * dir; break;
    case 'punch': { const k = smooth(clamp((t - sh.t0) / Math.min(1.0, dur))); d /= 1 + 0.38 * a * k + 0.05 * Math.max(0, t - sh.t0 - 1.0); break; }
    case 'craneUp': lift = lerp(-1, 1, e) * 0.10 * d * a; aim = lift * 0.55; d /= 1 + 0.04 * e; break;
    case 'craneDown': lift = lerp(1, -1, e) * 0.10 * d * a; aim = lift * 0.55; d /= 1 + 0.04 * e; break;
    case 'truck': side = lerp(-1, 1, e) * 0.14 * d * a * dir; break;
    case 'orbit': yaw += lerp(-1, 1, e) * 0.12 * a * dir; d /= 1 + 0.04 * e; break;
    case 'pull': d *= 1 + 0.10 * a * e; break;
    case 'reveal': d *= 1 + 0.30 * a * e; lift = e * 0.18 * sh.dist * a; aim = lift * 0.3; break;
    case 'opener': fwd = e * 0.16 * d * a; break;
    case 'static': d /= 1 + 0.01 * e; break;
    // ---- new cinematic moves (all parallax: the camera travels AND turns, so the background slides) ----
    case 'arc': yaw += lerp(-0.5, 0.5, e) * a * dir; d /= 1 + 0.07 * a * e; lift = lerp(-0.02, 0.04, e) * d * a; break;             // wide orbit round the subject
    case 'arcPush': yaw += lerp(-0.35, 0.3, e) * a * dir; d /= 1 + 0.28 * a * e; break;                                            // orbit while closing in
    case 'sweep': side = lerp(-1, 1, e) * 0.30 * d * a * dir; yaw += lerp(0.18, -0.18, e) * a * dir; d /= 1 + 0.06 * e; break;     // long lateral track, keeps looking at the subject
    case 'rise': lift = lerp(-0.08, 0.28, e) * d * a; aim = lift * 0.35; pitch += lerp(-0.05, 0.12, e) * a; d /= 1 + 0.10 * e; break;     // boom up and tilt down
    case 'dive': lift = lerp(0.3, -0.04, e) * d * a; aim = lift * 0.4; pitch += lerp(0.14, -0.02, e) * a; d /= 1 + 0.16 * e; break;      // swoop down toward the subject
    case 'spiral': yaw += lerp(-0.45, 0.45, e) * a * dir; lift = lerp(-0.04, 0.16, e) * d * a; aim = lift * 0.4; d /= 1 + 0.16 * e; break;
    case 'through': fwd = e * 0.42 * d * a; yaw += lerp(0.1, -0.1, e) * dir; break;                                                // glide forward past/into the set
    case 'drift': side = Math.sin(e * Math.PI) * 0.05 * d * dir; lift = Math.sin(e * Math.PI) * 0.015 * d; d /= 1 + 0.05 * e; break; // slow float, ends where it started laterally
  }
  if (sh.follow) { const p = sh.follow.root.position, o = sh.fo || [0, 2.6, 0]; at = [p.x + o[0], p.y + o[1], p.z + o[2]]; }
  // handheld: slow noise on yaw / pitch / roll / position, pure function of t
  const sw = sh.sway ?? 0.5;
  if (sw) { yaw += sw * 0.0035 * NOISE(t, 1.1, 1.3); pitch += sw * 0.0028 * NOISE(t, 0.9, 4.1); roll0 += sw * 0.0022 * NOISE(t, 0.7, 2.2); lift += sw * 0.004 * d * NOISE(t, 1.3, 7.7); side += sw * 0.004 * d * NOISE(t, 0.8, 5.5); }
  const pos = sph(at, d, yaw, pitch);
  const look = V3(...at);
  if (fwd) { const f = look.clone().sub(pos).setY(0).normalize().multiplyScalar(fwd); pos.add(f); look.add(f); }
  if (side) { const r = V3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(side); pos.add(r); look.add(r); }
  pos.y += lift; look.y += aim;
  const roll = roll0 + (sh.roll || 0) * lerp(-1, 1, e);
  cam.position.copy(pos); cam.up.set(Math.sin(roll), Math.cos(roll), 0); cam.lookAt(look);
  if (sh.fov0 !== undefined) fov = lerp(sh.fov0, sh.fov1 ?? sh.fov0, e);
  cam.fov = fov; cam.near = clamp(d * 0.03, 0.02, 2.0); cam.far = 2500; cam.updateProjectionMatrix();
  sky.position.copy(cam.position);
  aimSun(look, Math.max(10, d * 1.1 + (sh.shadowPad || 0)));
}

// ---- captions: 1 word, #E2FE00, Poppins Bold 90 px, black 9 px outline, soft shadow, elastic pop stretched over the word ----
const ov = document.getElementById('ov'); ov.width = VW; ov.height = VH; const og = ov.getContext('2d');
const CAP = { size: 90, base: 1425, pivot: 1402, fill: '#E2FE00', stroke: 18, shadow: 'rgba(0,0,0,0.38)', sx: 10, sy: 10, blur: 5, up: 1.4 };
const popScale = u => { u = clamp(u); return 1 - Math.exp(-u / 0.1252) * (Math.cos(20.643 * u) - 0.3181 * Math.sin(20.643 * u)); };
const capCache = new Map();
function capImage(text) {   // the word drawn once at x1.4 (outline + shadow scale with the pop, like the refs)
  if (capCache.has(text)) return capCache.get(text);
  const k = CAP.up * S, c = document.createElement('canvas'), g = c.getContext('2d');
  g.font = `700 ${CAP.size * k}px Poppins`;
  let w = g.measureText(text).width; const maxW = 980 * S * CAP.up;
  const fs = w > maxW ? CAP.size * k * maxW / w : CAP.size * k; g.font = `700 ${fs}px Poppins`; w = g.measureText(text).width;
  const pad = (CAP.stroke + CAP.sx + CAP.blur * 3) * k;
  c.width = Math.ceil(w + 2 * pad); c.height = Math.ceil(fs * 1.6 + 2 * pad);
  const base = pad + fs * 1.1;                                  // baseline inside the canvas
  g.font = `700 ${fs}px Poppins`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; g.lineCap = 'round';
  g.shadowColor = CAP.shadow; g.shadowOffsetX = CAP.sx * k; g.shadowOffsetY = CAP.sy * k; g.shadowBlur = CAP.blur * k;
  g.lineWidth = CAP.stroke * k; g.strokeStyle = '#000'; g.strokeText(text, c.width / 2, base);
  g.shadowColor = 'transparent'; g.fillStyle = CAP.fill; g.fillText(text, c.width / 2, base);
  const img = { c, ox: c.width / 2, oy: base - (CAP.base - CAP.pivot) * k };   // pivot = baseline - 23 px
  capCache.set(text, img); return img;
}
function drawCaption(cap, t) {   // cap = {w, t0, t1next, hideAt}
  og.clearRect(0, 0, VW, VH);
  if (!cap || !cap.w || t >= cap.hideAt) return;
  const sc = popScale((t - cap.t0) / Math.max(0.05, cap.t1next - cap.t0)) / CAP.up;
  if (sc <= 0.001) return;
  const im = capImage(cap.w);
  og.save(); og.translate(540 * S, CAP.pivot * S); og.scale(sc, sc); og.drawImage(im.c, -im.ox, -im.oy); og.restore();
}
// words [{w,t0,t1}] -> captions [{w, t0, t1next, hideAt}]: lowercase except "I" and proper nouns, punctuation out, "$1,000" kept,
// "$1 million" grouped. A word stays up until the next one; before a pause >= 0.5 s it hides 4 frames early.
function captionWords(words, end) {
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const raw = words[i].w, prev = i ? words[i - 1].w : '.';
    let w = raw.replace(/[^\p{L}\p{N}'’$,.]/gu, '').replace(/[.,](?!\d)/g, '');
    if (!w) continue;
    const sentenceStart = /[.!?]["”]?$/.test(prev);
    const proper = /^\p{Lu}/u.test(w) && !sentenceStart;
    if (!(w === 'I' || /^I['’]/.test(w) || proper)) w = w.toLowerCase();
    const nx = (words[i + 1]?.w || '').toLowerCase().replace(/[^a-z]/g, '');
    if (/^\$?\d/.test(w) && /^(thousand|million|billion)$/.test(nx)) { w += ' ' + nx; i++; }
    out.push({ w, t0: words[i].t0, t1: words[i].t1 });
  }
  for (let i = 0; i < out.length; i++) {
    const nx = out[i + 1]; out[i].t1next = nx ? nx.t0 : end;
    out[i].hideAt = nx && nx.t0 - out[i].t1 >= 0.5 ? nx.t0 - 4 / 60 : 1e9;
  }
  if (out.length) out[0].t0 = Math.min(out[0].t0, 1 / 60);   // first word from frame 1
  return out;
}
function captionAt(caps, t) { let c = null; for (const k of caps) { if (k.t0 <= t) c = k; else break; } return c; }

// word lookup: W('phrase', n) -> onset of the n-th (1-based) occurrence of the phrase in the narration
let WORDS = [];
const norm = s => s.toLowerCase().replace(/[^a-z0-9' ]/g, '').trim();
function W(phrase, n = 1, end = false) {
  const p = norm(phrase).split(/\s+/), ws = WORDS.map(w => norm(w.w));
  let hit = 0;
  for (let i = 0; i + p.length <= ws.length; i++) {
    if (p.every((x, j) => ws[i + j] === x) && ++hit === n) return end ? WORDS[i + p.length - 1].t1 : WORDS[i].t0;
  }
  throw new Error('W: phrase not found: ' + phrase + ' #' + n);
}
// sentence starts (cut points): onset of the first word of every sentence
const sentenceStarts = () => WORDS.filter((w, i) => i === 0 || /[.!?]["”]?$/.test(WORDS[i - 1].w)).map(w => w.t0);
