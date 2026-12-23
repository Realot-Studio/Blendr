// Wardrobe tab: dress the avatar (upper / outer / lower separately, shoes, socks, hair, headwear, accessories), recolour every item,
// one-click outfits, skin tone, and key every change on the timeline.
import { app, bus, status } from '../../core/app.js';
import { el, row, hint, button, select } from '../../core/dom.js';
import { registerPanel } from '../shell.js';
import { SLOTS, itemById, itemsOf, defaultColors, SKINS, OUTFITS, rootOf, outfitState, ensureState, equip, unequip, setColor, setSkin, clearAll, applyOutfit,
  keyPath, hasKey, unkeyPath, keyAll, fieldPaths, setOffset, OFFSETS } from '../../clothes/outfit.js';
import { renderThumb } from '../../clothes/thumb.js';

const wrap = fn => (...a) => { try { return fn(...a); } catch (e) { status(e.message, true); } };
const root = () => rootOf(app.selected) || null;
const need = () => { const r = root(); if (!r) throw new Error('Select the default character (or one of its body parts) first.'); return r; };
const ui = { gender: 'all', slot: 'upper', group: 'Clothes' };
const stateOf = () => outfitState(root());
const skinNow = () => stateOf()?.skin || '#f0c5a5';
const upd = [];
const colorsNow = (slot, it) => { const st = stateOf(); return defaultColors(it).map((c, i) => st?.[`${slot}_c${i + 1}`] || c); };

registerPanel({ id: 'wd-main', title: 'Character & outfits', tab: ['Wardrobe'],
  build(b, p) {
    p.info = el('div', { class: 'hint' });
    p.gender = select([['all', 'All'], ['m', 'Male'], ['f', 'Female']], 'all', v => { ui.gender = v; refreshAll(); });
    p.outfits = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: '6px', marginTop: '6px' } });
    p.skins = el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '6px' } });
    p.skinPick = el('input', { type: 'color' }); p.skinPick.onchange = wrap(() => { setSkin(need(), p.skinPick.value, { key: app.autoKey }); refreshAll(); });
    b.append(p.info, row('Show', p.gender), el('div', { class: 'hint', text: 'Outfits' }), p.outfits, el('div', { class: 'hint', style: { marginTop: '8px' }, text: 'Skin tone' }), p.skins, row('Custom', p.skinPick, button('Default', wrap(() => { setSkin(need(), '', { key: app.autoKey }); refreshAll(); }))),
      row('', button('Take everything off', wrap(() => { clearAll(need(), { key: app.autoKey }); refreshAll(); }))),
      hint('Outfits replace everything. With Auto-key on, every change is keyed at the playhead as a step key, so you can swap clothes mid-scene.'));
    p.built = '';
  },
  refresh(p) {
    const r = root(); p.info.textContent = r ? `Dressing: ${r.name}` : 'Select the default character (Add ▸ Character) to dress it.';
    const list = OUTFITS.filter(o => ui.gender === 'all' || o.gender === ui.gender), key = list.map(o => o.id).join() + skinNow();
    p.skinPick.value = skinNow();
    if (p.built !== key) { p.built = key; p.outfits.textContent = '';
      for (const o of list) p.outfits.append(el('button', { type: 'button', class: 'btn', title: o.name, text: (o.gender === 'm' ? '♂ ' : '♀ ') + o.name, style: { fontSize: '11px', padding: '6px 4px' }, onclick: wrap(() => { applyOutfit(need(), o, { key: app.autoKey }); refreshAll(); }) }));
      p.skins.textContent = ''; for (const [n, c] of SKINS) p.skins.append(el('button', { type: 'button', title: n, style: { width: '22px', height: '22px', borderRadius: '50%', border: '2px solid #0006', background: c, cursor: 'pointer' }, onclick: wrap(() => { setSkin(need(), c, { key: app.autoKey }); refreshAll(); }) })); }
  } });

registerPanel({ id: 'wd-lib', title: 'Wardrobe library', tab: ['Wardrobe'],
  build(b, p) {
    p.tabs = el('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '6px' } });
    p.grid = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(74px,1fr))', gap: '6px' } });
    b.append(p.tabs, p.grid, hint('Click an item to wear it, click it again to take it off. Upper, jackets and lower wear are separate slots, so you can mix and match.')); p.key = '';
  },
  refresh(p) {
    const st = stateOf(), cur = st?.[ui.slot] || 'none', skin = skinNow(), key = ui.slot + ui.gender + cur + skin + (st ? colorsKey(st, ui.slot) : '');
    if (p.key === key) return; p.key = key; p.tabs.textContent = ''; p.grid.textContent = '';
    for (const s of SLOTS) p.tabs.append(el('button', { type: 'button', class: 'btn' + (s.id === ui.slot ? ' on' : ''), text: s.name, style: { fontSize: '10.5px', padding: '3px 6px', ...(s.id === ui.slot ? { background: '#ff9a2e', color: '#111' } : {}) }, onclick: () => { ui.slot = s.id; p.key = ''; refreshAll(); } }));
    for (const it of itemsOf(ui.slot, ui.gender)) {
      const worn = cur === it.id, cv = renderThumb(it, worn ? colorsNow(ui.slot, it) : undefined, 96, { skin }); cv.style.cssText = 'width:100%;border-radius:8px;display:block';
      p.grid.append(el('button', { type: 'button', title: it.name, style: { padding: '2px', border: '2px solid ' + (worn ? '#ff9a2e' : 'transparent'), borderRadius: '10px', background: 'transparent', cursor: 'pointer', color: 'inherit' },
        onclick: wrap(() => { worn ? unequip(need(), ui.slot, { key: app.autoKey }) : equip(need(), ui.slot, it.id, undefined, { key: app.autoKey }); refreshAll(); }) },
        cv, el('div', { text: it.name, style: { fontSize: '10px', lineHeight: '12px', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } })));
    }
  } });
const colorsKey = (st, slot) => [1, 2, 3].map(i => st[`${slot}_c${i}`]).join();

registerPanel({ id: 'wd-worn', title: 'Worn items & colours', tab: ['Wardrobe'],
  build(b, p) { p.list = el('div'); b.append(p.list); p.key = ''; },
  refresh(p) {
    const st = stateOf(), key = st ? JSON.stringify(st) + app.frame : '-'; if (p.key === key) return; p.key = key; p.list.textContent = '';
    if (!st) { p.list.append(hint('Nothing worn yet.')); return; }
    let n = 0;
    for (const s of SLOTS) { const id = st[s.id], it = id && id !== 'none' ? itemById(id) : null; if (!it) continue; n++;
      const cols = colorsNow(s.id, it), head = el('div', { class: 'f' }, el('b', { text: s.name + ': ' }), el('span', { text: it.name, style: { flex: '1' } }),
        (() => { const k = el('button', { class: 'keybtn' + (hasKey(root(), s.id) ? ' has' : ''), type: 'button', text: '◆', title: 'Key this slot (item + colours) at the playhead' });
          k.onclick = wrap(() => { const r = need(); if (hasKey(r, s.id)) { for (const q of [s.id, `${s.id}_c1`, `${s.id}_c2`, `${s.id}_c3`]) unkeyPath(r, q); } else for (const q of [s.id, `${s.id}_c1`, `${s.id}_c2`, `${s.id}_c3`]) keyPath(r, q, st[q], app.frame, { prev: st[q] }); bus.emit('keys'); refreshAll(); }); return k; })(),
        button('✕', wrap(() => { unequip(need(), s.id, { key: app.autoKey }); refreshAll(); }), { title: 'Take off' }));
      const pick = el('div', { class: 'f' }); it.colors.forEach(([label], i) => { const inp = el('input', { type: 'color', title: label }); inp.value = cols[i];
        inp.onchange = wrap(() => { setColor(need(), s.id, i + 1, inp.value, { key: app.autoKey }); refreshAll(); }); pick.append(el('span', { text: label, style: { fontSize: '10px', opacity: .8 } }), inp); });
      const fit = el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: '4px', margin: '2px 0 8px' } });
      for (const [name, k, label, step] of [['x', 'ox', 'Move X', 0.02], ['y', 'oy', 'Move Y', 0.02], ['z', 'oz', 'Move Z', 0.02], ['scale', 's', 'Size', 0.05], ['rx', 'rx', 'Tilt', 5], ['ry', 'ry', 'Turn', 5], ['rz', 'rz', 'Roll', 5]]) {
        const inp = el('input', { type: 'number', step, class: 'tiny', style: { width: '100%' } }); inp.value = +Number(st[`${s.id}_${k}`] ?? OFFSETS[k]).toFixed(3);
        inp.onchange = wrap(() => { setOffset(need(), s.id, { [name]: inp.value }, { key: app.autoKey }); refreshAll(); });
        fit.append(el('label', { style: { fontSize: '10px', opacity: .8 } }, el('div', { text: label }), inp));
      }
      fit.append(button('Reset fit', wrap(() => { setOffset(need(), s.id, { reset: true }, { key: app.autoKey }); refreshAll(); }), { title: 'Back to the default fit' }),
        button('◆ Key fit', wrap(() => { const r = need(); for (const k of Object.keys(OFFSETS)) keyPath(r, `${s.id}_${k}`, r.metadata.outfit[`${s.id}_${k}`]); bus.emit('keys'); refreshAll(); }), { title: 'Key position, rotation and size at the playhead' }));
      p.list.append(head, pick, fit);
    }
    if (!n) p.list.append(hint('Nothing worn yet — pick an outfit or an item above.'));
  } });

registerPanel({ id: 'wd-key', title: 'Key on timeline', tab: ['Wardrobe'],
  build(b) { b.append(row('At playhead', button('Key whole outfit', wrap(() => { keyAll(need()); bus.emit('keys'); status(`Keyed the outfit at frame ${app.frame}`); refreshAll(); }))),
    hint('Outfit changes are step keys on the character’s row: the previous look holds until the next key. Select the character and use Auto-key (or the ◆ buttons) while swapping items.')); } });

function refreshAll() { bus.emit('wardrobe'); }
