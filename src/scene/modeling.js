// Destructive mesh-editing operations. These work directly on Babylon vertex buffers,
// so saved projects contain the edited geometry rather than a temporary preview.
import { VertexBuffer, VertexData } from 'babylon';
import { bus, status } from '../core/app.js';
import { isEditor, kindOf } from './registry.js';
import { duplicate } from './objects.js';

const ATTRS_TO_INTERPOLATE = new Set([
  VertexBuffer.PositionKind, VertexBuffer.NormalKind, VertexBuffer.UVKind,
  VertexBuffer.UV2Kind, VertexBuffer.ColorKind, VertexBuffer.TangentKind,
]);

function assertEditable(mesh) {
  if (!mesh?.getTotalVertices || !mesh.getTotalVertices()) throw new Error('Select a mesh with editable geometry first.');
  if (mesh.skeleton || mesh.isVerticesDataPresent(VertexBuffer.MatricesIndicesKind)) {
    throw new Error('This mesh is skinned. Duplicate it before destructive topology editing, or edit its source mesh before rigging.');
  }
  if (!mesh.getIndices()?.length) throw new Error('This mesh has no triangle index buffer.');
}
function markModified(mesh) {
  mesh.metadata ||= {};
  delete mesh.metadata.prim;
  mesh.metadata.modifiedGeometry = true;
  mesh.refreshBoundingInfo?.(true);
  mesh.computeWorldMatrix?.(true);
  bus.emit('geometry-changed', mesh);
  bus.emit('hierarchy');
  bus.emit('selection', mesh);
}

/** Linear triangle subdivision. Each original edge gets exactly one midpoint per level. */
export function subdivideMesh(mesh, levels = 1) {
  assertEditable(mesh);
  levels = Math.max(1, Math.min(3, Math.round(Number(levels) || 1)));
  let indices = Array.from(mesh.getIndices());
  let buffers = {};
  for (const kind of mesh.getVerticesDataKinds()) {
    if (!ATTRS_TO_INTERPOLATE.has(kind)) continue;
    const vb = mesh.getVertexBuffer(kind), data = mesh.getVerticesData(kind);
    if (vb && data) buffers[kind] = { size: vb.getSize(), data: Array.from(data) };
  }
  if (!buffers[VertexBuffer.PositionKind]) throw new Error('The mesh has no position buffer.');

  for (let level = 0; level < levels; level++) {
    const old = buffers, vertexCount = old[VertexBuffer.PositionKind].data.length / old[VertexBuffer.PositionKind].size;
    const edgeMid = new Map(), next = {};
    for (const [kind, item] of Object.entries(old)) next[kind] = { size: item.size, data: item.data.slice() };
    const midpoint = (a, b) => {
      const lo = Math.min(a, b), hi = Math.max(a, b), key = `${lo}:${hi}`;
      if (edgeMid.has(key)) return edgeMid.get(key);
      const idx = next[VertexBuffer.PositionKind].data.length / next[VertexBuffer.PositionKind].size;
      for (const [kind, item] of Object.entries(old)) {
        const target = next[kind].data, size = item.size, src = item.data;
        for (let k = 0; k < size; k++) target.push((src[a * size + k] + src[b * size + k]) * 0.5);
      }
      edgeMid.set(key, idx); return idx;
    };
    const out = [];
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      if (a >= vertexCount || b >= vertexCount || c >= vertexCount) continue;
      const ab = midpoint(a, b), bc = midpoint(b, c), ca = midpoint(c, a);
      out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }
    buffers = next; indices = out;
  }
  for (const [kind, item] of Object.entries(buffers)) mesh.setVerticesData(kind, item.data, true, item.size);
  mesh.setIndices(indices);
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind), norm = [];
  VertexData.ComputeNormals(pos, indices, norm);
  mesh.setVerticesData(VertexBuffer.NormalKind, norm, true, 3);
  markModified(mesh);
  status(`Subdivided ${mesh.name} · ${levels} level${levels > 1 ? 's' : ''}`);
  return { vertices: mesh.getTotalVertices(), triangles: indices.length / 3 };
}

export function recalculateNormals(mesh) {
  assertEditable(mesh);
  const normals = [];
  VertexData.ComputeNormals(mesh.getVerticesData(VertexBuffer.PositionKind), mesh.getIndices(), normals);
  mesh.setVerticesData(VertexBuffer.NormalKind, normals, true, 3);
  markModified(mesh);
  return { vertices: mesh.getTotalVertices(), normals: normals.length / 3 };
}

export function setShading(mesh, mode = 'smooth') {
  assertEditable(mesh);
  if (mode === 'flat') mesh.convertToFlatShadedMesh();
  else if (mode === 'smooth') recalculateNormals(mesh);
  else throw new Error('Shading mode must be "flat" or "smooth".');
  markModified(mesh);
  return { mode, vertices: mesh.getTotalVertices() };
}

export function mirrorMesh(mesh, axis = 'x', offset = 0) {
  assertEditable(mesh);
  const ax = String(axis).toLowerCase();
  if (!['x', 'y', 'z'].includes(ax)) throw new Error('Mirror axis must be x, y or z.');
  // Use the editor's duplication path so the reflected copy receives a fresh stable id,
  // is registered in the outliner, participates in saves, and casts/receives shadows.
  const copy = duplicate(mesh, { offset: [0, 0, 0], quiet: true });
  if (!copy) throw new Error('Could not create a registered editor duplicate.');
  copy.name = `${mesh.name} · mirrored`;
  copy.position[ax] += Number(offset) || 0;
  copy.scaling[ax] *= -1;
  copy.metadata.modifiedGeometry = true;
  copy.metadata.prim = undefined;
  // Reverse local triangle winding so the reflected side keeps outward-facing normals.
  copy.flipFaces?.(true);
  bus.emit('hierarchy');
  return copy;
}

export function applyMeshTransforms(mesh) {
  assertEditable(mesh);
  if (mesh.parent && isEditor(mesh.parent)) throw new Error('Apply transforms on a mesh root, or unparent it first to avoid baking the parent transform.');
  mesh.bakeCurrentTransformIntoVertices();
  markModified(mesh);
  return { position: [mesh.position.x, mesh.position.y, mesh.position.z], rotation: [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z], scale: [mesh.scaling.x, mesh.scaling.y, mesh.scaling.z] };
}

export function meshSummary(mesh) {
  if (!mesh?.getTotalVertices) throw new Error('Object is not a mesh.');
  return { id: mesh.metadata?.id, name: mesh.name, kind: kindOf(mesh), vertices: mesh.getTotalVertices(), triangles: (mesh.getIndices()?.length || 0) / 3, materials: mesh.material?.name || null, skinned: !!mesh.skeleton };
}
