// Inspector panels: transform, object properties (per kind) and PBR material editor.
import { Color3, Texture, PBRMaterial } from 'babylon';
import { app, bus, status, D2R, R2D, fail } from '../../core/app.js';
import { el, row, hint, button, select, checkbox, colorInput, textInput, numberInput, round } from '../../core/dom.js';
import { registerPanel } from '../shell.js';
import { keyField, keyColorField, keyToggleField, keyTextField, keySelectField, transformRows } from '../fields.js';
import { kindOf, allEditorNodes, isEditor, byId, descendants, meshesOf, walk } from '../../scene/registry.js';
import { reparent, setVisible } from '../../scene/objects.js';
import { SLOTS, ensurePBR, isPBR, assignImage, clearSlot, setTiling, getTiling } from '../../scene/materials.js';
import { assets } from '../../scene/assets.js';
import { setMeshCastsShadow } from '../../engine/shadows.js';
import { enableShadows, disableShadows, hasShadows } from '../../engine/shadows.js';
import { cameraNodes } from '../../scene/cameras.js';
import { setActiveCamera, cutTo, setTrackTo, trackTargetOf } from '../../anim/cuts.js';
import { updateFx, FX_TYPES, setFxLook, hexToRgb, rgbToHex } from '../../scene/particles.js';
import { drawCard, setCardBox, cardBox } from '../../scene/titles.js';
import { setRigVisible } from '../../rig/rig.js';

const empty = txt => el('div', { class: 'hint', text: txt });

function candidates(except) { return allEditorNodes().filter(n => n !== except && !n.metadata.pickHandle); }
function nodePicker(label, current, onPick, except) {
  const s = el('select'); s.append(new Option('— none —', ''));
  candidates(except).forEach(n => s.append(new Option(n.name, n.metadata.id))); s.value = current?.metadata?.id || '';
  s.onchange = () => onPick(byId(s.value)); return row(label, s);
}

/* ---------------- Transform ---------------- */
registerPanel({ id: 'transform', title: 'Transform', tab: ['Layout', 'Animate', 'Rigging', 'Camera & FX', 'Movie'],
  build(body, p) { p.upd = []; p.shown = Symbol(); },
  refresh(p) {
    const n = app.selected;
    if (p.shown !== n || p.dirtyKey !== n?.metadata?.id) { p.shown = n; p.body.textContent = ''; p.upd = [];
      if (!n) { p.body.append(empty('Nothing selected. Click an object in the viewport or the outliner.')); return; }
      p.body.append(keyTextField(p.upd, 'Name', n.metadata.id, '', 'name', { get: () => n.name, set: v => { n.name = v; if (n.metadata.bone) n.metadata.bone.name = v; bus.emit('hierarchy'); } }), el('span', { class: 'chip', text: kindOf(n) }));
      transformRows(p.upd, n).forEach(r => p.body.append(r));
      p.body.append(row('Space', select([['local', 'Local'], ['global', 'Global']], app.space, async v => (await import('../../engine/gizmos.js')).setSpace(v))));
      p.body.append(nodePicker('Parent', n.parent && isEditor(n.parent) ? n.parent : null, par => { try { reparent(n, par); } catch (e) { status(e.message, true); } }, n));
      const look = trackTargetOf(n); p.body.append(nodePicker('Track to', look, t => { setTrackTo(n, t); status(t ? 'Tracking ' + t.name : 'Tracking cleared'); }, n));
      p.body.append(keyToggleField(p.upd, 'Visible', n.metadata.id, 'meta', 'hidden', { get: () => n.isEnabled(false), set: v => setVisible(n, v), encode: v => v ? 0 : 1 }));
    }
    p.upd.forEach(u => u());
  } });

/* ---------------- Object properties ---------------- */
registerPanel({ id: 'object', title: 'Object properties', tab: ['Layout', 'Camera & FX', 'Movie'],
  build(b, p) { p.upd = []; p.shown = Symbol(); },
  refresh(p) {
    const n = app.selected;
    if (p.shown === n) { p.upd.forEach(u => u()); return; }
    p.shown = n; p.body.textContent = ''; p.upd = []; const B = p.body, id = n?.metadata?.id;
    if (!n) { B.append(empty('Select a light, camera, effect or mesh.')); return; }
    const k = kindOf(n);
    if (k === 'light') {
      const l = n.metadata.light;
      B.append(row('Type', el('span', { text: n.metadata.lightType })), keyColorField(p.upd, 'Color', id, 'light', 'diffuse', () => l.diffuse.toHexString(), v => { l.diffuse = Color3.FromHexString(v); l.specular = l.diffuse.clone(); }));
      B.append(keyField(p.upd, 'Intensity', id, 'light', 'intensity', { step: 0.5, min: 0 }));
      if (l.range !== undefined && n.metadata.lightType !== 'sun') B.append(keyField(p.upd, 'Range', id, 'light', 'range', { step: 1, min: 0.1 }));
      if (n.metadata.lightType === 'spot') { B.append(keyField(p.upd, 'Cone °', id, 'light', 'angle', { step: 1, scale: R2D, min: 1, max: 170 })); B.append(keyField(p.upd, 'Exponent', id, 'light', 'exponent', { step: 0.1 })); }
      B.append(keyToggleField(p.upd, 'Cast shadows', id, 'light', 'shadowEnabled', { get: () => hasShadows(l), set: v => { v ? enableShadows(l, { size: n.metadata.lightType === 'sun' ? 2048 : 1024 }) : disableShadows(l); } }));
    } else if (k === 'camera') {
      const c = n.metadata.camera;
      B.append(keyField(p.upd, 'FOV °', id, 'camera', 'fov', { step: 1, scale: R2D, min: 5, max: 140 }));
      B.append(keyField(p.upd, 'Near clip', id, 'camera', 'minZ', { step: 0.05, min: 0.01 }), keyField(p.upd, 'Far clip', id, 'camera', 'maxZ', { step: 10, min: 1 }));
      B.append(row('Active', button('Use for camera view', () => { setActiveCamera(n); status('Active camera: ' + n.name); }), button('Cut here', () => cutTo(n))));
      B.append(button('Focus DOF on selection →', () => { const t = app.lastFocus; status('Select an object then press Camera & FX ▸ Focus DOF'); }, { style: { display: 'none' } }));
    } else if (k === 'particles') {
      const { opt, fx } = n.metadata;
      [['Rate', 'rate'], ['Speed', 'speed'], ['Spread', 'spread']].forEach(([l, key]) => B.append(keyField(p.upd, l, id, 'opt', key, { step: 0.1, min: 0.01, onChange: () => updateFx(n) }))); 
      const tintRow = keyColorField(p.upd, fx === 'fire' ? 'Smoke colour' : 'Colour', id, 'opt', 'tint', () => rgbToHex(opt.tint), v => { setFxLook(n, { color: v }); });
      tintRow.querySelector('.keybtn').addEventListener('click', () => setFxLook(n, { color: tintRow.querySelector('input').value }));
      B.append(tintRow);
      B.append(keyField(p.upd, 'Alpha', id, 'opt', 'alpha', { step: 0.05, min: 0, max: 3 }));
      B.append(button('Natural colours', () => { setFxLook(n, { color: '' }); p.shown = null; bus.emit('selection', n); }));
      B.append(hint(`${fx} emitter · move it with the gizmo`));
    } else if (k === 'title') {
      const cfg = n.metadata.title, redraw = () => drawCard(n);
      B.append(keyTextField(p.upd, 'Text', id, 'title', 'text', { get: () => cfg.text, set: v => { cfg.text = v; redraw(); }, format: v => String(v ?? '').replace(/\n/g, '\\n'), parse: v => v.replace(/\\n/g, '\n') }));
      B.append(keyTextField(p.upd, 'Subtitle', id, 'title', 'subtitle', { get: () => cfg.subtitle, set: v => { cfg.subtitle = v; redraw(); } }));
      const toRGB = h => ({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255 });
      cfg.keyColor ||= toRGB(cfg.color); cfg.keyBackground ||= toRGB(cfg.background);
      B.append(keyColorField(p.upd, 'Text color', id, 'title', 'keyColor', () => cfg.color, v => { cfg.color = v; cfg.keyColor = toRGB(v); redraw(); }));
      B.append(keyColorField(p.upd, 'Card color', id, 'title', 'keyBackground', () => cfg.background, v => { cfg.background = v; cfg.keyBackground = toRGB(v); redraw(); }));
      B.append(keyField(p.upd, 'Font size', id, 'title', 'fontSize', { step: 2, min: 1, onChange: redraw }), keyField(p.upd, 'Card opacity', id, 'title', 'bgOpacity', { step: 0.05, min: 0, max: 1, onChange: redraw }));
      B.append(keyField(p.upd, 'Opacity', id, '', 'visibility', { step: 0.05, min: 0, max: 1 }));
      if (cardBox(n)) {
        [['Box X %', 'x'], ['Box Y %', 'y'], ['Box width %', 'w'], ['Box height %', 'h']].forEach(([l, key]) => B.append(keyField(p.upd, l, id, 'title', key, { step: 1 })));
        B.append(row('Text fit', select([['shrink', 'Shrink to fit'], ['fill', 'Fill the box'], ['none', 'Fixed size']], cfg.fit || 'shrink', v => setCardBox(n, { fit: v }))));
        B.append(hint('In camera view you can also drag the orange box and its corner.'));
      } else B.append(button('Make resizable', () => { setCardBox(n, {}); p.shown = null; bus.emit('selection', n); }));
    } else if (n.getTotalVertices) {
      B.append(keyToggleField(p.upd, 'Cast shadow', id, 'meta', 'noShadow', { get: () => !n.metadata.noShadow, set: v => setMeshCastsShadow(n, v), encode: v => v ? 0 : 1 }));
      B.append(keyToggleField(p.upd, 'Receive shadows', id, '', 'receiveShadows')); 
      B.append(keyField(p.upd, 'Opacity', id, '', 'visibility', { step: 0.05, min: 0, max: 1 }));
      if (n.material) B.append(keyToggleField(p.upd, 'Wireframe', id, 'material', 'wireframe')); 
    } else B.append(empty('No extra properties for this object type.'));
  } });

/* ---------------- Material ---------------- */
registerPanel({ id: 'material', title: 'Material (PBR)', tab: ['Layout', 'Camera & FX'], open: true,
  build(b, p) { p.upd = []; p.shown = Symbol(); },
  refresh(p) {
    const n = app.selected, tgt = n && n.getTotalVertices && n.material ? n : null;
    const key = tgt ? tgt.metadata.id + (tgt.material?.uniqueId || '') + assets.size : '';
    if (p.shown === key && p.keyed) { p.upd.forEach(u => u()); return; }
    p.shown = key; p.keyed = true; p.body.textContent = ''; p.upd = []; const B = p.body;
    if (!tgt) { B.append(empty('Select a mesh to edit its material.')); return; }
    let m = tgt.material;
    if (!isPBR(m)) { B.append(hint('This is not a PBR material.'), button('Convert to PBR', () => { ensurePBR(tgt); p.shown = null; bus.emit('selection', tgt); })); return; }
    const id = tgt.metadata.id;
    B.append(keyColorField(p.upd, 'Albedo', id, 'material', 'albedoColor', () => m.albedoColor.toHexString(), v => (m.albedoColor = Color3.FromHexString(v))));
    B.append(keyField(p.upd, 'Metallic', id, 'material', 'metallic', { step: 0.05, min: 0, max: 1 }));
    B.append(keyField(p.upd, 'Roughness', id, 'material', 'roughness', { step: 0.05, min: 0, max: 1 }));
    B.append(keyColorField(p.upd, 'Emissive', id, 'material', 'emissiveColor', () => m.emissiveColor.toHexString(), v => (m.emissiveColor = Color3.FromHexString(v))));
    B.append(keyField(p.upd, 'Emission ×', id, 'material', 'emissiveIntensity', { step: 0.1, min: 0 }));
    B.append(keyField(p.upd, 'Alpha', id, 'material', 'alpha', { step: 0.05, min: 0, max: 1, onChange: v => { if (v < 1) m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND; } }));
    B.append(keyField(p.upd, 'Env ×', id, 'material', 'environmentIntensity', { step: 0.1, min: 0 }));
    B.append(keyToggleField(p.upd, 'Double sided', id, 'material', 'backFaceCulling', { get: () => !m.backFaceCulling, set: v => { m.backFaceCulling = !v; m.twoSidedLighting = v; }, encode: v => v ? 0 : 1 }));
    B.append(keyToggleField(p.upd, 'Clear coat enabled', id, 'material', 'clearCoat.isEnabled'), keyField(p.upd, 'Clear coat ×', id, 'material', 'clearCoat.intensity', { step: 0.1, min: 0, max: 1 }));
    B.append(keyToggleField(p.upd, 'Sheen enabled', id, 'material', 'sheen.isEnabled'), keyField(p.upd, 'Sheen ×', id, 'material', 'sheen.intensity', { step: 0.1, min: 0, max: 1 }));
    B.append(keyField(p.upd, 'IOR', id, 'material', 'indexOfRefraction', { step: 0.05, min: 1, max: 3 }));
    B.append(el('h4', { text: 'Textures' }));
    const imgs = [...assets.values()].filter(a => a.type === 'image');
    const textureChoices = [['', '— no image —'], ...imgs.map(a => [a.id, a.name])];
    m.metadata ||= {}; m.metadata.slots ||= {};
    Object.entries(SLOTS).forEach(([slot, S]) => {
      B.append(keySelectField(p.upd, S.label, id, 'material', `metadata.slots.${slot}`, textureChoices, {
        get: () => m.metadata?.slots?.[slot] || '',
        set: value => { if (value) assignImage(tgt, slot, value); else clearSlot(tgt, slot); p.shown = null; }
      }));
    });
    const t = getTiling(tgt); m.metadata ||= {}; m.metadata.tile ||= { ...t };
    B.append(keyField(p.upd, 'UV tile U', id, 'material', 'metadata.tile.u', { step: 0.5, min: 0.01, onChange: v => setTiling(tgt, v, getTiling(tgt).v) }), keyField(p.upd, 'UV tile V', id, 'material', 'metadata.tile.v', { step: 0.5, min: 0.01, onChange: v => setTiling(tgt, getTiling(tgt).u, v) }));
  } });
