// Real UV editing: projection creates UV data on the mesh. Seam-aware projections split
// triangle corners so box/sphere/cylinder islands do not fight over shared vertex UVs.
import { VertexBuffer } from 'babylon';
import { bus } from '../core/app.js';

const supported = new Set([VertexBuffer.PositionKind, VertexBuffer.NormalKind, VertexBuffer.UVKind, VertexBuffer.UV2Kind, VertexBuffer.ColorKind, VertexBuffer.TangentKind]);
const clamp01 = v => Math.max(0, Math.min(1, v));

function ensureMesh(mesh) {
  if (!mesh?.getTotalVertices?.()) throw new Error('Select a mesh with geometry first.');
  if (mesh.skeleton || mesh.isVerticesDataPresent(VertexBuffer.MatricesIndicesKind)) throw new Error('UV seam splitting is not enabled on skinned meshes. Unwrap before rigging.');
  if (!mesh.getIndices()?.length) throw new Error('Mesh has no triangle indices.');
}
function boundsOf(pos) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], pos[i + a]); hi[a] = Math.max(hi[a], pos[i + a]); }
  return { lo, hi, size: hi.map((v, i) => Math.max(1e-6, v - lo[i])) };
}
function faceNormal(p0, p1, p2) {
  const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
  const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
}
function planarUV(p, b) {
  const order = [0, 1, 2].sort((a, c) => b.size[c] - b.size[a]);
  const u = (p[order[0]] - b.lo[order[0]]) / b.size[order[0]];
  const v = (p[order[1]] - b.lo[order[1]]) / b.size[order[1]];
  return [u, v];
}
function boxAtlasUV(p, n, b) {
  const abs = n.map(Math.abs), axis = abs.indexOf(Math.max(...abs)), sign = n[axis] >= 0 ? 1 : -1;
  let cx = 1, cy = 1, u = 0, v = 0;
  if (axis === 0) {
    cx = sign > 0 ? 2 : 0; u = (p[2] - b.lo[2]) / b.size[2]; v = (p[1] - b.lo[1]) / b.size[1];
    if (sign < 0) u = 1 - u;
  } else if (axis === 2) {
    cx = sign > 0 ? 1 : 3; u = (p[0] - b.lo[0]) / b.size[0]; v = (p[1] - b.lo[1]) / b.size[1];
    if (sign < 0) u = 1 - u;
  } else {
    cx = 1; cy = sign > 0 ? 0 : 2; u = (p[0] - b.lo[0]) / b.size[0]; v = (p[2] - b.lo[2]) / b.size[2];
    if (sign < 0) u = 1 - u;
  }
  return [(cx + clamp01(u)) / 4, (cy + clamp01(v)) / 3];
}
function sphericalUV(p, b) {
  const x = (p[0] - (b.lo[0] + b.hi[0]) / 2) / (b.size[0] / 2);
  const y = (p[1] - (b.lo[1] + b.hi[1]) / 2) / (b.size[1] / 2);
  const z = (p[2] - (b.lo[2] + b.hi[2]) / 2) / (b.size[2] / 2);
  const u = Math.atan2(z, x) / (Math.PI * 2) + 0.5;
  const v = Math.acos(Math.max(-1, Math.min(1, y / Math.max(1e-6, Math.hypot(x, y, z))))) / Math.PI;
  return [u, v];
}
function cylinderUV(p, b) {
  return [Math.atan2(p[2] - (b.lo[2] + b.hi[2]) / 2, p[0] - (b.lo[0] + b.hi[0]) / 2) / (Math.PI * 2) + 0.5, (p[1] - b.lo[1]) / b.size[1]];
}

export function projectUVs(mesh, mode = 'box') {
  ensureMesh(mesh);
  const positions = Array.from(mesh.getVerticesData(VertexBuffer.PositionKind));
  const bounds = boundsOf(positions), indices = Array.from(mesh.getIndices());
  const split = mode !== 'planar';
  const attrs = {};
  for (const kind of mesh.getVerticesDataKinds()) {
    if (!supported.has(kind)) continue;
    const vb = mesh.getVertexBuffer(kind), values = mesh.getVerticesData(kind);
    if (vb && values) attrs[kind] = { size: vb.getSize(), data: Array.from(values) };
  }
  if (!attrs[VertexBuffer.PositionKind]) throw new Error('Mesh has no position buffer.');
  const uvOut = [];

  if (split) {
    const outAttrs = Object.fromEntries(Object.entries(attrs).map(([k, a]) => [k, { size: a.size, data: [] }]));
    const outIndices = [];
    for (let i = 0; i < indices.length; i += 3) {
      const tri = indices.slice(i, i + 3);
      const ps = tri.map(idx => [positions[idx * 3], positions[idx * 3 + 1], positions[idx * 3 + 2]]);
      const rawN = faceNormal(ps[0], ps[1], ps[2]);
      const norm = Math.hypot(...rawN) || 1; const n = rawN.map(v => v / norm);
      let triangleUV = ps.map(p => mode === 'sphere' ? sphericalUV(p, bounds) : mode === 'cylinder' ? cylinderUV(p, bounds) : boxAtlasUV(p, n, bounds));
      if ((mode === 'sphere' || mode === 'cylinder') && Math.max(...triangleUV.map(v => v[0])) - Math.min(...triangleUV.map(v => v[0])) > 0.5) triangleUV = triangleUV.map(v => [v[0] < 0.5 ? v[0] + 1 : v[0], v[1]]);
      triangleUV.forEach((uv, corner) => {
        const oldIndex = tri[corner], newIndex = outIndices.length;
        for (const [kind, a] of Object.entries(attrs)) {
          const target = outAttrs[kind].data, size = a.size;
          for (let c = 0; c < size; c++) target.push(a.data[oldIndex * size + c]);
        }
        uvOut.push(uv[0], 1 - uv[1]);
        outIndices.push(newIndex);
      });
    }
    for (const [kind, a] of Object.entries(outAttrs)) mesh.setVerticesData(kind, a.data, true, a.size);
    mesh.setIndices(outIndices);
  } else {
    for (let i = 0; i < positions.length; i += 3) {
      const uv = planarUV(positions.slice(i, i + 3), bounds);
      uvOut.push(uv[0], 1 - uv[1]);
    }
  }
  mesh.setVerticesData(VertexBuffer.UVKind, uvOut, true, 2);
  mesh.metadata ||= {}; delete mesh.metadata.prim; mesh.metadata.modifiedGeometry = true;
  mesh.refreshBoundingInfo?.(true); mesh.computeWorldMatrix?.(true);
  bus.emit('uv-changed', mesh); bus.emit('geometry-changed', mesh); bus.emit('hierarchy');
  return getUVInfo(mesh);
}

export function transformUVs(mesh, { scaleU = 1, scaleV = 1, offsetU = 0, offsetV = 0, rotate = 0, flipU = false, flipV = false } = {}) {
  ensureMesh(mesh);
  const uv = mesh.getVerticesData(VertexBuffer.UVKind);
  if (!uv) throw new Error('This mesh has no UV map. Choose a projection first.');
  const a = Math.cos(rotate), b = Math.sin(rotate);
  for (let i = 0; i < uv.length; i += 2) {
    let u = uv[i], v = uv[i + 1];
    if (flipU) u = 1 - u; if (flipV) v = 1 - v;
    const du = u - 0.5, dv = v - 0.5;
    const ru = du * a - dv * b, rv = du * b + dv * a;
    uv[i] = (ru + 0.5) * scaleU + offsetU;
    uv[i + 1] = (rv + 0.5) * scaleV + offsetV;
  }
  mesh.updateVerticesData(VertexBuffer.UVKind, uv, false, false);
  bus.emit('uv-changed', mesh);
  return getUVInfo(mesh);
}

export function getUVInfo(mesh) {
  const uv = mesh?.getVerticesData?.(VertexBuffer.UVKind), idx = mesh?.getIndices?.();
  if (!uv) return { hasUV: false, vertices: mesh?.getTotalVertices?.() || 0, triangles: (idx?.length || 0) / 3 };
  let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
  for (let i = 0; i < uv.length; i += 2) { minU = Math.min(minU, uv[i]); maxU = Math.max(maxU, uv[i]); minV = Math.min(minV, uv[i + 1]); maxV = Math.max(maxV, uv[i + 1]); }
  return { hasUV: true, vertices: mesh.getTotalVertices(), triangles: (idx?.length || 0) / 3, islandsApprox: 'Triangle seams are preserved where projections split vertices.', bounds: { minU, minV, maxU, maxV } };
}
