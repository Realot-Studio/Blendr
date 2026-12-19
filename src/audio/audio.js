// WebAudio clips synced to the timeline. Clips keep their source Blob (asset) so projects save/render them.
// Clip: {id,name,assetId,buffer,start(frame),inPoint,outPoint(seconds in source),volume,pitch,speed,fadeIn,fadeOut(s),mute,duration,peaks}
// A MediaStream destination carries the mix into exports.
import { app, bus, status, uid } from '../core/app.js';
import { addAsset, assets } from '../scene/assets.js';
import { registerProjectPart } from '../project/project.js';

export const audioClips = [];
export const audioTrack = { mute: false, lock: false };
let ac = null, dest = null, playing = [];
export const audioCtx = () => (ac ||= new (window.AudioContext || window.webkitAudioContext)());
export const audioStream = () => { audioCtx(); return (dest ||= ac.createMediaStreamDestination()).stream; };
export const clipFrames = a => Math.max(1, Math.round((a.outPoint - a.inPoint) / a.speed * app.fps));
export const clipEnd = a => a.start + clipFrames(a);

function peaksOf(buf, n = 600) { const d = buf.getChannelData(0), step = Math.max(1, Math.floor(d.length / n)), out = new Float32Array(n); for (let i = 0; i < n; i++) { let m = 0; for (let j = 0; j < step; j++) m = Math.max(m, Math.abs(d[i * step + j] || 0)); out[i] = m; } return out; }
async function decode(blob) { try { return await audioCtx().decodeAudioData(await blob.arrayBuffer()); } catch { throw new Error(`${blob.name || 'Audio'}: cannot decode (use WAV, MP3, OGG, M4A)`); } }
export function makeClip(buffer, o) { return { id: o.id || uid('a'), name: o.name, assetId: o.assetId, buffer, start: o.start ?? Math.round(app.frame), inPoint: o.inPoint ?? 0, outPoint: o.outPoint ?? buffer.duration, volume: o.volume ?? 1, pitch: o.pitch ?? 0, speed: o.speed ?? 1, fadeIn: o.fadeIn ?? 0, fadeOut: o.fadeOut ?? 0, mute: !!o.mute, duration: buffer.duration, peaks: peaksOf(buffer) }; }

export async function addAudioFile(file) {
  if (!/\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i.test(file.name) && !file.type.startsWith('audio/')) throw new Error(`${file.name}: not an audio file`);
  const buf = await decode(file), asset = addAsset({ name: file.name, type: 'audio', blob: file });
  const c = makeClip(buf, { name: file.name, assetId: asset.id }); audioClips.push(c); bus.emit('audio'); status(`Audio added: ${file.name} (${buf.duration.toFixed(1)} s)`); return c;
}
export function removeAudio(id) { const i = audioClips.findIndex(a => a.id === id); if (i >= 0) audioClips.splice(i, 1); bus.emit('audio'); }
export function splitAudio(a, frame = Math.round(app.frame)) {
  if (frame <= a.start || frame >= clipEnd(a)) throw new Error('Put the playhead inside the clip to split it');
  const t = a.inPoint + (frame - a.start) / app.fps * a.speed, b = makeClip(a.buffer, { ...a, id: undefined, start: frame, inPoint: t, fadeIn: 0 }); b.peaks = a.peaks; a.outPoint = t; a.fadeOut = 0;
  audioClips.push(b); bus.emit('audio'); return b;
}
export function duplicateAudio(a) { const b = makeClip(a.buffer, { ...a, id: undefined, name: a.name, start: clipEnd(a) }); b.peaks = a.peaks; audioClips.push(b); bus.emit('audio'); return b; }

export function stopAudio() { playing.forEach(s => { try { s.stop(); } catch { /* already stopped */ } }); playing = []; }
export function startAudio(frame = app.frame, toExport = false) {
  stopAudio(); if (audioTrack.mute) return; const ctx = audioCtx(); if (ctx.state === 'suspended') ctx.resume().catch(() => status('Click the page once to enable audio', true));
  const solo = audioClips.filter(a => !a.mute); const total = solo.reduce((s, a) => s + a.volume, 0), norm = total > 1 ? 1 / total : 1; // simple anti-clipping mix
  solo.forEach(a => {
    const len = (a.outPoint - a.inPoint) / a.speed, t0 = (a.start - frame) / app.fps; if (t0 + len <= 0) return;
    const src = ctx.createBufferSource(); src.buffer = a.buffer; src.playbackRate.value = a.speed * Math.pow(2, a.pitch / 12);
    const g = ctx.createGain(), now = ctx.currentTime, begin = now + Math.max(0, t0), off = a.inPoint + (t0 < 0 ? -t0 * a.speed : 0), v = Math.min(2, a.volume) * norm;
    g.gain.setValueAtTime(a.fadeIn > 0 && t0 >= 0 ? 0 : v, begin); if (a.fadeIn > 0 && t0 >= 0) g.gain.linearRampToValueAtTime(v, begin + a.fadeIn);
    if (a.fadeOut > 0) { const endT = now + t0 + len; g.gain.setValueAtTime(v, Math.max(begin, endT - a.fadeOut)); g.gain.linearRampToValueAtTime(0, endT); }
    src.connect(g); g.connect(toExport && dest ? dest : ctx.destination); if (toExport && dest) g.connect(ctx.destination);
    src.start(begin, off, Math.max(0.001, a.outPoint - off)); playing.push(src);
  });
}
bus.on('transport', () => (app.playing ? startAudio() : stopAudio()));
bus.on('seek', () => { if (app.playing) startAudio(); });

registerProjectPart('audio', {
  save: () => ({ track: { ...audioTrack }, clips: audioClips.map(({ buffer, peaks, ...c }) => c) }),
  async load(d) { Object.assign(audioTrack, d.track || {}); audioClips.length = 0; for (const c of d.clips || []) { const a = assets.get(c.assetId); if (!a) continue; audioClips.push({ ...makeClip(await decode(a.blob), c) }); } bus.emit('audio'); },
  reset() { audioClips.length = 0; audioTrack.mute = false; audioTrack.lock = false; },
});
