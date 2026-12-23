// Canvas timeline: ruler, one summary row per animated object (diamonds), camera-cut row, audio rows, drag/scrub/edit.
import { app, bus, status } from '../core/app.js';
import { $, el, select as sel, numberInput, checkbox } from '../core/dom.js';
import { allTracks, tracksOf, timeline, go, play, pause, setRange, setFps, markDirty, sortTrack, removeKeyAt, addKey, keySelected, deleteKeysAtFrame, togglePlay } from '../anim/tracks.js';
import { cuts, removeCutNear, cutTo } from '../anim/cuts.js';
import { byId, kindOf } from '../scene/registry.js';
import { select } from '../scene/selection.js';
import { INTERPS } from '../anim/easing.js';
import { audioClips, audioTrack, clipEnd } from '../audio/audio.js';
import { overlays, overlayTrack, selection, selectClip } from '../sequencer/sequencer.js';
import { openGraph } from './graph.js';
import { captions, capSel, selectCaption, removeCaption, setClipRange, setWord } from '../captions/captions.js';

const LW = 150, RH = 18, RULER = 20;
let cv, ctx, sel_ = new Set(), drag = null, scroll = 0, zoom = 1;
let loopControl = null, interpControl = null;
const keyId = (o, f) => `${o}@${f}`;
export const getTimelineState = () => ({ zoom, scroll, selected: [...sel_], loop: app.loop, interpolation: timeline.interp });
export function restoreTimelineState(state) {
  if (!state) return;
  zoom = state.zoom || 1;
  scroll = state.scroll || 0;
  sel_ = new Set(state.selected || []);
  if (loopControl) loopControl.checked = !!state.loop;
  timeline.interp = state.interpolation || timeline.interp;
  if (interpControl) interpControl.value = timeline.interp;
  draw();
}

function rows() {
  const owners = new Map();
  const capRows = [];
  if (captions.length) {
    const lanes = [];   // overlapping captions go on separate lanes
    for (const c of captions) { let i = lanes.findIndex(l => l.at(-1).end <= c.start); if (i < 0) i = lanes.push([]) - 1; lanes[i].push(c); }
    lanes.forEach((l, i) => capRows.push({ type: 'cap', label: i ? '' : '💬 Captions', blocks: l.map(c => ({ c, s: c.start, e: c.end, text: c.words.map(w => w.t).join(' '), on: capSel.id === c.id })) }));
    const c = captions.find(x => x.id === capSel.id);
    if (c) capRows.push({ type: 'word', label: '   ↳ words', blocks: c.words.map((w, i) => ({ c, i, s: w.s, e: w.e, text: w.t, on: capSel.word === i })) });
  }
  allTracks().forEach(t => { if (!owners.has(t.owner)) owners.set(t.owner, []); owners.get(t.owner).push(t); });
  const out = [...capRows, ...[...owners.entries()].map(([o, ts]) => ({ type: 'obj', id: o, label: o === 'film' ? 'Film / Post FX' : (byId(o)?.name || o), frames: [...new Set(ts.flatMap(t => t.k.map(k => k.f)))].sort((a, b) => a - b) }))];
  out.push({ type: 'cuts', label: 'Camera cuts', frames: cuts.map(c => c.f) });
  overlays.slice().sort((a, b) => b.order - a.order).forEach(c => out.push({ type: 'overlay', id: c.id, label: '▣ ' + c.name, c }));
  audioClips.forEach(a => out.push({ type: 'audio', id: a.id, label: '♪ ' + a.name, a }));
  return out;
}
const fx = f => LW + (f - app.start) / Math.max(1, app.end - app.start) * (cv.clientWidth - LW - 10) * zoom - scroll;
const fromX = x => app.start + (x + scroll - LW) / ((cv.clientWidth - LW - 10) * zoom) * Math.max(1, app.end - app.start);

function draw() {
  if (!cv) return; const dpr = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== w * dpr || cv.height !== h * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
  const css = getComputedStyle(document.documentElement), c = n => css.getPropertyValue(n).trim() || '#888';
  ctx.fillStyle = '#181a20'; ctx.fillRect(0, 0, w, h);
  ctx.font = '10px system-ui'; ctx.textBaseline = 'middle';
  // ruler
  const span = app.end - app.start, pxPerF = (w - LW - 10) * zoom / Math.max(1, span);
  let step = 1; while (step * pxPerF < 38) step *= step < 5 ? 5 : 2; if (step === 5) step = 5;
  ctx.fillStyle = '#20232b'; ctx.fillRect(0, 0, w, RULER);
  ctx.strokeStyle = '#2d313b'; ctx.fillStyle = '#8b92a3';
  for (let f = Math.ceil(app.start / step) * step; f <= app.end; f += step) { const x = fx(f); if (x < LW) continue; ctx.beginPath(); ctx.moveTo(x, RULER - 6); ctx.lineTo(x, h); ctx.stroke(); ctx.fillText(f, x + 3, 9); }
  // rows
  const R = rows(); ctx.save(); ctx.beginPath(); ctx.rect(0, RULER, w, h - RULER); ctx.clip(); R.forEach((r, i) => {
    const y = RULER + i * RH - (draw.sy || 0); if (y > h) return;
    ctx.fillStyle = i % 2 ? '#1b1e25' : '#1e2128'; ctx.fillRect(0, y, w, RH);
    if (r.type === 'obj' && app.selected?.metadata?.id === r.id) { ctx.fillStyle = 'rgba(255,154,46,.12)'; ctx.fillRect(0, y, w, RH); }
    ctx.fillStyle = r.type === 'cuts' ? '#6ac' : '#c9cedb'; ctx.fillText(r.label.slice(0, 22), 8, y + RH / 2);
    if (r.type === 'cap' || r.type === 'word') {
      for (const bl of r.blocks) {
        const x0 = Math.max(LW, fx(bl.s)), x1 = fx(bl.e); if (x1 <= LW) continue;
        ctx.fillStyle = r.type === 'cap' ? '#2f6f9f' : '#8a6d2f'; ctx.fillRect(x0 + 0.5, y + 2, Math.max(3, x1 - x0 - 1), RH - 4);
        ctx.save(); ctx.beginPath(); ctx.rect(x0, y, Math.max(3, x1 - x0), RH); ctx.clip(); ctx.fillStyle = '#fff'; ctx.fillText(bl.text, x0 + 4, y + RH / 2); ctx.restore();
        if (bl.on) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.strokeRect(x0 + 0.5, y + 2, Math.max(3, x1 - x0 - 1), RH - 4); ctx.lineWidth = 1; }
      }
    } else if (r.type === 'audio' || r.type === 'overlay') {
      const clip = r.a || r.c, au = r.type === 'audio', s0 = clip.start, e0 = au ? clipEnd(clip) : clip.end, x0 = Math.max(LW, fx(s0)), x1 = fx(e0), isSel = selection.id === clip.id;
      ctx.fillStyle = (au ? clip.mute || audioTrack.mute : !clip.visible || !overlayTrack.visible) ? '#3a3f4b' : au ? '#3f7a58' : '#7a5f9a';
      ctx.fillRect(x0, y + 2, Math.max(4, x1 - x0), RH - 4);
      if (au && clip.peaks) { ctx.fillStyle = 'rgba(255,255,255,.45)'; const n = clip.peaks.length, span = x1 - fx(s0); for (let px = Math.max(x0, fx(s0)); px < x1; px += 2) { const u = (px - fx(s0)) / span, pk = clip.peaks[Math.min(n - 1, Math.floor((clip.inPoint / clip.duration + u * (clip.outPoint - clip.inPoint) / clip.duration) * n))] || 0; ctx.fillRect(px, y + RH / 2 - pk * 6, 1.5, pk * 12 + 1); } }
      if (isSel) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.strokeRect(x0, y + 2, Math.max(4, x1 - x0), RH - 4); ctx.lineWidth = 1; }
    } else r.frames.forEach(f => {
      const x = fx(f); if (x < LW - 4) return; const s = sel_.has(keyId(r.id || 'cuts', f));
      ctx.save(); ctx.translate(x, y + RH / 2); ctx.rotate(Math.PI / 4); ctx.fillStyle = s ? '#fff' : r.type === 'cuts' ? '#4aa3d9' : '#ff9a2e'; ctx.fillRect(-4, -4, 8, 8); ctx.restore();
    });
  });
  ctx.restore();
  ctx.fillStyle = '#20232b'; ctx.fillRect(0, 0, LW, RULER);
  // loop range markers + playhead
  const px = fx(app.frame); ctx.strokeStyle = '#ff4d4d'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke(); ctx.lineWidth = 1;
  ctx.fillStyle = '#ff4d4d'; ctx.fillRect(px - 14, 0, 28, 12); ctx.fillStyle = '#fff'; ctx.fillText(Math.round(app.frame), px - 9, 6);
  draw.rows = R;
}

function hit(e) {
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  if (y < RULER || x < LW) return { x, y, ruler: y < RULER };
  const i = Math.floor((y - RULER + (draw.sy || 0)) / RH), row = draw.rows?.[i];
  if (row && (row.type === 'cap' || row.type === 'word')) {
    const bl = row.blocks.find(b => x >= fx(b.s) - 4 && x <= fx(b.e) + 4 && x >= fx(b.s) - 1 && x <= fx(b.e) + 1) || row.blocks.find(b => x >= fx(b.s) - 4 && x <= fx(b.e) + 4);
    if (bl) { const w = fx(bl.e) - fx(bl.s), edge = Math.min(6, w / 4); return { x, y, row, block: bl, bar: x - fx(bl.s) < edge ? 'L' : fx(bl.e) - x < edge ? 'R' : 'M' }; }
    return { x, y, row: null };
  }
  if (row && (row.type === 'audio' || row.type === 'overlay')) { const c = row.a || row.c, e = row.type === 'audio' ? clipEnd(c) : c.end, xs = fx(c.start), xe = fx(e); if (x >= xs - 4 && x <= xe + 4) return { x, y, row, bar: Math.abs(x - xs) < 6 ? 'L' : Math.abs(x - xe) < 6 ? 'R' : 'M', clip: c }; }
  if (!row || !row.frames) return { x, y, row };
  const f = row.frames.find(f => Math.abs(fx(f) - x) < 6); return { x, y, row, f };
}

export function initTimelineUI() {
  cv = $('#tl'); ctx = cv.getContext('2d');
  // transport
  const T = $('#transport'), fr = el('input', { type: 'number', class: 'tiny', title: 'Current frame' });
  fr.onchange = () => go(Math.max(0, parseInt(fr.value) || 0));
  const start = numberInput(app.start, v => setRange(v, app.end), { step: 1 }), end = numberInput(app.end, v => setRange(app.start, v), { step: 1 }), fps = numberInput(app.fps, v => setFps(v), { step: 1 });
  [start, end, fps, fr].forEach(i => i.classList.add('tiny'));
  const lbl = t => el('span', { class: 'lbl', text: t });
  loopControl = checkbox(app.loop, v => (app.loop = v));
  interpControl = sel(INTERPS.map(k => [k, k]), timeline.interp, v => { timeline.interp = v; sel_.forEach(id => 0); applyInterpToSel(v); });
  T.append(el('button', { text: '⏮', onclick: () => go(app.start) }), el('button', { text: '▶/⏸', onclick: togglePlay }), el('button', { text: '⏭', onclick: () => go(app.end) }),
    lbl('Frame'), fr, lbl('Start'), start, lbl('End'), end, lbl('FPS'), fps, lbl('Loop'), loopControl,
    lbl('Key'), interpControl,
    el('button', { text: '◆ Key selected', title: 'I', onclick: () => app.selected && keySelected(app.selected) }),
    el('button', { text: '✕ Delete key', onclick: delSel }),
    el('button', { text: 'Cut', title: 'Cut to the selected camera here', onclick: () => { const n = app.selected; if (n?.metadata?.kind === 'camera') cutTo(n); else status('Select a camera first', true); } }),
    el('button', { text: 'Graph', onclick: () => openGraph() }),
    el('button', { text: '＋', title: 'Zoom in', onclick: () => { zoom = Math.min(16, zoom * 1.5); draw(); } }), el('button', { text: '－', onclick: () => { zoom = Math.max(1, zoom / 1.5); scroll = 0; draw(); } }));
  const sync = () => { if (document.activeElement !== fr) fr.value = Math.round(app.frame); start.value = app.start; end.value = app.end; fps.value = app.fps; draw(); };
  ['frame', 'keys', 'range', 'selection', 'clips', 'audio', 'overlays', 'clip-selection', 'captions', 'caption-selection'].forEach(e => bus.on(e, sync)); new ResizeObserver(draw).observe(cv); sync();

  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId); const h = hit(e);
    if (h.ruler || (h.x >= LW && !h.row)) { drag = { type: 'scrub' }; go(Math.max(0, Math.round(fromX(h.x)))); return; }
    if (h.block) {
      const bl = h.block; if (h.row.type === 'cap') { selectCaption(bl.c.id); drag = { type: 'cap', c: bl.c, mode: h.bar, x0: fromX(h.x), s0: bl.c.start, e0: bl.c.end, words: bl.c.words.map(w => ({ s: w.s, e: w.e })) }; }
      else { selectCaption(bl.c.id, bl.i); drag = { type: 'word', c: bl.c, i: bl.i, mode: h.bar, x0: fromX(h.x), s0: bl.s, e0: bl.e }; }
      draw(); return;
    }
    if (h.row?.type === 'obj' && h.x < LW) { select(byId(h.row.id)); return; }
    if (h.f !== undefined) {
      const kid = keyId(h.row.id || 'cuts', h.f); if (!e.shiftKey && !sel_.has(kid)) sel_.clear(); sel_.add(kid);
      drag = { type: 'keys', start: fromX(h.x), moved: 0 }; if (h.row.type === 'obj') select(byId(h.row.id), { quiet: true }); draw(); return;
    }
    if (h.bar) { const lock = h.row.type === 'audio' ? audioTrack.lock : overlayTrack.lock; selectClip(h.row.type, h.clip.id); if (!lock) drag = { type: 'bar', row: h.row, clip: h.clip, mode: h.bar, x0: fromX(h.x), s0: h.clip.start, e0: h.row.type === 'audio' ? clipEnd(h.clip) : h.clip.end, in0: h.clip.inPoint }; draw(); return; }
    else { sel_.clear(); go(Math.max(0, Math.round(fromX(h.x)))); drag = { type: 'scrub' }; }
  });
  cv.addEventListener('pointermove', e => {
    if (!drag) return; const r = cv.getBoundingClientRect(), x = e.clientX - r.left;
    if (drag.type === 'scrub') go(Math.max(0, Math.round(fromX(x))));
    else if (drag.type === 'bar') dragBar(fromX(x));
    else if (drag.type === 'cap') {
      const d = Math.round(fromX(x) - drag.x0), c = drag.c;
      c.words.forEach((w, i) => Object.assign(w, drag.words[i])); c.start = drag.s0; c.end = drag.e0;   // always re-apply from the drag start (no rounding drift)
      if (drag.mode === 'M') { const s = Math.max(0, drag.s0 + d); setClipRange(c, s, s + drag.e0 - drag.s0); }
      else if (drag.mode === 'L') setClipRange(c, Math.min(drag.e0 - 1, drag.s0 + d), drag.e0);
      else setClipRange(c, drag.s0, Math.max(drag.s0 + 1, drag.e0 + d));
    }
    else if (drag.type === 'word') {
      const d = Math.round(fromX(x) - drag.x0), len = drag.e0 - drag.s0;
      if (drag.mode === 'M') { const s = Math.max(0, drag.s0 + d); setWord(drag.c, drag.i, { start: s, end: s + len }); }
      else if (drag.mode === 'L') setWord(drag.c, drag.i, { start: Math.min(drag.e0 - 1, drag.s0 + d) });
      else setWord(drag.c, drag.i, { end: Math.max(drag.s0 + 1, drag.e0 + d) });
    }
    else if (drag.type === 'keys') { const d = Math.round(fromX(x) - drag.start) - drag.moved; if (d) { moveSel(d); drag.moved += d; } }
  });
  cv.addEventListener('pointerup', () => { drag = null; });
  cv.addEventListener('dblclick', e => { const h = hit(e); if (h.f !== undefined) go(h.f); });
  cv.addEventListener('wheel', e => { e.preventDefault(); const over = RULER + (draw.rows?.length || 0) * RH - cv.clientHeight;
    if (e.ctrlKey) { zoom = Math.min(16, Math.max(1, zoom * (e.deltaY < 0 ? 1.15 : 0.87))); } else if (over > 0 && e.clientX - cv.getBoundingClientRect().left < LW) draw.sy = Math.min(over + RH, Math.max(0, (draw.sy || 0) + e.deltaY)); else scroll = Math.max(0, scroll + e.deltaY); draw(); }, { passive: false });
  addEventListener('keydown', e => { if ((e.key === 'Delete' || e.key === 'Backspace') && e.target === cv) { if (!sel_.size && capSel.id) removeCaption(capSel.id); else delSel(); } });
  cv.tabIndex = 0;
}

function selKeys() { return [...sel_].map(s => { const [o, f] = s.split('@'); return { o, f: +f }; }); }
function moveSel(d) {
  const ks = selKeys(); const next = new Set();
  ks.forEach(({ o, f }) => {
    if (o === 'cuts') { const c = cuts.find(c => c.f === f); if (c) c.f = Math.max(0, f + d); }
    else tracksOf(o).forEach(t => t.k.forEach(k => { if (k.f === f) k.f = Math.max(0, f + d); }));
    next.add(keyId(o, Math.max(0, f + d)));
  });
  sel_ = next; allTracks().forEach(t => t.k.sort((a, b) => a.f - b.f)); cuts.sort((a, b) => a.f - b.f); markDirty(); go(app.frame);
}
function delSel() {
  selKeys().forEach(({ o, f }) => { if (o === 'cuts') { const i = cuts.findIndex(c => c.f === f); if (i >= 0) cuts.splice(i, 1); } else tracksOf(o).forEach(t => removeKeyAt(t.owner, t.sub, t.path, f)); });
  sel_.clear(); markDirty(); go(app.frame);
}
function applyInterpToSel(v) { selKeys().forEach(({ o, f }) => tracksOf(o).forEach(t => t.k.forEach(k => { if (k.f === f) k.i = v; }))); if (sel_.size) markDirty(); }

function snap(f, self) { // snap to playhead and neighbouring clip edges within ~6px
  const px = 6 / ((cv.clientWidth - LW - 10) * zoom / Math.max(1, app.end - app.start)); let best = Math.round(f), bd = px;
  const cands = [app.frame, ...overlays.filter(c => c !== self).flatMap(c => [c.start, c.end]), ...audioClips.filter(c => c !== self).flatMap(c => [c.start, clipEnd(c)])];
  cands.forEach(c => { if (Math.abs(c - f) < bd) { bd = Math.abs(c - f); best = Math.round(c); } }); return best;
}
function dragBar(fNow) {
  const { clip, row, mode } = drag, au = row.type === 'audio', d = fNow - drag.x0, len = drag.e0 - drag.s0;
  if (mode === 'M') { const ns = Math.max(0, snap(drag.s0 + d, clip)), ne = snap(drag.s0 + d + len, clip); const s0 = Math.abs(ne - len - (drag.s0 + d)) < Math.abs(ns - (drag.s0 + d)) ? ne - len : ns; clip.start = Math.max(0, s0); if (!au) clip.end = clip.start + len; }
  else if (mode === 'L') { const ns = Math.min(snap(drag.s0 + d, clip), drag.e0 - 1); if (au) { const df = Math.max(ns, 0) - drag.s0, ni = drag.in0 + df / app.fps * clip.speed; if (ni < 0 || ni >= clip.outPoint - 0.02) return; clip.inPoint = ni; } clip.start = Math.max(0, ns); }
  else { const ne = Math.max(snap(drag.e0 + d, clip), drag.s0 + 1); if (au) clip.outPoint = Math.min(clip.duration, Math.max(clip.inPoint + 0.02, clip.inPoint + (ne - clip.start) / app.fps * clip.speed)); else clip.end = ne; }
  bus.emit(au ? 'audio' : 'overlays');
}
