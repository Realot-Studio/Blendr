// Modeling workspace: native primitive creation plus real, destructive mesh operations.
import { app, bus, status } from '../../core/app.js';
import { el, row, hint, button, select, numberInput } from '../../core/dom.js';
import { registerPanel } from '../shell.js';
import { PRIMITIVES, addPrimitive } from '../../scene/objects.js';
import { subdivideMesh, recalculateNormals, setShading, mirrorMesh, applyMeshTransforms, meshSummary } from '../../scene/modeling.js';
import { select as selectNode } from '../../scene/selection.js';

const safely = fn => () => { try { const result = fn(); if (result?.catch) result.catch(e => status(e.message, true)); } catch (e) { status(e.message, true); } };
registerPanel({ id: 'modeling-tools', title: 'Modeling toolbox', tab: ['Modeling', 'Layout'], open: true,
  build(b, p) {
    const types = Object.entries(PRIMITIVES);
    b.append(hint('Create a base mesh, then refine its geometry. Subdivision and UV projection edit actual vertex buffers and are saved in your project.'));
    b.append(el('div', { class: 'grid2 modeling-grid' }, ...types.map(([id, item]) => button(`＋ ${item.label}`, safely(() => addPrimitive(id))))));
    b.append(el('h4', { text: 'Edit selected mesh' }));
    const st = { levels: 1, axis: 'x', offset: 1.5 };
    b.append(row('Subdivision levels', numberInput(st.levels, v => (st.levels = v), { step: 1, min: 1, max: 3 })),
      row('', button('Subdivide', safely(() => { const r = subdivideMesh(app.selected, st.levels); p.summary.textContent = `${r.vertices} vertices · ${r.triangles} triangles`; })), button('Recalculate normals', safely(() => recalculateNormals(app.selected)))));
    b.append(row('', button('Smooth shading', safely(() => setShading(app.selected, 'smooth'))), button('Flat shading', safely(() => setShading(app.selected, 'flat')))));
    b.append(row('Mirror axis / offset', select([['x', 'X'], ['y', 'Y'], ['z', 'Z']], st.axis, v => (st.axis = v)), numberInput(st.offset, v => (st.offset = v), { step: 0.25 })),
      button('Duplicate mirrored', safely(() => { const m = mirrorMesh(app.selected, st.axis, st.offset); selectNode(m); })));
    b.append(button('Apply mesh transforms', safely(() => { applyMeshTransforms(app.selected); status('Transforms baked into mesh vertices'); })));
    p.summary = el('div', { class: 'hint' }); b.append(p.summary);
    const update = () => { try { const n = app.selected; p.summary.textContent = n?.getTotalVertices ? `${meshSummary(n).vertices} vertices · ${meshSummary(n).triangles} triangles` : 'Select a mesh to see topology.'; } catch { p.summary.textContent = 'Select a mesh to see topology.'; } };
    p.update = update; update();
  },
  refresh(p) { p.update?.(); }
});
