// MCP tools for timeline captions.
import { app } from '../core/app.js';
import { captions, captionById, addCaptionClip, removeCaption, setText, setStyle, setWord, setClipRange, describeCaption, STYLE_PRESETS, ANIMATIONS, REVEALS } from './captions.js';

const get = id => { const c = captionById(id) || (id == null && captions.length === 1 ? captions[0] : null); if (!c) throw new Error(`No caption with id “${id}”. Use caption.list.`); return c; };
const presetStyle = p => { if (p == null) return {}; if (!STYLE_PRESETS[p]) throw new Error(`Unknown preset. Use: ${Object.keys(STYLE_PRESETS).join(', ')}`); return STYLE_PRESETS[p]; };

export const captionTools = {
  'caption.add': (a = {}) => {
    const legacyY = a.y != null && a.y <= 1 ? { y: 50 + a.y * 100 } : {}; // old camera-space fraction
    return describeCaption(addCaptionClip({ text: a.text, start: a.start ?? a.startFrame ?? Math.round(app.frame), end: a.end ?? a.endFrame, words: a.words, preset: a.preset, style: { ...legacyY, ...a.style } }));
  },
  'caption.list': () => ({ captions: captions.map(describeCaption), presets: Object.keys(STYLE_PRESETS), animations: ANIMATIONS, reveals: REVEALS }),
  'caption.update': (a = {}) => {
    const c = get(a.id);
    if (a.text != null) setText(c, a.text);
    if (a.start != null || a.end != null) setClipRange(c, a.start ?? c.start, a.end ?? c.end);
    const style = { ...presetStyle(a.preset), ...a.style };
    if (Object.keys(style).length) setStyle(c, style, !!a.applyToAll);
    return describeCaption(c);
  },
  'caption.set_word': (a = {}) => { const c = get(a.id); setWord(c, a.index, a); return describeCaption(c); },
  'caption.remove': (a = {}) => { const c = get(a.id); removeCaption(c.id); return { removed: c.id }; },
};
