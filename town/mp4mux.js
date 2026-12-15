// Minimal in-browser MP4 muxer: one H.264 video track (+ optional AAC or Opus audio track), "faststart" layout (moov before mdat).
// Input = chunks from WebCodecs VideoEncoder ({avc:{format:'avc'}}) / AudioEncoder. No dependencies.
(function (root) {
  const cat = (...a) => { let n = 0; for (const x of a) n += x.length; const o = new Uint8Array(n); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
  const u8 = (...a) => Uint8Array.from(a);
  const u16 = n => u8((n >> 8) & 255, n & 255);
  const u32 = n => u8((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
  const str = s => u8(...[...s].map(c => c.charCodeAt(0)));
  const zeros = n => new Uint8Array(n);
  const box = (type, ...p) => { const body = cat(...p); return cat(u32(body.length + 8), str(type), body); };
  const full = (type, ver, flags, ...p) => box(type, u8(ver, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255), ...p);
  const MATRIX = cat(u32(0x00010000), zeros(12), u32(0x00010000), zeros(12), u32(0x40000000));

  class Mp4Mux {
    constructor({ width, height, movieScale = 1000, videoScale = 90000 }) {
      this.w = width; this.h = height; this.ms = movieScale; this.vs = videoScale;
      this.v = []; this.a = []; this.avcC = null; this.audio = null;
    }
    setVideoConfig(avcC) { this.avcC = avcC instanceof Uint8Array ? avcC : new Uint8Array(avcC); }
    setAudioConfig({ codec, sampleRate, channels, description }) { this.audio = { codec, sampleRate, channels, description: description ? new Uint8Array(description) : null }; }
    addVideo(data, tsUs, durUs, key) { this.v.push({ d: data, ts: tsUs, dur: durUs, key }); }
    addAudio(data, tsUs, durUs) { this.a.push({ d: data, ts: tsUs, dur: durUs }); }

    _stbl(track, entry, offset) {
      const S = track.samples, n = S.length, sc = track.scale;
      const ticks = S.map(s => Math.round(s.ts * sc / 1e6)), delta = [];
      for (let i = 0; i < n; i++) delta.push(i + 1 < n ? Math.max(1, ticks[i + 1] - ticks[i]) : Math.max(1, Math.round(S[i].dur * sc / 1e6)));
      const runs = []; for (const d of delta) { const r = runs[runs.length - 1]; if (r && r[1] === d) r[0]++; else runs.push([1, d]); }
      const parts = [full('stsd', 0, 0, u32(1), entry), full('stts', 0, 0, u32(runs.length), ...runs.map(r => cat(u32(r[0]), u32(r[1]))))];
      if (track.video) { const ks = []; S.forEach((s, i) => { if (s.key) ks.push(i + 1); }); parts.push(full('stss', 0, 0, u32(ks.length), ...ks.map(u32))); }
      parts.push(full('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1)), full('stsz', 0, 0, u32(0), u32(n), ...S.map(s => u32(s.d.length))), full('stco', 0, 0, u32(1), u32(offset)));
      return { stbl: box('stbl', ...parts), total: delta.reduce((x, y) => x + y, 0) };
    }
    _trak(id, track, entry, offset) {
      const { stbl, total } = this._stbl(track, entry, offset), dur = Math.round(total / track.scale * this.ms);
      const tkhd = full('tkhd', 0, 3, u32(0), u32(0), u32(id), u32(0), u32(dur), zeros(8), u16(0), u16(0), u16(track.video ? 0 : 0x0100), u16(0), MATRIX, u32(track.video ? this.w * 65536 : 0), u32(track.video ? this.h * 65536 : 0));
      const mdhd = full('mdhd', 0, 0, u32(0), u32(0), u32(track.scale), u32(total), u16(0x55c4), u16(0));
      const hdlr = full('hdlr', 0, 0, u32(0), str(track.video ? 'vide' : 'soun'), zeros(12), str(track.video ? 'VideoHandler\0' : 'SoundHandler\0'));
      const mhd = track.video ? full('vmhd', 0, 1, zeros(8)) : full('smhd', 0, 0, zeros(4));
      const dinf = box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1)));
      return { trak: box('trak', tkhd, box('mdia', mdhd, hdlr, box('minf', mhd, dinf, stbl))), dur };
    }
    _entries() {
      const ve = box('avc1', zeros(6), u16(1), zeros(16), u16(this.w), u16(this.h), u32(0x00480000), u32(0x00480000), zeros(4), u16(1), zeros(32), u16(0x18), u16(0xffff), box('avcC', this.avcC));
      let ae = null; const A = this.audio;
      if (A) {
        const head = cat(zeros(6), u16(1), zeros(8), u16(A.channels), u16(16), u16(0), u16(0), u32((A.sampleRate * 65536) >>> 0));
        if (A.codec === 'opus') ae = box('Opus', head, box('dOps', u8(0, A.channels), u16(312), u32(A.sampleRate), u16(0), u8(0)));
        else { const asc = A.description || u8(0x11, 0x90); // AAC-LC 48k stereo fallback
          const dsi = cat(u8(0x05, asc.length), asc), dcd = cat(u8(0x04, 13 + dsi.length, 0x40, 0x15), zeros(3), u32(0), u32(0), dsi), slc = u8(0x06, 0x01, 0x02);
          const es = cat(u8(0x03, 3 + dcd.length + slc.length), u16(0), u8(0), dcd, slc);
          ae = box('mp4a', head, full('esds', 0, 0, es)); }
      }
      return { ve, ae };
    }
    finish() {
      if (!this.avcC) throw new Error('mux: missing avcC (encoder gave no decoder description)');
      const { ve, ae } = this._entries();
      const vT = { samples: this.v, scale: this.vs, video: true }, aT = this.audio && this.a.length ? { samples: this.a, scale: this.audio.sampleRate, video: false } : null;
      const ftyp = box('ftyp', str('isom'), u32(512), str('isom'), str('iso2'), str('avc1'), str('mp41'));
      const vBytes = this.v.reduce((s, x) => s + x.d.length, 0);
      const build = (vOff, aOff) => {
        const vt = this._trak(1, vT, ve, vOff); let at = null; if (aT) at = this._trak(2, aT, ae, aOff);
        const dur = Math.max(vt.dur, at ? at.dur : 0);
        const mvhd = full('mvhd', 0, 0, u32(0), u32(0), u32(this.ms), u32(dur), u32(0x00010000), u16(0x0100), zeros(10), MATRIX, zeros(24), u32(aT ? 3 : 2));
        return box('moov', mvhd, vt.trak, ...(at ? [at.trak] : []));
      };
      const moovLen = build(0, 0).length, base = ftyp.length + moovLen + 8;
      const moov = build(base, base + vBytes);
      const mdatSize = 8 + vBytes + (aT ? this.a.reduce((s, x) => s + x.d.length, 0) : 0);
      const out = new Uint8Array(ftyp.length + moov.length + mdatSize); let p = 0;
      out.set(ftyp, p); p += ftyp.length; out.set(moov, p); p += moov.length; out.set(u32(mdatSize), p); out.set(str('mdat'), p + 4); p += 8;
      for (const s of this.v) { out.set(s.d, p); p += s.d.length; }
      if (aT) for (const s of this.a) { out.set(s.d, p); p += s.d.length; }
      return out;
    }
  }
  root.Mp4Mux = Mp4Mux;
})(typeof window !== 'undefined' ? window : globalThis);
