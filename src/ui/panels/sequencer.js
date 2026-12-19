// Sequencer panel: image overlay clips + audio clips (select on the timeline, edit here), track controls.
import { app, bus, status } from '../../core/app.js';
import { el, row, hint, button, select, checkbox, numberInput, rangeInput } from '../../core/dom.js';
import { registerPanel } from '../shell.js';
import { assets } from '../../scene/assets.js';
import { overlays, overlayTrack, selection, addOverlay, removeOverlay, splitOverlay, duplicateOverlay, reorderOverlay } from '../../sequencer/sequencer.js';
import { audioClips, audioTrack, removeAudio, splitAudio, duplicateAudio, clipEnd } from '../../audio/audio.js';
import { go } from '../../anim/tracks.js';

const wrap = fn => () => { try { fn(); } catch (e) { status(e.message, true); } };
let pickId = '';

registerPanel({ id: 'sequencer', title: 'Sequencer (overlays & audio)', tab: ['Assets', 'Render', 'Movie'],
  build(b, p) { p.top = el('div'); p.sel = el('div'); b.append(p.top, p.sel); p.sig = ''; },
  refresh(p) {
    const imgs = [...assets.values()].filter(a => a.type === 'image'), c = selection.kind === 'overlay' ? overlays.find(o => o.id === selection.id) : audioClips.find(a => a.id === selection.id);
    const sig = imgs.map(i => i.id).join() + '|' + selection.id + '|' + overlays.length + audioClips.length + '|' + JSON.stringify(c ? [c.start, c.end, c.inPoint, c.outPoint, c.name] : 0);
    if (sig === p.sig) return; p.sig = sig; p.top.textContent = ''; p.sel.textContent = '';
    const s = el('select'); s.append(new Option(imgs.length ? 'Choose image asset…' : 'Import an image first', '')); imgs.forEach(i => s.append(new Option(i.name, i.id))); s.value = pickId; s.onchange = () => (pickId = s.value);
    p.top.append(row('Image overlay', s, button('Add at playhead', wrap(() => addOverlay(pickId)))));
    p.top.append(row('Image track', checkbox(overlayTrack.visible, v => { overlayTrack.visible = v; bus.emit('overlays'); }), el('span', { text: 'visible' }), checkbox(overlayTrack.lock, v => (overlayTrack.lock = v)), el('span', { text: 'lock' })));
    p.top.append(row('Audio track', checkbox(!audioTrack.mute, v => { audioTrack.mute = !v; bus.emit('audio'); }), el('span', { text: 'sound on' }), checkbox(audioTrack.lock, v => (audioTrack.lock = v)), el('span', { text: 'lock' })));
    if (!c) { p.sel.append(hint('Click a clip bar on the timeline to select it (drag = move, edge = trim). Overlays show in Camera view and in renders.')); return; }
    const isO = selection.kind === 'overlay', B = p.sel; B.append(el('h4', { text: (isO ? 'Overlay: ' : 'Audio: ') + c.name }));
    if (isO) {
      B.append(row('Start / end (frames)', numberInput(c.start, v => { c.start = Math.max(0, v | 0); bus.emit('overlays'); }, { step: 1 }), numberInput(c.end, v => { c.end = Math.max(c.start + 1, v | 0); bus.emit('overlays'); }, { step: 1 })));
      B.append(row('Fit', select(['contain', 'cover', 'stretch'], c.fit, v => { c.fit = v; bus.emit('overlays'); })), row('Opacity', rangeInput(c.opacity, v => { c.opacity = v; bus.emit('overlays'); }, { min: 0, max: 1, step: 0.01 })));
      B.append(row('Position x / y', numberInput(c.x, v => { c.x = v; bus.emit('overlays'); }, { step: 0.05 }), numberInput(c.y, v => { c.y = v; bus.emit('overlays'); }, { step: 0.05 })), row('Scale', numberInput(c.scale, v => { c.scale = v; bus.emit('overlays'); }, { step: 0.05, min: 0.05 })));
      B.append(row('Fade in / out (f)', numberInput(c.fadeIn, v => { c.fadeIn = Math.max(0, v | 0); bus.emit('overlays'); }, { step: 1 }), numberInput(c.fadeOut, v => { c.fadeOut = Math.max(0, v | 0); bus.emit('overlays'); }, { step: 1 })), row('Visible', checkbox(c.visible, v => { c.visible = v; bus.emit('overlays'); })));
      B.append(row('', button('Split at playhead', wrap(() => splitOverlay(c))), button('Duplicate', wrap(() => duplicateOverlay(c))), button('Layer ▲', () => reorderOverlay(c, 1)), button('Layer ▼', () => reorderOverlay(c, -1)), button('Delete', () => { removeOverlay(c.id); selection.id = null; bus.emit('clip-selection'); })));
    } else {
      B.append(row('Start (frame)', numberInput(c.start, v => { c.start = Math.max(0, v | 0); bus.emit('audio'); }, { step: 1 })), row('Source in / out (s)', numberInput(+c.inPoint.toFixed(2), v => { c.inPoint = Math.min(Math.max(0, v), c.outPoint - 0.02); bus.emit('audio'); }, { step: 0.1 }), numberInput(+c.outPoint.toFixed(2), v => { c.outPoint = Math.max(c.inPoint + 0.02, Math.min(v, c.duration)); bus.emit('audio'); }, { step: 0.1 })));
      B.append(row('Volume / mute', numberInput(c.volume, v => (c.volume = Math.max(0, v)), { step: 0.1 }), checkbox(!c.mute, v => { c.mute = !v; bus.emit('audio'); })), row('Pitch (st) / speed', numberInput(c.pitch, v => (c.pitch = v), { step: 1 }), numberInput(c.speed, v => { c.speed = Math.max(0.25, v); bus.emit('audio'); }, { step: 0.1 })));
      B.append(row('Fade in / out (s)', numberInput(c.fadeIn, v => (c.fadeIn = Math.max(0, v)), { step: 0.1 }), numberInput(c.fadeOut, v => (c.fadeOut = Math.max(0, v)), { step: 0.1 })));
      B.append(row('', button('Split at playhead', wrap(() => splitAudio(c))), button('Duplicate', wrap(() => duplicateAudio(c))), button('Delete', () => { removeAudio(c.id); selection.id = null; bus.emit('clip-selection'); })));
    }
  } });
bus.on('clip-selection', () => bus.emit('keys'));
