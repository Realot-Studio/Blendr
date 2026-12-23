// Camera-view overlay: live captions, plus drag-to-move / drag-corner-to-resize for the selected caption or title card.
import { app, bus } from '../core/app.js';
import { el } from '../core/dom.js';
import { drawCaptions, setPainter, selectedCaption, setStyle, captionsAt, layoutCaption } from './captions.js';
import { kindOf } from '../scene/registry.js';
import { cardBox, setCardBox } from '../scene/titles.js';

let cv, g, drag = null;

function target() { // what the handles edit right now
  if (app.selected && kindOf(app.selected) === 'title' && app.selected.isEnabled()) { const b = cardBox(app.selected); if (b) return { get: () => cardBox(app.selected), set: p => setCardBox(app.selected, p) }; }
  const c = selectedCaption();
  if (c && captionsAt(app.frame).includes(c)) return { get: () => ({ x: c.style.x, y: c.style.y, width: c.style.width, height: c.style.height }), set: p => setStyle(c, p) };
  return null;
}
function paint() {
  if (!cv || app.exporting) return;
  const view = app.canvas, show = app.camView;
  cv.style.display = show ? 'block' : 'none'; if (!show) return;
  Object.assign(cv.style, { left: view.style.left, top: view.style.top, width: view.style.width, height: view.style.height });
  // lay out in real render pixels so wrapping and auto-shrink match the export exactly
  const [W, H] = app.res; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  g.clearRect(0, 0, W, H); drawCaptions(g, W, H, app.frame);
  const t = !app.playing && target(); cv.style.pointerEvents = t ? 'auto' : 'none';
  if (t) {
    const b = t.get(), w = W * b.width / 100, h = H * b.height / 100, x = W * b.x / 100 - w / 2, y = H * b.y / 100 - h / 2, k = Math.max(W, H) / 900;
    g.save(); g.strokeStyle = '#ff9a2e'; g.lineWidth = 2 * k; g.setLineDash([8 * k, 6 * k]); g.strokeRect(x, y, w, h); g.setLineDash([]); g.fillStyle = '#ff9a2e'; g.fillRect(x + w - 9 * k, y + h - 9 * k, 18 * k, 18 * k); g.restore();
  }
}
export function initCaptionPreview() {
  cv = el('canvas', { id: 'captionCanvas', 'aria-label': 'Caption preview' }); cv.style.cssText = 'position:absolute;z-index:5;pointer-events:none;touch-action:none';
  app.host.append(cv); g = cv.getContext('2d'); setPainter(paint);
  ['frame', 'camera-view', 'viewport-resized', 'selection', 'caption-selection', 'transport', 'keys', 'range', 'captions', 'assets'].forEach(e => bus.on(e, paint));
  const pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * 100, y: (e.clientY - r.top) / r.height * 100 }; };
  cv.addEventListener('pointerdown', e => {
    const t = target(); if (!t) return; const p = pos(e), b = t.get();
    const corner = Math.abs(p.x - (b.x + b.width / 2)) < 3 && Math.abs(p.y - (b.y + b.height / 2)) < 4;
    const inside = Math.abs(p.x - b.x) <= b.width / 2 && Math.abs(p.y - b.y) <= b.height / 2;
    if (!corner && !inside) return;
    drag = { t, p, b, corner }; cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener('pointermove', e => {
    if (!drag) return; const p = pos(e), dx = p.x - drag.p.x, dy = p.y - drag.p.y, b = drag.b;
    drag.t.set(drag.corner ? { width: Math.max(5, b.width + dx * 2), height: Math.max(3, b.height + dy * 2) } : { x: +(b.x + dx).toFixed(2), y: +(b.y + dy).toFixed(2) });
    paint();
  });
  cv.addEventListener('pointerup', () => { if (drag) { drag = null; bus.emit('transform', app.selected); } });
  paint();
}
