// Timeline captions. Data is plain JSON: clips -> words with their own start/end frames. Captions are drawn with Canvas 2D
// on top of the finished 3D picture (preview overlay + every still / sequence / video render), so fonts and colours stay exact.
import { app, bus, status, uid } from '../core/app.js';
import { addAsset, assets } from '../scene/assets.js';
import { registerProjectPart } from '../project/project.js';

export const captions = [];   // {id, start, end, words:[{t, s, e, color?, scale?}], style:{...}}
export const capSel = { id: null, word: -1 };

export const SYSTEM_FONTS = ['Arial', 'Arial Black', 'Impact', 'Verdana', 'Trebuchet MS', 'Georgia', 'Times New Roman', 'Courier New', 'Comic Sans MS', 'system-ui'];
export const ANIMATIONS = ['none', 'fade', 'pop', 'bounce', 'slide_up', 'slide_left', 'zoom', 'typewriter', 'shake', 'wave'];
export const REVEALS = ['all', 'build', 'single'];
export const DEFAULT_STYLE = {
  font: 'Arial Black', size: 6, weight: 900, italic: false, uppercase: false, color: '#ffffff', highlight: '#ffd400', highlightBox: false,
  activeScale: 1.12, stroke: '#000000', strokeWidth: 14, shadow: true, background: '#000000', bgOpacity: 0,
  x: 50, y: 80, width: 86, height: 30, align: 'center', lineSpacing: 1.2, reveal: 'all', animation: 'pop', speed: 0.18,
};
export const STYLE_PRESETS = {
  shorts_bold: { font: 'Impact', size: 9, uppercase: true, color: '#ffffff', highlight: '#ffe600', highlightBox: false, strokeWidth: 18, bgOpacity: 0, y: 68, reveal: 'build', animation: 'pop' },
  karaoke_box: { font: 'Arial Black', size: 6.5, uppercase: false, color: '#ffffff', highlight: '#7c3aed', highlightBox: true, strokeWidth: 10, bgOpacity: 0, y: 78, reveal: 'all', animation: 'fade' },
  clean_subtitle: { font: 'Arial', size: 4.5, weight: 700, uppercase: false, color: '#ffffff', highlight: '#ffffff', highlightBox: false, activeScale: 1, strokeWidth: 0, bgOpacity: 0.65, y: 87, reveal: 'all', animation: 'fade' },
  one_word: { font: 'Impact', size: 13, uppercase: true, color: '#ffffff', highlight: '#ffffff', strokeWidth: 16, bgOpacity: 0, y: 55, reveal: 'single', animation: 'bounce' },
};
const LIMITS = { size: [1, 40], weight: [100, 900], activeScale: [1, 2], strokeWidth: [0, 40], bgOpacity: [0, 1], x: [-20, 120], y: [-20, 120], width: [5, 100], height: [3, 100], lineSpacing: [0.8, 2.5], speed: [0.02, 2] };

export function cleanStyle(patch = {}) {
  const out = {};
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in DEFAULT_STYLE)) throw new Error(`Unknown caption style “${k}”. Styles: ${Object.keys(DEFAULT_STYLE).join(', ')}`);
    if (LIMITS[k]) { const n = Number(v); if (!Number.isFinite(n)) throw new Error(`${k} needs a number`); out[k] = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], n)); }
    else if (typeof DEFAULT_STYLE[k] === 'boolean') out[k] = !!v;
    else {
      const s = String(v);
      if (['color', 'highlight', 'stroke', 'background'].includes(k) && !/^#[0-9a-f]{6}$/i.test(s)) throw new Error(`${k} must be a colour like #ff8800`);
      if (k === 'animation' && !ANIMATIONS.includes(s)) throw new Error(`animation must be one of: ${ANIMATIONS.join(', ')}`);
      if (k === 'reveal' && !REVEALS.includes(s)) throw new Error(`reveal must be one of: ${REVEALS.join(', ')}`);
      out[k] = k === 'font' ? s.replace(/["\\;{}]/g, '') : s;
    }
  }
  return out;
}

const changed = () => { bus.emit('captions'); redraw(); };
export const captionById = id => captions.find(c => c.id === id) || null;
export const selectedCaption = () => captionById(capSel.id);
export function selectCaption(id, word = -1) { capSel.id = id; capSel.word = word; bus.emit('caption-selection'); redraw(); }

/** Split [start,end) between words in proportion to their length (longer words are spoken longer). */
export function spreadWords(words, start, end, even = false) {
  const w = words.map(x => (even ? 1 : Math.max(2, x.t.replace(/[^\p{L}\p{N}]/gu, '').length) + (/[.,!?…]$/.test(x.t) ? 2 : 0))), total = w.reduce((a, b) => a + b, 0);
  let acc = 0;
  words.forEach((x, i) => { x.s = Math.round(start + (end - start) * acc / total); acc += w[i]; x.e = Math.max(x.s + 1, Math.round(start + (end - start) * acc / total)); });
  return words;
}
export function addCaptionClip({ text = 'Your caption here', start = Math.round(app.frame), end, words, style = {}, preset } = {}) {
  start = Math.max(0, Math.round(start));
  let list;
  if (Array.isArray(words) && words.length) {
    list = words.map(w => ({ t: String(w.text ?? w.t ?? '').trim(), s: Math.round(w.start ?? w.s), e: Math.round(w.end ?? w.e), ...(w.color ? { color: w.color } : {}), ...(w.scale ? { scale: +w.scale } : {}) })).filter(w => w.t);
    if (!list.length || list.some(w => !Number.isFinite(w.s) || !Number.isFinite(w.e) || w.e <= w.s)) throw new Error('Every word needs text, start and end frames with end > start.');
    list.sort((a, b) => a.s - b.s); start = Math.min(start, list[0].s); end = Math.max(end ?? 0, ...list.map(w => w.e));
  } else {
    const tokens = String(text).trim().split(/\s+/).filter(Boolean); if (!tokens.length) throw new Error('Write the caption text first.');
    end = Math.round(end ?? start + Math.max(app.fps, tokens.length * app.fps * 0.38));
    if (end <= start) throw new Error('Caption end must be after its start.');
    list = spreadWords(tokens.map(t => ({ t })), start, end);
  }
  if (preset && !STYLE_PRESETS[preset]) throw new Error(`Unknown preset. Use: ${Object.keys(STYLE_PRESETS).join(', ')}`);
  const c = { id: uid('cap'), start, end: Math.round(end), words: list, style: { ...DEFAULT_STYLE, ...(preset ? STYLE_PRESETS[preset] : {}), ...cleanStyle(style) } };
  captions.push(c); captions.sort((a, b) => a.start - b.start);
  if (c.end > app.end) { app.end = c.end; bus.emit('range'); }
  selectCaption(c.id); changed(); return c;
}
export function removeCaption(id) { const i = captions.findIndex(c => c.id === id); if (i < 0) throw new Error('No such caption'); captions.splice(i, 1); if (capSel.id === id) selectCaption(null); changed(); }
/** Replace the sentence. Timing is kept when the word count is unchanged, otherwise redistributed over the clip. */
export function setText(c, text) {
  const tokens = String(text).trim().split(/\s+/).filter(Boolean); if (!tokens.length) throw new Error('Caption text cannot be empty.');
  if (tokens.length === c.words.length) c.words.forEach((w, i) => (w.t = tokens[i]));
  else c.words = spreadWords(tokens.map(t => ({ t })), c.start, c.end);
  changed();
}
export function setStyle(c, patch, all = false) { const p = cleanStyle(patch); (all ? captions : [c]).forEach(x => Object.assign(x.style, p)); changed(); }
export function setWord(c, index, { text, start, end, color, scale } = {}) {
  const w = c.words[index]; if (!w) throw new Error(`Caption has ${c.words.length} words (index 0-${c.words.length - 1}).`);
  if (text != null) w.t = String(text).trim() || w.t;
  if (start != null) w.s = Math.max(0, Math.round(start));
  if (end != null) w.e = Math.round(end);
  if (w.e <= w.s) w.e = w.s + 1;
  if (color !== undefined) { if (color) w.color = color; else delete w.color; }
  if (scale != null) { const n = Math.min(3, Math.max(0.3, +scale || 1)); if (n === 1) delete w.scale; else w.scale = n; }
  c.start = Math.min(c.start, w.s); c.end = Math.max(c.end, w.e); changed(); return w;
}
/** Move or stretch a whole clip; word timing follows proportionally. */
export function setClipRange(c, start, end) {
  start = Math.max(0, Math.round(start)); end = Math.max(start + 1, Math.round(end));
  const k = (end - start) / Math.max(1, c.end - c.start), map = f => Math.round(start + (f - c.start) * k);
  c.words.forEach(w => { w.s = map(w.s); w.e = Math.max(w.s + 1, map(w.e)); }); c.start = start; c.end = end; changed();
}
export function duplicateCaption(c) { const b = JSON.parse(JSON.stringify(c)), len = c.end - c.start; b.id = uid('cap'); b.words.forEach(w => { w.s += len; w.e += len; }); b.start += len; b.end += len; captions.push(b); selectCaption(b.id); changed(); return b; }
export const describeCaption = c => ({ id: c.id, start: c.start, end: c.end, text: c.words.map(w => w.t).join(' '), words: c.words.map((w, i) => ({ index: i, text: w.t, start: w.s, end: w.e, color: w.color, scale: w.scale })), style: c.style });

/* ---------------- custom fonts (embedded in the project as assets) ---------------- */
const loaded = new Map(); // family -> promise
function registerFontAsset(a) {
  const family = a.name.replace(/\.[^.]+$/, '').replace(/["\\;{}]/g, '');
  const key = family + '|' + a.id;
  if (!loaded.has(key)) loaded.set(key, a.blob.arrayBuffer().then(buf => new FontFace(family, buf).load()).then(f => { document.fonts.add(f); redraw(); }).catch(e => console.warn('font', a.name, e)));
  return { family, ready: loaded.get(key) };
}
export const customFonts = () => [...assets.values()].filter(a => a.type === 'font').map(a => registerFontAsset(a).family);
export const ensureFonts = () => Promise.all([...assets.values()].filter(a => a.type === 'font').map(a => registerFontAsset(a).ready));
export async function addFontFile(file) {
  if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) throw new Error('Choose a .ttf, .otf, .woff or .woff2 font file.');
  if (file.size > 20 * 1048576) throw new Error('Font file is larger than 20 MB.');
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer()), tag = String.fromCharCode(...head);
  if (!(['OTTO', 'wOFF', 'wOF2', 'true'].includes(tag) || (head[0] === 0 && head[1] === 1))) throw new Error(`${file.name} is not a font file.`);
  const a = addAsset({ name: file.name, type: 'font', blob: file }); const f = registerFontAsset(a); await f.ready; return f.family;
}

/* ---------------- drawing ---------------- */
const clamp01 = v => Math.min(1, Math.max(0, v));
const outBack = u => { const c = 2.2; return 1 + (c + 1) * (u - 1) ** 3 + c * (u - 1) ** 2; };
const fontOf = (s, px) => `${s.italic ? 'italic ' : ''}${s.weight} ${px}px "${s.font}", sans-serif`;

/** Word boxes for one clip at frame size W×H. Shrinks the font until the text fits the caption box. */
export function layoutCaption(ctx, c, W, H, words = c.words) {
  const s = c.style, maxW = W * s.width / 100, maxH = H * s.height / 100, tall = l => Math.max(1, ...l.map(b => b.w.scale || 1));
  let px = Math.max(8, Math.min(W, H) * s.size / 100), lines;
  for (let tries = 0; tries < 40; tries++) {
    ctx.font = fontOf(s, px);
    const space = px * (s.highlightBox ? 0.42 : 0.3); lines = [[]]; let x = 0, widest = 0;
    for (const w of words) {
      const text = s.uppercase ? w.t.toUpperCase() : w.t, k = w.scale || 1, width = ctx.measureText(text).width * k * (k > 1 ? s.activeScale : 1); // enlarged words reserve their full size
      if (x && x + space + width > maxW) { lines.push([]); x = 0; }
      const at = x ? x + space : 0; lines.at(-1).push({ w, text, x: at, width }); x = at + width; widest = Math.max(widest, x);
    }
    if ((widest <= maxW && lines.reduce((h, l) => h + tall(l), 0) * px * s.lineSpacing <= maxH) || px <= 8) break;
    px *= 0.92;
  }
  const lh = px * s.lineSpacing, total = lines.reduce((h, l) => h + tall(l), 0) * lh, cx = W * s.x / 100, cy = H * s.y / 100;
  const boxes = []; let top = cy - total / 2;
  lines.forEach(line => {
    const lw = line.length ? line.at(-1).x + line.at(-1).width : 0;
    const left = s.align === 'left' ? cx - maxW / 2 : s.align === 'right' ? cx + maxW / 2 - lw : cx - lw / 2;
    for (const b of line) boxes.push({ ...b, cx: left + b.x + b.width / 2, cy: top + lh * tall(line) / 2 });
    top += lh * tall(line);
  });
  return { px, lh, boxes, rect: { x: cx - maxW / 2, y: cy - maxH / 2, w: maxW, h: maxH }, textHeight: total, textWidth: Math.max(0, ...lines.map(l => (l.length ? l.at(-1).x + l.at(-1).width : 0))), cx, cy };
}

const roundRect = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };

function drawClip(g, c, W, H, frame) {
  const s = c.style, single = s.reveal === 'single';
  let words = c.words;
  if (single) { let cur = null; for (const w of c.words) if (frame >= w.s) cur = w; if (!cur || frame >= Math.max(cur.e, cur === c.words.at(-1) ? c.end : cur.e)) return; words = [cur]; }
  const L = layoutCaption(g, c, W, H, words), dur = Math.max(1, s.speed * app.fps);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  if (s.bgOpacity > 0) { g.globalAlpha = s.bgOpacity; g.fillStyle = s.background; roundRect(g, L.cx - L.textWidth / 2 - L.px * 0.4, L.cy - L.textHeight / 2 - L.px * 0.12, L.textWidth + L.px * 0.8, L.textHeight + L.px * 0.24, L.px * 0.25); g.globalAlpha = 1; }
  L.boxes.forEach((b, i) => {
    const w = b.w, appear = s.reveal === 'all' ? c.start + (s.animation === 'typewriter' ? w.s - c.words[0].s : 0) : w.s;
    if (frame < appear) return;
    const age = frame - appear, u = clamp01((age + 0.5) / dur), active = frame >= w.s && frame < w.e;
    let alpha = 1, scale = (w.scale ? w.scale : 1) * (active ? s.activeScale : 1), dx = 0, dy = 0, text = b.text;
    switch (s.animation) {
      case 'fade': alpha = u; break;
      case 'pop': scale *= Math.max(0.01, 0.4 + 0.6 * outBack(u)); alpha = clamp01(u * 2.5); break;
      case 'bounce': dy = -Math.abs(Math.sin(u * Math.PI * 2)) * (1 - u) * L.px * 0.7; alpha = clamp01(u * 3); break;
      case 'slide_up': dy = (1 - outBack(u)) * L.px; alpha = u; break;
      case 'slide_left': dx = (1 - outBack(u)) * L.px * 1.5; alpha = u; break;
      case 'zoom': scale *= 2.2 - 1.2 * (1 - (1 - u) ** 3); alpha = u; break;
      case 'typewriter': { const span = Math.max(1, Math.min(w.e - w.s, dur * 2)); text = b.text.slice(0, Math.ceil(b.text.length * clamp01((frame - w.s + 1) / span))); if (s.reveal === 'all' && frame < w.s) text = ''; break; }
      case 'shake': if (active) { dx = Math.sin(frame * 2.7 + i) * L.px * 0.05; dy = Math.cos(frame * 3.9 + i) * L.px * 0.05; } break;
      case 'wave': dy = Math.sin(frame / app.fps * 6 - i * 0.7) * L.px * 0.12; break;
    }
    if (!text || alpha <= 0) return;
    g.save(); g.translate(b.cx + dx, b.cy + dy); g.scale(scale, scale); g.globalAlpha = alpha; g.font = fontOf(s, L.px);
    if (active && s.highlightBox) { const bw = g.measureText(b.text).width; g.fillStyle = s.highlight; roundRect(g, -bw / 2 - L.px * 0.14, -L.px * 0.62, bw + L.px * 0.28, L.px * 1.2, L.px * 0.2); }
    if (s.shadow) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = L.px * 0.16; g.shadowOffsetY = L.px * 0.06; }
    if (s.strokeWidth > 0) { g.strokeStyle = s.stroke; g.lineWidth = L.px * s.strokeWidth / 100 * 1.6; g.strokeText(text, 0, 0); g.shadowColor = 'transparent'; }
    g.fillStyle = w.color || (active && !s.highlightBox ? s.highlight : s.color); g.fillText(text, 0, 0); g.restore();
  });
}
export const captionsAt = frame => captions.filter(c => frame >= c.start && frame < c.end);
export function drawCaptions(g, W, H, frame = app.frame) { for (const c of captionsAt(frame)) { g.save(); drawClip(g, c, W, H, frame); g.restore(); } }

/** `source` as-is when no caption is on screen, otherwise a copy of it with the captions painted on. */
let compose = null;
export function withCaptions(source, frame = app.frame) {
  if (!captionsAt(frame).length) return source;
  compose ||= document.createElement('canvas');
  if (compose.width !== source.width || compose.height !== source.height) { compose.width = source.width; compose.height = source.height; }
  const g = compose.getContext('2d'); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, compose.width, compose.height);
  g.drawImage(source, 0, 0); drawCaptions(g, compose.width, compose.height, frame); return compose;
}

/* redraw hook: the preview overlay registers itself here (kept free of DOM code) */
let painter = () => {};
export const setPainter = fn => { painter = fn; };
export function redraw() { painter(); }

registerProjectPart('captions', {
  save: () => ({ clips: JSON.parse(JSON.stringify(captions)) }),
  async load(d) { captions.length = 0; for (const c of d?.clips || []) captions.push({ ...c, style: { ...DEFAULT_STYLE, ...c.style } }); await ensureFonts(); changed(); },
  reset() { captions.length = 0; capSel.id = null; capSel.word = -1; changed(); },
});
