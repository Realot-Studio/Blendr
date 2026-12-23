// Captions tab: write a line, place it on the timeline, time every word, style and animate it.
import { app, bus, status } from '../../core/app.js';
import { el, row, hint, button, select, checkbox, colorInput, numberInput, textInput } from '../../core/dom.js';
import { registerPanel } from '../shell.js';
import { captions, selectedCaption, selectCaption, addCaptionClip, removeCaption, duplicateCaption, setText, setStyle, setWord, setClipRange, spreadWords,
  SYSTEM_FONTS, ANIMATIONS, REVEALS, STYLE_PRESETS, customFonts, addFontFile } from '../../captions/captions.js';
import { go, play, pause } from '../../anim/tracks.js';
import { setCameraView } from '../../engine/camview.js';

const wrap = fn => async (...a) => { try { await fn(...a); } catch (e) { status(e.message, true); } };
const refresh = () => bus.emit('captions');
const showCamera = () => { if (!app.camView && app.activeCam) setCameraView(true); };

/* tap timing: play the clip and press Enter (or the button) as each word is spoken */
let tap = null;
function stopTap(msg) { if (!tap) return; removeEventListener('keydown', tap.key, true); clearInterval(tap.watch); tap = null; pause(); if (msg) status(msg); bus.emit('captions'); }
function tapOnce() {
  if (!tap) return; const { c } = tap, f = Math.round(app.frame), i = tap.i++;
  const w = c.words[i];
  if (i > 0) c.words[i - 1].e = Math.max(c.words[i - 1].s + 1, f);
  w.s = f; w.e = Math.max(f + 1, c.end);
  if (tap.i >= c.words.length) { c.start = Math.min(c.start, c.words[0].s); c.end = Math.max(c.end, w.e); stopTap('All words timed'); }
  else status(`Next word: “${c.words[tap.i].t}”`);
}
function startTap(c) {
  stopTap(); showCamera(); go(c.start);
  tap = { c, i: 0, key: e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); tapOnce(); } else if (e.key === 'Escape') stopTap('Tap timing stopped'); } };
  addEventListener('keydown', tap.key, true); document.activeElement?.blur?.();
  tap.watch = setInterval(() => { if (app.frame >= app.end - 1) stopTap('Reached the end of the timeline'); }, 100);
  play(); status(`Press Enter when you hear “${c.words[0].t}” (Esc stops)`);
}

const st = { text: 'This is my caption', seconds: 0, preset: 'shorts_bold' };
registerPanel({ id: 'cap-add', title: 'Add caption', tab: ['Captions'],
  build(b, p) {
    const ta = el('textarea', { rows: 2, style: { width: '100%' } }); ta.value = st.text; ta.onchange = () => (st.text = ta.value);
    b.append(ta, row('Seconds (0 = auto)', numberInput(st.seconds, v => (st.seconds = v), { min: 0, step: 0.5 })), row('Look', select(Object.keys(STYLE_PRESETS), st.preset, v => (st.preset = v))),
      row('', button('Add at playhead', wrap(() => { showCamera(); addCaptionClip({ text: ta.value, preset: st.preset, end: st.seconds > 0 ? app.frame + st.seconds * app.fps : undefined }); }))),
      hint('Captions get their own rows on the timeline: drag a block to move it, drag its edges to stretch it, and drag the word blocks to time each word. In camera view, drag the orange box to move it and its corner to resize it.'));
    p.list = el('div'); b.append(p.list); p.key = '';
  },
  refresh(p) {
    const cur = selectedCaption(), key = captions.map(c => c.id + c.start + c.words.map(w => w.t).join()).join() + cur?.id; if (key === p.key) return; p.key = key; p.list.textContent = '';
    for (const c of captions) p.list.append(row(`${(c.start / app.fps).toFixed(1)}s`, button((c === cur ? '● ' : '') + c.words.map(w => w.t).join(' ').slice(0, 28), () => { showCamera(); selectCaption(c.id); go(Math.min(c.end - 1, c.start + Math.round(app.fps * 0.4))); }), button('×', wrap(() => removeCaption(c.id)))));
  } });

registerPanel({ id: 'cap-words', title: 'Words & timing', tab: ['Captions'],
  build(b, p) { p.key = ''; },
  refresh(p) {
    const c = selectedCaption(), key = c ? c.id + JSON.stringify(c.words) + c.start + c.end : '-'; if (key === p.key || p.body.contains(document.activeElement) && document.activeElement.type === 'text') return; p.key = key;
    const B = p.body; B.textContent = '';
    if (!c) { B.append(hint('Select a caption (list above or its block on the timeline).')); return; }
    const line = textInput(c.words.map(w => w.t).join(' '), wrap(v => setText(c, v)));
    B.append(row('Text', line),
      row('Start / end', numberInput(c.start, wrap(v => setClipRange(c, v, c.end + (v - c.start))), { step: 1, min: 0 }), numberInput(c.end, wrap(v => setClipRange(c, c.start, v)), { step: 1, min: 1 })),
      row('Auto time', button('By word length', () => { spreadWords(c.words, c.start, c.end); refresh(); }), button('Evenly', () => { spreadWords(c.words, c.start, c.end, true); refresh(); })),
      row('By ear', button('Tap timing (Enter)', () => startTap(c)), button('Next word', tapOnce), button('Duplicate', () => duplicateCaption(c))),
      hint('Columns: word · start frame · end frame · size · colour (× clears it)'));
    c.words.forEach((w, i) => {
      const text = textInput(w.t, wrap(v => setWord(c, i, { text: v }))); text.style.width = '70px';
      const color = colorInput(w.color || c.style.color, () => {}); color.onchange = wrap(() => setWord(c, i, { color: color.value }));
      color.oninput = null;
      const s = numberInput(w.s, wrap(v => setWord(c, i, { start: v })), { step: 1, min: 0, cls: 'tiny' }), e = numberInput(w.e, wrap(v => setWord(c, i, { end: v })), { step: 1, min: 1, cls: 'tiny' }), k = numberInput(w.scale || 1, wrap(v => setWord(c, i, { scale: v })), { step: 0.1, min: 0.3, max: 3, cls: 'tiny' });
      B.append(el('div', { class: 'f' }, text, s, e, k, color, button('×', wrap(() => setWord(c, i, { color: '' })))));
    });
  } });

registerPanel({ id: 'cap-style', title: 'Font, size & animation', tab: ['Captions'],
  build(b, p) {
    p.key = '';
    p.file = el('input', { type: 'file', accept: '.ttf,.otf,.woff,.woff2', hidden: true });
    p.file.onchange = wrap(async () => { const f = p.file.files[0]; if (!f) return; const family = await addFontFile(f); const c = selectedCaption(); if (c) setStyle(c, { font: family }); p.file.value = ''; p.key = ''; refresh(); });
  },
  refresh(p) {
    const c = selectedCaption(), key = c ? c.id + JSON.stringify(c.style) + customFonts().join() : '-'; if (key === p.key || (p.body.contains(document.activeElement) && ['color', 'number', 'range'].includes(document.activeElement.type))) return; p.key = key;
    const B = p.body; B.textContent = ''; B.append(p.file);
    if (!c) { B.append(hint('Select a caption to style it.')); return; }
    const s = c.style, set = k => wrap(v => setStyle(c, { [k]: v }));
    const num = (label, k, step) => row(label, numberInput(s[k], set(k), { step }));
    const col = (label, k) => row(label, colorInput(s[k], set(k)));
    B.append(row('Preset', select(['—', ...Object.keys(STYLE_PRESETS)], '—', wrap(v => { if (v !== '—') setStyle(c, STYLE_PRESETS[v]); }))),
      row('Font', select([...new Set([...SYSTEM_FONTS, ...customFonts(), s.font])], s.font, set('font')), button('Upload…', () => p.file.click())),
      num('Size (% of frame)', 'size', 0.5), num('Weight', 'weight', 100), row('Italic', checkbox(s.italic, set('italic'))), row('UPPERCASE', checkbox(s.uppercase, set('uppercase'))),
      col('Text colour', 'color'), col('Spoken-word colour', 'highlight'), row('Box behind spoken word', checkbox(s.highlightBox, set('highlightBox'))), num('Spoken-word size ×', 'activeScale', 0.02),
      col('Outline colour', 'stroke'), num('Outline width', 'strokeWidth', 1), row('Shadow', checkbox(s.shadow, set('shadow'))), col('Background', 'background'), num('Background opacity', 'bgOpacity', 0.05),
      num('Position X %', 'x', 1), num('Position Y %', 'y', 1), num('Box width %', 'width', 1), num('Box height %', 'height', 1),
      row('Align', select(['left', 'center', 'right'], s.align, set('align'))), num('Line spacing', 'lineSpacing', 0.05),
      row('Words appear', select([['all', 'All together'], ['build', 'One by one (stay)'], ['single', 'Only current word']], s.reveal, set('reveal'))),
      row('Animation', select(ANIMATIONS, s.animation, set('animation'))), num('Animation seconds', 'speed', 0.02),
      row('', button('Apply this style to all captions', wrap(() => setStyle(c, { ...c.style }, true)))));
  } });
bus.on('captions', () => bus.emit('clips'));
bus.on('caption-selection', () => bus.emit('clips'));
