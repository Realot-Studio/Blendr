// Outliner: hierarchy of editor objects with visibility toggles, drag-and-drop re-parenting and renaming.
import { app, bus, status } from '../core/app.js';
import { $, el } from '../core/dom.js';
import { editorRoots, editorChildren, byId, kindOf, isEditor } from '../scene/registry.js';
import { select } from '../scene/selection.js';
import { reparent, setVisible } from '../scene/objects.js';

const ICON = { mesh: '▣', group: '▤', empty: '✛', light: '☀', camera: '🎥', bone: '🦴', armature: '☠', particles: '✦', title: 'T', face: '☺' };
let dragId = null; const collapsed = new Set();
export const getOutlinerState = () => [...collapsed];
export function restoreOutlinerState(ids) {
  collapsed.clear();
  (ids || []).forEach(id => collapsed.add(id));
  bus.emit('hierarchy');
}

export function initOutliner() {
  const host = $('#outliner');
  const draw = () => {
    host.textContent = '';
    const rec = (n, depth) => {
      const kids = editorChildren(n);
      const row = el('div', { class: 'orow' + (n === app.selected ? ' sel' : '') + (n.metadata.hidden ? ' hid' : ''), style: { paddingLeft: 4 + depth * 12 + 'px' }, draggable: true });
      const arrow = el('i', { text: kids.length ? (collapsed.has(n.metadata.id) ? '▸' : '▾') : '', onclick: e => { e.stopPropagation(); collapsed.has(n.metadata.id) ? collapsed.delete(n.metadata.id) : collapsed.add(n.metadata.id); draw(); } });
      row.append(arrow, el('i', { text: ICON[kindOf(n)] || '•' }), el('span', { text: n.name, style: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' } }),
        el('span', { class: 'eye', text: n.metadata.hidden ? '◌' : '●', title: 'Show / hide', onclick: e => { e.stopPropagation(); setVisible(n, !!n.metadata.hidden); } }));
      row.onclick = () => select(n);
      row.ondblclick = () => { const v = prompt('Rename', n.name); if (v) { n.name = v; if (n.metadata.bone) n.metadata.bone.name = v; draw(); bus.emit('selection', n); } };
      row.ondragstart = e => { dragId = n.metadata.id; e.dataTransfer.effectAllowed = 'move'; };
      row.ondragover = e => { e.preventDefault(); };
      row.ondrop = e => { e.preventDefault(); const d = byId(dragId); if (d && d !== n) { try { reparent(d, n); } catch (er) { status(er.message, true); } } dragId = null; };
      host.append(row);
      if (!collapsed.has(n.metadata.id)) kids.forEach(k => rec(k, depth + 1));
    };
    editorRoots().forEach(n => rec(n, 0));
    host.ondragover = e => e.preventDefault();
    host.ondrop = e => { if (e.target === host && dragId) { const d = byId(dragId); if (d) { try { reparent(d, null); } catch (er) { status(er.message, true); } } dragId = null; } };
  };
  let q = false; const sched = () => { if (q) return; q = true; requestAnimationFrame(() => { q = false; draw(); }); };
  bus.on('hierarchy', sched); bus.on('selection', sched);
  draw();
}
