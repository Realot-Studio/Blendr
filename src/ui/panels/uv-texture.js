// UV & Texture workspace: seam-aware projections, a live UV map preview, and offline PBR maps.
import { app, bus, status } from '../../core/app.js';
import { el, row, hint, button, select, numberInput, colorInput, textInput } from '../../core/dom.js';
import { registerPanel } from '../shell.js';
import { projectUVs, transformUVs, getUVInfo } from '../../scene/uv.js';
import { generateProceduralTexture, proceduralTextureTypes } from '../../scene/procedural-textures.js';
import { VertexBuffer } from 'babylon';

const safe = fn => () => { try { const r = fn(); if (r?.catch) r.catch(e => status(e.message, true)); } catch (e) { status(e.message, true); } };
function drawUV(canvas, mesh) {
  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h); ctx.fillStyle = '#171b22'; ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { ctx.fillStyle = (x + y) % 2 ? '#242a34' : '#1e242d'; ctx.fillRect(x * w / 8, y * h / 8, w / 8, h / 8); }
  ctx.strokeStyle = '#414956'; ctx.lineWidth = 1;
  for (let i = 0; i <= 8; i++) { ctx.beginPath(); ctx.moveTo(i * w / 8, 0); ctx.lineTo(i * w / 8, h); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i * h / 8); ctx.lineTo(w, i * h / 8); ctx.stroke(); }
  const uv = mesh?.getVerticesData?.(VertexBuffer.UVKind), ind = mesh?.getIndices?.();
  if (!uv || !ind) { ctx.fillStyle = '#99a3b3'; ctx.font = '13px sans-serif'; ctx.fillText('No UV map — choose a projection below.', 12, 24); return; }
  ctx.strokeStyle = '#ffb04e'; ctx.lineWidth = 1; ctx.globalAlpha = 0.9;
  for (let i = 0; i < ind.length; i += 3) {
    const pts = [ind[i], ind[i + 1], ind[i + 2]].map(idx => [uv[idx * 2] * w, (1 - uv[idx * 2 + 1]) * h]);
    ctx.beginPath(); ctx.moveTo(...pts[0]); ctx.lineTo(...pts[1]); ctx.lineTo(...pts[2]); ctx.closePath(); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

registerPanel({ id: 'uv-texture', title: 'UV mapping & texture studio', tab: ['UV & Texture'], open: true,
  build(b, p) {
    p.mesh = null;
    b.append(hint('Unwrap before rigging for the cleanest results. Box Atlas creates separate face islands; Sphere and Cylinder projections handle their wrap seams.'));
    p.canvas = el('canvas', { class: 'uv-preview', width: 512, height: 512 }); b.append(p.canvas);
    p.info = el('div', { class: 'hint' }); b.append(p.info);
    const mode = select([['box', 'Box atlas (6 islands)'], ['sphere', 'Sphere / seam-aware'], ['cylinder', 'Cylinder / seam-aware'], ['planar', 'Planar projection']], 'box', v => (p.mode = v)); p.mode = 'box';
    b.append(row('Projection', mode), button('Unwrap selected mesh', safe(() => { const out = projectUVs(app.selected, p.mode); p.info.textContent = `${out.vertices} UV vertices · ${out.triangles} triangles`; drawUV(p.canvas, app.selected); })));
    const st = { su: 1, sv: 1, ou: 0, ov: 0 };
    b.append(el('h4', { text: 'UV transform' }), row('Scale U / V', numberInput(st.su, v => (st.su = v), { step: 0.1 }), numberInput(st.sv, v => (st.sv = v), { step: 0.1 })),
      row('Offset U / V', numberInput(st.ou, v => (st.ou = v), { step: 0.05 }), numberInput(st.ov, v => (st.ov = v), { step: 0.05 })),
      row('', button('Apply transform', safe(() => { transformUVs(app.selected, { scaleU: st.su, scaleV: st.sv, offsetU: st.ou, offsetV: st.ov }); drawUV(p.canvas, app.selected); })), button('Flip U', safe(() => { transformUVs(app.selected, { flipU: true }); drawUV(p.canvas, app.selected); })), button('Flip V', safe(() => { transformUVs(app.selected, { flipV: true }); drawUV(p.canvas, app.selected); }))),
      button('Rotate UVs 90°', safe(() => { transformUVs(app.selected, { rotate: Math.PI / 2 }); drawUV(p.canvas, app.selected); })));
    b.append(el('h4', { text: 'Procedural texture generator' }), hint('Generate reusable seamless-style maps locally. Each PNG is stored in the project Assets and can be assigned to any PBR slot.'));
    const gen = { type: 'checker', name: '', a: '#c7c7c7', z: '#353b49', size: 1024, scale: 8, slot: 'albedo' };
    b.append(row('Pattern', select(proceduralTextureTypes().map(v => [v, v[0].toUpperCase() + v.slice(1)]), gen.type, v => (gen.type = v))),
      row('Colors', colorInput(gen.a, v => (gen.a = v)), colorInput(gen.z, v => (gen.z = v))),
      row('Resolution / scale', select([[256, '256'], [512, '512'], [1024, '1024'], [2048, '2048']], '1024', v => (gen.size = +v)), numberInput(gen.scale, v => (gen.scale = v), { step: 1, min: 1, max: 64 })),
      row('PBR slot', select([['albedo', 'Albedo / color'], ['normal', 'Normal'], ['metalRough', 'Metal / roughness'], ['emissive', 'Emission'], ['ao', 'Ambient occlusion'], ['opacity', 'Opacity']], 'albedo', v => (gen.slot = v))),
      row('Asset name', textInput('', v => (gen.name = v))),
      row('', button('Generate PNG asset', safe(async () => { const a = await generateProceduralTexture({ type: gen.type, name: gen.name || undefined, colorA: gen.a, colorB: gen.z, size: gen.size, scale: gen.scale }); status(`Texture ready in Assets: ${a.name}`); })),
        button('Generate + apply to selected', safe(async () => { if (!app.selected?.getTotalVertices) throw new Error('Select a mesh first'); const a = await generateProceduralTexture({ type: gen.type, name: gen.name || undefined, colorA: gen.a, colorB: gen.z, size: gen.size, scale: gen.scale, slot: gen.slot, mesh: app.selected }); p.mesh = app.selected; drawUV(p.canvas, p.mesh); status(`Generated and applied ${a.name}`); }))));
    p.update = () => {
      const n = app.selected?.getTotalVertices ? app.selected : null;
      if (p.mesh !== n) p.mesh = n;
      drawUV(p.canvas, n);
      const info = n ? getUVInfo(n) : null;
      p.info.textContent = n ? (info.hasUV ? `${info.vertices} vertices · ${info.triangles} triangles · UV bounds ${info.bounds.minU.toFixed(2)}, ${info.bounds.minV.toFixed(2)} → ${info.bounds.maxU.toFixed(2)}, ${info.bounds.maxV.toFixed(2)}` : 'No UV data on this mesh yet.') : 'Select a mesh to preview its UV layout.';
    };
    p.update();
    bus.on('selection', () => p.update()); bus.on('uv-changed', () => p.update()); bus.on('geometry-changed', () => p.update());
  },
  refresh(p) { p.update?.(); }
});
