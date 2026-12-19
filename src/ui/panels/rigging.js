// Rigging tab: armatures & bones, bind / weight paint, IK, pose tools, character auto-rig.
import { app, bus, status } from '../../core/app.js';
import { el, row, hint, button, select, checkbox, numberInput, textInput, rangeInput } from '../../core/dom.js';
import { registerPanel } from '../shell.js';
import { rigs, allBones, isBone, rigOf, createArmature, addBone, addChildBone, addSiblingBone, boneLength, setBoneLength, joinBone, deleteBone, deleteArmature, setRigVisible, renameBone, resetBoneHinge } from '../../rig/rig.js';
import { bindMesh, unbindMesh, normalizeWeights, smoothWeights, paint, startPaint, stopPaint, refreshWeightColors } from '../../rig/skinning.js';
import { iks, createIK, removeIK, flipIK, bakeToFK } from '../../rig/ik.js';
import { resetPose, keyPose, mirrorPose, captureRest, setXray } from '../../rig/pose.js';
import { autoRigCharacter, loadDefaultCharacter } from '../../scene/character.js';
import { kindOf, byId, meshesOf, editorChildren } from '../../scene/registry.js';
import { select as sel } from '../../scene/selection.js';
import { disposeNode } from '../../scene/objects.js';

const wrap = fn => () => { try { fn(); } catch (e) { status(e.message, true); console.error(e); } };

registerPanel({ id: 'rig-build', title: 'Armature & bones', tab: ['Rigging'],
  build(b, p) {
    b.append(row('', button('New armature', wrap(() => { const r = createArmature(); const bn = addBone(r, { name: 'Root', position: [0, 0.5, 0] }); sel(bn); })), button('+ Child bone', wrap(() => addChildBone())), button('+ Sibling', wrap(() => addSiblingBone()))));
    b.append(row('', button('Draw Rig (Click in viewport)', wrap(() => { app.rigDrawing = !app.rigDrawing; status(app.rigDrawing ? 'Click viewport to place bones. Esc to cancel.' : 'Rig drawing disabled'); bus.emit('tool'); })), button('Auto-rig default character', wrap(() => { const s = app.selected; let root = s; while (root && !root.metadata?.isDefaultCharacter) root = root.parent; if (!root) throw new Error('Select the default character (Add ▸ Default character)'); autoRigCharacter(root); }))));
    b.append(row('Show bones + joints', checkbox(true, v => setRigVisible(v)), el('span', { text: 'X-ray mesh' }), checkbox(false, v => setXray(v))));
    b.append(hint('Amber joint dots are selectable. Select a joint, press E to rotate, or choose a custom hinge point on the character.'));
    p.sel = el('div'); b.append(p.sel);
  },
  refresh(p) {
    const n = app.selected, key = n?.metadata?.id + (isBone(n) ? '1' : '') + (n?.hingePivotNode ? ':hinge' : ''); if (p.key === key) return; p.key = key; p.sel.textContent = '';
    if (!isBone(n)) { p.sel.append(hint('Select a bone to edit its name, length and parent.')); return; }
    p.sel.append(row('Name', textInput(n.name, v => renameBone(n, v))), row('Length', numberInput(boneLength(n), v => setBoneLength(n, v), { step: 0.05, min: 0.05 })));
    p.sel.append(el('h4', { text: 'Rotation hinge' }),
      button('Pick hinge point on mesh', wrap(() => { app.hingePickBone = n; status('Click the character surface where this bone should rotate. Press Esc to cancel.'); })),
      n.hingePivotNode ? row('Pivot', el('span', { class: 'chip', text: n.metadata.hinge?.p?.map(v => Number(v).toFixed(2)).join(', ') || 'Custom' }), button('Reset', wrap(() => { resetBoneHinge(n); p.key = ''; bus.emit('selection', n); }))) : hint('Using the joint position as the rotation pivot.')); 
    const others = allBones().filter(x => x !== n && rigOf(x) === rigOf(n)); const s = el('select'); s.append(new Option('Join to parent…', '')); others.forEach(o => s.append(new Option(o.name, o.metadata.id)));
    s.onchange = wrap(() => { if (s.value) joinBone(n, byId(s.value)); });
    p.sel.append(row('Parent', s), button('Delete bone', wrap(() => { deleteBone(n); sel(null); })));
  } });

registerPanel({ id: 'rig-bind', title: 'Skin & weight paint', tab: ['Rigging'],
  build(b, p) {
    p.rigSel = el('select'); const refresh = () => { p.rigSel.textContent = ''; rigs.forEach(r => p.rigSel.append(new Option(r.name, r.id))); }; bus.on('hierarchy', refresh); refresh();
    b.append(row('Armature', p.rigSel));
    b.append(row('', button('Bind selected mesh', wrap(() => { const m = app.selected; const rig = rigs.get(p.rigSel.value); if (!m?.getTotalVertices) throw new Error('Select a mesh'); if (!rig) throw new Error('Create an armature first'); bindMesh(m, rig); status('Bound with automatic weights'); })), button('Unbind', wrap(() => unbindMesh(app.selected)))));
    b.append(row('', button('Normalize', wrap(() => normalizeWeights(app.selected))), button('Smooth', wrap(() => smoothWeights(app.selected, 1)))));
    b.append(row('Weight paint', button('Start / stop', wrap(() => { paint.on ? stopPaint() : startPaint(app.selected?.skeleton ? app.selected : paint.mesh); }))));
    b.append(row('Radius', rangeInput(paint.radius, v => (paint.radius = v), { min: 0.05, max: 1.5, step: 0.05 })), row('Strength', rangeInput(paint.strength, v => (paint.strength = v), { min: 0.02, max: 1, step: 0.02 })),
      row('Mode', select([['add', 'Add'], ['sub', 'Subtract']], paint.mode, v => (paint.mode = v))), hint('Select a bone, then click the mesh in the viewport to paint its weight (blue = 0, red = 1).'));
    bus.on('selection', n => { if (paint.on && isBone(n)) refreshWeightColors(); });
  } });

registerPanel({ id: 'rig-ik', title: 'Inverse kinematics', tab: ['Rigging'],
  build(b, p) { const l = numberInput(3, () => 0, { step: 1, min: 1 }); p.len = l; b.append(row('Chain length', l), button('Create IK on selected bone', wrap(() => createIK(app.selected, parseInt(p.len.value) || 3)))); p.list = el('div'); b.append(p.list); },
  refresh(p) { p.list.textContent = ''; iks.forEach((c, i) => p.list.append(row(byId(c.tip)?.name || '?', checkbox(c.on, v => (c.on = v)), button('Flip', () => flipIK(c)), button('Bake FK', wrap(() => bakeToFK(c))), button('×', () => removeIK(i))))); } });

registerPanel({ id: 'rig-pose', title: 'Pose', tab: ['Rigging', 'Animate'],
  build(b) { b.append(row('', button('Key pose (all bones)', () => keyPose()), button('Reset pose', () => resetPose())), row('', button('Mirror pose', () => mirrorPose()), button('Set rest = current', () => { captureRest(); status('Rest pose updated'); }))); } });
