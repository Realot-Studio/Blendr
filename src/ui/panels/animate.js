// Animate tab: key tools, clip library, walk cycle, imported clips, motion paths.
import { app, bus, status } from '../../core/app.js';
import { el, row, hint, button, select, checkbox, numberInput, textInput } from '../../core/dom.js';
import { registerPanel } from '../shell.js';
import { allTracks, tracksOf, addKey, markDirty, go, keySelected, deleteKeysAtFrame, timeline } from '../../anim/tracks.js';
import { clipNames, saveClip, applyClip, deleteClip, walkCycle, playImported } from '../../anim/clips.js';
import { importedClips } from '../../scene/importers.js';
import { setMotionPath, motionPathOn } from '../../anim/motion-path.js';
import { descendants } from '../../scene/registry.js';

const wrap = fn => () => { try { fn(); } catch (e) { status(e.message, true); } };
const ownersOf = n => descendants(n).map(x => x.metadata.id);

registerPanel({ id: 'keytools', title: 'Key tools', tab: ['Animate'],
  build(b) {
    const st = { shift: 12, from: 0, to: 24 };
    b.append(row('', button('Key transform', wrap(() => keySelected(app.selected))), button('Delete keys here', wrap(() => deleteKeysAtFrame(app.selected.metadata.id)))));
    b.append(row('Shift keys by', numberInput(st.shift, v => (st.shift = v), { step: 1 }), button('Shift ▶', wrap(() => { ownersOf(app.selected).forEach(o => tracksOf(o).forEach(t => t.k.forEach(k => (k.f = Math.max(0, k.f + st.shift))))); markDirty(); }))));
    b.append(row('Loop range', numberInput(st.from, v => (st.from = v), { step: 1 }), numberInput(st.to, v => (st.to = v), { step: 1 }), button('Repeat ×2', wrap(() => {
      const len = st.to - st.from; if (len < 1) throw new Error('Range end must be after start');
      ownersOf(app.selected).forEach(o => tracksOf(o).forEach(t => t.k.filter(k => k.f >= st.from && k.f <= st.to).forEach(k => addKey(t.owner, t.sub, t.path, k.f + len, k.v, k.i)))); }))));
    b.append(row('Motion path', checkbox(motionPathOn(), v => setMotionPath(v)), hint('Shows the selected object\'s keyed position curve.')));
  } });

registerPanel({ id: 'clips', title: 'Animation clips', tab: ['Animate'],
  build(b, p) {
    const name = textInput('Clip 1', () => 0); p.name = name;
    b.append(row('Save', name, button('Save from selection', wrap(() => saveClip(app.selected, name.value)))));
    const walk = { steps: 4, frames: 12 };
    b.append(row('Walk cycle', numberInput(walk.steps, v => (walk.steps = v), { step: 1, min: 1 }), numberInput(walk.frames, v => (walk.frames = v), { step: 1, min: 4 }), button('Key walk', wrap(() => { let r = app.selected; while (r && !r.metadata?.isDefaultCharacter) r = r.parent; if (!r) throw new Error('Select the rigged default character'); walkCycle(r, { steps: walk.steps | 0, stepFrames: walk.frames | 0 }); }))));
    p.list = el('div'); b.append(p.list);
  },
  refresh(p) {
    p.list.textContent = ''; clipNames().forEach(n => p.list.append(row(n, button('Apply', wrap(() => applyClip(app.selected, n))), button('×', () => deleteClip(n)))));
    if (importedClips.length) { p.list.append(el('h4', { text: 'Imported (preview)' })); importedClips.forEach(c => p.list.append(row(c.name, button('Preview', () => playImported(c)), button('Stop', () => c.group.stop())))); }
  } });
