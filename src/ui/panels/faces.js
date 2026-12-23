// Faces tab: switch / restyle the painted face on an avatar's head, tune how strongly each part acts, and key everything on the timeline.
import { app, bus, status } from '../../core/app.js';
import { el, row, hint, button, select } from '../../core/dom.js';
import { registerPanel } from '../shell.js';
import { allPresets, getPreset, PRESET_CATEGORIES, PARAMS, STRENGTH_PARAMS, EXTRA_PARAMS, KEY_GROUPS, EYES, BROWS, MOUTHS, EFFECT_ORDER,
  faceOf, allFaces, attachFace, removeFace, refitFace, applyPreset, setControl, keyPath, hasKey, unkeyPath, keyControls, saveAsPreset, deletePreset, randomizeFace, renderPreview } from '../../face/face.js';
import { resolveFace } from '../../face/face-model.js';
import { EFFECTS } from '../../face/face-draw.js';

const wrap = fn => (...a) => { try { return fn(...a); } catch (e) { status(e.message, true); } };
/** The face being edited: the selection's face, else the first character's. */
const cur = () => faceOf(app.selected) || allFaces()[0] || null;
const target = () => app.selected || null;
const need = () => { const f = cur(); if (!f) throw new Error('No face yet. Select a character (or any mesh) and pick a face from the library.'); return f; };
const st = () => cur()?.metadata?.face;
const val = path => { const s = st(); if (!s) return 0; return path.startsWith('fx.') ? s.fx[path.slice(3)] : s[path]; };
const upd = []; // refresh callbacks of every control

function keyBtn(path) {
  const b = el('button', { class: 'keybtn', text: '◆', type: 'button', title: 'Key this at the current frame (click again to remove)' });
  b.onclick = wrap(() => { const f = need(); if (hasKey(f, path)) unkeyPath(f, path); else keyPath(f, path, undefined, app.frame); bus.emit('keys'); refresh(); });
  const r = () => b.classList.toggle('has', hasKey(cur(), path)); upd.push(r); return b;
}
function slider(label, path, min, max, step = 0.01) {
  const i = el('input', { type: 'range', min, max, step }), n = el('span', { class: 'chip', style: { minWidth: '34px', textAlign: 'right' } });
  i.oninput = wrap(() => { const f = need(); setControl(f, path, parseFloat(i.value), { key: app.autoKey }); n.textContent = (+i.value).toFixed(2); });
  upd.push(() => { const v = val(path); if (document.activeElement !== i) i.value = v; n.textContent = (+v).toFixed(2); i.disabled = !cur(); });
  return el('div', { class: 'f' }, el('span', { text: label }), i, n, keyBtn(path));
}
function styleSelect(label, path, defs) {
  const s = select([['', '(from face)'], ...Object.entries(defs).map(([id, d]) => [id, d.label])], '', wrap(v => setControl(need(), path, v, { key: app.autoKey })));
  upd.push(() => { s.value = val(path) || ''; s.disabled = !cur(); });
  return el('div', { class: 'f' }, el('span', { text: label }), s, keyBtn(path));
}
function colorRow(label, path) {
  const i = el('input', { type: 'color' }), x = button('×', wrap(() => setControl(need(), path, '', { key: app.autoKey })), { title: 'Use the face’s own colour' });
  i.onchange = wrap(() => setControl(need(), path, i.value, { key: app.autoKey }));
  upd.push(() => { const s = st(); if (!s) return; const r = resolveFace(s, getPreset(s.style)); if (document.activeElement !== i) i.value = (path === 'ink' ? r.ink : path === 'iris' ? r.iris : r.accent).slice(0, 7); i.disabled = !s; });
  return el('div', { class: 'f' }, el('span', { text: label }), i, x, keyBtn(path));
}

/* ---------------- panels ---------------- */
let statusEl;
registerPanel({ id: 'face-main', title: 'Face on avatar', tab: ['Faces'],
  build(b) {
    statusEl = el('div', { class: 'hint' }); const name = el('input', { type: 'text', placeholder: 'My face', class: 'tiny' });
    b.append(statusEl,
      row('', button('Add / use face on selection', wrap(() => { const t = target(); if (!t) throw new Error('Select a character or mesh first.'); attachFace(t, { preset: st()?.style || 'smile' }); refresh(); })), button('Remove', wrap(() => { removeFace(need()); refresh(); }))),
      row('', button('Re-fit to head', wrap(() => refitFace(need()))), button('Randomize', wrap(() => { randomizeFace(need()); refresh(); }))),
      row('Save as', name, button('Save', wrap(() => { saveAsPreset(need(), name.value); name.value = ''; refresh(); }))),
      hint('The face is a 2D picture parented to the head, so it follows every pose. Pick a face below, restyle it, then press ◆ on anything to key it. Turn on Auto-key to key while you drag.'));
  },
  refresh() { const f = cur(); statusEl.textContent = f ? `Editing “${f.name}” · face: ${getPreset(f.metadata.face.style)?.name || f.metadata.face.style}` : (app.selected ? `No face on “${app.selected.name}” yet — pick one below.` : 'Select a character to begin.'); } });

let gridKey = '';
registerPanel({ id: 'face-lib', title: 'Face library', tab: ['Faces'],
  build(b, p) {
    p.cat = select([['', 'All categories'], ...PRESET_CATEGORIES.concat(['Custom']).map(c => [c, c])], '', () => { gridKey = ''; refresh(); });
    p.grid = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(74px,1fr))', gap: '6px', marginTop: '6px' } });
    p.keyNow = button('Key face switch at playhead', wrap(() => { const f = need(); keyPath(f, 'style', f.metadata.face.style, app.frame); bus.emit('keys'); refresh(); }));
    b.append(row('Show', p.cat), p.grid, row('', p.keyNow), hint('Click a face to put it on the avatar. With Auto-key on, the switch is keyed at the playhead (earlier frames keep the previous face). Move the playhead and pick another face to swap on the timeline.'));
  },
  refresh(p) {
    const list = allPresets().filter(x => !p.cat.value || x.cat === p.cat.value), cs = st()?.style, key = p.cat.value + '|' + list.map(x => x.id).join() + '|' + cs;
    if (key === gridKey) return; gridKey = key; p.grid.textContent = '';
    for (const pr of list) {
      const cv = renderPreview(pr.id, 96); cv.style.cssText = 'width:100%;border-radius:8px;display:block';
      const t = el('button', { type: 'button', title: pr.name + ' · ' + pr.cat, style: { padding: '2px', border: '2px solid ' + (pr.id === cs ? '#ff9a2e' : 'transparent'), borderRadius: '10px', background: 'transparent', cursor: 'pointer' },
        onclick: wrap(() => { let f = cur(); if (!f) { const t0 = target(); if (!t0) throw new Error('Select a character or mesh first.'); f = attachFace(t0, { preset: pr.id }); } else applyPreset(f, pr.id, { key: app.autoKey }); gridKey = ''; refresh(); }) },
        cv, el('div', { text: pr.name, style: { fontSize: '10px', lineHeight: '12px', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }));
      if (pr.id.startsWith('custom-')) t.oncontextmenu = e => { e.preventDefault(); wrap(() => { deletePreset(pr.id); gridKey = ''; refresh(); })(); };
      p.grid.append(t);
    }
  } });

registerPanel({ id: 'face-strength', title: 'How strongly each part acts', tab: ['Faces'],
  build(b) { STRENGTH_PARAMS.forEach(s => b.append(slider(s.label, s.key, 0, 2))); b.append(hint('0 = relaxed neutral, 1 = the face as designed, above 1 = exaggerated. Key these to ease an expression in and out.')); } });

registerPanel({ id: 'face-parts', title: 'Restyle parts', tab: ['Faces'],
  build(b) {
    b.append(styleSelect('Eyes', 'eyeStyle', EYES), styleSelect('Brows', 'browStyle', BROWS), styleSelect('Mouth', 'mouthStyle', MOUTHS),
      colorRow('Line colour', 'ink'), colorRow('Eye colour', 'iris'), colorRow('Accent / glow', 'accent'),
      slider('Neon glow', 'glow', 0, 1.5), slider('Line weight', 'lineWidth', 0.4, 2.2));
  } });

registerPanel({ id: 'face-tune', title: 'Fine tune', tab: ['Faces'], open: false,
  build(b) { let g = ''; PARAMS.forEach(p => { if (p.group !== g) { g = p.group; b.append(el('h4', { text: g })); } b.append(slider(p.label, p.key, p.min, p.max)); }); b.append(slider('Blink', 'blink', 0, 1)); } });

registerPanel({ id: 'face-fx', title: 'Extras (blush, tears, hearts…)', tab: ['Faces'], open: false,
  build(b) { EFFECT_ORDER.forEach(k => b.append(slider(EFFECTS[k].label, 'fx.' + k, 0, 1.5))); } });

registerPanel({ id: 'face-place', title: 'Placement', tab: ['Faces'], open: false,
  build(b) { EXTRA_PARAMS.filter(p => !['blink', 'glow', 'lineWidth'].includes(p.key)).forEach(p => b.append(slider(p.label, p.key, p.min, p.max, p.step))); } });

registerPanel({ id: 'face-key', title: 'Key on timeline', tab: ['Faces'],
  build(b) {
    const g = (label, what) => button(label, wrap(() => { const n = keyControls(need(), what, app.frame); bus.emit('keys'); status(`Keyed ${n} face controls at frame ${app.frame}`); refresh(); }));
    b.append(row('Key at playhead', g('Face', 'style'), g('Strengths', 'strength'), g('Eyes', 'eyes')), row('', g('Brows', 'brows'), g('Mouth', 'mouth'), g('Extras', 'effects')), row('', g('Everything', 'all'), g('Placement', 'transform')),
      hint('Keys are normal timeline keys on the “… Face” row. Numbers blend smoothly; face / part style / colour switches are step keys that hold until the next key.'));
  } });


// Dedicated expression lane: place expression keys at two timeline positions and preview them while scrubbing.
registerPanel({ id: 'face-expression-lane', title: 'Expression timeline lane', tab: ['Faces'], open: true,
  build(b, p) {
    p.expression = select(allPresets().map(x => [x.id, x.name]), 'neutral', v => { p.expressionId = v; });
    p.start = el('input', { type: 'number', min: 0, step: 1, value: String(app.frame), class: 'tiny' });
    p.end = el('input', { type: 'number', min: 0, step: 1, value: String(app.frame + Math.max(1, app.fps)), class: 'tiny' });
    p.expressionId = 'neutral';
    const add = (atEnd = false) => wrap(() => {
      const f = need(), frame = Math.max(0, Math.round(Number(atEnd ? p.end.value : p.start.value)));
      if (!Number.isFinite(frame)) throw new Error('Enter a valid frame number.');
      applyPreset(f, p.expressionId, { key: true, frame });
      bus.emit('keys'); status(`Keyed ${getPreset(p.expressionId)?.name || p.expressionId} at frame ${frame}`);
    });
    b.append(hint('Create expression keys on the selected character’s face. Set a start and end frame, choose an expression, then add keys. Scrub the timeline to preview the blend between keys.'),
      row('Expression', p.expression),
      row('Start frame', p.start, button('Key expression', add(false))),
      row('End frame', p.end, button('Key expression', add(true))),
      row('', button('Key neutral at end', wrap(() => { const f = need(), frame = Math.max(0, Math.round(Number(p.end.value))); applyPreset(f, 'neutral', { key: true, frame }); bus.emit('keys'); }))),
      hint('The lane uses the existing face animation tracks, so it saves with the project and exports with the timeline. Expression changes are discrete style keys; numeric face controls continue to blend smoothly.'));
  }
});

function refresh() { upd.forEach(f => { try { f(); } catch (e) { console.error(e); } }); bus.emit('keys'); }
bus.on('faces', () => { gridKey = ''; });
bus.on('transform', () => upd.forEach(f => f()));
bus.on('frame', () => { if (!app.playing) upd.forEach(f => f()); });
bus.on('selection', () => upd.forEach(f => f()));
upd.push(() => {});
