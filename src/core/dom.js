// Small DOM helpers + form widgets used by every panel.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'text') n.textContent = v;
    else if (k === 'html') n.innerHTML = v;
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  n.append(...kids.flat().filter(k => k != null && k !== false));
  return n;
}
export function download(blob, name) {
  const u = URL.createObjectURL(blob), a = el('a', { href: u, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000);
}
export const wait = ms => new Promise(r => setTimeout(r, ms));
export const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));

/* ---- form rows ---- */
export function row(label, ...controls) { return el('div', { class: 'f' }, el('span', { text: label }), ...controls); }
export function hint(text) { return el('div', { class: 'hint', text }); }
export function heading(text) { return el('h4', { text }); }
export function button(label, onclick, props = {}) { return el('button', { text: label, onclick, type: 'button', ...props }); }
export function select(options, value, onchange, props = {}) {
  const s = el('select', props);
  options.forEach(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; s.append(new Option(t, v)); });
  if (value != null) s.value = value;
  s.onchange = () => onchange(s.value);
  return s;
}
export function checkbox(value, onchange, props = {}) {
  const c = el('input', { type: 'checkbox', ...props }); c.checked = !!value; c.onchange = () => onchange(c.checked); return c;
}
export function numberInput(value, onchange, { step = 0.1, min, max, cls = '' } = {}) {
  const i = el('input', { type: 'number', step, class: cls });
  if (min != null) i.min = min; if (max != null) i.max = max;
  i.value = round(value);
  i.onchange = () => { const v = parseFloat(i.value); if (Number.isFinite(v)) onchange(v); else { i.value = round(value); } };
  return i;
}
export function rangeInput(value, onchange, { min = 0, max = 1, step = 0.01 } = {}) {
  const i = el('input', { type: 'range', min, max, step }); i.value = value; i.oninput = () => onchange(parseFloat(i.value)); return i;
}
export function colorInput(hex, onchange) {
  const i = el('input', { type: 'color' }); i.value = hex; i.oninput = () => onchange(i.value); return i;
}
export function textInput(value, onchange, props = {}) {
  const i = el('input', { type: 'text', ...props }); i.value = value ?? ''; i.onchange = () => onchange(i.value); i.style.flex = '1'; return i;
}
export const round = (v, d = 4) => (Number.isFinite(+v) ? +(+v).toFixed(d) : 0);
export function typing(e) { return /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable; }
