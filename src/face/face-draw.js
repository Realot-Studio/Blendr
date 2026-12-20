// Procedural face painter. Pure Canvas2D (no Babylon), so it can draw the in-scene decal, the panel thumbnails and the MCP previews.
// Coordinates are face units: the canvas spans -1..1 on both axes (y grows downward). Everything is parametric:
// an eye/brow/mouth STYLE decides the artwork, the numeric pose values decide how strongly each part acts.
const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
let PX = 256; // canvas pixels per face unit (only used where Canvas2D wants pixels, e.g. shadowBlur)

/* ------------------------------------------------------------------ colour helpers */
function rgbOf(hex) {
  let h = String(hex || '#000').replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = rgb => '#' + rgb.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const A = rgbOf(a), B = rgbOf(b); return toHex(A.map((v, i) => lerp(v, B[i], t))); };
const lighten = (c, t) => mix(c, '#ffffff', t);
const darken = (c, t) => mix(c, '#000000', t);
const alpha = (c, a) => { const [r, g, b] = rgbOf(c); return `rgba(${r},${g},${b},${clamp(a, 0, 1)})`; };

/* ------------------------------------------------------------------ path helpers */
const ell = (c, x, y, rx, ry, rot = 0) => { c.beginPath(); c.ellipse(x, y, Math.max(1e-4, rx), Math.max(1e-4, ry), rot, 0, TAU); };
function heartPath(c, x, y, s) {
  c.beginPath();
  c.moveTo(x, y + s * 0.95);
  c.bezierCurveTo(x - s * 1.5, y + s * 0.05, x - s * 0.95, y - s * 1.0, x, y - s * 0.38);
  c.bezierCurveTo(x + s * 0.95, y - s * 1.0, x + s * 1.5, y + s * 0.05, x, y + s * 0.95);
  c.closePath();
}
function starPath(c, x, y, R, r, n = 5, rot = -Math.PI / 2) {
  c.beginPath();
  for (let i = 0; i < n * 2; i++) { const rad = i % 2 ? r : R, a = rot + (i * Math.PI) / n; c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rad, y + Math.sin(a) * rad); }
  c.closePath();
}
function sparkPath(c, x, y, s, pinch = 0.16) {
  c.beginPath(); c.moveTo(x, y - s);
  c.quadraticCurveTo(x + s * pinch, y - s * pinch, x + s, y);
  c.quadraticCurveTo(x + s * pinch, y + s * pinch, x, y + s);
  c.quadraticCurveTo(x - s * pinch, y + s * pinch, x - s, y);
  c.quadraticCurveTo(x - s * pinch, y - s * pinch, x, y - s); c.closePath();
}
function dropPath(c, x, y, s) {
  c.beginPath(); c.moveTo(x, y - s * 1.35);
  c.bezierCurveTo(x + s * 0.2, y - s * 0.7, x + s, y - s * 0.1, x + s, y + s * 0.35);
  c.arc(x, y + s * 0.35, s, 0, Math.PI, false);
  c.bezierCurveTo(x - s, y - s * 0.1, x - s * 0.2, y - s * 0.7, x, y - s * 1.35); c.closePath();
}
const stroke = (c, w, col) => { c.lineWidth = w; c.strokeStyle = col; c.stroke(); };
const fill = (c, col) => { c.fillStyle = col; c.fill(); };
function rrect(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, y + h - r);
  c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r); c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
}
function radial(c, x, y, r0, r1, stops, fx = x, fy = y) {
  const g = c.createRadialGradient(fx, fy, r0, x, y, r1); stops.forEach(([t, col]) => g.addColorStop(t, col)); return g;
}
function vgrad(c, y0, y1, stops) { const g = c.createLinearGradient(0, y0, 0, y1); stops.forEach(([t, col]) => g.addColorStop(t, col)); return g; }
const noShadow = c => { c.shadowBlur = 0; c.shadowColor = 'transparent'; };
function glow(c, col, units) { c.shadowColor = col; c.shadowBlur = units * PX; }
/** Tapered blade from (x0,y0) (thick end, width w) to (x1,y1) (point). */
function blade(c, x0, y0, x1, y1, w, bend = 0.15) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  c.beginPath(); c.moveTo(x0 + nx * w / 2, y0 + ny * w / 2);
  c.quadraticCurveTo((x0 + x1) / 2 + nx * (w * 0.45 - L * bend * 0.3), (y0 + y1) / 2 + ny * (w * 0.45 - L * bend * 0.3), x1, y1);
  c.quadraticCurveTo((x0 + x1) / 2 - nx * (w * 0.45 + L * bend * 0.3), (y0 + y1) / 2 - ny * (w * 0.45 + L * bend * 0.3), x0 - nx * w / 2, y0 - ny * w / 2);
  c.closePath();
}
// deterministic pseudo random so a face never "shimmers" between redraws
const rnd = seed => { let s = seed * 9301 + 49297; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); };

/* ================================================================== EYES */
// E: {c, o (outward sign: -1 left of screen, +1 right), r, open, lx, ly (look offset), pupil, ink, iris, sclera, accent, lw, side}
// Styles flagged `closed` ignore blink; every other style falls back to a relaxed closed-lid arc when open ~ 0.
const closedArc = E => { const { c, r, ink, lw } = E; c.beginPath(); c.moveTo(-r * 0.95, -r * 0.05); c.quadraticCurveTo(0, r * 0.5, r * 0.95, -r * 0.05); stroke(c, lw * 1.5, ink);
  c.beginPath(); c.moveTo(E.o * r * 0.8, r * 0.14); c.lineTo(E.o * r * 1.12, r * 0.04); stroke(c, lw * 1.0, ink); };
const lashWing = (E, y = -0.15, len = 0.42, rise = 0.22) => { const { c, r, o, ink } = E; blade(c, o * r * 0.82, r * y, o * r * (0.82 + len), r * (y - rise), E.lw * 1.35, 0.4); fill(c, ink); };

export const EYES = {
  dot: { label: 'Dot', draw(E) {
    const { c, r, ink } = E, rx = r * 0.6, ry = r * 0.98 * E.open, x = E.lx, y = E.ly;
    ell(c, x, y, rx, ry); fill(c, radial(c, x, y, 0, ry, [[0, lighten(ink, 0.18)], [1, ink]], x - rx * 0.2, y - ry * 0.25));
    noShadow(c); ell(c, x - rx * 0.28, y - ry * 0.38, rx * 0.3, rx * 0.3); fill(c, 'rgba(255,255,255,.95)');
    ell(c, x + rx * 0.3, y + ry * 0.4, rx * 0.13, rx * 0.13); fill(c, 'rgba(255,255,255,.6)');
  } },
  bead: { label: 'Glossy bead', draw(E) {
    const { c, r, ink, iris } = E, rx = r * 0.82, ry = r * 1.02 * E.open, x = E.lx, y = E.ly;
    ell(c, x, y, rx, ry); fill(c, radial(c, x, y, 0, ry * 1.1, [[0, mix(ink, iris, 0.3)], [0.55, ink], [1, darken(ink, 0.2)]], x, y + ry * 0.2));
    noShadow(c); ell(c, x, y + ry * 0.62, rx * 0.62, ry * 0.26); fill(c, alpha(lighten(iris, 0.3), 0.32));
    ell(c, x - rx * 0.32, y - ry * 0.4, rx * 0.34, ry * 0.3, -0.5); fill(c, '#fff');
    ell(c, x + rx * 0.34, y + ry * 0.28, rx * 0.15, rx * 0.15); fill(c, 'rgba(255,255,255,.9)');
    ell(c, x - rx * 0.05, y - ry * 0.74, rx * 0.1, rx * 0.06); fill(c, 'rgba(255,255,255,.55)');
  } },
  anime: { label: 'Anime', draw(E) {
    const { c, r, ink, iris, o } = E, rx = r * 0.92, ry = r * 1.18 * E.open, x = E.lx * 0.7, y = E.ly * 0.7;
    c.save(); ell(c, 0, 0, r * 0.98, ry * 1.02); c.clip();
    ell(c, x, y, rx, ry); fill(c, vgrad(c, y - ry, y + ry, [[0, darken(iris, 0.55)], [0.45, iris], [1, lighten(iris, 0.42)]]));
    ell(c, x, y + ry * 0.05, rx * 0.4 * E.pupil, ry * 0.5 * E.pupil); fill(c, darken(ink, 0.1));
    ell(c, x, y - ry * 0.62, rx * 1.0, ry * 0.5); fill(c, alpha('#000', 0.28)); // lash shadow on the iris
    ell(c, x, y + ry * 0.55, rx * 0.8, ry * 0.3); fill(c, alpha('#fff', 0.2));
    noShadow(c); ell(c, x - rx * 0.32, y - ry * 0.34, rx * 0.3, ry * 0.26); fill(c, '#fff');
    ell(c, x + rx * 0.38, y + ry * 0.3, rx * 0.14, rx * 0.14); fill(c, 'rgba(255,255,255,.92)');
    c.restore();
    c.beginPath(); c.ellipse(0, 0, r * 1.0, ry * 1.04, 0, Math.PI * 1.06, Math.PI * 1.96); stroke(c, E.lw * 2.3, ink);
    lashWing(E, -0.5, 0.36, 0.24);
    c.beginPath(); c.ellipse(0, 0, r * 0.98, ry * 1.02, 0, Math.PI * 0.18, Math.PI * 0.82); stroke(c, E.lw * 0.8, alpha(ink, 0.55));
  } },
  round: { label: 'Cartoon', draw(E) {
    const { c, r, ink } = E, rx = r * 0.9, ry = r * E.open;
    ell(c, 0, 0, rx, ry); fill(c, E.sclera); stroke(c, E.lw * 1.15, ink);
    c.save(); ell(c, 0, 0, rx, ry); c.clip();
    const pr = r * 0.4 * E.pupil, px = clamp(E.lx * 0.55, -1, 1) * (rx - pr * 0.6), py = clamp(E.ly * 0.55, -1, 1) * (ry - pr * 0.6);
    ell(c, px, py, pr, pr); fill(c, ink); noShadow(c);
    ell(c, px - pr * 0.3, py - pr * 0.35, pr * 0.32, pr * 0.32); fill(c, '#fff');
    c.restore();
  } },
  cat: { label: 'Cat', draw(E) {
    const { c, r, ink, iris, o } = E, w = r * 1.02, h = r * 0.82 * E.open;
    const shape = () => { c.beginPath(); c.moveTo(-w, r * 0.05 * 0); c.quadraticCurveTo(0, -h * 2.1, w, -h * 0.05); c.quadraticCurveTo(0, h * 1.9, -w, 0); c.closePath(); };
    shape(); fill(c, radial(c, 0, 0, 0, w, [[0, lighten(iris, 0.5)], [0.55, iris], [1, darken(iris, 0.35)]])); stroke(c, E.lw * 1.2, ink);
    c.save(); shape(); c.clip();
    ell(c, E.lx * 0.4, E.ly * 0.3, r * 0.14 * E.pupil, h * 1.1); fill(c, ink); noShadow(c);
    ell(c, E.lx * 0.4 - r * 0.12, -h * 0.35, r * 0.12, r * 0.12); fill(c, 'rgba(255,255,255,.9)'); c.restore();
    c.beginPath(); c.moveTo(o * w * 0.9, -h * 0.1); c.lineTo(o * w * 1.28, -h * 0.55); stroke(c, E.lw * 1.4, ink);
  } },
  sparkle: { label: 'Sparkle', draw(E) {
    const { c, r, ink, iris } = E, rx = r * 0.95, ry = r * 1.12 * E.open, x = E.lx * 0.5, y = E.ly * 0.5;
    ell(c, x, y, rx, ry); fill(c, vgrad(c, y - ry, y + ry, [[0, darken(iris, 0.45)], [0.5, iris], [1, lighten(iris, 0.55)]])); stroke(c, E.lw * 1.2, ink);
    ell(c, x, y, rx * 0.42 * E.pupil, ry * 0.46 * E.pupil); fill(c, ink);
    noShadow(c); glow(c, '#ffffff', 0.04);
    sparkPath(c, x - rx * 0.28, y - ry * 0.3, rx * 0.5); fill(c, '#fff');
    sparkPath(c, x + rx * 0.34, y + ry * 0.38, rx * 0.26); fill(c, 'rgba(255,255,255,.95)');
    ell(c, x + rx * 0.5, y - ry * 0.4, rx * 0.1, rx * 0.1); fill(c, 'rgba(255,255,255,.85)'); noShadow(c);
    c.beginPath(); c.ellipse(0, 0, rx * 1.03, ry * 1.03, 0, Math.PI * 1.05, Math.PI * 1.95); stroke(c, E.lw * 2, ink);
    lashWing(E, -0.5, 0.3, 0.2);
  } },
  heart: { label: 'Heart', draw(E) {
    const { c, r } = E, s = r * 0.78 * (0.55 + 0.45 * Math.min(E.open, 1.2)), col = E.accent;
    glow(c, col, 0.05); heartPath(c, 0, -s * 0.05, s); fill(c, vgrad(c, -s, s, [[0, lighten(col, 0.25)], [1, darken(col, 0.18)]])); noShadow(c); stroke(c, E.lw * 0.9, darken(col, 0.45));
    ell(c, -s * 0.46, -s * 0.38, s * 0.22, s * 0.13, -0.6); fill(c, 'rgba(255,255,255,.9)');
  } },
  star: { label: 'Star', draw(E) {
    const { c, r } = E, R = r * 1.02 * (0.6 + 0.4 * Math.min(E.open, 1.2)), col = E.accent;
    glow(c, col, 0.06); starPath(c, 0, 0, R, R * 0.46); fill(c, radial(c, 0, 0, 0, R, [[0, '#fff7c2'], [0.5, col], [1, darken(col, 0.2)]])); noShadow(c); stroke(c, E.lw * 0.8, darken(col, 0.5));
    ell(c, -R * 0.2, -R * 0.22, R * 0.12, R * 0.08, -0.6); fill(c, 'rgba(255,255,255,.85)');
  } },
  spiral: { closed: true, label: 'Spiral', draw(E) {
    const { c, r } = E; c.beginPath(); const turns = 2.6, N = 90; for (let i = 0; i <= N; i++) { const t = i / N, a = t * turns * TAU * (-E.o), rad = r * 0.94 * t; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rad, Math.sin(a) * rad); }
    stroke(c, E.lw * 1.25, E.ink);
  } },
  xx: { closed: true, label: 'X eyes', draw(E) {
    const { c, r } = E, s = r * 0.72; c.beginPath(); c.moveTo(-s, -s); c.lineTo(s, s); c.moveTo(s, -s); c.lineTo(-s, s); stroke(c, E.lw * 2.1, E.ink);
  } },
  happy: { closed: true, label: 'Happy arc ^', draw(E) {
    const { c, r } = E, k = 0.55 + 0.45 * Math.min(E.open, 1.2);
    c.beginPath(); c.moveTo(-r * 0.98, r * 0.3); c.quadraticCurveTo(0, -r * 1.55 * k, r * 0.98, r * 0.3); stroke(c, E.lw * 2.1, E.ink);
  } },
  sleepy: { closed: true, label: 'Sleepy arc u', draw(E) {
    const { c, r, o } = E, k = 0.6 + 0.4 * Math.min(E.open, 1.2);
    c.beginPath(); c.moveTo(-r * 0.98, -r * 0.2); c.quadraticCurveTo(0, r * 0.95 * k, r * 0.98, -r * 0.2); stroke(c, E.lw * 2.0, E.ink);
    for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(o * r * (0.78 + i * 0.06), r * (0.06 + i * 0.1)); c.lineTo(o * r * (1.14 + i * 0.07), r * (0.0 + i * 0.2)); stroke(c, E.lw * 0.85, E.ink); }
  } },
  squint: { closed: true, label: 'Squint > <', draw(E) {
    const { c, r, o } = E, i = -o; // inner direction
    c.beginPath(); c.moveTo(o * r * 0.8, -r * 0.7); c.lineTo(i * r * 0.7, 0); c.lineTo(o * r * 0.8, r * 0.7); stroke(c, E.lw * 2.1, E.ink);
  } },
  line: { label: 'Flat line', draw(E) {
    const { c, r, ink } = E, h = (0.05 + 0.2 * Math.min(E.open, 1.3)) * r;
    rrect(c, -r * 0.95 + E.lx * r * 0.15, -h / 2 + E.ly * r * 0.15, r * 1.9, h, h / 2); fill(c, ink);
  } },
  led: { label: 'LED', draw(E) {
    const { c, r } = E, col = E.accent, w = r * 0.98, h = r * 0.74 * Math.max(0.12, E.open), rad = Math.min(w, h) * 0.5;
    glow(c, col, 0.07); rrect(c, -w, -h, w * 2, h * 2, rad); fill(c, vgrad(c, -h, h, [[0, lighten(col, 0.35)], [1, darken(col, 0.18)]])); noShadow(c);
    c.save(); rrect(c, -w, -h, w * 2, h * 2, rad); c.clip();
    c.fillStyle = 'rgba(0,0,0,.14)'; const n = Math.max(3, Math.round(h * 12)); for (let i = 1; i < n; i += 2) c.fillRect(-w, -h + (h * 2 * i) / n, w * 2, (h * 2) / n * 0.5);
    c.restore(); const cw = w * 0.55 * E.pupil, ch = h * 0.5 * E.pupil, cx = E.lx * (w - cw) * 0.9, cy = E.ly * (h - ch) * 0.7;
    rrect(c, cx - cw, cy - ch, cw * 2, ch * 2, Math.min(cw, ch) * 0.7); fill(c, 'rgba(255,255,255,.9)');
    rrect(c, -w, -h, w * 2, h * 2, rad); stroke(c, E.lw * 0.5, lighten(col, 0.6));
  } },
  pixel: { label: '8-bit', draw(E) {
    const { c, r, ink } = E, s = r * 0.5, rows = Math.max(1, Math.round(3 * Math.min(E.open, 1.2)));
    for (let ry = 0; ry < rows; ry++) for (let cx = 0; cx < 2; cx++) { c.fillStyle = ink; c.fillRect(-s + cx * s + E.lx * s * 0.5, -(rows * s) / 2 + ry * s + E.ly * s * 0.4, s - 0.004, s - 0.004); }
    c.fillStyle = '#fff'; c.fillRect(-s + E.lx * s * 0.5, -(rows * s) / 2 + E.ly * s * 0.4, s * 0.5, s * 0.5);
  } },
  dollar: { label: 'Dollar', draw(E) {
    const { c, r } = E, R = r * 0.98 * (0.6 + 0.4 * Math.min(E.open, 1.2)), gold = '#ffc83a';
    glow(c, '#ffd75e', 0.04); ell(c, 0, 0, R, R); fill(c, radial(c, 0, 0, 0, R, [[0, '#fff0a0'], [0.6, gold], [1, '#c98a10']], -R * 0.25, -R * 0.3)); noShadow(c);
    stroke(c, E.lw * 0.9, '#8a5a06'); ell(c, 0, 0, R * 0.78, R * 0.78); stroke(c, E.lw * 0.45, 'rgba(120,70,0,.55)');
    c.fillStyle = '#7a4a00'; c.font = `900 ${R * 1.15}px Arial, Helvetica, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('$', 0, R * 0.06);
  } },
  puppy: { label: 'Puppy', draw(E) {
    const { c, r, ink, iris } = E, rx = r * 0.98, ry = r * 1.14 * E.open, x = E.lx * 0.5, y = E.ly * 0.5;
    ell(c, x, y, rx, ry); fill(c, radial(c, x, y + ry * 0.2, 0, ry * 1.05, [[0, mix(ink, iris, 0.55)], [0.6, mix(ink, iris, 0.15)], [1, darken(ink, 0.1)]])); noShadow(c);
    ell(c, x, y + ry * 0.55, rx * 0.7, ry * 0.3); fill(c, alpha(lighten(iris, 0.5), 0.4));
    ell(c, x - rx * 0.28, y - ry * 0.34, rx * 0.4, ry * 0.32, -0.4); fill(c, '#fff');
    ell(c, x + rx * 0.38, y + ry * 0.26, rx * 0.19, rx * 0.19); fill(c, 'rgba(255,255,255,.92)');
    ell(c, x + rx * 0.1, y + ry * 0.62, rx * 0.09, rx * 0.09); fill(c, 'rgba(255,255,255,.7)');
    ell(c, x - rx * 0.6, y + ry * 0.1, rx * 0.07, rx * 0.07); fill(c, 'rgba(255,255,255,.6)');
    c.beginPath(); c.ellipse(x, y, rx * 1.03, ry * 1.03, 0, Math.PI * 1.1, Math.PI * 1.9); stroke(c, E.lw * 1.4, ink);
  } },
  glitch: { label: 'Glitch', draw(E) {
    const { c, r } = E, rx = r * 0.66, ry = r * 0.96 * E.open, x = E.lx, y = E.ly, d = r * 0.16;
    c.save(); c.globalCompositeOperation = 'lighter';
    ell(c, x - d, y, rx, ry); fill(c, 'rgba(255,40,110,.9)'); ell(c, x + d, y, rx, ry); fill(c, 'rgba(30,230,255,.9)'); c.restore();
    ell(c, x, y, rx * 0.8, ry * 0.9); fill(c, '#fff');
    c.fillStyle = alpha(E.ink, 0.9); c.fillRect(x - rx * 1.6, y - ry * 0.18, rx * 3.2, ry * 0.16);
    c.fillStyle = 'rgba(255,255,255,.9)'; c.fillRect(x - rx * 1.1 + d, y + ry * 0.38, rx * 2.2, ry * 0.1);
  } },
  ring: { label: 'Ring', draw(E) {
    const { c, r, ink } = E, R = r * 0.78 * (0.7 + 0.3 * Math.min(E.open, 1.2));
    ell(c, 0, 0, R, R); stroke(c, E.lw * 1.7, ink); ell(c, 0, 0, R * 0.62, R * 0.62); stroke(c, E.lw * 1.2, E.accent); ell(c, 0, 0, R * 0.26, R * 0.26); fill(c, ink); ell(c, E.lx * R * 0.2 - R * 0.07, E.ly * R * 0.2 - R * 0.08, R * 0.07, R * 0.07); fill(c, '#fff');
  } },
  fierce: { label: 'Fierce', draw(E) {
    const { c, r, ink, o } = E, w = r * 1.08, h = r * 0.5 * Math.max(0.2, E.open), col = E.iris;
    c.save(); c.rotate(o * 0.0); const shape = () => { c.beginPath(); c.moveTo(-w, h * 0.55); c.quadraticCurveTo(0, -h * 2.2, w, -h * 0.5); c.quadraticCurveTo(0, h * 1.4, -w, h * 0.55); c.closePath(); };
    glow(c, col, 0.05); shape(); fill(c, radial(c, 0, 0, 0, w, [[0, lighten(col, 0.6)], [0.5, col], [1, darken(col, 0.4)]])); noShadow(c); stroke(c, E.lw * 1.2, ink);
    c.save(); shape(); c.clip(); ell(c, E.lx * 0.3, 0, r * 0.09 * E.pupil, h * 1.6); fill(c, ink); c.restore();
    ell(c, -w * 0.3, -h * 0.55, r * 0.08, r * 0.05); fill(c, 'rgba(255,255,255,.8)'); c.restore();
    c.beginPath(); c.moveTo(o * w * 0.95, -h * 0.4); c.lineTo(o * w * 1.3, -h * 0.9); stroke(c, E.lw * 1.4, ink);
  } },
  shades: { label: 'Shades', draw(E) {
    const { c, r, ink } = E, w = r * 1.22, h = r * 0.9 * (0.7 + 0.3 * Math.min(E.open, 1.2));
    const lens = () => { c.beginPath(); c.moveTo(-w, -h * 0.75); c.quadraticCurveTo(0, -h * 1.05, w, -h * 0.75); c.quadraticCurveTo(w * 1.02, h * 0.3, w * 0.62, h * 0.88); c.quadraticCurveTo(0, h * 1.15, -w * 0.62, h * 0.88); c.quadraticCurveTo(-w * 1.02, h * 0.3, -w, -h * 0.75); c.closePath(); };
    lens(); fill(c, vgrad(c, -h, h, [[0, '#2f3a5c'], [0.55, '#10131f'], [1, '#05060b']])); noShadow(c); stroke(c, E.lw * 1.7, ink);
    c.save(); lens(); c.clip(); c.fillStyle = 'rgba(255,255,255,.2)'; c.beginPath(); c.moveTo(-w * 0.9, h * 0.1); c.lineTo(-w * 0.35, -h); c.lineTo(-w * 0.12, -h); c.lineTo(-w * 0.66, h * 0.1); c.fill();
    c.fillStyle = 'rgba(255,255,255,.12)'; c.beginPath(); c.moveTo(-w * 0.05, h); c.lineTo(w * 0.5, -h); c.lineTo(w * 0.62, -h); c.lineTo(w * 0.07, h); c.fill(); c.restore();
  } },
  jack: { label: 'Jack-o-lantern', draw(E) {
    const { c, r, ink } = E, s = r * 0.95 * (0.6 + 0.4 * Math.min(E.open, 1.2)), col = E.iris;
    const tri = () => { c.beginPath(); c.moveTo(0, -s); c.lineTo(s * 0.95, s * 0.7); c.lineTo(-s * 0.95, s * 0.7); c.closePath(); };
    glow(c, col, 0.09); c.lineJoin = 'round'; tri(); fill(c, vgrad(c, -s, s, [[0, '#fff3a6'], [0.5, col], [1, darken(col, 0.2)]])); noShadow(c); stroke(c, E.lw * 0.8, ink);
  } },
  hollow: { label: 'Hollow (ghost)', draw(E) {
    const { c, r, ink } = E, rx = r * 0.55, ry = r * 1.0 * Math.max(0.2, E.open), x = E.lx * 0.3, y = E.ly * 0.3;
    ell(c, x, y, rx, ry); fill(c, vgrad(c, y - ry, y + ry, [[0, ink], [1, mix(ink, '#3a3a66', 0.6)]]));
    noShadow(c); ell(c, x, y + ry * 0.55, rx * 0.5, ry * 0.18); fill(c, 'rgba(210,225,255,.35)');
  } },
};

/* ================================================================== BROWS */
// B: {c, o, x0 (outer), y0, x1 (inner), y1, len, thick, ink, accent, i (inner sign)}
export const BROWS = {
  none: { label: 'None', draw() {} },
  arc: { label: 'Soft arc', draw(B) {
    const { c } = B; c.beginPath(); c.moveTo(B.x0, B.y0); c.quadraticCurveTo((B.x0 + B.x1) / 2, Math.min(B.y0, B.y1) - B.len * 0.28, B.x1, B.y1); stroke(c, B.thick * 1.15, B.ink);
  } },
  bar: { label: 'Block bar', draw(B) {
    const { c } = B; c.beginPath(); c.moveTo(B.x0, B.y0); c.lineTo(B.x1, B.y1); c.lineCap = 'round'; stroke(c, B.thick * 2.1, B.ink);
  } },
  thin: { label: 'Thin line', draw(B) {
    const { c } = B; c.beginPath(); c.moveTo(B.x0, B.y0); c.quadraticCurveTo((B.x0 + B.x1) / 2, (B.y0 + B.y1) / 2 - B.len * 0.12, B.x1, B.y1); stroke(c, B.thick * 0.7, B.ink);
  } },
  sharp: { label: 'Sharp blade', draw(B) {
    const { c } = B; blade(c, B.x1, B.y1, B.x0, B.y0, B.thick * 2.4, 0.3); fill(c, B.ink);
  } },
  bushy: { label: 'Bushy', draw(B) {
    const { c } = B, R = rnd(Math.round(B.o * 7 + 3)), n = 9; c.lineCap = 'round';
    for (let i = 0; i < n; i++) { const t = i / (n - 1), x = lerp(B.x0, B.x1, t), y = lerp(B.y0, B.y1, t) - Math.sin(t * Math.PI) * B.len * 0.08; c.beginPath(); c.moveTo(x, y + B.thick * 0.55); c.lineTo(x + B.i * (0.012 + R() * 0.02), y - B.thick * (0.7 + R() * 0.45)); stroke(c, B.thick * 0.7, B.ink); }
    c.beginPath(); c.moveTo(B.x0, B.y0); c.lineTo(B.x1, B.y1); stroke(c, B.thick * 1.3, B.ink);
  } },
  dot: { label: 'Cute dot', draw(B) {
    const { c } = B, mx = (B.x0 + B.x1) / 2, my = (B.y0 + B.y1) / 2; ell(c, mx, my, B.thick * 0.85, B.thick * 0.85); fill(c, B.ink);
  } },
  neon: { label: 'Neon', draw(B) {
    const { c } = B; glow(c, B.accent, 0.05); c.beginPath(); c.moveTo(B.x0, B.y0); c.quadraticCurveTo((B.x0 + B.x1) / 2, Math.min(B.y0, B.y1) - B.len * 0.18, B.x1, B.y1); stroke(c, B.thick * 1.2, B.accent); noShadow(c);
    c.beginPath(); c.moveTo(B.x0, B.y0); c.quadraticCurveTo((B.x0 + B.x1) / 2, Math.min(B.y0, B.y1) - B.len * 0.18, B.x1, B.y1); stroke(c, B.thick * 0.4, 'rgba(255,255,255,.85)');
  } },
  cut: { label: 'Scarred cut', draw(B) {
    const { c } = B, g = 0.18; c.lineCap = 'round';
    const pt = t => [lerp(B.x0, B.x1, t), lerp(B.y0, B.y1, t)];
    let [a, b] = [pt(0), pt(0.5 - g)]; c.beginPath(); c.moveTo(...a); c.lineTo(...b); stroke(c, B.thick * 1.8, B.ink);
    [a, b] = [pt(0.5 + g), pt(1)]; c.beginPath(); c.moveTo(...a); c.lineTo(...b); stroke(c, B.thick * 1.8, B.ink);
  } },
};

/* ================================================================== MOUTHS */
// M: {c, cy, w, curve, open, shift, lw, ink, tongue, lipTone}
const TEETH = '#fbfbf6', MOUTH_IN = '#34101c', TONGUE = '#ff7d97';
function curveY(M, x, k = 1) { const t = (x / M.w + 1) / 2, c0 = M.cy - M.curve * 0.1 * k, cp = M.cy + M.curve * 0.3 * k, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), d = t * t; return a * c0 + b * cp + d * c0; }
function lipLine(M, k = 1, from = -1, to = 1) { const { c } = M, c0 = M.cy - M.curve * 0.1 * k; c.beginPath(); const N = 24; for (let i = 0; i <= N; i++) { const x = lerp(M.w * from, M.w * to, i / N); c[i ? 'lineTo' : 'moveTo'](x, curveY(M, x, k)); } }
function openShape(M, depth, kTop = 0.55) {
  const { c } = M, N = 28; c.beginPath();
  for (let i = 0; i <= N; i++) { const x = lerp(-M.w, M.w, i / N); c[i ? 'lineTo' : 'moveTo'](x, curveY(M, x, kTop)); }
  for (let i = N; i >= 0; i--) { const x = lerp(-M.w, M.w, i / N), t = Math.sin((i / N) * Math.PI); c.lineTo(x, curveY(M, x, kTop) + depth * Math.pow(t, 0.75)); }
  c.closePath();
}
function drawTeethRow(M, depth, kTop, rows = 1, gridStep = 0) {
  const { c } = M; c.save(); openShape(M, depth, kTop); c.clip();
  const th = Math.min(depth * 0.5, 0.08 + 0.02 * rows);
  lipLine(M, kTop); c.lineTo(M.w, curveY(M, M.w, kTop) + th * 2); c.lineTo(-M.w, curveY(M, -M.w, kTop) + th * 2); c.closePath(); fill(c, TEETH);
  c.beginPath(); for (let x = -M.w; x <= M.w; x += gridStep || 0.1) { c.moveTo(x, curveY(M, x, kTop)); c.lineTo(x, curveY(M, x, kTop) + th * 2); } stroke(c, M.lw * 0.3, 'rgba(0,0,0,.35)');
  c.restore();
}
function tongueIn(M, depth, kTop = 0.55) {
  const { c } = M; c.save(); openShape(M, depth, kTop); c.clip();
  const ty = curveY(M, 0, kTop) + depth * 0.95; ell(c, 0, ty, M.w * 0.5, depth * 0.62); fill(c, radial(c, 0, ty, 0, M.w * 0.55, [[0, lighten(TONGUE, 0.25)], [1, TONGUE]], 0, ty - depth * 0.2));
  c.beginPath(); c.moveTo(0, ty - depth * 0.45); c.lineTo(0, ty + depth * 0.1); stroke(c, M.lw * 0.35, 'rgba(160,40,70,.55)'); c.restore();
}
export const MOUTHS = {
  line: { label: 'Line', draw(M) { const { c } = M; lipLine(M); stroke(c, M.lw * 1.35, M.ink); } },
  smile: { label: 'Smile + dimples', draw(M) {
    const { c } = M; lipLine(M); stroke(c, M.lw * 1.4, M.ink);
    if (M.curve > 0.1) for (const s of [-1, 1]) { const x = s * M.w, y = curveY(M, x); c.beginPath(); c.moveTo(x + s * 0.035, y - 0.045); c.quadraticCurveTo(x + s * 0.06, y - 0.01, x + s * 0.03, y + 0.03); stroke(c, M.lw * 0.9, M.ink); }
  } },
  open: { label: 'Open', draw(M) {
    const { c } = M, depth = 0.03 + M.open * 0.26;
    if (M.open < 0.04) { lipLine(M); stroke(c, M.lw * 1.35, M.ink); return; }
    openShape(M, depth); fill(c, vgrad(c, M.cy - 0.1, M.cy + depth + 0.1, [[0, darken(MOUTH_IN, 0.3)], [1, MOUTH_IN]]));
    tongueIn(M, depth); if (M.open > 0.2) drawTeethRow(M, depth, 0.55); openShape(M, depth); stroke(c, M.lw * 1.35, M.ink);
  } },
  grin: { label: 'Toothy grin', draw(M) {
    const { c } = M, gap = 0.05 + M.open * 0.1, N = 24;
    const lens = () => { c.beginPath(); for (let i = 0; i <= N; i++) { const x = lerp(-M.w, M.w, i / N); c[i ? 'lineTo' : 'moveTo'](x, curveY(M, x, 0.8)); } for (let i = N; i >= 0; i--) { const x = lerp(-M.w, M.w, i / N); c.lineTo(x, curveY(M, x, 0.8) + gap * Math.pow(Math.sin((i / N) * Math.PI), 0.7)); } c.closePath(); };
    lens(); fill(c, TEETH); c.save(); lens(); c.clip();
    if (M.open > 0.25) { c.fillStyle = MOUTH_IN; c.fillRect(-M.w, M.cy - 0.1 + gap * 0.28, M.w * 2, gap * 0.45); c.globalAlpha = 0; }
    c.globalAlpha = 1; c.beginPath(); for (let x = -M.w * 0.8; x <= M.w * 0.81; x += M.w / 5) { c.moveTo(x, M.cy - 0.12); c.lineTo(x, M.cy + 0.3); } stroke(c, M.lw * 0.45, 'rgba(0,0,0,.45)'); c.restore();
    lens(); stroke(c, M.lw * 1.3, M.ink);
  } },
  cat: { label: 'Cat ω', draw(M) {
    const { c } = M, w = M.w * 0.62, dip = 0.065 + Math.max(0, M.curve) * 0.045 + M.open * 0.06;
    c.beginPath(); c.moveTo(-w, M.cy - 0.02 - Math.max(0, M.curve) * 0.03); c.quadraticCurveTo(-w * 0.5, M.cy + dip * 2.1, 0, M.cy); c.quadraticCurveTo(w * 0.5, M.cy + dip * 2.1, w, M.cy - 0.02 - Math.max(0, M.curve) * 0.03); stroke(c, M.lw * 1.3, M.ink);
    c.beginPath(); c.moveTo(0, M.cy); c.lineTo(0, M.cy - 0.075); stroke(c, M.lw * 1.2, M.ink);
    if (M.open > 0.1) { ell(c, 0, M.cy + dip * 1.3 + 0.03, 0.045, 0.04 + M.open * 0.05); fill(c, TONGUE); stroke(c, M.lw * 0.5, darken(TONGUE, 0.5)); }
  } },
  o: { label: 'O', draw(M) {
    const { c } = M, rx = 0.045 + M.open * 0.1, ry = 0.05 + M.open * 0.19 + Math.max(0, -M.curve) * 0.03;
    ell(c, 0, M.cy + ry * 0.4, rx, ry); fill(c, radial(c, 0, M.cy + ry * 0.4, 0, ry, [[0, '#6b1d33'], [1, MOUTH_IN]])); stroke(c, M.lw * 1.5, M.ink);
    c.save(); ell(c, 0, M.cy + ry * 0.4, rx, ry); c.clip(); ell(c, 0, M.cy + ry * 1.2, rx * 0.8, ry * 0.45); fill(c, TONGUE); c.restore();
  } },
  smirk: { label: 'Smirk', draw(M) {
    const { c } = M, s = M.shift >= 0 ? 1 : -1, lift = 0.03 + Math.max(0, M.curve) * 0.08, drop = 0.02;
    const xs = -M.w * s, xe = M.w * s;
    c.beginPath(); c.moveTo(xs, M.cy + drop); c.bezierCurveTo(xs * 0.3, M.cy + drop + 0.05, xe * 0.3, M.cy + 0.05, xe, M.cy - lift); stroke(c, M.lw * 1.45, M.ink);
    c.beginPath(); c.moveTo(xe + s * 0.01, M.cy - lift - 0.015); c.lineTo(xe + s * 0.045, M.cy - lift - 0.05); stroke(c, M.lw * 0.95, M.ink);
  } },
  tongue: { label: 'Tongue out', draw(M) {
    const { c } = M, len = 0.07 + M.open * 0.2, tw = 0.09 + M.w * 0.18, tx = 0.04 + M.shift * 0.08;
    rrect(c, tx - tw / 2, M.cy - 0.02, tw, len + 0.04, tw / 2); fill(c, vgrad(c, M.cy, M.cy + len, [[0, TONGUE], [1, lighten(TONGUE, 0.2)]])); stroke(c, M.lw * 0.95, darken(TONGUE, 0.55));
    c.beginPath(); c.moveTo(tx, M.cy + 0.02); c.lineTo(tx, M.cy + len * 0.75); stroke(c, M.lw * 0.45, 'rgba(160,40,70,.6)');
    lipLine(M); stroke(c, M.lw * 1.45, M.ink);
  } },
  fang: { label: 'Fangs', draw(M) {
    const { c } = M; lipLine(M); stroke(c, M.lw * 1.4, M.ink);
    for (const s of [-1, 1]) { const x = s * M.w * 0.46, y = curveY(M, x), L = 0.075 + M.open * 0.07; c.beginPath(); c.moveTo(x - 0.03, y - 0.004); c.lineTo(x + 0.03, y - 0.004); c.lineTo(x + s * 0.004, y + L); c.closePath(); fill(c, TEETH); stroke(c, M.lw * 0.7, M.ink); }
  } },
  shark: { label: 'Sharp teeth', draw(M) {
    const { c } = M, gap = 0.07 + M.open * 0.17, N = 28;
    const shape = () => { c.beginPath(); for (let i = 0; i <= N; i++) { const x = lerp(-M.w, M.w, i / N); c[i ? 'lineTo' : 'moveTo'](x, curveY(M, x, 0.9)); } for (let i = N; i >= 0; i--) { const x = lerp(-M.w, M.w, i / N); c.lineTo(x, curveY(M, x, 0.9) + gap * Math.pow(Math.sin((i / N) * Math.PI), 0.65)); } c.closePath(); };
    shape(); fill(c, MOUTH_IN); c.save(); shape(); c.clip(); const n = 8;
    for (let k = 0; k < n; k++) { const x0 = lerp(-M.w, M.w, k / n), x1 = lerp(-M.w, M.w, (k + 1) / n), xm = (x0 + x1) / 2, L = gap * 0.46;
      c.beginPath(); c.moveTo(x0, curveY(M, x0, 0.9) - 0.01); c.lineTo(x1, curveY(M, x1, 0.9) - 0.01); c.lineTo(xm, curveY(M, xm, 0.9) + L); c.closePath(); fill(c, TEETH);
      const yb0 = curveY(M, x0, 0.9) + gap * Math.pow(Math.sin(((k / n) + 0) * Math.PI), 0.65), yb1 = curveY(M, x1, 0.9) + gap * Math.pow(Math.sin((((k + 1) / n)) * Math.PI), 0.65), ybm = curveY(M, xm, 0.9) + gap * Math.pow(Math.sin(((k + 0.5) / n) * Math.PI), 0.65);
      if (k % 2 === 0) { c.beginPath(); c.moveTo(x0 + 0.01, yb0 + 0.02); c.lineTo(x1 - 0.01, yb1 + 0.02); c.lineTo(xm, ybm - L * 0.75); c.closePath(); fill(c, TEETH); } }
    c.restore(); shape(); stroke(c, M.lw * 1.4, M.ink);
  } },
  wavy: { label: 'Wavy', draw(M) {
    const { c } = M, n = 6, amp = 0.028 + Math.abs(M.curve) * 0.025; c.beginPath();
    for (let i = 0; i <= 48; i++) { const t = i / 48, x = lerp(-M.w, M.w, t), y = M.cy + Math.sin(t * n * Math.PI) * amp * (M.curve < 0 ? 1 : -1) + (M.curve * 0.04) * Math.sin(t * Math.PI) * -1; c[i ? 'lineTo' : 'moveTo'](x, y); }
    stroke(c, M.lw * 1.3, M.ink);
    if (M.open > 0.3) { ell(c, M.w * 0.5, M.cy + 0.1, 0.03, 0.04); fill(c, '#7cc8ff'); }
  } },
  pout: { label: 'Pout / kiss', draw(M) {
    const { c } = M, x = M.shift * 0.06, rx = 0.08 + M.open * 0.04, ry = 0.055 + M.open * 0.04;
    c.beginPath(); c.moveTo(x - rx, M.cy); c.bezierCurveTo(x - rx * 0.5, M.cy - ry * 1.5, x, M.cy - ry * 0.55, x, M.cy - ry * 0.55); c.bezierCurveTo(x, M.cy - ry * 0.55, x + rx * 0.5, M.cy - ry * 1.5, x + rx, M.cy);
    c.bezierCurveTo(x + rx * 0.7, M.cy + ry * 1.7, x - rx * 0.7, M.cy + ry * 1.7, x - rx, M.cy); c.closePath(); fill(c, '#ff7b95'); stroke(c, M.lw * 1.15, M.ink);
    c.beginPath(); c.moveTo(x - rx * 0.92, M.cy); c.quadraticCurveTo(x, M.cy + 0.02, x + rx * 0.92, M.cy); stroke(c, M.lw * 0.8, M.ink);
    ell(c, x - rx * 0.3, M.cy + ry * 0.7, rx * 0.22, ry * 0.18); fill(c, 'rgba(255,255,255,.55)');
  } },
  buck: { label: 'Buck teeth', draw(M) {
    const { c } = M, L = 0.09 + M.open * 0.08, tw = 0.075, y = curveY(M, 0);
    for (const s of [-1, 1]) { rrect(c, s < 0 ? -tw : 0, y - 0.01, tw, L + 0.01, 0.02); fill(c, TEETH); stroke(c, M.lw * 0.85, M.ink); }
    lipLine(M); stroke(c, M.lw * 1.4, M.ink);
  } },
  pixel: { label: '8-bit', draw(M) {
    const { c } = M, p = 0.062, n = Math.max(3, Math.round(M.w / p)), sgn = M.curve >= 0 ? 1 : -1, big = Math.abs(M.curve) > 0.25;
    c.fillStyle = M.ink; const x0 = -n * p / 2;
    for (let i = 0; i < n; i++) { const edge = (i === 0 || i === n - 1) && big; c.fillRect(x0 + i * p, M.cy - (edge ? sgn * p : 0), p - 0.004, p - 0.004); }
    if (M.open > 0.25) { c.fillStyle = TEETH; for (let i = 1; i < n - 1; i++) c.fillRect(x0 + i * p, M.cy + p * 0.95, p - 0.004, p - 0.004); c.fillStyle = M.ink; c.fillRect(x0 + p, M.cy + p * 1.95, (n - 2) * p - 0.004, p - 0.004); }
  } },
  teeth: { label: 'Gritted teeth', draw(M) {
    const { c } = M, h = 0.075 + M.open * 0.14, w = M.w * 0.92, bend = -M.curve * 0.05;
    c.beginPath(); c.moveTo(-w, M.cy + bend * 0.6); c.quadraticCurveTo(0, M.cy - h * 0.4 - bend * 1.6, w, M.cy + bend * 0.6); c.lineTo(w * 0.95, M.cy + h + bend * 0.6); c.quadraticCurveTo(0, M.cy + h * 1.4 - bend * 1.4, -w * 0.95, M.cy + h + bend * 0.6); c.closePath(); fill(c, TEETH);
    c.save(); c.clip(); c.beginPath(); for (let x = -w; x <= w; x += w / 4.5) { c.moveTo(x, M.cy - 0.2); c.lineTo(x, M.cy + 0.4); } c.moveTo(-w, M.cy + h * 0.5); c.lineTo(w, M.cy + h * 0.5); stroke(c, M.lw * 0.7, M.ink); c.restore();
    c.beginPath(); c.moveTo(-w, M.cy + bend * 0.6); c.quadraticCurveTo(0, M.cy - h * 0.4 - bend * 1.6, w, M.cy + bend * 0.6); c.lineTo(w * 0.95, M.cy + h + bend * 0.6); c.quadraticCurveTo(0, M.cy + h * 1.4 - bend * 1.4, -w * 0.95, M.cy + h + bend * 0.6); c.closePath(); stroke(c, M.lw * 1.4, M.ink);
  } },
  tiny: { label: 'Tiny', draw(M) {
    const { c } = M, w = 0.05 + M.w * 0.05; c.beginPath(); c.moveTo(-w, M.cy - M.curve * 0.012); c.quadraticCurveTo(0, M.cy + M.curve * 0.07 + 0.004, w, M.cy - M.curve * 0.012); stroke(c, M.lw * 1.35, M.ink);
  } },
  robot: { label: 'Robot grille', draw(M) {
    const { c } = M, w = M.w * 0.95, h = 0.1 + M.open * 0.09, col = M.accent;
    rrect(c, -w, M.cy - h / 2, w * 2, h, 0.03); fill(c, '#0c1822'); stroke(c, M.lw * 1.3, M.ink);
    glow(c, col, 0.04); c.fillStyle = col; const n = 9; for (let i = 0; i < n; i++) { const x = lerp(-w * 0.86, w * 0.86, i / (n - 1)), amp = (0.35 + 0.65 * Math.abs(Math.sin(i * 1.7))) * (M.curve > 0 ? 1 : 0.6); c.fillRect(x - 0.012, M.cy - (h * amp) / 2 + 0.004, 0.024, h * amp - 0.008); } noShadow(c);
  } },
  stitch: { label: 'Stitched', draw(M) {
    const { c } = M; c.beginPath(); for (let i = 0; i <= 30; i++) { const x = lerp(-M.w, M.w, i / 30); c[i ? 'lineTo' : 'moveTo'](x, curveY(M, x, 0.5)); } stroke(c, M.lw * 1.3, M.ink);
    for (let i = 0; i < 8; i++) { const x = lerp(-M.w * 0.88, M.w * 0.88, i / 7), y = curveY(M, x, 0.5); c.beginPath(); c.moveTo(x, y - 0.06); c.lineTo(x + 0.012, y + 0.06); stroke(c, M.lw * 1.05, M.ink); }
  } },
};

/* ================================================================== EFFECTS (extras) */
// L: layout {ex, ey, r, my, mw}; a = amount 0..1.6
export const EFFECTS = {
  blush: { label: 'Blush', layer: 'back', draw(c, L, a, F) {
    for (const s of [-1, 1]) { const x = s * L.ex * 1.22, y = L.ey + L.r * 1.75, col = F.blush; ell(c, x, y, L.r * 1.05, L.r * 0.58); fill(c, radial(c, x, y, 0, L.r * 1.1, [[0, alpha(col, 0.72 * a)], [0.65, alpha(col, 0.4 * a)], [1, alpha(col, 0)]])); }
  } },
  hatch: { label: 'Blush lines', layer: 'front', draw(c, L, a, F) {
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const x = s * L.ex * 1.2 + (i - 1) * 0.055, y = L.ey + L.r * 1.7; c.beginPath(); c.moveTo(x - 0.022, y + 0.05); c.lineTo(x + 0.022, y - 0.05); stroke(c, 0.014 + 0.006 * a, alpha(F.blush, clamp(0.4 + a * 0.5, 0, 1))); }
  } },
  tears: { label: 'Tears', layer: 'front', draw(c, L, a) {
    for (const s of [-1, 1]) { const x = s * (L.ex * 0.96 + L.r * 0.2), y = L.ey + L.r * 0.95, len = 0.14 + 0.3 * a, bow = s * 0.03;
      const g = c.createLinearGradient(0, y, 0, y + len); g.addColorStop(0, 'rgba(160,220,255,.55)'); g.addColorStop(0.5, 'rgba(120,200,255,.95)'); g.addColorStop(1, 'rgba(80,165,245,.95)');
      c.beginPath(); c.moveTo(x - 0.024, y); c.bezierCurveTo(x - 0.03 + bow, y + len * 0.4, x - 0.04 + bow, y + len * 0.8, x + bow * 1.6 - 0.03, y + len);
      c.quadraticCurveTo(x + bow * 1.6, y + len + 0.045, x + bow * 1.6 + 0.03, y + len); c.bezierCurveTo(x + 0.04 + bow, y + len * 0.8, x + 0.03 + bow, y + len * 0.4, x + 0.024, y); c.closePath();
      fill(c, g); stroke(c, 0.007, 'rgba(40,120,210,.8)'); ell(c, x - 0.01 + bow * 0.6, y + len * 0.45, 0.006, len * 0.22); fill(c, 'rgba(255,255,255,.8)');
      ell(c, x + bow * 1.6 + s * 0.01, y + len * 0.2, 0.009, 0.009); fill(c, 'rgba(255,255,255,.55)'); }
  } },
  sweat: { label: 'Sweat drop', layer: 'front', draw(c, L, a) {
    const n = a > 1.05 ? 2 : 1; for (let i = 0; i < n; i++) { const x = 0.7 - i * 0.14, y = -0.5 + i * 0.12, s = 0.055 * Math.min(1.2, 0.5 + a * 0.7);
      dropPath(c, x, y, s); fill(c, vgrad(c, y - s, y + s * 1.4, [[0, '#d7f1ff'], [1, '#6cb9f5']])); stroke(c, 0.009, '#2f7bc4'); ell(c, x - s * 0.35, y + s * 0.25, s * 0.17, s * 0.34); fill(c, 'rgba(255,255,255,.85)'); }
  } },
  vein: { label: 'Anger vein', layer: 'front', draw(c, L, a) {
    const x = 0.68, y = -0.6, s = 0.085 * Math.min(1.25, 0.5 + a * 0.6), col = '#ec2b3b';
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const cx = x + sx * s * 0.95, cy = y + sy * s * 0.95, a0 = Math.atan2(-sy, -sx) - Math.PI / 4, ccw = false;
      c.beginPath(); c.arc(cx, cy, s * 0.95, a0 + 0.12, a0 + Math.PI / 2 - 0.12, ccw); stroke(c, s * 0.62, '#7d0f1a'); c.beginPath(); c.arc(cx, cy, s * 0.95, a0 + 0.12, a0 + Math.PI / 2 - 0.12, ccw); stroke(c, s * 0.4, col);
    }
  } },
  hearts: { label: 'Floating hearts', layer: 'front', draw(c, L, a) {
    const hs = [[0.7, -0.5, 0.075], [0.52, -0.78, 0.05], [0.84, -0.2, 0.045], [-0.68, -0.72, 0.045]];
    hs.forEach(([x, y, s], i) => { if (i > 2 && a < 0.9) return; heartPath(c, x, y, s * Math.min(1.3, 0.5 + a * 0.6)); fill(c, vgrad(c, y - s, y + s, [[0, '#ff8aa6'], [1, '#ff3b6c']])); stroke(c, 0.007, '#a81f45'); ell(c, x - s * 0.5, y - s * 0.35, s * 0.22, s * 0.12, -0.6); fill(c, 'rgba(255,255,255,.8)'); });
  } },
  sparkles: { label: 'Sparkles', layer: 'front', draw(c, L, a) {
    const ss = [[-0.72, -0.5, 0.09], [0.74, -0.58, 0.07], [0.62, 0.05, 0.05], [-0.8, 0.02, 0.04], [0.2, -0.82, 0.05]];
    glow(c, '#fff6b0', 0.04); ss.forEach(([x, y, s], i) => { if (i > 2 && a < 0.8) return; sparkPath(c, x, y, s * Math.min(1.4, 0.45 + a * 0.7)); fill(c, i % 2 ? '#fffbe0' : '#ffe98a'); }); noShadow(c);
  } },
  gloom: { label: 'Gloom lines', layer: 'back', draw(c, L, a) {
    const bot = L.ey - L.r * 1.7;
    for (let i = 0; i < 7; i++) { const x = lerp(-0.72, 0.72, i / 6), y0 = -0.92 + (i % 3) * 0.04, y1 = bot - 0.1 - (i % 2) * 0.12; const g = c.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, alpha('#2b3566', 0)); g.addColorStop(0.35, alpha('#2b3566', clamp(0.55 * a, 0, 0.85))); g.addColorStop(1, alpha('#2b3566', 0));
      c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); stroke(c, 0.032, g); }
  } },
  freckles: { label: 'Freckles', layer: 'back', draw(c, L, a) {
    const R = rnd(7); c.fillStyle = alpha('#9b5a34', clamp(0.55 * a + 0.2, 0, 0.9)); for (let i = 0; i < 11; i++) { const side = i % 2 ? 1 : -1, x = side * (0.08 + R() * 0.34) * (1 + L.ex * 0.5), y = L.ey + L.r * (1.15 + R() * 0.7); ell(c, x, y, 0.013 + R() * 0.009, 0.013 + R() * 0.009); c.fill(); }
  } },
  scar: { label: 'Scar', layer: 'front', draw(c, L, a) {
    const x0 = -L.ex - 0.2, y0 = L.ey - L.r * 2.1, x1 = -L.ex + 0.2, y1 = L.ey + L.r * 1.9; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); stroke(c, 0.036, alpha('#4a1520', 0.75 * Math.min(a, 1)));
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); stroke(c, 0.022, alpha('#e9a9a4', Math.min(a, 1)));
    for (let i = 1; i < 6; i++) { const t = i / 6, x = lerp(x0, x1, t), y = lerp(y0, y1, t); c.beginPath(); c.moveTo(x - 0.026, y - 0.012); c.lineTo(x + 0.026, y + 0.012); stroke(c, 0.009, alpha('#4a1520', 0.85)); }
  } },
  bandaid: { label: 'Band-aid', layer: 'front', draw(c, L, a) {
    c.save(); c.translate(L.ex * 1.25, L.ey + L.r * 2.2); c.rotate(-0.45); c.globalAlpha *= clamp(a, 0, 1); rrect(c, -0.12, -0.04, 0.24, 0.08, 0.04); fill(c, '#f1c58d'); stroke(c, 0.008, '#a8743c'); rrect(c, -0.035, -0.04, 0.07, 0.08, 0.005); fill(c, '#f8dcb8');
    c.fillStyle = 'rgba(160,100,50,.6)'; for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { ell(c, -0.1 + i * 0.012, -0.02 + j * 0.04, 0.004, 0.004); c.fill(); ell(c, 0.088 + i * 0.012 - 0.012, -0.02 + j * 0.04, 0.004, 0.004); c.fill(); } c.restore();
  } },
  bags: { label: 'Eye bags', layer: 'back', draw(c, L, a) {
    for (const s of [-1, 1]) { c.beginPath(); c.ellipse(s * L.ex, L.ey + L.r * 1.15, L.r * 0.95, L.r * 0.34, 0, 0.12, Math.PI - 0.12); stroke(c, 0.03, alpha('#4a2d6b', clamp(0.38 * a, 0, 0.7))); }
  } },
  whiskers: { label: 'Whiskers', layer: 'back', draw(c, L, a) {
    for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(s * (L.ex * 1.05 + 0.0), L.my - 0.1 + i * 0.07); c.quadraticCurveTo(s * (L.ex * 1.5), L.my - 0.13 + i * 0.12, s * 0.93, L.my - 0.15 + i * 0.16); stroke(c, 0.012, alpha('#15131c', clamp(0.8 * a, 0, 1))); }
  } },
  zzz: { label: 'Zzz', layer: 'front', draw(c, L, a) {
    c.textAlign = 'center'; c.textBaseline = 'middle'; [[0.6, -0.46, 0.2], [0.78, -0.7, 0.15], [0.9, -0.88, 0.11]].forEach(([x, y, s], i) => { if (i === 2 && a < 0.7) return; c.font = `900 ${s}px Arial, Helvetica, sans-serif`; c.lineWidth = 0.018; c.strokeStyle = '#2f4ea8'; c.strokeText('Z', x, y); c.fillStyle = '#cfe0ff'; c.fillText('Z', x, y); });
  } },
  question: { label: '? mark', layer: 'front', draw(c, L, a) {
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 0.34px Arial, Helvetica, sans-serif'; c.lineWidth = 0.03; c.strokeStyle = '#fff'; c.strokeText('?', 0.68, -0.58); c.fillStyle = '#3a3f7a'; c.fillText('?', 0.68, -0.58);
  } },
  exclaim: { label: '! mark', layer: 'front', draw(c, L, a) {
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 0.38px Arial, Helvetica, sans-serif'; c.lineWidth = 0.03; c.strokeStyle = '#fff'; c.strokeText('!', 0.7, -0.58); c.fillStyle = '#e53048'; c.fillText('!', 0.7, -0.58);
  } },
  glasses: { label: 'Round glasses', layer: 'front', draw(c, L, a, F) {
    for (const s of [-1, 1]) { const x = s * L.ex; ell(c, x, L.ey, L.r * 1.38, L.r * 1.38); fill(c, 'rgba(180,220,255,.13)'); stroke(c, 0.026, F.ink); c.beginPath(); c.arc(x, L.ey, L.r * 1.18, Math.PI * 1.15, Math.PI * 1.45); stroke(c, 0.012, 'rgba(255,255,255,.7)'); }
    c.beginPath(); c.moveTo(-L.ex + L.r * 1.38, L.ey - 0.02); c.quadraticCurveTo(0, L.ey - 0.09, L.ex - L.r * 1.38, L.ey - 0.02); stroke(c, 0.022, F.ink);
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * (L.ex + L.r * 1.38), L.ey - 0.02); c.lineTo(s * 0.97, L.ey - 0.05); stroke(c, 0.022, F.ink); }
  } },
  mustache: { label: 'Mustache', layer: 'front', draw(c, L, a, F) {
    const y = L.my - 0.1; c.beginPath(); c.moveTo(0, y - 0.01);
    c.bezierCurveTo(0.1, y - 0.06, 0.26, y - 0.04, 0.34, y + 0.06); c.bezierCurveTo(0.36, y + 0.02, 0.38, y - 0.02, 0.35, y - 0.06); c.bezierCurveTo(0.42, y + 0.02, 0.4, y + 0.12, 0.3, y + 0.12);
    c.bezierCurveTo(0.2, y + 0.12, 0.1, y + 0.05, 0, y + 0.06); c.bezierCurveTo(-0.1, y + 0.05, -0.2, y + 0.12, -0.3, y + 0.12); c.bezierCurveTo(-0.4, y + 0.12, -0.42, y + 0.02, -0.35, y - 0.06);
    c.bezierCurveTo(-0.38, y - 0.02, -0.36, y + 0.02, -0.34, y + 0.06); c.bezierCurveTo(-0.26, y - 0.04, -0.1, y - 0.06, 0, y - 0.01); c.closePath(); fill(c, '#2a1a14'); stroke(c, 0.008, '#000');
  } },
  drool: { label: 'Drool', layer: 'front', draw(c, L, a) {
    const x = L.mw * 0.78, y = L.my + 0.03, len = 0.12 + 0.22 * a; c.beginPath(); c.moveTo(x - 0.02, y); c.quadraticCurveTo(x - 0.02, y + len * 0.7, x, y + len); c.quadraticCurveTo(x + 0.025, y + len * 0.7, x + 0.02, y); c.closePath(); fill(c, 'rgba(170,225,255,.9)'); stroke(c, 0.007, 'rgba(60,140,210,.8)');
    dropPath(c, x, y + len + 0.045, 0.026); fill(c, 'rgba(150,215,255,.95)'); ell(c, x - 0.007, y + len * 0.45, 0.005, len * 0.2); fill(c, 'rgba(255,255,255,.8)');
  } },
  shine: { label: 'Forehead shine', layer: 'back', draw(c, L, a) {
    c.save(); c.translate(-0.36, -0.66); c.rotate(-0.5); ell(c, 0, 0, 0.11, 0.032); fill(c, `rgba(255,255,255,${clamp(0.5 * a, 0, 0.8)})`); ell(c, 0.17, 0.03, 0.022, 0.016); fill(c, `rgba(255,255,255,${clamp(0.45 * a, 0, 0.8)})`); c.restore();
  } },
  dizzy: { label: 'Dizzy stars', layer: 'front', draw(c, L, a) {
    for (let i = 0; i < 3; i++) { const ang = (i / 3) * TAU - 0.4, x = Math.cos(ang) * 0.55, y = -0.75 + Math.sin(ang) * 0.1; starPath(c, x, y, 0.075, 0.034, 5, ang); fill(c, '#ffe24a'); stroke(c, 0.007, '#b8860b'); }
  } },
  eyepatch: { label: 'Eye patch', layer: 'front', draw(c, L, a, F) {
    const x = L.ex, y = L.ey; c.beginPath(); c.moveTo(-0.96, L.ey - 0.35); c.quadraticCurveTo(0, L.ey - 0.12, x - 0.0, L.ey - 0.08); stroke(c, 0.018, F.ink); c.beginPath(); c.moveTo(x + 0.3, L.ey - 0.05); c.lineTo(0.96, L.ey - 0.3); stroke(c, 0.018, F.ink);
    c.beginPath(); c.moveTo(x - L.r * 1.25, y - L.r * 0.7); c.quadraticCurveTo(x, y - L.r * 1.9, x + L.r * 1.25, y - L.r * 0.5); c.quadraticCurveTo(x + L.r * 1.5, y + L.r * 1.1, x, y + L.r * 1.5); c.quadraticCurveTo(x - L.r * 1.4, y + L.r * 1.1, x - L.r * 1.25, y - L.r * 0.7); c.closePath();
    fill(c, vgrad(c, y - L.r, y + L.r * 1.5, [[0, '#2a2c38'], [1, '#0b0c12']])); stroke(c, 0.01, '#000'); c.beginPath(); c.moveTo(x - L.r * 0.7, y - L.r * 0.6); c.quadraticCurveTo(x - L.r * 0.1, y - L.r * 1.2, x + L.r * 0.5, y - L.r * 0.9); stroke(c, 0.009, 'rgba(255,255,255,.3)');
  } },
};
export const EFFECT_ORDER = Object.keys(EFFECTS);

/* ================================================================== MAIN */
/**
 * Paint a resolved face (see face-model.js resolveFace) onto a Canvas2D context.
 * f: {eye, brow, mouth, p:{pose}, blink, fx:{name:amount}, ink, iris, sclera, accent, blush, glowColor, glow, lineWidth, scale, x, y, rot, opacity}
 */
export function drawFace(ctx, size, f) {
  PX = size / 2; const c = ctx;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, size, size);
  c.save();
  c.translate(size / 2 + f.x * PX, size / 2 + f.y * PX); c.rotate((f.rot * Math.PI) / 180); c.scale(f.scale * 1.15 * PX, f.scale * 1.15 * PX);
  c.globalAlpha = clamp(f.opacity, 0, 1); c.lineCap = 'round'; c.lineJoin = 'round';
  const p = f.p, lw = 0.034 * f.lineWidth;
  const r = 0.19 * p.eyeSize, ex = 0.42 * p.eyeSpacing, ey = -0.08 + p.eyeY * 0.14, my = 0.46 + p.mouthY * 0.1;
  const L = { r, ex, ey, my, mw: 0.3 * p.mouthWidth };
  const F = { ink: f.ink, blush: f.blush, accent: f.accent };
  if (f.glow > 0.01) { c.shadowColor = f.glowColor; c.shadowBlur = f.glow * PX * 0.09; }
  const layer = which => EFFECT_ORDER.forEach(k => { const a = f.fx[k]; if (a > 0.01 && EFFECTS[k].layer === which) { c.save(); try { EFFECTS[k].draw(c, L, a, F); } catch (e) { console.warn('face fx', k, e); } c.restore(); } });
  layer('back');

  // eyes (screen-left = side -1; winkL belongs to the character's left = screen right)
  const eyeDef = EYES[f.eye] || EYES.dot;
  for (const side of [-1, 1]) {
    const wink = side === 1 ? p.winkL : p.winkR, blink = eyeDef.closed ? 0 : Math.max(f.blink, wink);
    const open = clamp(p.eyeOpen, 0, 1.4) * (1 - clamp(blink, 0, 1));
    const lookX = clamp(p.lookX - side * p.cross, -1, 1);
    const E = { c, side, o: side, r, open, lx: lookX * r * 0.3, ly: p.lookY * r * 0.26, pupil: p.pupil, ink: f.ink, iris: f.iris, sclera: f.sclera, accent: f.accent, lw };
    c.save(); c.translate(side * ex, ey);
    if (eyeDef.closed || open < 0.09) { if (f.eye === 'shades') eyeDef.draw({ ...E, open: Math.max(open, 0.3) }); else if (eyeDef.closed) eyeDef.draw(E); else closedArc(E); }
    else {
      const lidTop = p.lidTop, lidAng = p.lidAngle * (f.eye === 'fierce' ? 1 : 1), cut = lidTop > 0.01 || Math.abs(lidAng) > 0.01;
      const inner = -side, yLid = d => -r * open * 1.25 + lidTop * r * open * 2.3 + lidAng * r * 0.8 * d;
      if (cut) { c.save(); c.beginPath(); c.moveTo(-inner * r * 1.7, yLid(-1.7)); c.lineTo(inner * r * 1.7, yLid(1.7)); c.lineTo(inner * r * 1.7, r * 3); c.lineTo(-inner * r * 1.7, r * 3); c.closePath(); c.clip(); }
      eyeDef.draw(E);
      if (cut) { c.restore();
        if (f.eye !== 'shades' && f.eye !== 'led' && f.eye !== 'pixel') { const y0 = yLid(-1), y1 = yLid(1); if (Math.max(y0, y1) > -r * open * 1.05) { c.save(); ell(c, 0, 0, r * 1.06, Math.max(0.01, r * open * 1.06)); c.clip(); c.beginPath(); c.moveTo(-inner * r * 1.15, y0); c.lineTo(inner * r * 1.15, y1); stroke(c, lw * 1.9, f.ink); c.restore(); } } }
    }
    c.restore();
  }
  if (f.eye === 'shades') { c.beginPath(); c.moveTo(-ex + r * 1.15, ey - r * 0.55); c.quadraticCurveTo(0, ey - r * 0.95, ex - r * 1.15, ey - r * 0.55); stroke(c, lw * 1.6, f.ink);
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * (ex + r * 1.2), ey - r * 0.6); c.lineTo(s * 0.98, ey - r * 0.75); stroke(c, lw * 1.4, f.ink); } }

  // brows
  const browDef = BROWS[f.brow] || BROWS.arc;
  if (f.brow !== 'none') for (const side of [-1, 1]) {
    const inner = -side, len = r * 1.7, thick = lw * 0.82;
    const asym = side === -1 ? p.browAsym : -p.browAsym;
    const baseY = ey - r * 1.7 - 0.08 - (p.browRaise + asym * 0.5) * 0.13;
    const cx = side * ex, tilt = p.browTilt + asym * 0.15;
    const x0 = cx - inner * len / 2, x1 = cx + inner * len / 2;
    const y0 = baseY + tilt * len * 0.07, y1 = baseY - tilt * len * 0.2;
    c.save(); browDef.draw({ c, o: side, i: inner, x0, y0, x1, y1, len, thick, ink: f.ink, accent: f.accent }); c.restore();
  }

  // mouth
  const mouthDef = MOUTHS[f.mouth] || MOUTHS.line;
  c.save(); c.translate(p.mouthShift * 0.06, 0);
  mouthDef.draw({ c, cy: my, w: 0.3 * p.mouthWidth, curve: p.mouthCurve, open: p.mouthOpen, shift: p.mouthShift, lw, ink: f.ink, accent: f.accent });
  c.restore();

  layer('front');
  c.restore();
}
