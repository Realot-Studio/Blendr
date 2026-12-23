// Minimal WebM (Matroska) muxer: one video track (VP8/VP9) + optional Opus audio, exact per-block timestamps, Cues for seeking.
const enc = new TextEncoder();
const cat = parts => { const n = parts.reduce((s, p) => s + p.length, 0), o = new Uint8Array(n); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; };
const idBytes = id => { const b = []; for (let v = id; v > 0; v = Math.floor(v / 256)) b.unshift(v & 255); return Uint8Array.from(b); };
const size8 = n => { const o = new Uint8Array(8); o[0] = 1; let v = n; for (let i = 7; i >= 1; i--) { o[i] = v % 256; v = Math.floor(v / 256); } return o; };
const el = (id, ...kids) => { const body = cat(kids); return cat([idBytes(id), size8(body.length), body]); };
const uint = (id, v) => { const b = []; do { b.unshift(v % 256); v = Math.floor(v / 256); } while (v > 0); return el(id, Uint8Array.from(b)); };
const f64 = (id, v) => { const d = new DataView(new ArrayBuffer(8)); d.setFloat64(0, v); return el(id, new Uint8Array(d.buffer)); };
const str = (id, s) => el(id, enc.encode(s));
const block = (track, rel, key, data) => { const h = new Uint8Array([0x80 | track, (rel >> 8) & 255, rel & 255, key ? 0x80 : 0]); return el(0xA3, h, data); };

export function opusHead(channels = 2, rate = 48000, preSkip = 312) {
  const o = new Uint8Array(19), d = new DataView(o.buffer); o.set(enc.encode('OpusHead')); o[8] = 1; o[9] = channels; d.setUint16(10, preSkip, true); d.setUint32(12, rate, true); d.setUint16(16, 0, true); o[18] = 0; return o;
}

/** video: [{ts(us), key, data}], audio: [{ts(us), data}] ; returns Blob */
export function muxWebm({ codec, width, height, video, audio = [], audioInfo = null, durationMs }) {
  const header = el(0x1A45DFA3, uint(0x4286, 1), uint(0x42F7, 1), uint(0x42F2, 4), uint(0x42F3, 8), str(0x4282, 'webm'), uint(0x4287, 4), uint(0x4285, 2));
  const info = el(0x1549A966, uint(0x2AD7B1, 1e6), f64(0x4489, durationMs), str(0x4D80, 'Blendr'), str(0x5741, 'Blendr'));
  const vtrack = el(0xAE, uint(0xD7, 1), uint(0x73C5, 1), uint(0x83, 1), str(0x86, codec), el(0xE0, uint(0xB0, width), uint(0xBA, height)));
  const tracks = [vtrack];
  if (audioInfo) tracks.push(el(0xAE, uint(0xD7, 2), uint(0x73C5, 2), uint(0x83, 2), str(0x86, 'A_OPUS'), el(0x63A2, audioInfo.head), uint(0x56AA, 6500000), uint(0x56BB, 80000000), el(0xE1, f64(0xB5, audioInfo.rate), uint(0x9F, audioInfo.channels))));
  const tracksEl = el(0x1654AE6B, ...tracks);
  // cluster per video keyframe; audio blocks go to the cluster covering their time
  const vms = video.map(v => ({ ...v, ms: Math.round(v.ts / 1000) }));
  const starts = vms.filter(v => v.key).map(v => v.ms); if (!starts.length || starts[0] !== 0) starts.unshift(0);
  const groups = starts.map(t => ({ t, items: [] }));
  const at = ms => { let i = groups.length - 1; while (i > 0 && groups[i].t > ms) i--; return groups[i]; };
  for (const v of vms) at(v.ms).items.push({ ms: v.ms, track: 1, key: v.key, data: v.data });
  for (const a of audio) { const ms = Math.round(a.ts / 1000); at(ms).items.push({ ms, track: 2, key: true, data: a.data }); }
  const clusters = [], cues = []; let pos = info.length + tracksEl.length;
  for (const g of groups) {
    if (!g.items.length) continue;
    g.items.sort((x, y) => x.ms - y.ms || x.track - y.track);
    const c = el(0x1F43B675, uint(0xE7, g.t), ...g.items.map(i => block(i.track, i.ms - g.t, i.key, i.data)));
    cues.push(el(0xBB, uint(0xB3, g.t), el(0xB7, uint(0xF7, 1), uint(0xF1, pos)))); pos += c.length; clusters.push(c);
  }
  const seg = el(0x18538067, info, tracksEl, ...clusters, el(0x1C53BB6B, ...cues));
  return new Blob([header, seg], { type: 'video/webm' });
}
