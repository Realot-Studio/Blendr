// Expressions tab: morph-target (blendshape) sliders + the expression library. No face is built in.
import { app, bus, status } from '../../core/app.js';
import { $, el, row, hint, button, rangeInput, textInput } from '../../core/dom.js';
import { registerPanel } from '../shell.js';
import { addKey, hasKeyAt } from '../../anim/tracks.js';
import { library, targetsOf, applyExpression, keyExpression, keyAllMorphs, saveExpression, deleteExpression, resetMorphs } from '../../expressions/expressions.js';
import { select as selectNode } from '../../scene/selection.js';

const wrap = fn => () => { try { fn(); } catch (e) { status(e.message, true); } };
const root = () => app.selected;

registerPanel({ id: 'face-guide', title: 'Face model & setup guide', tab: ['Expressions'], open: true,
  build(b, p) {
    p.status = el('div'); p.meshes = el('div');
    b.append(hint('This workspace animates facial blendshapes that are already inside an imported character. It does not generate a face from a plain body mesh.'),
      row('', button('Import a face / avatar model…', () => $('#fileModel').click()), button('Select first face mesh', wrap(() => {
        const ts = targetsOf(root()); if (!ts.length) throw new Error('No blendshapes found. Import a GLB/GLTF face model that includes facial morph targets.');
        selectNode(ts[0].mesh);
      }))),
      p.status, p.meshes,
      hint('Recommended: GLB or GLTF with facial morph targets (for example, ARKit-style face shapes). OBJ and ordinary static meshes do not contain animated facial blendshapes.'),
      hint('Workflow: import the model → select the model or its head in the Outliner → use Blendshape sliders to preview → use Expression Library to Apply or Key → turn on Auto-key or press I to create animation keys. Presets match target names such as smile, jawOpen and eyeBlink; if a preset reports no match, pose with the sliders and Save a custom expression.'));
  },
  refresh(p) {
    const ts = targetsOf(root()), unique = [...new Set(ts.map(t => t.mesh))];
    p.status.textContent = ts.length ? `${ts.length} facial / morph targets found on ${unique.length} mesh${unique.length === 1 ? '' : 'es'}.` : 'No blendshapes on the current selection. Import a face model with morph targets, then select it here.';
    p.meshes.textContent = '';
    unique.forEach(m => p.meshes.append(row(m.name, el('span', { class: 'chip', text: `${m.morphTargetManager?.numTargets || 0} targets` }), button('Select mesh', () => selectNode(m)))));
  } });

registerPanel({ id: 'morphs', title: 'Blendshape sliders', tab: ['Expressions'],
  build(b, p) { p.list = el('div'); b.append(row('', button('Key all', wrap(() => keyAllMorphs(root()))), button('Reset', () => resetMorphs(root()))), p.list); p.key = ''; },
  refresh(p) {
    const ts = targetsOf(root()), key = (root()?.metadata?.id || '') + ts.length; if (key !== p.key) { p.key = key; p.list.textContent = '';
      if (!ts.length) { p.list.append(hint('Select a model that has morph targets (e.g. an imported avatar head). The default body has none; blendshapes arrive with a face model.')); return; }
      p.sliders = ts.map(t => { const s = rangeInput(t.target.influence, v => { t.target.influence = v; if (app.autoKey && t.mesh.metadata?.id) addKey(t.mesh.metadata.id, 'morph:' + t.index, 'influence', app.frame, v); }, { min: 0, max: 1, step: 0.01 });
        const k = el('button', { class: 'keybtn', text: '◆', onclick: () => t.mesh.metadata?.id && addKey(t.mesh.metadata.id, 'morph:' + t.index, 'influence', app.frame) }); p.list.append(el('div', { class: 'f' }, el('span', { text: t.name }), s, k)); return { t, s }; }); }
    p.sliders?.forEach(({ t, s }) => { if (document.activeElement !== s) s.value = t.target.influence; });
  } });

registerPanel({ id: 'exprlib', title: 'Expression library', tab: ['Expressions'],
  build(b, p) { p.name = textInput('My expression', () => 0); b.append(row('Save current', p.name, button('Save', wrap(() => saveExpression(root(), p.name.value))))); p.list = el('div'); b.append(p.list); },
  refresh(p) {
    p.list.textContent = ''; const ready = targetsOf(root()).length > 0; Object.entries(library()).forEach(([n, m]) => p.list.append(row(n, button('Apply', wrap(() => applyExpression(root(), n)), { disabled: !ready }), button('Key', wrap(() => keyExpression(root(), n)), { disabled: !ready }), m.builtin ? el('span') : button('×', () => deleteExpression(n)))));
  } });
bus.on('expr', () => bus.emit('keys'));
