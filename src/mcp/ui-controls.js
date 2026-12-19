// MCP-facing UI introspection. Every mounted interactive editor control receives a
// stable per-session ID and can be inspected/operated without duplicating its logic.
import { $ } from '../core/dom.js';

let serial = 0;
const SELECTOR = 'button,input,select,textarea,[role="button"],.mi a';
const controlId = el => {
  if (!el.dataset.mcpControlId) el.dataset.mcpControlId = `ui-${++serial}`;
  return el.dataset.mcpControlId;
};
const clean = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 240);
function tabOf(el) {
  const section = el.closest('.sect');
  return section?.dataset?.tab || null;
}
function groupOf(el) {
  const section = el.closest('.sect');
  const title = section?.querySelector(':scope > h3 span')?.textContent;
  if (title) return clean(title);
  const menu = el.closest('.menu')?.querySelector(':scope > button')?.textContent;
  if (menu) return clean(menu);
  if (el.closest('#transport')) return 'Timeline / Transport';
  if (el.closest('#tools')) return 'Toolbar';
  if (el.closest('#tabs')) return 'Workspace tabs';
  return 'Workspace / Global controls';
}
function labelOf(el) {
  const explicit = el.getAttribute('aria-label') || el.getAttribute('data-label');
  if (explicit) return clean(explicit);
  const row = el.closest('.f');
  const rowLabel = row?.querySelector(':scope > span')?.textContent;
  if (rowLabel) {
    if (el.classList.contains('keybtn')) return `${clean(rowLabel)} · Keyframe`;
    return clean(rowLabel);
  }
  const title = el.getAttribute('title');
  if (title) return clean(title);
  return clean(el.innerText || el.textContent || el.name || el.id || el.type || el.tagName.toLowerCase());
}
function valueOf(el) {
  if (el.type === 'checkbox' || el.type === 'radio') return { checked: !!el.checked, value: el.value };
  if (el.tagName === 'SELECT' && el.multiple) return [...el.selectedOptions].map(o => o.value);
  if ('value' in el && !['file', 'password'].includes(el.type)) return el.value;
  return undefined;
}
function visibleOf(el) {
  if (el.hidden) return false;
  const style = globalThis.getComputedStyle?.(el);
  if (style?.display === 'none' || style?.visibility === 'hidden') return false;
  return !!el.getClientRects().length;
}
function describe(el) {
  const options = el.tagName === 'SELECT' ? [...el.options].map(o => ({ value: o.value, label: clean(o.label || o.textContent), disabled: o.disabled })) : undefined;
  const type = el.tagName === 'INPUT' ? (el.type || 'text') : el.tagName.toLowerCase();
  return {
    id: controlId(el), tag: el.tagName.toLowerCase(), type, role: el.getAttribute('role') || null,
    label: labelOf(el), title: clean(el.getAttribute('title')) || null,
    group: groupOf(el), tab: tabOf(el), disabled: !!el.disabled,
    visible: visibleOf(el), value: valueOf(el), min: el.min || null, max: el.max || null,
    step: el.step || null, options, action: ['BUTTON', 'A'].includes(el.tagName) || el.getAttribute('role') === 'button'
  };
}
function allControls() {
  return [...document.querySelectorAll(SELECTOR)].filter(el => !el.closest('[data-mcp-ignore="true"]'));
}
export function listUIControls({ query = '', group = '', tab = '', type = '', includeHidden = true, limit = 500 } = {}) {
  const q = clean(query).toLowerCase(), g = clean(group).toLowerCase(), t = clean(tab).toLowerCase(), ty = clean(type).toLowerCase();
  return allControls().map(describe).filter(c => (includeHidden || c.visible)
    && (!q || `${c.id} ${c.label} ${c.title || ''} ${c.group} ${c.tab || ''}`.toLowerCase().includes(q))
    && (!g || c.group.toLowerCase().includes(g)) && (!t || String(c.tab || '').toLowerCase().includes(t))
    && (!ty || c.type.toLowerCase() === ty || c.tag.toLowerCase() === ty)).slice(0, Math.max(1, Math.min(2000, Number(limit) || 500)));
}
export function getUIControl(id) {
  const el = allControls().find(n => controlId(n) === String(id));
  if (!el) throw new Error(`UI control ${id} was not found. Run ui.list_controls again; controls may be rebuilt when the selection or workspace changes.`);
  return { element: el, info: describe(el) };
}
export function setUIControl(id, value) {
  const { element: el, info } = getUIControl(id);
  if (el.disabled) throw new Error(`UI control ${id} (${info.label}) is disabled.`);
  if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) throw new Error(`UI control ${id} is an action, not an editable field. Use ui.click_control.`);
  if (el.type === 'file' || el.type === 'password') throw new Error(`For safety, MCP cannot set file or password input ${id}; use the dedicated import/authentication tool.`);
  if (el.type === 'checkbox' || el.type === 'radio') {
    const checked = typeof value === 'object' && value !== null && 'checked' in value ? !!value.checked : !!value;
    if (el.type === 'radio' && !checked) return describe(el);
    el.checked = checked;
  } else {
    const v = String(value ?? '');
    if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === v)) throw new Error(`Value ${v} is not an available option for ${info.label}.`);
    if (el.type === 'number' || el.type === 'range') {
      const num = Number(value);
      if (!Number.isFinite(num)) throw new Error(`${info.label} requires a finite number.`);
      if (el.min !== '' && num < Number(el.min)) throw new Error(`${info.label} must be at least ${el.min}.`);
      if (el.max !== '' && num > Number(el.max)) throw new Error(`${info.label} must be no more than ${el.max}.`);
      el.value = String(num);
    } else el.value = v;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return describe(el);
}
export function clickUIControl(id) {
  const { element: el, info } = getUIControl(id);
  if (!info.action) throw new Error(`UI control ${id} is not a clickable action. Use ui.set_control for fields.`);
  if (el.disabled) throw new Error(`UI action ${id} (${info.label}) is disabled.`);
  el.click();
  return { clicked: id, label: info.label, group: info.group, tab: info.tab };
}
export function uiInventory() {
  const controls = listUIControls({ includeHidden: true, limit: 2000 });
  const tabs = [...document.querySelectorAll('#tabs .tab')].map(x => clean(x.textContent));
  const panels = [...document.querySelectorAll('.sect')].map(x => ({ title: clean(x.querySelector(':scope > h3 span')?.textContent), tab: x.dataset.tab || null, mountedControls: x.querySelectorAll(SELECTOR).length }));
  const menus = [...document.querySelectorAll('#menus .menu')].map(x => ({ name: clean(x.querySelector(':scope > button')?.textContent), actions: [...x.querySelectorAll('.mi a')].map(a => clean(a.textContent)) }));
  const counts = controls.reduce((o, c) => { o[c.type] = (o[c.type] || 0) + 1; return o; }, {});
  return { tabs, panels, menus, controls: { total: controls.length, byType: counts, buttons: controls.filter(c => c.action).length, fields: controls.filter(c => !c.action).length, visible: controls.filter(c => c.visible).length }, note: 'This inventory covers all controls currently mounted in the editor DOM, including hidden workspace tabs. Inspector fields are selection- and object-type-dependent; select each object type and call ui.list_controls again to inspect its full inspector. Engine operations not represented by a mounted widget remain available through their domain MCP tools.' };
}
