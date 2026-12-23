// Final-render capture: still PNG, PNG sequence (zip), frame-exact frame sampling.
import JSZip from 'jszip';
import { app, bus, status } from '../core/app.js';
import { download, nextFrame } from '../core/dom.js';
import { go, pause } from '../anim/tracks.js';
import { useActiveCameraForRender } from '../anim/cuts.js';
import { applyFilm, attachFilmCamera } from '../engine/film.js';
import { layoutViewport } from '../engine/engine.js';
import { setGizmosVisible, getGizmosVisible } from '../engine/gizmos.js';
import { setHelpersVisible, grid as editorGrid } from '../engine/environment.js';
import { setHighlightEnabled, isHighlightEnabled } from '../scene/selection.js';
import { stopAudio } from '../audio/audio.js';
import { vfxReady } from '../engine/vfx.js';
import { setFinalRenderMode } from '../engine/performance.js';
import { withCaptions, ensureFonts } from '../captions/captions.js';
import { cullToCamera, restoreCulled } from './culling.js';

/* ---- progress dialog + encoded-output preview (separate Download / Close) ---- */
let progressEl = null, cancelFlag = false;
function showProgress(label) {
  cancelFlag = false; progressEl?.remove();
  const bar = document.createElement('div'); bar.style.cssText = 'height:8px;border-radius:4px;background:var(--acc,#ff9a2e);width:0%;transition:width .1s';
  const txt = document.createElement('div'), cancel = document.createElement('button'); cancel.textContent = 'Cancel render'; cancel.onclick = () => { cancelFlag = true; txt.textContent = 'Cancelling…'; };
  const box = document.createElement('div'); box.style.cssText = 'background:#1c1f26;border:1px solid #333;border-radius:10px;padding:16px;min-width:300px;color:#ddd;display:grid;gap:10px';
  const track = document.createElement('div'); track.style.cssText = 'background:#333;border-radius:4px;overflow:hidden'; track.append(bar); box.append(Object.assign(document.createElement('b'), { textContent: label }), track, txt, cancel);
  progressEl = Object.assign(document.createElement('div'), {}); progressEl.style.cssText = 'position:fixed;inset:0;background:#000a;display:grid;place-items:center;z-index:50'; progressEl.append(box); document.body.append(progressEl);
  return { set(f, t) { bar.style.width = (100 * f).toFixed(1) + '%'; txt.textContent = t; }, close() { progressEl?.remove(); progressEl = null; } };
}
const checkCancel = () => { if (cancelFlag) throw new Error('Render cancelled'); };
let previewUrl = null;
export function showPreview(blob, name, info) {
  if (previewUrl) URL.revokeObjectURL(previewUrl); previewUrl = URL.createObjectURL(blob); document.getElementById('renderPreview')?.remove();
  const wrap = document.createElement('div'); wrap.id = 'renderPreview'; wrap.style.cssText = 'position:fixed;inset:0;background:#000d;display:grid;place-items:center;z-index:60';
  const box = document.createElement('div'); box.style.cssText = 'background:#1c1f26;border:1px solid #333;border-radius:10px;padding:14px;max-width:92vw;display:grid;gap:10px;color:#ddd';
  const v = Object.assign(document.createElement('video'), { src: previewUrl, controls: true, autoplay: false }); v.style.cssText = 'max-width:86vw;max-height:70vh;background:#000';
  const dl = document.createElement('button'); dl.textContent = '⬇ Download'; dl.onclick = () => download(blob, name);
  const close = document.createElement('button'); close.textContent = 'Close'; close.onclick = () => { wrap.remove(); URL.revokeObjectURL(previewUrl); previewUrl = null; };
  const info_ = document.createElement('div'); info_.textContent = info; info_.style.opacity = '.7';
  const bar = document.createElement('div'); bar.style.cssText = 'display:flex;gap:8px;align-items:center'; bar.append(dl, close, info_); box.append(v, bar); wrap.append(box); document.body.append(wrap);
}

/** Hide every editor-only helper mesh (empties, handles, motion path, pivot cursor…) for a clean render; returns a restore fn. */
function hideHelperMeshes() {
  const hidden = [];
  for (const m of app.scene.meshes) {
    const md = m.metadata || {};
    const helper = md.ui || md.pickHandle || m.renderingGroupId === 1 || /^(Motion path|Pivot|3D cursor)/i.test(m.name) || (md.kind === 'empty' && !md.keepInRender);
    if (helper && m.isVisible !== false) { m.isVisible = false; hidden.push(m); }
  }
  return () => hidden.forEach(m => { if (!m.isDisposed()) m.isVisible = true; });
}
export async function withRenderView(fn, { includeHelpers = false, res = null } = {}) {
  if (!app.activeCam?.metadata?.camera) throw new Error('Add a camera to render');
  pause();
  const { engine } = app;
  const was = { cv: app.camView, f: app.frame, res: [...app.res], hardwareScale: engine.getHardwareScalingLevel(), gizmos: getGizmosVisible(), grid: !!editorGrid?.isEnabled(), highlight: isHighlightEnabled() };
  let restoreHelpers = () => {}, switched = false;
  app.exporting = true; app.camView = true;
  try {
    attachFilmCamera(app.activeCam.metadata.camera); useActiveCameraForRender();
    setGizmosVisible(includeHelpers); setHelpersVisible(includeHelpers); setHighlightEnabled(false);
    if (!includeHelpers) restoreHelpers = hideHelperMeshes();
    if (res) app.res = [...res];
    switched = true; await setFinalRenderMode(true); applyFilm();
    engine.setHardwareScalingLevel(1); engine.setSize(app.res[0], app.res[1]);
    await ensureFonts(); await app.scene.whenReadyAsync?.();
    return await fn();
  } finally {
    try { restoreHelpers(); } catch (e) { console.warn('helper restore', e); }
    app.res = was.res;
    if (switched) { try { await setFinalRenderMode(false); } catch (e) { console.warn('performance restore', e); } }
    app.exporting = false; app.camView = was.cv;
    try { applyFilm(); useActiveCameraForRender(); setGizmosVisible(was.gizmos); setHelpersVisible(was.grid); setHighlightEnabled(was.highlight); } catch (e) { console.warn('viewport restore', e); }
    try { engine.setHardwareScalingLevel(was.hardwareScale); layoutViewport(); } catch (e) { console.warn('viewport layout restore', e); }
    try { go(was.f); } catch (e) { console.warn('frame restore', e); }
    stopAudio(); bus.emit('performance'); bus.emit('viewport-resized');
  }
}
export const draw = async (f, { deltaMs = null } = {}) => {
  go(f);
  await app.scene.whenReadyAsync?.();
  await vfxReady();
  // One scene render per sample. During final export we supply a fixed time step so
  // particle emitters and other time-based scene systems do not depend on machine speed.
  await nextFrame();
  const engine = app.engine, oldDelta = engine?._deltaTime;
  try {
    if (Number.isFinite(deltaMs) && deltaMs > 0 && engine) engine._deltaTime = deltaMs;
    cullToCamera();
    app.scene.render();
  } finally {
    restoreCulled();
    if (engine && oldDelta !== undefined) engine._deltaTime = oldDelta;
  }
  await nextFrame();
};
const blobOf = f => new Promise(r => withCaptions(app.canvas, f).toBlob(r, 'image/png'));

export const renderStill = () => withRenderView(async () => { await draw(Math.round(app.frame)); download(await blobOf(Math.round(app.frame)), `${app.projectName}-frame${Math.round(app.frame)}.png`); status('Still saved'); });

export async function renderPNGSequenceBlob() {
  return withRenderView(async () => {
    const zip = new JSZip(), n = app.end - app.start + 1, pr = showProgress('Rendering PNG sequence');
    try { for (let f = app.start, i = 0; f <= app.end; f++, i++) { checkCancel(); await draw(f); zip.file(`frame_${String(f).padStart(5, '0')}.png`, await blobOf(f)); pr.set((i + 1) / n, `Frame ${i + 1} / ${n}`); } }
    finally { pr.close(); }
    return await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  });
}
export async function renderPNGSequence() {
  const blob = await renderPNGSequenceBlob();
  download(blob, `${app.projectName}-frames.zip`); status('PNG sequence saved'); return blob;
}

export async function captureFrameDataURL(frame = Math.round(app.frame), { includeHelpers = false } = {}) {
  return withRenderView(async () => { const f = Math.max(app.start, Math.min(app.end, Math.round(frame))); await draw(f); return withCaptions(app.canvas, f).toDataURL('image/png'); }, { includeHelpers });
}

export async function captureStoryboardDataURL({ frames = null, columns = 4, width = 320, label = true, includeHelpers = false } = {}) {
  return withRenderView(async () => {
    const chosen = Array.isArray(frames) && frames.length ? frames : Array.from({ length: Math.min(16, Math.max(1, app.end - app.start + 1)) }, (_, i, a) => Math.round(app.start + i * (app.end - app.start) / Math.max(1, a.length - 1)));
    const cols = Math.max(1, Math.min(6, Math.round(columns) || 4)), cellW = Math.max(120, Math.min(640, Math.round(width) || 320));
    const cellH = Math.round(cellW * app.res[1] / app.res[0]), gap = 10, rows = Math.ceil(chosen.length / cols);
    const sheet = document.createElement('canvas'); sheet.width = gap + cols * (cellW + gap); sheet.height = gap + rows * (cellH + (label ? 22 : 0) + gap);
    const ctx = sheet.getContext('2d'); ctx.fillStyle = '#11151d'; ctx.fillRect(0, 0, sheet.width, sheet.height);
    for (let i = 0; i < chosen.length; i++) {
      checkCancel(); const f = Math.round(chosen[i]); await draw(f);
      const x = gap + (i % cols) * (cellW + gap), y = gap + Math.floor(i / cols) * (cellH + (label ? 22 : 0) + gap);
      ctx.drawImage(withCaptions(app.canvas, f), x, y, cellW, cellH);
      ctx.strokeStyle = '#8792a4'; ctx.strokeRect(x + .5, y + .5, cellW - 1, cellH - 1);
      if (label) { ctx.fillStyle = '#e4e8ee'; ctx.font = '12px system-ui'; ctx.fillText(`Frame ${f} · ${(f / app.fps).toFixed(2)}s`, x + 3, y + cellH + 15); }
    }
    return sheet.toDataURL('image/png');
  }, { includeHelpers });
}

