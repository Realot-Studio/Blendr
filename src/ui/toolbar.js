// Top toolbar: gizmo tools, space/snap/autokey toggles, bone quick-pick, camera view and play.
import { app, bus, status } from '../core/app.js';
import { $, el } from '../core/dom.js';
import { setTool, setSpace, setSnap } from '../engine/gizmos.js';
import { setCameraView } from '../engine/camview.js';
import { togglePlay } from '../anim/tracks.js';
import { allBones } from '../rig/rig.js';
import { select } from '../scene/selection.js';
import { setPivotMode, beginPivotPick, beginCursorPick, cursorToSelection } from '../core/pivots.js';
import { undo, redo, canUndo, canRedo } from '../core/history.js';

const TOOLS = [['select', '⬚', 'Select (Q)'], ['translate', '✥', 'Move (W)'], ['rotate', '⟳', 'Rotate (E)'], ['scale', '⤢', 'Scale (R)'], ['pan', '✋', 'Pan view (H)']];

export function initToolbar() {
  const host = $('#tools');
  const toolBtns = TOOLS.map(([id, ic, tip]) => el('button', { class: 'tool', text: ic, title: tip, onclick: () => setTool(id) }));
  host.append(...toolBtns);
  const space = el('button', { text: 'Local', title: 'Gizmo space (X)', onclick: () => setSpace(app.space === 'local' ? 'global' : 'local') });
  const snap = el('button', { text: 'Snap', title: 'Snap (G)', onclick: () => setSnap(!app.snap) });
  const auto = el('button', { text: '● Auto-key', title: 'Auto-key (K toggles)', onclick: () => { app.autoKey = !app.autoKey; sync(); } });
  host.append(space, snap, auto);
  const pivot = el('select', { title: 'Rotation pivot mode' });
  [['origin','Object Origin'],['custom','Custom Pivot'],['cursor','3D Cursor']].forEach(([v,t]) => pivot.append(new Option(t,v)));
  pivot.value = app.pivotMode;
  pivot.onchange = () => setPivotMode(pivot.value);
  const placePivot = el('button', { text: 'Set Pivot', title: 'Click a surface in the viewport to place the selected object pivot', onclick: beginPivotPick });
  const placeCursor = el('button', { text: 'Set Cursor', title: 'Click a surface in the viewport to place the 3D Cursor', onclick: beginCursorPick });
  const cursorSel = el('button', { text: 'Cursor ← Selection', title: 'Move the 3D Cursor to the selected object origin', onclick: cursorToSelection });
  host.append(pivot, placePivot, placeCursor, cursorSel);
  const undoBtn = el('button', { text: '↶', title: 'Undo (Ctrl/Cmd+Z)', onclick: undo });
  const redoBtn = el('button', { text: '↷', title: 'Redo (Ctrl/Cmd+Shift+Z)', onclick: redo });
  host.append(undoBtn, redoBtn);
  const syncHistory = () => { undoBtn.disabled = !canUndo(); redoBtn.disabled = !canRedo(); };
  bus.on('history', syncHistory); syncHistory();
  bus.on('pivot-mode', mode => { pivot.value = mode; });
  const sync = () => {
    toolBtns.forEach((b, i) => b.classList.toggle('on', TOOLS[i][0] === app.tool));
    space.textContent = app.space === 'local' ? 'Local' : 'Global';
    snap.classList.toggle('on', app.snap); auto.classList.toggle('on', app.autoKey);
  };
  ['tool', 'space', 'snap-changed'].forEach(e => bus.on(e, sync)); sync();
  host.sync = sync;

  const bq = $('#boneQuick');
  const fill = () => { const cur = bq.value; bq.textContent = ''; bq.append(new Option('Bones…', '')); allBones().forEach(b => bq.append(new Option(b.name, b.metadata.id))); bq.value = cur; };
  bq.onchange = () => { const b = allBones().find(x => x.metadata.id === bq.value); if (b) select(b); bq.value = ''; };
  bus.on('hierarchy', fill); fill();

  const cv = $('#btnCamView'); cv.onclick = () => setCameraView(!app.camView);
  bus.on('camera-view', on => cv.classList.toggle('on', on));
  const pl = $('#btnPlay'); pl.onclick = togglePlay;
  bus.on('transport', () => (pl.textContent = app.playing ? '⏸' : '▶'));
}
