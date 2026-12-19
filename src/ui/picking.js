// Viewport picking (click to select with a drag threshold) + keyboard shortcuts.
import { app, bus, status } from '../core/app.js';
import { typing } from '../core/dom.js';
import { ownerOf } from '../scene/registry.js';
import { select } from '../scene/selection.js';
import { isGizmoHovered, setTool, setSpace, setSnap } from '../engine/gizmos.js';
import { togglePlay, go, keySelected, deleteKeysAtFrame } from '../anim/tracks.js';
import { setCameraView } from '../engine/camview.js';
import { duplicate, disposeNode } from '../scene/objects.js';
import { paint, paintAt } from '../rig/skinning.js';
import { setBoneHinge, isBone, rigOf, createArmature, addBone, rigOf as getRig } from '../rig/rig.js';
import { acceptPivotPick, cancelPivotPick } from '../core/pivots.js';

export const hooks = { paintHook: null };

export function initPicking() {
  const c = app.canvas; let down = null;
  c.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, b: e.button }; c.focus(); });
  c.addEventListener('pointerup', e => {
    if (!down || e.button !== 0) { down = null; return; }
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4; down = null;
    if (moved || app.camView || isGizmoHovered()) return;
    const r = c.getBoundingClientRect();
    const pick = app.scene.pick(e.clientX - r.left, e.clientY - r.top, m => m.isPickable && m.isEnabled() && m.isVisible && (!m.metadata?.ui || m.metadata?.pickHandle));
    if (app.pivotPicking) {
      const hit = app.scene.pick(e.clientX - r.left, e.clientY - r.top, m => m.isPickable && m.isEnabled() && m.isVisible && !m.metadata?.ui && m.getTotalVertices?.() > 0);
      if (hit?.hit && hit.pickedPoint) acceptPivotPick(hit.pickedPoint.clone());
      else status('Click a visible mesh surface to place the pivot', true);
      return;
    }
    if (app.hingePickBone) {
      const hingePick = app.scene.pick(e.clientX - r.left, e.clientY - r.top, m => m.isPickable && m.isEnabled() && m.isVisible && !m.metadata?.ui && m.getTotalVertices?.() > 0);
      const bone = app.hingePickBone;
      const rig = isBone(bone) ? rigOf(bone) : null;
      const belongsToRig = mesh => {
        if (!rig || !mesh) return false;
        if (mesh.skeleton === rig.skeleton) return true;
        for (let p = mesh; p; p = p.parent) if (isBone(p) && rigOf(p) === rig) return true;
        return false;
      };
      if (hingePick?.hit && isBone(bone) && !bone.isDisposed() && belongsToRig(hingePick.pickedMesh)) {
        try { setBoneHinge(bone, hingePick.pickedPoint); select(bone); status(`Hinge pivot set for ${bone.name}`); }
        catch (err) { status(err.message, true); }
      } else status('Click a visible mesh that belongs to this character rig to place the hinge pivot', true);
      app.hingePickBone = null;
      return;
    }
    if (app.rigDrawing) {
      const hit = app.scene.pick(e.clientX - r.left, e.clientY - r.top, m => m.isPickable && m.isEnabled() && m.isVisible && !m.metadata?.ui && m.getTotalVertices?.() > 0);
      if (hit?.hit && hit.pickedPoint) {
        const s = app.selected;
        let bone = null;
        if (isBone(s)) {
          const rig = rigOf(s);
          bone = addBone(rig, { name: 'Bone', parent: s, position: hit.pickedPoint.asArray() });
        } else {
          const r = createArmature('Armature', hit.pickedPoint.asArray());
          bone = addBone(r, { name: 'Root', position: hit.pickedPoint.asArray() });
        }
        select(bone);
      }
      return;
    }
    const hit = pick?.hit ? ownerOf(pick.pickedMesh) : null;
    select(hit);
  });
  addEventListener('keydown', e => {
    if (typing(e) || e.ctrlKey || e.metaKey) return;
    const k = e.key.toLowerCase();
    const map = { q: () => setTool('select'), w: () => setTool('translate'), e: () => setTool('rotate'), r: () => setTool('scale'), h: () => setTool('pan'),
      x: () => setSpace(app.space === 'local' ? 'global' : 'local'), g: () => setSnap(!app.snap), k: () => { app.autoKey = !app.autoKey; bus.emit('tool'); },
      escape: () => { if (app.hingePickBone) { app.hingePickBone = null; status('Hinge picking cancelled'); } if (app.pivotPicking) { cancelPivotPick(); status('Pivot placement cancelled'); } },
      ' ': () => togglePlay(), '0': () => setCameraView(!app.camView), i: () => app.selected && keySelected(app.selected),
      arrowleft: () => go(Math.max(0, Math.round(app.frame) - 1)), arrowright: () => go(Math.round(app.frame) + 1),
      delete: () => { if (app.selected) { disposeNode(app.selected); select(null); } }, backspace: () => { if (app.selected) { disposeNode(app.selected); select(null); } },
      d: () => app.selected && select(duplicate(app.selected)) };
    if (map[k]) { e.preventDefault(); map[k](); }
  });
}
