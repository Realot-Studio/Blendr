// Keyable form fields: a number input + a "◆" button that adds/removes a Babylon animation key for that property.
import { app, bus, status, R2D, D2R } from '../core/app.js';
import { el, round } from '../core/dom.js';
import { addKey, addValueKey, removeKeyAt, hasKeyAt, resolveBase, getValue, setValue, addEvaluator, allTracks, evaluateValue } from '../anim/tracks.js';
import { eulerOf, byId, allEditorNodes } from '../scene/registry.js';
import { hasShadows, enableShadows, disableShadows, setMeshCastsShadow } from '../engine/shadows.js';
import { setTiling, assignImage, clearSlot } from '../scene/materials.js';
import { updateFx } from '../scene/particles.js';
import { drawCard } from '../scene/titles.js';

/** owner = editor object id | 'film'; sub = '' | 'light' | 'camera' | 'material' ... ; path relative to resolved base. */
export function keyField(updaters, label, owner, sub, path, { step = 0.1, scale = 1, min, max, get, set, onChange } = {}) {
  const input = el('input', { type: 'number', step, class: 'tiny' }); if (min != null) input.min = min; if (max != null) input.max = max;
  const key = el('button', { class: 'keybtn', text: '◆', title: 'Key this value at the current frame (click again to remove)', type: 'button' });
  const read = () => (get ? get() : getValue(resolveBase(owner, sub), path) * scale);
  const write = v => { if (set) set(v); else setValue(resolveBase(owner, sub), path, v / scale); };
  input.onchange = () => { const v = parseFloat(input.value); if (!Number.isFinite(v)) return refresh(); write(v); if (app.autoKey) addKey(owner, sub, path, app.frame, v / scale); onChange?.(v); bus.emit('transform', app.selected); refresh(); };
  key.onclick = () => { if (hasKeyAt(owner, sub, path)) removeKeyAt(owner, sub, path); else addKey(owner, sub, path, app.frame, parseFloat(input.value) / scale); refresh(); bus.emit('keys'); };
  function refresh() { if (document.activeElement !== input) input.value = round(read(), 3); key.classList.toggle('has', hasKeyAt(owner, sub, path)); }
  updaters.push(refresh); refresh();
  return el('div', { class: 'f' }, el('span', { text: label }), input, key);
}

/** Position / Rotation(deg) / Scale rows for any node. */
export function transformRows(updaters, node) {
  const id = node.metadata.id, rows = [];
  [['Position', 'position', 1, 0.1], ['Rotation °', 'rotation', R2D, 1], ['Scale', 'scaling', 1, 0.05]].forEach(([label, prop, k, step]) => {
    const wrap = el('div', { class: 'f' }), inputs = {};
    const vec = el('div', { class: 'vec' });
    ['x', 'y', 'z'].forEach(a => {
      const i = el('input', { type: 'number', step }); inputs[a] = i;
      i.onchange = () => {
        const v = parseFloat(i.value); if (!Number.isFinite(v)) return upd();
        const tgt = prop === 'rotation' ? (node.rotationQuaternion ? (node.rotation.copyFrom(node.rotationQuaternion.toEulerAngles()), node.rotationQuaternion = null, node.rotation) : node.rotation) : node[prop];
        tgt[a] = v / k; if (app.autoKey) addKey(id, '', `${prop}.${a}`, app.frame, v / k);
        bus.emit('transform', node);
      };
      vec.append(i);
    });
    const kb = el('button', { class: 'keybtn', text: '◆', title: `Key ${label} (all 3 axes)`, onclick: () => {
      const has = ['x', 'y', 'z'].every(a => hasKeyAt(id, '', `${prop}.${a}`));
      ['x', 'y', 'z'].forEach(a => has ? removeKeyAt(id, '', `${prop}.${a}`) : addKey(id, '', `${prop}.${a}`, app.frame));
      upd(); bus.emit('keys'); } });
    function upd() {
      const src = prop === 'rotation' ? eulerOf(node) : node[prop];
      ['x', 'y', 'z'].forEach(a => { if (document.activeElement !== inputs[a]) inputs[a].value = round(src[a] * k, 3); });
      kb.classList.toggle('has', ['x', 'y', 'z'].some(a => hasKeyAt(id, '', `${prop}.${a}`)));
    }
    updaters.push(upd); upd();
    wrap.append(el('span', { text: label }), vec, kb); rows.push(wrap);
  });
  return rows;
}

/** Keyable RGB/hex color input. Three scalar tracks are animated independently by Babylon. */
export function keyColorField(updaters, label, owner, sub, path, get, set) {
  const input = document.createElement('input'); input.type = 'color'; input.value = get();
  const key = document.createElement('button'); key.type = 'button'; key.className = 'keybtn'; key.textContent = '◆';
  key.title = 'Key this color at the current frame (click again to remove)';
  const paths = ['r', 'g', 'b'].map(c => `${path}.${c}`);
  const write = hex => { set(hex); if (app.autoKey) paths.forEach((p, i) => addKey(owner, sub, p, app.frame, [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)][i] / 255)); bus.emit('transform', app.selected); };
  input.addEventListener('change', () => write(input.value));
  key.onclick = () => {
    const exists = paths.some(p => hasKeyAt(owner, sub, p));
    paths.forEach((p, i) => exists ? removeKeyAt(owner, sub, p) : addKey(owner, sub, p, app.frame, [parseInt(input.value.slice(1, 3), 16), parseInt(input.value.slice(3, 5), 16), parseInt(input.value.slice(5, 7), 16)][i] / 255));
    refresh(); bus.emit('keys');
  };
  function refresh() { if (document.activeElement !== input) input.value = get(); key.classList.toggle('has', paths.some(p => hasKeyAt(owner, sub, p))); }
  updaters.push(refresh); refresh();
  const wrap = document.createElement('div'); wrap.className = 'f'; const span = document.createElement('span'); span.textContent = label; wrap.append(span, input, key); return wrap;
}

/** Boolean / discrete inspector setting. Keys use step interpolation; custom encode/decode
 * lets visibility and switches with side effects share the same normal float-track system. */
export function keyToggleField(updaters, label, owner, sub, path, { get, set, encode = v => v ? 1 : 0, decode = v => v >= 0.5, onChange } = {}) {
  const input = document.createElement('input'); input.type = 'checkbox';
  const key = document.createElement('button'); key.type = 'button'; key.className = 'keybtn'; key.textContent = '◆';
  key.title = 'Key this switch at the current frame (holds until the next key)';
  const read = () => get ? get() : !!getValue(resolveBase(owner, sub), path);
  const write = v => set ? set(v) : setValue(resolveBase(owner, sub), path, v);
  input.checked = !!read();
  input.addEventListener('change', () => {
    write(input.checked); onChange?.(input.checked);
    if (app.autoKey) addKey(owner, sub, path, app.frame, encode(input.checked), 'step');
    bus.emit('transform', app.selected); refresh();
  });
  key.onclick = () => {
    if (hasKeyAt(owner, sub, path)) removeKeyAt(owner, sub, path);
    else addKey(owner, sub, path, app.frame, encode(read()), 'step');
    refresh(); bus.emit('keys');
  };
  function refresh() { if (document.activeElement !== input) input.checked = !!read(); key.classList.toggle('has', hasKeyAt(owner, sub, path)); }
  updaters.push(refresh);
  const wrap = document.createElement('div'); wrap.className = 'f'; const span = document.createElement('span'); span.textContent = label; wrap.append(span, input, key); return wrap;
}


/** Step-key a text inspector setting (object name, title, subtitle, etc.). */
export function keyTextField(updaters, label, owner, sub, path, { get, set, onChange, format = v => String(v ?? ''), parse = v => v } = {}) {
  const input = document.createElement('input'); input.type = 'text'; input.className = 'tiny';
  const key = document.createElement('button'); key.type = 'button'; key.className = 'keybtn'; key.textContent = '◆';
  key.title = 'Key this text at the current frame (holds until the next key)';
  const read = () => get ? get() : getValue(resolveBase(owner, sub), path);
  const write = v => set ? set(v) : setValue(resolveBase(owner, sub), path, v);
  input.addEventListener('change', () => {
    const v = parse(input.value); write(v); if (app.autoKey) addValueKey(owner, sub, path, app.frame, read()); onChange?.(v); bus.emit('transform', app.selected); refresh();
  });
  key.onclick = () => {
    if (hasKeyAt(owner, sub, path)) removeKeyAt(owner, sub, path);
    else addValueKey(owner, sub, path, app.frame, read());
    refresh(); bus.emit('keys');
  };
  function refresh() { if (document.activeElement !== input) input.value = format(read()); key.classList.toggle('has', hasKeyAt(owner, sub, path)); }
  updaters.push(refresh); refresh();
  const wrap = document.createElement('div'); wrap.className = 'f'; const span = document.createElement('span'); span.textContent = label; wrap.append(span, input, key); return wrap;
}

/** Keyable discrete dropdown (texture-map assignments, render modes, etc.). */
export function keySelectField(updaters, label, owner, sub, path, options, { get, set, onChange } = {}) {
  const input = document.createElement('select'); input.className = 'tiny';
  for (const [value, title] of options) input.append(new Option(title, value));
  const key = document.createElement('button'); key.type = 'button'; key.className = 'keybtn'; key.textContent = '◆';
  key.title = 'Key this selection at the current frame (holds until the next key)';
  const read = () => get ? get() : getValue(resolveBase(owner, sub), path);
  const write = v => set ? set(v) : setValue(resolveBase(owner, sub), path, v);
  input.addEventListener('change', () => { const v = input.value; write(v); if (app.autoKey) addValueKey(owner, sub, path, app.frame, read()); onChange?.(v); bus.emit('material-changed', app.selected); refresh(); });
  key.onclick = () => { if (hasKeyAt(owner, sub, path)) removeKeyAt(owner, sub, path); else addValueKey(owner, sub, path, app.frame, read()); refresh(); bus.emit('keys'); };
  function refresh() { const v = String(read() ?? ''); if (document.activeElement !== input) input.value = v; key.classList.toggle('has', hasKeyAt(owner, sub, path)); }
  updaters.push(refresh); refresh();
  const wrap = document.createElement('div'); wrap.className = 'f'; const span = document.createElement('span'); span.textContent = label; wrap.append(span, input, key); return wrap;
}

// Discrete properties and UI-side-effect properties are applied after Babylon evaluates
// scalar tracks. This keeps toggles (visibility/shadows) keyable without inventing a
// second animation system. Texture tiling and title colors are reconciled here as well.
addEvaluator(frame => {
  const relevant = allTracks().filter(t => (t.sub === 'meta' && ['hidden', 'noShadow'].includes(t.path)) || (t.sub === 'light' && t.path === 'shadowEnabled'));
  for (const t of relevant) {
    const n = byId(t.owner); if (!n) continue;
    const value = evaluateValue(t, frame);
    if (t.sub === 'meta' && t.path === 'hidden') {
      const enabled = value < 0.5;
      if (n.isEnabled(false) !== enabled) n.setEnabled(enabled);
      n.metadata.hidden = !enabled;
    } else if (t.sub === 'meta' && t.path === 'noShadow' && n.getTotalVertices) {
      const casts = value < 0.5;
      if ((!n.metadata.noShadow) !== casts) setMeshCastsShadow(n, casts);
    } else if (t.sub === 'light' && t.path === 'shadowEnabled') {
      const l = n.metadata.light, enabled = value >= 0.5;
      if (l && hasShadows(l) !== enabled) enabled ? enableShadows(l, { size: n.metadata.lightType === 'sun' ? 2048 : 1024 }) : disableShadows(l);
    }
  }
  // Keyed title copy is discrete (step) and must be redrawn after the track engine applies it.
  for (const n of allEditorNodes()) {
    if (n.metadata?.kind !== 'title' || !n.metadata.title) continue;
    const cfg = n.metadata.title;
    const hasTextTrack = allTracks().some(t => t.owner === n.metadata.id && t.sub === 'title' && ['text', 'subtitle'].includes(t.path) && typeof t.k[0]?.v === 'string');
    const signature = `${cfg.text}\u0000${cfg.subtitle}\u0000${cfg.fontSize}\u0000${cfg.bgOpacity}`;
    if (hasTextTrack && n.__lastAnimatedTitleCopy !== signature) { drawCard(n); n.__lastAnimatedTitleCopy = signature; }
  }
  // Restore texture-slot assignments from discrete asset-id tracks.
  for (const t of allTracks()) {
    if (t.sub !== 'material' || !t.path.startsWith('metadata.slots.') || typeof t.k[0]?.v !== 'string') continue;
    const mesh = byId(t.owner); if (!mesh?.getTotalVertices || !mesh.material) continue;
    const slot = t.path.slice('metadata.slots.'.length), assetId = evaluateValue(t, frame);
    const current = mesh.material.metadata?.slots?.[slot] || '';
    if (String(current) !== String(assetId || '')) { if (assetId) assignImage(mesh, slot, assetId); else clearSlot(mesh, slot); }
  }
  // Particle-system runtime values are rebuilt only when an animated option actually changes.
  for (const n of allEditorNodes()) {
    if (n.metadata?.kind !== 'particles' || !n.metadata.ps || !n.metadata.opt) continue;
    const signature = JSON.stringify(n.metadata.opt);
    if (n.__lastAnimatedFxOptions !== undefined && n.__lastAnimatedFxOptions !== signature) updateFx(n);
    n.__lastAnimatedFxOptions = signature;
  }
  // The material's tile values are animated in metadata, then pushed onto every texture slot.
  for (const n of allEditorNodes()) {
    const tile = n.material?.metadata?.tile;
    if (n.getTotalVertices && tile && Number.isFinite(tile.u) && Number.isFinite(tile.v)) setTiling(n, tile.u, tile.v, tile.ou || 0, tile.ov || 0);
    if (n.metadata?.kind === 'title' && n.metadata.title) {
      const c = n.metadata.title, rgb = c.keyColor, bg = c.keyBackground;
      const toHex = o => o ? '#' + [o.r, o.g, o.b].map(v => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0')).join('') : null;
      let changed = false; const color = toHex(rgb), background = toHex(bg);
      if (color && color !== c.color) { c.color = color; changed = true; }
      if (background && background !== c.background) { c.background = background; changed = true; }
      if (changed) drawCard(n);
    }
  }
});
