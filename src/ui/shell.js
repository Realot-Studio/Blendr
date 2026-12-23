// UI shell: menu bar, workspace tabs, collapsible panel registry, status toast.
import { app, bus, status } from '../core/app.js';
import { $, el } from '../core/dom.js';

export const TABS = ['Layout', 'Modeling', 'UV & Texture', 'Animate', 'Rigging', 'Expressions', 'Faces', 'Wardrobe', 'Camera & FX', 'Movie', 'Captions', 'Render', 'Assets', 'Library', 'Scenes', 'Script', 'MCP'];
const panels = []; let current = 'Layout';
export const registerPanel = p => panels.push({ open: true, ...p });
export const currentTab = () => current;
export function getShellState() {
  return {
    tab: current,
    panels: panels.map(p => ({
      id: p.id,
      closed: p.root.classList.contains('closed'),
      scrollTop: p.body.scrollTop,
      controls: [...p.body.querySelectorAll('input,select,textarea')].map(c => ({
        type: c.type,
        value: c.value,
        checked: c.checked,
        selectedIndex: c.selectedIndex,
      })),
    })),
  };
}
export function restoreShellState(state) {
  if (!state) return;
  showTab(state.tab || current);
  for (const saved of state.panels || []) {
    const p = panels.find(x => x.id === saved.id);
    if (!p) continue;
    p.root.classList.toggle('closed', !!saved.closed);
    p.body.scrollTop = saved.scrollTop || 0;
    [...p.body.querySelectorAll('input,select,textarea')].forEach((c, i) => {
      const s = saved.controls?.[i]; if (!s) return;
      c.value = s.value ?? c.value;
      if (typeof s.checked === 'boolean') c.checked = s.checked;
      if (Number.isInteger(s.selectedIndex) && s.selectedIndex >= 0) c.selectedIndex = s.selectedIndex;
    });
  }
}

export function addMenu(label, items) {
  const m = el('div', { class: 'menu' }), body = el('div', { class: 'mi' });
  const btn = el('button', { text: label + ' ▾', onclick: e => { const o = m.classList.contains('open'); closeMenus(); if (!o) m.classList.add('open'); e.stopPropagation(); } });
  items.forEach(it => {
    if (typeof it === 'string') body.append(el('b', { text: it }));
    else { const [t, fn] = it; body.append(el('a', { text: t, onclick: () => { closeMenus(); try { const r = fn(); if (r?.catch) r.catch(e => status(e.message, true)); } catch (e) { status(e.message, true); console.error(e); } } })); }
  });
  m.append(btn, body); $('#menus').append(m);
}
const closeMenus = () => document.querySelectorAll('.menu.open').forEach(x => x.classList.remove('open'));
document.addEventListener('click', closeMenus);

export function buildShell() {
  const tabs = $('#tabs'), host = $('#panels');
  TABS.forEach(t => tabs.append(el('button', { class: 'tab' + (t === current ? ' on' : ''), text: t, onclick: () => showTab(t) })));
  panels.forEach(p => {
    const body = el('div', { class: 'body' });
    const h = el('h3', { onclick: () => { p.root.classList.toggle('closed'); } }, el('span', { text: p.title }));
    p.root = el('div', { class: 'sect' + (p.open ? '' : ' closed'), 'data-tab': p.tab }, h, body);
    p.body = body; host.append(p.root);
    try { p.build?.(body, p); } catch (e) { console.error('panel', p.id, e); body.textContent = 'Panel failed: ' + e.message; }
  });
  showTab(current);
  const refreshAll = () => { panels.forEach(p => { if (p.root.style.display !== 'none') { try { p.refresh?.(p); } catch (e) { console.error('refresh', p.id, e); } } }); };
  let queued = false;
  const queue = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; refreshAll(); }); };
  ['selection', 'transform', 'hierarchy', 'keys', 'world', 'film', 'assets', 'clips', 'ik', 'range', 'material-changed', 'active-camera', 'scenes', 'wardrobe'].forEach(e => bus.on(e, queue));
  bus.on('frame', () => { if (!app.playing) queue(); });
  bus.on('tab', queue);

  let tt = null; const toast = $('#toast');
  bus.on('status', (m, err) => { toast.textContent = m; toast.classList.toggle('err', !!err); toast.style.opacity = 1; clearTimeout(tt); tt = setTimeout(() => (toast.style.opacity = 0), err ? 5000 : 2600); });
}

export function showTab(name) {
  current = name;
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.textContent === name));
  panels.forEach(p => { p.root.style.display = (p.tab === name || (Array.isArray(p.tab) && p.tab.includes(name))) ? '' : 'none'; });
  bus.emit('tab', name);
}
