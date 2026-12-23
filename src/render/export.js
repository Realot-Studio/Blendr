import { exportHDR } from '../library/online.js';
// Frame-exact video export: timeline fps + frame range, frame-by-frame (never real-time), WebCodecs encode,
// retries, hidden-tab pause, frame-count check, post-export verification, async job API (request/status/cancel).
import { app, bus, status, uid } from '../core/app.js';
import { download } from '../core/dom.js';
import { withRenderView, draw } from './render.js';
import { captions, drawCaptions } from '../captions/captions.js';
import { culling, cullStats } from './culling.js';
import { setActiveCamera } from '../anim/cuts.js';
import { applyPerformanceSettings } from '../engine/performance.js';
import { applyFilm } from '../engine/film.js';
import { serializeWorld, restoreWorld } from '../engine/environment.js';
import { muxWebm, opusHead } from './webm.js';
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { audioClips } from '../audio/audio.js';
import { putExportJob, getExportJob, listExportJobs, deleteExportJob, putExportFrame, getExportFrame, deleteExportFrames } from '../project/storage.js';

export const PRESETS = {
  draft:    { w: 1280, h: 720,  mbps: 4,  label: 'Draft 1280×720' },
  standard: { w: 1920, h: 1080, mbps: 8,  label: 'Standard 1920×1080' },
  cinema:   { w: 1920, h: 1080, mbps: 14, label: 'Cinema 1920×1080 (film look)', film: true },
  shorts:   { w: 1080, h: 1920, mbps: 8,  label: 'Shorts 1080×1920' },
  max:      { w: 3840, h: 2160, mbps: 32, label: 'Max 3840×2160' },
};
const jobs = new Map(); let running = null; const queue = [];
const SNAP_KEY = 'blendr.editSnapshot';
function captureEditSnapshot() {
  return { ts: Date.now(), res: [...app.res], quality: app.quality, fps: app.fps, start: app.start, end: app.end,
    performance: { ...app.performance }, film: { ...app.film }, fx: { ...app.fx }, world: serializeWorld(), activeCameraId: app.activeCam?.metadata?.id || null,
    frame: app.frame, mode: 'edit' };
}
async function restoreSnapshotState(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return;
  if (Array.isArray(snapshot.res) && snapshot.res.length === 2) app.res = snapshot.res.map(Number);
  if (Number.isFinite(snapshot.quality)) app.quality = snapshot.quality;
  if (Number.isFinite(snapshot.fps)) app.fps = snapshot.fps;
  if (Number.isFinite(snapshot.start)) app.start = snapshot.start;
  if (Number.isFinite(snapshot.end)) app.end = snapshot.end;
  Object.assign(app.performance, snapshot.performance || {});
  Object.assign(app.film, snapshot.film || {});
  Object.assign(app.fx, snapshot.fx || {});
  if (snapshot.world) await restoreWorld(snapshot.world);
  const camera = snapshot.activeCameraId ? app.scene.getNodes().find(n => n.metadata?.id === snapshot.activeCameraId) : null;
  setActiveCamera(camera || null);
  if (Number.isFinite(snapshot.frame)) app.frame = snapshot.frame;
}

export const summarize = (o = {}) => {
  const p = PRESETS[o.preset || 'standard'] || PRESETS.standard, s = Math.round(o.startFrame ?? app.start), e = Math.round(o.endFrame ?? app.end), n = e - s + 1;
  return { fps: app.fps, startFrame: s, endFrame: e, frames: n, durationSeconds: +(n / app.fps).toFixed(3), width: o.width || p.w, height: o.height || p.h, preset: o.preset || 'standard',
    text: `${app.fps} fps, frames ${s} to ${e}, ${(n / app.fps).toFixed(2)} seconds, ${o.width || p.w} x ${o.height || p.h}` };
};

async function mixAudio(s, n, fps) {
  const clips = audioClips.filter(a => !a.mute); if (!clips.length) return null;
  const rate = 48000, dur = n / fps, ctx = new OfflineAudioContext(2, Math.ceil(dur * rate), rate);
  const total = clips.reduce((t, a) => t + a.volume, 0), norm = total > 1 ? 1 / total : 1;
  for (const a of clips) {
    const len = (a.outPoint - a.inPoint) / a.speed, t0 = (a.start - s) / fps; if (t0 + len <= 0 || t0 >= dur) continue;
    const src = ctx.createBufferSource(); src.buffer = a.buffer; src.playbackRate.value = a.speed * Math.pow(2, a.pitch / 12);
    const g = ctx.createGain(), v = Math.min(2, a.volume) * norm, begin = Math.max(0, t0), off = a.inPoint + (t0 < 0 ? -t0 * a.speed : 0);
    g.gain.setValueAtTime(a.fadeIn > 0 && t0 >= 0 ? 0 : v, begin); if (a.fadeIn > 0 && t0 >= 0) g.gain.linearRampToValueAtTime(v, begin + a.fadeIn);
    if (a.fadeOut > 0) { const endT = t0 + len; g.gain.setValueAtTime(v, Math.max(begin, endT - a.fadeOut)); g.gain.linearRampToValueAtTime(0, endT); }
    let tail = g;
    if (a.role === 'music') { tail = ctx.createGain(); g.connect(tail); for (const vc of clips.filter(c => c.role === 'voice')) { const from = (vc.start - s) / fps, to = from + (vc.outPoint - vc.inPoint) / vc.speed; if (to <= 0) continue; tail.gain.setTargetAtTime(0.3, Math.max(0, from - 0.15), 0.08); tail.gain.setTargetAtTime(1, to, 0.2); } }
    src.connect(g); tail.connect(ctx.destination); src.start(begin, off, Math.max(0.001, a.outPoint - off));
  }
  return ctx.startRendering();
}
async function encodeAudio(buf, codec = 'opus') {
  if (!buf || !globalThis.AudioEncoder) return null;
  const cfg = { codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 };
  if (!(await AudioEncoder.isConfigSupported(cfg)).supported) return null;
  const out = []; const ae = new AudioEncoder({ output: (c, meta) => { const d = new Uint8Array(c.byteLength); c.copyTo(d); out.push({ ts: c.timestamp, data: d, raw: c, meta }); }, error: e => console.warn('audio enc', e) }); ae.configure(cfg);
  const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L, step = 48000;
  for (let i = 0; i < L.length; i += step) {
    const n = Math.min(step, L.length - i), pl = new Float32Array(n * 2); pl.set(L.subarray(i, i + n), 0); pl.set(R.subarray(i, i + n), n);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(i / 48000 * 1e6), data: pl }); ae.encode(ad); ad.close();
  }
  await ae.flush(); ae.close(); return { chunks: out, head: opusHead(2, 48000) };
}
const visible = () => !document.hidden ? Promise.resolve() : new Promise(r => { const f = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', f); r(); } }; document.addEventListener('visibilitychange', f); });

function lightFx(g, w, h, u) {
  const glow = (x, y, r, rgb, a) => { const k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, `rgba(${rgb},${a})`); k.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = k; g.fillRect(0, 0, w, h); };
  g.save(); g.globalAlpha = 1; g.globalCompositeOperation = 'screen';
  if (app.film.leak) glow(w * (0.05 + 0.25 * u), h * 0.2, w * 0.6, '255,120,40', app.film.leak);
  if (app.film.flare) { const x = w * (0.8 - 0.2 * u), y = h * 0.18; glow(x, y, w * 0.18, '255,240,210', app.film.flare); for (const [t, r] of [[0.6, 0.04], [1.2, 0.07], [1.6, 0.03]]) glow(x + (w / 2 - x) * t, y + (h / 2 - y) * t, w * r, '130,180,255', app.film.flare * 0.5); }
  g.restore();
}
function hashProjectText(text) {
  // Two independent 32-bit FNV-style hashes; sufficient to detect accidental edits,
  // while avoiding a dependency on SubtleCrypto availability in local/offline use.
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ (c + i), 0x85ebca6b);
  }
  return `${text.length}:${(a >>> 0).toString(16)}:${(b >>> 0).toString(16)}`;
}
async function currentProjectFingerprint() {
  const { serializeProject } = await import('../project/project.js');
  const { go } = await import('../anim/tracks.js');
  // Fingerprint at a canonical evaluated frame so merely moving the playhead
  // after a reload does not make an otherwise unchanged animated scene invalid.
  const frame = app.frame;
  try {
    go(0);
    const project = serializeProject();
    // These fields are editor/file-presentation settings, not rendered scene content.
    // Excluding them lets a user change viewport quality or rename the project and
    // still resume; timeline timing, world, film, objects, cameras and tracks remain.
    delete project.name; delete project.counter; delete project.res; delete project.quality; delete project.performance;
    return hashProjectText(JSON.stringify(project));
  } finally { go(frame); }
}
function savedJob(job) {
  return {
    id: job.id, opts: job.opts, summary: job.summary, state: job.state,
    percent: job.percent || 0, frame: job.frame ?? null, etaSeconds: job.etaSeconds ?? null,
    completedFrames: job.completedFrames || 0, sceneFingerprint: job.sceneFingerprint || null,
    created: job.created || Date.now(), updated: Date.now(), error: job.error || null,
    info: job.info || null, verify: job.verify || null, blob: job.blob || null,
  };
}
async function persistJob(job) { await putExportJob(savedJob(job)); }
async function canvasBlob(canvas) {
  const make = (type, quality) => {
    if (canvas?.convertToBlob) return canvas.convertToBlob({ type, quality });
    if (canvas?.toBlob) return new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Could not save rendered frame checkpoint')), type, quality));
    return Promise.reject(new Error('The render surface cannot create a frame checkpoint in this browser.'));
  };
  // WebP is used for compact durable checkpoints. Fall back to lossless PNG on
  // browsers whose canvas encoder does not support WebP.
  let blob = null;
  try { blob = await make('image/webp', 0.98); } catch {}
  if (!blob || blob.type !== 'image/webp') blob = await make('image/png');
  return blob;
}
async function checkpointPrefix(job, total) {
  let valid = Math.max(0, Math.min(total, Number(job.completedFrames) || 0));
  // A partially-written/corrupt checkpoint is never trusted. Only the continuous
  // prefix from frame zero is resumable; the first missing frame is rendered again.
  for (let i = 0; i < valid; i++) {
    const row = await getExportFrame(job.id, i);
    if (!(row?.blob instanceof Blob) || row.blob.size < 8) { valid = i; break; }
    // A Blob can exist yet still contain truncated image bytes (for example after
    // storage pressure or an abnormal browser shutdown). Verify that each saved
    // checkpoint remains decodable before trusting the prefix for resume.
    let bitmap = null;
    try {
      bitmap = await createImageBitmap(row.blob);
      if (!bitmap.width || !bitmap.height) throw new Error('Invalid checkpoint dimensions');
    } catch {
      valid = i;
      break;
    } finally { bitmap?.close?.(); }
  }
  if (valid !== job.completedFrames) {
    job.completedFrames = valid;
    job.frame = valid ? job.summary.startFrame + valid - 1 : null;
    await persistJob(job);
  }
  return valid;
}
/** Core renderer. Every completed scene frame is committed to IndexedDB before the next one starts. */
async function renderJob(job, o) {
  if (!globalThis.VideoEncoder) throw new Error('This browser has no WebCodecs VideoEncoder (use Chrome/Edge). PNG sequence export still works.');
  const sum = job.summary || summarize(o), p = PRESETS[sum.preset] || PRESETS.standard;
  const { fps, startFrame: s, endFrame: e, frames: n } = sum, w = sum.width & ~1, h = sum.height & ~1;
  const prevCam = app.activeCam; let cam = null;
  if (o.camera) { cam = app.scene.getNodes().find(x => x.metadata?.camera && (x.metadata.id === o.camera || x.name === o.camera || x.metadata.camera.id === o.camera)); if (!cam) throw new Error(`Camera not found: ${o.camera}`); }
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted?.())) await navigator.storage.persist(); } catch {}
  await import('../project/scenes.js').then(m => m.autosave());
  const fingerprint = await currentProjectFingerprint();
  if (job.sceneFingerprint && job.sceneFingerprint !== fingerprint) throw new Error('This project has changed since the export was interrupted. Reopen the original saved scene or discard this checkpoint before exporting again.');
  job.sceneFingerprint ||= fingerprint;
  job.completedFrames = await checkpointPrefix(job, n);
  job.sessionStartCompleted = job.completedFrames;
  await persistJob(job);
  const editSnapshot = captureEditSnapshot();
  try { localStorage.setItem(SNAP_KEY, JSON.stringify(editSnapshot)); }
  catch (e) { throw new Error(`Export was not started because its recovery snapshot could not be saved: ${e.message}`); }
  app.mode = 'export'; bus.emit('mode');
  const cullWas = { ...culling };
  if (o.cameraOnly !== undefined) culling.enabled = !!o.cameraOnly;
  if (o.keepOffscreenShadows !== undefined) culling.keepShadows = !!o.keepOffscreenShadows;
  cullStats.frames = 0; cullStats.skipped = 0;
  let undoHDR = null;
  try {
    undoHDR = await exportHDR(w >= 3000 ? '4k' : '2k');
    if (cam) app.activeCam = cam;
    if (p.film) Object.assign(app.film, { grain: Math.max(app.film.grain || 0, 0.12), vig: Math.max(app.film.vig || 0, 0.25) });
    return await withRenderView(async () => {
      await app.scene.whenReadyAsync?.();
      const cfgs = [...(o.format === 'webm' ? [] : ['avc1.640034']), 'vp09.00.10.08', 'vp8'], bitrate = (o.mbps || p.mbps) * 1e6; let cfg = null, codec = null;
      for (const c of cfgs) { const t = { codec: c, width: w, height: h, bitrate, framerate: fps }; if ((await VideoEncoder.isConfigSupported(t)).supported) { cfg = t; codec = c; break; } }
      if (!cfg) throw new Error('No supported H.264/VP8/VP9 encoder for this size in this browser');
      const blur = (o.motionBlur ?? !!p.film) ? 4 : 1;
      const mix = blur > 1 || app.film.leak || app.film.flare || captions.length ? new OffscreenCanvas(w, h) : null;
      const mx = mix?.getContext('2d');
      // Phase 1: render missing frames only. Each saved frame image checkpoint is committed before
      // advancing; a tab crash can therefore lose at most the frame being rendered.
      for (let i = job.completedFrames; i < n; i++) {
        if (job.cancel) throw new Error('Export cancelled');
        await visible();
        let ok = false, last = null, frameBlob = null;
        for (let attempt = 0; attempt < 3 && !ok; attempt++) {
          try {
            if (mx) { mx.globalAlpha = 1; mx.globalCompositeOperation = 'source-over'; mx.clearRect(0, 0, w, h); }
            for (let k = 0; k < blur; k++) {
              await draw(Math.min(e, s + i + k / blur), { deltaMs: 1000 / fps / blur });
              if (mx) { mx.globalAlpha = 1 / blur; mx.drawImage(app.canvas, 0, 0, w, h); }
            }
            if (mx) { mx.globalAlpha = 1; lightFx(mx, w, h, i / n); drawCaptions(mx, w, h, s + i); }
            await new Promise(resolve => requestAnimationFrame(resolve));
            frameBlob = await canvasBlob(mix || app.canvas);
            if (!(frameBlob instanceof Blob) || frameBlob.size < 8) throw new Error('Rendered frame checkpoint is empty');
            ok = true;
          } catch (x) { last = x; await new Promise(resolve => setTimeout(resolve, 100)); }
        }
        if (!ok) throw new Error(`Frame ${s + i} failed 3 times: ${last?.message || last}`);
        // Persist frame bytes first, then advance the durable completed-frame count.
        try { await putExportFrame(job.id, i, frameBlob); }
        catch (storageError) { throw new Error(`Could not checkpoint frame ${s + i}: ${storageError?.name === 'QuotaExceededError' ? 'browser storage is full. Free storage or choose a lower resolution / shorter range, then resume.' : storageError.message}`); }
        job.completedFrames = i + 1;
        job.frame = s + i;
        job.percent = Math.round(job.completedFrames / n * 78);
        const sessionFrames = Math.max(1, job.completedFrames - (job.sessionStartCompleted || 0));
        job.etaSeconds = Math.round((Date.now() - job.t0) / sessionFrames * (n - job.completedFrames) / 1000);
        await persistJob(job);
      }
      job.state = 'encoding'; job.percent = 80; await persistJob(job);
      // Phase 2: encode the complete contiguous checkpoint sequence. Encoding is
      // deliberately restarted after reload; the expensive scene render is not.
      const video = []; let encErr = null;
      const ve = new VideoEncoder({ output: (c, meta) => { const d = new Uint8Array(c.byteLength); c.copyTo(d); video.push({ ts: c.timestamp, key: c.type === 'key', data: d, raw: c, meta }); }, error: x => (encErr = x) });
      ve.configure(cfg);
      try {
        for (let i = 0; i < n; i++) {
          if (job.cancel) throw new Error('Export cancelled');
          await visible();
          const row = await getExportFrame(job.id, i);
          if (!(row?.blob instanceof Blob)) throw new Error(`Checkpoint for frame ${s + i} is missing. Resume again to re-render the missing frame.`);
          const bitmap = await createImageBitmap(row.blob);
          try {
            while (ve.encodeQueueSize > 6) await new Promise(resolve => setTimeout(resolve, 5));
            const vf = new VideoFrame(bitmap, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
            ve.encode(vf, { keyFrame: i % Math.max(1, Math.round(fps * 2)) === 0 }); vf.close();
          } finally { bitmap.close?.(); }
          if (encErr) throw encErr;
          job.percent = 80 + Math.round((i + 1) / n * 10);
          if (i % 12 === 0 || i === n - 1) await persistJob(job);
        }
        await ve.flush(); if (encErr) throw encErr;
      } finally { if (ve.state !== 'closed') ve.close(); }
      if (video.length !== n) throw new Error(`Frame count mismatch: encoded ${video.length}, expected ${n}`);
      video.sort((a, b) => a.ts - b.ts);
      for (let i = 0; i < video.length; i++) {
        const expectedTs = Math.round(i * 1e6 / fps);
        if (Math.abs(video[i].ts - expectedTs) > 2) throw new Error(`Frame timing mismatch at encoded frame ${i}: ${video[i].ts}µs, expected ${expectedTs}µs`);
        if (i && video[i].ts <= video[i - 1].ts) throw new Error(`Non-increasing timestamp at encoded frame ${i}`);
      }
      const ab = o.includeAudio === false ? null : await mixAudio(s, n, fps);
      const mp4 = codec.startsWith('avc');
      let au = null, acodec = 'opus';
      if (ab && mp4) {
        au = await encodeAudio(ab, 'mp4a.40.2').catch(() => null);
        if (!au) throw new Error('AAC audio encoding is not supported by this browser. Choose WebM to export with Opus audio, or disable audio.');
        acodec = 'aac';
      }
      if (ab && !mp4) au = await encodeAudio(ab, 'opus').catch(() => null);
      if (ab && !au) throw new Error('The audio encoder failed. The video was not marked as a successful export.');
      let blob;
      if (mp4) {
        const mux = new Muxer({ target: new ArrayBufferTarget(), fastStart: 'in-memory', firstTimestampBehavior: 'offset',
          video: { codec: 'avc', width: w, height: h, ...(Number.isInteger(fps) ? { frameRate: fps } : {}) },
          ...(au ? { audio: { codec: acodec, sampleRate: 48000, numberOfChannels: 2 } } : {}) });
        for (const v of video) mux.addVideoChunk(v.raw, v.meta);
        for (const c of au?.chunks || []) mux.addAudioChunk(c.raw, c.meta);
        mux.finalize(); blob = new Blob([mux.target.buffer], { type: 'video/mp4' });
      } else blob = muxWebm({ codec: codec.startsWith('vp09') ? 'V_VP9' : 'V_VP8', width: w, height: h, video, audio: au?.chunks || [], audioInfo: au ? { head: au.head, rate: 48000, channels: 2 } : null, durationMs: n / fps * 1000 });
      return { blob, info: { fps, width: w, height: h, frames: n, startFrame: s, endFrame: e, durationSeconds: +(n / fps).toFixed(3), format: mp4 ? 'mp4' : 'webm', codec, audio: !!au, sizeBytes: blob.size } };
    }, { res: [w, h] });
  } finally {
    job.cameraOnly = culling.enabled ? { averageObjectsSkippedPerFrame: +(cullStats.skipped / Math.max(1, cullStats.frames)).toFixed(1), keepOffscreenShadows: culling.keepShadows } : null;
    Object.assign(culling, cullWas);
    try { await undoHDR?.(); } catch (e) { console.warn('HDRI restore failed', e); }
    let restored = false;
    try {
      app.activeCam = prevCam;
      setActiveCamera(prevCam || null);
      await restoreSnapshotState(editSnapshot);
      app.mode = 'edit';
      await applyPerformanceSettings(); applyFilm();
      await import('../project/scenes.js').then(m => m.autosave());
      restored = true;
    } catch (e) { console.error('Edit settings restore failed; recovery marker retained', e); status(`Export completed but Edit Mode recovery needs attention: ${e.message}`, true); }
    if (restored) { try { localStorage.removeItem(SNAP_KEY); } catch {} }
    app.mode = 'edit'; bus.emit('mode'); bus.emit('performance'); bus.emit('world');
  }
}
/** Verify what was written: decode the duration/frame count from the container with a hidden <video>. */
async function verify(blob, info) {
  const url = URL.createObjectURL(blob), v = document.createElement('video');
  v.preload = 'metadata'; v.muted = true; v.src = url;
  const ok = await new Promise(resolve => {
    let settled = false; const done = value => { if (!settled) { settled = true; resolve(value); } };
    v.onloadedmetadata = () => done(true); v.onerror = () => done(false); setTimeout(() => done(false), 60000);
  });
  const dur = v.duration, width = v.videoWidth, height = v.videoHeight;
  URL.revokeObjectURL(url);
  if (!ok || !Number.isFinite(dur) || !width || !height) throw new Error('Verification failed: the encoded file could not be decoded by the browser.');
  const expected = info.frames / info.fps, tolerance = Math.max(0.02, 0.5 / info.fps);
  if (Math.abs(dur - expected) > tolerance) throw new Error(`Verification failed: file duration ${dur.toFixed(3)}s, expected ${expected.toFixed(3)}s at ${info.fps} fps.`);
  if (width !== info.width || height !== info.height) throw new Error(`Verification failed: file is ${width}×${height}, expected ${info.width}×${info.height}.`);
  const measuredFps = info.frames / dur;
  if (Math.abs(measuredFps - info.fps) > 0.05) throw new Error(`Verification failed: file timing is ${measuredFps.toFixed(3)} fps, expected ${info.fps} fps.`);
  return { verified: true, measuredDurationSeconds: +dur.toFixed(3), measuredFps: +measuredFps.toFixed(3), measuredWidth: width, measuredHeight: height };
}

async function pump() {
  if (running || !queue.length) return;
  const job = queue.shift(); running = job; job.state = 'rendering'; job.t0 = Date.now();
  try {
    await job.persistPromise;
    await persistJob(job);
    const { blob, info } = await renderJob(job, job.opts); job.blob = blob; job.info = info;
    Object.assign(job, { verify: await verify(blob, info) });
    job.state = 'done'; job.percent = 100; job.error = null;
    try { await persistJob(job); }
    catch (storageError) {
      // The rendered video is already verified and remains downloadable in this tab.
      // Keep all frame checkpoints and the last durable job record so a reload can
      // rebuild the file if browser quota prevented persisting the final Blob.
      job.storageWarning = `The verified video could not be saved for reload because browser storage could not store it: ${storageError.message}`;
      status(`${job.storageWarning}. Download the finished video before closing this tab. Frame checkpoints were retained.`, true);
      if (!job.opts.silent) showDone(job);
      running = null; pump(); return;
    }
    // Once the verified video is safely stored, frame images are no longer required.
    await deleteExportFrames(job.id).catch(error => console.warn('Could not clear completed export checkpoints', error));
    status(`Export finished: ${info.frames} frames @ ${info.fps} fps`);
    if (!job.opts.silent) showDone(job);
  } catch (e) {
    job.state = job.cancel ? 'cancelled' : 'failed'; job.error = e.message;
    try { await persistJob(job); } catch (storageError) { console.error('Could not persist export failure state', storageError); }
    status(`Export ${job.state}: ${e.message}`, true);
    showRecoverableExports();
  }
  running = null; pump();
}
function showDone(job) {
  document.getElementById('exportDone')?.remove(); const b = document.createElement('div'); b.id = 'exportDone';
  b.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:70;background:#1c1f26;border:1px solid #444;border-radius:10px;padding:10px 12px;color:#ddd;display:flex;gap:8px;align-items:center;font:12px system-ui';
  const t = document.createElement('span'); t.textContent = `Export ready · ${job.info.width}×${job.info.height} · ${job.info.fps} fps · ${job.info.durationSeconds}s`;
  const d = document.createElement('button'); d.textContent = '⬇ Download'; d.onclick = () => download(job.blob, `${app.projectName}.${job.info.format}`);
  const x = document.createElement('button'); x.textContent = '✕'; x.onclick = () => b.remove(); b.append(t, d, x); document.body.append(b);
}
function showRecoverableExports() {
  const recoverable = listRecoverableExports();
  document.getElementById('exportRecovery')?.remove();
  if (!recoverable.length) return;
  const wrap = document.createElement('div'); wrap.id = 'exportRecovery';
  wrap.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:69;max-width:min(440px,90vw);background:#202630;border:1px solid #6d7888;border-radius:10px;padding:12px;color:#e8edf5;display:grid;gap:8px;font:12px system-ui;box-shadow:0 8px 28px #0008';
  const title = document.createElement('b'); title.textContent = `${recoverable.length} interrupted export${recoverable.length === 1 ? '' : 's'} can be resumed`;
  wrap.append(title);
  for (const item of recoverable) {
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;align-items:center;justify-content:space-between';
    const label = document.createElement('span'); label.textContent = `${item.preset} · ${item.completedFrames}/${item.totalFrames} frames saved`;
    const actions = document.createElement('span'); actions.style.cssText = 'display:flex;gap:6px';
    const resume = document.createElement('button'); resume.textContent = 'Resume'; resume.onclick = async () => {
      resume.disabled = true; resume.textContent = 'Starting…';
      try { await resumeExport(item.jobId); wrap.remove(); }
      catch (error) { resume.disabled = false; resume.textContent = 'Resume'; status(`Could not resume export: ${error.message}`, true); }
    };
    const discard = document.createElement('button'); discard.textContent = 'Discard'; discard.onclick = async () => {
      discard.disabled = true; try { await discardExportCheckpoint(item.jobId); } catch (error) { discard.disabled = false; status(`Could not discard checkpoint: ${error.message}`, true); }
    };
    actions.append(resume, discard); row.append(label, actions); wrap.append(row);
  }
  const close = document.createElement('button'); close.textContent = 'Dismiss'; close.onclick = () => wrap.remove(); wrap.append(close); document.body.append(wrap);
}

export function requestVideo(o = {}) {
  if (o.preset && !PRESETS[o.preset]) throw new Error(`Unknown preset "${o.preset}". Use: ${Object.keys(PRESETS).join(', ')}`);
  if (!app.activeCam?.metadata?.camera && !o.camera) throw new Error('Add a camera to render');
  const sum = summarize(o); if (sum.frames < 1) throw new Error('Frame range is empty');
  const job = { id: uid('job'), state: 'queued', percent: 0, frame: null, etaSeconds: null, completedFrames: 0, opts: o, summary: sum, created: Date.now() };
  jobs.set(job.id, job); queue.push(job); job.persistPromise = persistJob(job); void job.persistPromise.catch(() => {}); setTimeout(pump, 0);
  return { jobId: job.id, summary: sum.text, ...sum, checkpointing: true };
}
export function exportStatus(id) {
  const j = jobs.get(id || [...jobs.keys()].pop()); if (!j) throw new Error('No such export job');
  return { jobId: j.id, state: j.state, percent: j.percent, currentFrame: j.frame, frame: j.frame, totalFrames: j.summary.frames, completedFrames: j.completedFrames || 0, etaSeconds: j.etaSeconds, error: j.error || null, summary: j.summary.text, verify: j.verify || null,
    resumable: j.state === 'interrupted' || j.state === 'failed' || j.state === 'cancelled', warning: j.storageWarning || null, cameraOnly: j.cameraOnly || null, result: j.info ? { fps: j.info.fps, width: j.info.width, height: j.info.height, frames: j.info.frames, durationSeconds: j.info.durationSeconds, format: j.info.format, sizeBytes: j.info.sizeBytes, audio: j.info.audio } : null, downloadAvailable: !!j.blob };
}
export function cancelExport(id) {
  const j = jobs.get(id || running?.id); if (!j) throw new Error('No such export job'); j.cancel = true;
  if (j.state === 'queued') { j.state = 'cancelled'; const i = queue.indexOf(j); if (i >= 0) queue.splice(i, 1); }
  void persistJob(j).catch(error => status(`Could not save export checkpoint metadata: ${error.message}`, true));
  if (j.state === 'cancelled') showRecoverableExports();
  return { jobId: j.id, cancelling: true, completedFrames: j.completedFrames || 0 };
}
export function downloadJob(id) { const j = jobs.get(id || [...jobs.keys()].pop()); if (!j?.blob) throw new Error('No finished export'); download(j.blob, `${app.projectName}.${j.info.format}`); }
export const listJobs = () => [...jobs.values()].map(j => exportStatus(j.id));
export const listRecoverableExports = () => [...jobs.values()].filter(j => ['interrupted', 'failed', 'cancelled'].includes(j.state)).map(j => ({
  jobId: j.id, state: j.state, preset: j.summary.preset, completedFrames: j.completedFrames || 0, totalFrames: j.summary.frames,
  startFrame: j.summary.startFrame, endFrame: j.summary.endFrame, fps: j.summary.fps, error: j.error || null,
}));
export async function resumeExport(id) {
  const job = jobs.get(id) || await getExportJob(id).then(record => {
    if (!record) return null;
    const restored = { ...record, cancel: false, t0: Date.now() }; jobs.set(id, restored); return restored;
  });
  if (!job) throw new Error(`No saved export checkpoint found for ${id}`);
  if (running || queue.length) throw new Error('Another export is already running or queued. Wait for it to finish first.');
  if (!['interrupted', 'failed', 'cancelled'].includes(job.state)) throw new Error(`Export is ${job.state}; only interrupted, failed or cancelled exports can be resumed.`);
  const fingerprint = await currentProjectFingerprint();
  if (job.sceneFingerprint && fingerprint !== job.sceneFingerprint) throw new Error('The current scene does not match the scene used by this export. Open the original scene before resuming, or discard this checkpoint.');
  job.cancel = false; job.error = null; job.state = 'queued'; job.percent = Math.round((job.completedFrames || 0) / job.summary.frames * 78); job.sessionStartCompleted = job.completedFrames || 0; job.t0 = Date.now();
  await persistJob(job); queue.push(job); setTimeout(pump, 0);
  return { jobId: job.id, state: 'queued', completedFrames: job.completedFrames || 0, totalFrames: job.summary.frames, nextFrame: job.summary.startFrame + (job.completedFrames || 0) };
}
export async function discardExportCheckpoint(id) {
  const job = jobs.get(id) || await getExportJob(id);
  if (!job) throw new Error(`No saved export checkpoint found for ${id}`);
  if (running?.id === id || queue.some(item => item.id === id)) throw new Error('Cannot discard a queued or running export. Cancel it first.');
  await deleteExportFrames(id); await deleteExportJob(id); jobs.delete(id);
  document.getElementById('exportRecovery')?.remove(); showRecoverableExports();
  return { jobId: id, discarded: true };
}

async function hydrateSavedExports() {
  const records = await listExportJobs();
  for (const record of records) {
    let state = record.state;
    if (['queued', 'rendering', 'encoding'].includes(state)) state = 'interrupted';
    const job = { ...record, state, cancel: false, t0: Date.now() };
    jobs.set(job.id, job);
    if (state !== record.state) await persistJob(job);
    if (state === 'done' && job.blob && job.info) { await deleteExportFrames(job.id).catch(() => {}); showDone(job); }
  }
  showRecoverableExports();
  return listRecoverableExports();
}
/** Crash/reload safety: restore the complete pre-export edit configuration before clearing the marker. */
export async function clearStaleExportMarker() {
  let snapshot = null;
  try { const raw = localStorage.getItem(SNAP_KEY); if (raw) snapshot = JSON.parse(raw); } catch {}
  if (snapshot) {
    try { await restoreSnapshotState(snapshot); await applyPerformanceSettings(); applyFilm(); await import('../project/scenes.js').then(m => m.autosave()); status('Recovered Edit Mode settings after an interrupted export.'); }
    catch (e) { status(`Could not fully restore the interrupted export settings: ${e.message}. Recovery data was kept.`, true); return { recovered: false, error: e.message }; }
  }
  try { localStorage.removeItem(SNAP_KEY); } catch {}
  app.mode = 'edit'; bus.emit('mode'); bus.emit('performance'); bus.emit('world');
  let recoverable = [];
  try { recoverable = await hydrateSavedExports(); } catch (error) { status(`Could not load saved export checkpoints: ${error.message}`, true); }
  return { recovered: !!snapshot, recoverable };
}
