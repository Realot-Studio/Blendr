// Movie tab: a practical from-scratch workflow plus camera moves, props, titles, captions and clone arrays.
import { app, bus, status } from '../../core/app.js';
import { el, row, hint, button, select, numberInput, textInput } from '../../core/dom.js';
import { registerPanel } from '../shell.js';
import { MOVES, cameraMove } from '../../anim/moves.js';
import { propTypes, addProp, scatter, addWater } from '../../scene/props.js';
import { addTitle } from '../../scene/titles.js';
import { addCaptionClip } from '../../captions/captions.js';
import { addKey, go, setRange } from '../../anim/tracks.js';
import { duplicateArray } from '../../scene/objects.js';
import { kindOf, byId } from '../../scene/registry.js';
import { cameraFromView, cameraNodes } from '../../scene/cameras.js';
import { cutTo, cuts, setActiveCamera } from '../../anim/cuts.js';
import { LIGHTING_PRESETS, applyLighting } from '../../scene/lights.js';
import { loadDefaultCharacter } from '../../scene/character.js';

const wrap = fn => () => { try { const result = fn(); if (result?.catch) result.catch(e => status(e.message, true)); } catch (e) { status(e.message, true); } };

registerPanel({ id: 'movie-start', title: 'Movie maker · start here', tab: ['Movie'], open: true,
  build(b, p) {
    const st = p.st = { seconds: Math.ceil(app.end / app.fps), title: 'My Movie', speaker: 'Character', dialogue: '', captionSeconds: 3, titleSeconds: 3 };
    p.shots = el('div');
    b.append(hint('A simple production path: set the runtime → add your actors and set → frame each shot → add dialogue / titles → add sound → preview and render. Use the viewport to compose a camera angle before creating a shot.'),
      el('h4', { text: '1 · Set your movie length' }),
      row('Duration (seconds)', numberInput(st.seconds, v => (st.seconds = v), { min: 1, max: 3600, step: 1 }), button('Set timeline', wrap(() => { setRange(0, Math.max(1, Math.round(st.seconds * app.fps))); status(`Timeline set to ${st.seconds} seconds at ${app.fps} FPS`); }))),
      el('h4', { text: '2 · Add an actor' }),
      row('', button('Add default character + auto-rig', wrap(async () => { const actor = await loadDefaultCharacter({ rig: true }); status(`Added and rigged ${actor.name}`); })),
        button('Open model import', () => document.querySelector('#fileModel')?.click())),
      hint('Import GLB / GLTF / OBJ characters from the model button. For facial animation, the character must include blendshapes; see Expressions → Face model & setup guide.'),
      el('h4', { text: '3 · Create a shot from your current view' }),
      row('', button('Create camera + add cut here', wrap(() => { const cam = cameraFromView(); cutTo(cam, Math.round(app.frame)); setActiveCamera(cam); })), button('Add cut using active camera', wrap(() => { if (!app.activeCam) throw new Error('Create or select a camera first'); cutTo(app.activeCam, Math.round(app.frame)); }))),
      hint('Move the editor view to the angle you want first. Each camera cut becomes a shot change during playback and video export.'),
      p.shots,
      el('h4', { text: '4 · Add dialogue or a title' }),
      row('Speaker', textInput(st.speaker, v => (st.speaker = v))), row('Dialogue', textInput(st.dialogue, v => (st.dialogue = v))),
      row('Caption duration (seconds)', numberInput(st.captionSeconds, v => (st.captionSeconds = v), { min: 1, max: 60, step: 1 })),
      button('Add dialogue caption at current frame', wrap(() => { const text = `${st.speaker.trim() ? st.speaker.trim() + ': ' : ''}${st.dialogue.trim()}`; if (!st.dialogue.trim()) throw new Error('Write the dialogue first'); const start = Math.round(app.frame), end = start + Math.max(1, Math.round(st.captionSeconds * app.fps)); addCaptionClip({ text, start, end }); })),
      row('Movie title', textInput(st.title, v => (st.title = v))), row('Title duration (seconds)', numberInput(st.titleSeconds, v => (st.titleSeconds = v), { min: 1, max: 60, step: 1 })),
      button('Add title card at current frame', wrap(() => { const start = Math.round(app.frame), end = start + Math.max(1, Math.round(st.titleSeconds * app.fps)); addTitle({ text: st.title, subtitle: app.projectName, start, end }); })),
      el('h4', { text: '5 · Choose a lighting mood' }),
      row('Lighting', select(Object.keys(LIGHTING_PRESETS).map(k => [k, k.replaceAll('_', ' ')]), 'studio', v => applyLighting(v))),
      hint('Add sound in the Audio tab, animate actors in Rigging / Animate, then use Render to create the final movie. Post-processing is optional in Camera & FX and starts disabled.'));
    p.sig = '';
    const refresh = () => {
      const sig = `${cuts.map(c => `${c.f}:${c.cam}`).join('|')}::${cameraNodes().map(c => c.metadata.id).join('|')}`;
      if (sig === p.sig) return; p.sig = sig; p.shots.textContent = '';
      p.shots.append(el('h4', { text: 'Your shot list' }));
      if (!cuts.length) { p.shots.append(hint('No cuts yet. Create a camera from your view to add your first shot.')); return; }
      cuts.forEach((c, i) => {
        const cam = byId(c.cam);
        p.shots.append(row(`Shot ${i + 1} · frame ${c.f}`, el('span', { class: 'chip', text: cam?.name || 'Missing camera' }),
          button('Go', () => { go(c.f); if (cam) setActiveCamera(cam); }),
          button('Remove', () => { cuts.splice(i, 1); bus.emit('keys'); p.sig = ''; refresh(); })));
      });
    };
    p.refreshShots = refresh;
    refresh();
    bus.on('keys', refresh); bus.on('hierarchy', refresh);
  } });

registerPanel({ id: 'moves', title: 'Camera moves', tab: ['Movie', 'Animate'],
  build(b) {
    const st = { type: 'orbit', len: 72, amt: 1 };
    b.append(row('Move', select(MOVES, st.type, v => (st.type = v))), row('Frames', numberInput(st.len, v => (st.len = v), { step: 6, min: 6 })), row('Amount', numberInput(st.amt, v => (st.amt = v), { step: 0.25, min: 0.1 })));
    b.append(button('Add move to selected camera (from current frame)', wrap(() => { const cam = app.selected; cameraMove(cam, st.type, { length: st.len | 0, amount: st.amt, target: app.lastTarget || null }); })),
      hint('Select a camera. Orbit / push use the last selected non-camera object as the target.'));
    bus.on('selection', n => { if (n && kindOf(n) !== 'camera' && kindOf(n) !== 'light') app.lastTarget = n; });
  } });

registerPanel({ id: 'props', title: 'Props & scenery', tab: ['Movie'],
  build(b) {
    const st = { n: 12, r: 15, type: 'tree' };
    b.append(el('div', { class: 'grid2' }, ...propTypes.map(t => button(t, wrap(() => addProp(t))))));
    b.append(button('Water plane', wrap(() => addWater())));
    b.append(row('Scatter', select(propTypes, st.type, v => (st.type = v)), numberInput(st.n, v => (st.n = v), { step: 1, min: 1 }), numberInput(st.r, v => (st.r = v), { step: 1 })), button('Scatter now', wrap(() => scatter(st.type, { count: st.n | 0, radius: st.r }))));
  } });

registerPanel({ id: 'titles', title: 'Titles, captions & transitions', tab: ['Movie'],
  build(b) {
    const st = { text: 'My Movie', sub: '', start: 0, end: 72 };
    b.append(row('Text', textInput(st.text, v => (st.text = v))), row('Subtitle', textInput(st.sub, v => (st.sub = v))), row('Frames', numberInput(st.start, v => (st.start = v), { step: 1 }), numberInput(st.end, v => (st.end = v), { step: 1 })));
    b.append(row('',
      button('Title card', wrap(() => addTitle({ text: st.text, subtitle: st.sub, start: st.start, end: st.end }))),
      button('Caption', wrap(() => addCaptionClip({ text: st.text, start: st.start, end: st.end })) )));
    b.append(el('h4', { text: 'Transitions (on current frame)' }),
      row('', button('Fade out', () => { addKey('film', '', 'fade', app.frame - 12, 0); addKey('film', '', 'fade', app.frame, 1); }), button('Fade in', () => { addKey('film', '', 'fade', app.frame, 1); addKey('film', '', 'fade', app.frame + 12, 0); }), button('Dip to black', () => { const f = app.frame; [[-12, 0], [0, 1], [12, 0]].forEach(([d, v]) => addKey('film', '', 'fade', f + d, v)); }), button('Bars in', () => { addKey('film', '', 'bars', app.frame, 0); addKey('film', '', 'bars', app.frame + 18, 0.12); })));
  } });

registerPanel({ id: 'clone', title: 'Clone array', tab: ['Movie', 'Layout'], open: false,
  build(b) {
    const st = { n: 5, dx: 2, dy: 0, dz: 0 };
    b.append(row('Count', numberInput(st.n, v => (st.n = v), { step: 1, min: 1 })), row('Offset', numberInput(st.dx, v => (st.dx = v)), numberInput(st.dy, v => (st.dy = v)), numberInput(st.dz, v => (st.dz = v))),
      button('Clone selected', wrap(() => { if (!app.selected) throw new Error('Select an object'); duplicateArray(app.selected, { count: st.n | 0, offset: [st.dx, st.dy, st.dz] }); })));
  } });
