// Export: still PNG, PNG sequence (zip), frame-by-frame and realtime WebM via MediaRecorder.
import JSZip from 'jszip';
import { app, bus, status } from '../core/app.js';
import { download, nextFrame } from '../core/dom.js';
import { go, pause } from '../anim/tracks.js';
import { useActiveCameraForRender } from '../anim/cuts.js';
import { attachFilmCamera } from '../engine/film.js';
import { layoutViewport } from '../engine/engine.js';
import { setGizmosVisible } from '../engine/gizmos.js';
import { setHelpersVisible } from '../engine/environment.js';
import { setHighlightEnabled } from '../scene/selection.js';
import { audioClips, audioStream, startAudio, stopAudio } from '../audio/audio.js';
import { setFinalRenderMode } from '../engine/performance.js';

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

async function withRenderView(fn) {
  pause(); const was = { cv: app.camView, f: app.frame };
  if (!app.activeCam?.metadata?.camera) throw new Error('Add a camera to render');
  app.exporting = true; app.camView = true; attachFilmCamera(app.activeCam.metadata.camera); useActiveCameraForRender();
  setGizmosVisible(false); setHelpersVisible(false); setHighlightEnabled(false);
  await setFinalRenderMode(true);
  const { engine, canvas } = app; engine.setHardwareScalingLevel(1);
  engine.setSize(app.res[0], app.res[1]);
  try { return await fn(); } finally {
    await setFinalRenderMode(false);
    app.exporting = false; app.camView = was.cv; useActiveCameraForRender(); setGizmosVisible(!was.cv); setHelpersVisible(!was.cv); setHighlightEnabled(true);
    layoutViewport(); go(was.f); stopAudio();
  }
}
const draw = async f => { go(f); app.scene.render(); await nextFrame(); app.scene.render(); };
const waitUntil = deadline => {
  const delay = deadline - performance.now();
  return delay > 0 ? new Promise(resolve => setTimeout(resolve, delay)) : Promise.resolve();
};
const blobOf = () => new Promise(r => app.canvas.toBlob(r, 'image/png'));

export const renderStill = () => withRenderView(async () => { await draw(Math.round(app.frame)); download(await blobOf(), `${app.projectName}-frame${Math.round(app.frame)}.png`); status('Still saved'); });

export async function renderPNGSequenceBlob() {
  return withRenderView(async () => {
    const zip = new JSZip(), n = app.end - app.start + 1, pr = showProgress('Rendering PNG sequence');
    try { for (let f = app.start, i = 0; f <= app.end; f++, i++) { checkCancel(); await draw(f); zip.file(`frame_${String(f).padStart(5, '0')}.png`, await blobOf()); pr.set((i + 1) / n, `Frame ${i + 1} / ${n}`); } }
    finally { pr.close(); }
    return await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  });
}
export async function renderPNGSequence() {
  const blob = await renderPNGSequenceBlob();
  download(blob, `${app.projectName}-frames.zip`); status('PNG sequence saved'); return blob;
}

export async function captureFrameDataURL(frame = Math.round(app.frame)) {
  return withRenderView(async () => { await draw(Math.max(app.start, Math.min(app.end, Math.round(frame)))); return app.canvas.toDataURL('image/png'); });
}

export async function captureStoryboardDataURL({ frames = null, columns = 4, width = 320, label = true } = {}) {
  return withRenderView(async () => {
    const chosen = Array.isArray(frames) && frames.length ? frames : Array.from({ length: Math.min(16, Math.max(1, app.end - app.start + 1)) }, (_, i, a) => Math.round(app.start + i * (app.end - app.start) / Math.max(1, a.length - 1)));
    const cols = Math.max(1, Math.min(6, Math.round(columns) || 4)), cellW = Math.max(120, Math.min(640, Math.round(width) || 320));
    const cellH = Math.round(cellW * app.res[1] / app.res[0]), gap = 10, rows = Math.ceil(chosen.length / cols);
    const sheet = document.createElement('canvas'); sheet.width = gap + cols * (cellW + gap); sheet.height = gap + rows * (cellH + (label ? 22 : 0) + gap);
    const ctx = sheet.getContext('2d'); ctx.fillStyle = '#11151d'; ctx.fillRect(0, 0, sheet.width, sheet.height);
    for (let i = 0; i < chosen.length; i++) {
      checkCancel(); const f = Math.round(chosen[i]); await draw(f);
      const x = gap + (i % cols) * (cellW + gap), y = gap + Math.floor(i / cols) * (cellH + (label ? 22 : 0) + gap);
      ctx.drawImage(app.canvas, x, y, cellW, cellH);
      ctx.strokeStyle = '#8792a4'; ctx.strokeRect(x + .5, y + .5, cellW - 1, cellH - 1);
      if (label) { ctx.fillStyle = '#e4e8ee'; ctx.font = '12px system-ui'; ctx.fillText(`Frame ${f} · ${(f / app.fps).toFixed(2)}s`, x + 3, y + cellH + 15); }
    }
    return sheet.toDataURL('image/png');
  });
}

export async function renderVideoBlob({ realtime = false } = {}) {
  return withRenderView(async () => {
    if (!globalThis.MediaRecorder || !app.canvas.captureStream) throw new Error('This browser does not support WebM MediaRecorder export. Use PNG sequence instead.');
    const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
    if (!mime) throw new Error('No supported WebM codec was found by this browser.');
    const vs = app.canvas.captureStream(0), tracks = [...vs.getVideoTracks()];
    const hasAudio = audioClips.some(a => !a.mute);
    const stream = new MediaStream(hasAudio ? [...tracks, ...audioStream().getAudioTracks()] : tracks);
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: app.quality * 1e6 }), chunks = [];
    rec.ondataavailable = e => e.data.size && chunks.push(e.data); const done = new Promise(r => (rec.onstop = r));
    rec.start(250); const frameMs = 1000 / app.fps, n = app.end - app.start + 1;
    const pr = showProgress(realtime ? 'Rendering (realtime)' : 'Rendering video'); let aborted = null;
    go(app.start); if (hasAudio) startAudio(app.start, true);
    try {
      if (realtime) {
        const t0 = performance.now();
        let target = t0;
        for (let f = app.start; f <= app.end;) {
          checkCancel();
          f = app.start + Math.floor((performance.now() - t0) / frameMs);
          go(Math.min(f, app.end));
          app.scene.render();
          tracks[0].requestFrame?.();
          target += frameMs;
          await waitUntil(target);
        }
      } else {
        let target = performance.now() + frameMs;
        for (let f = app.start, i = 0; f <= app.end; f++, i++) {
          checkCancel();
          await draw(f);
          tracks[0].requestFrame?.();
          await waitUntil(target);
          target = Math.max(target + frameMs, performance.now() + frameMs);
          pr.set((i + 1) / n, `Frame ${i + 1} / ${n} · ${((i + 1) / app.fps).toFixed(1)} s`);
        }
      }
    } catch (e) { aborted = e; } finally { pr.close(); }
    await new Promise(r => setTimeout(r, 200)); if (rec.state !== 'inactive') rec.stop(); await done; stopAudio();
    if (aborted) throw aborted;
    const blob = new Blob(chunks, { type: mime.split(';')[0] });
    if (blob.size < 1000) throw new Error('The browser produced an empty video.');
    return blob;
  });
}
export async function renderVideo({ realtime = false } = {}) {
  const blob = await renderVideoBlob({ realtime });
  showPreview(blob, `${app.projectName}.webm`, `${blob.type} · ${app.res[0]}×${app.res[1]} · ${app.fps} fps · ${app.end - app.start + 1} frames · ${(blob.size / 1048576).toFixed(1)} MB`);
  status('Render complete — preview opened'); return blob;
}
