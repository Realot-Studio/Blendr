// Editor-object registry. Every user-visible object is a Babylon TransformNode/Mesh whose `metadata` carries
// {ed:true, id, kind}. Lights, cameras, particle systems and bones are driven through a TransformNode "proxy" so
// Babylon's own gizmos, parenting and animation work on them unchanged.
import { Quaternion, Vector3, Matrix } from 'babylon';
import { app, bus, uid, R2D } from '../core/app.js';

const byIdMap = new Map();

export const isEditor = n => !!n?.metadata?.ed;
export const kindOf = n => n?.metadata?.kind;
export const byId = id => byIdMap.get(id) || null;
export const allEditorNodes = () => [...byIdMap.values()].filter(n => !n.isDisposed());

export function tag(node, kind, extra = {}) {
  const id = extra.id || node.metadata?.id || uid(); node.metadata = { ...(node.metadata || {}), ...extra, ed: true, kind, id };
  byIdMap.set(node.metadata.id, node);
  node.onDisposeObservable.add(() => { if (byIdMap.get(node.metadata?.id) === node) byIdMap.delete(node.metadata.id); });
  return node;
}
export function untag(node) { if (node?.metadata?.id) byIdMap.delete(node.metadata.id); }
export function clearRegistry() { byIdMap.clear(); }

export function uniqueName(base) {
  const names = new Set(allEditorNodes().map(n => n.name));
  if (!names.has(base)) return base;
  let i = 1; while (names.has(`${base}.${i}`)) i++;
  return `${base}.${i}`;
}
// Hinge wrappers and UI helpers are intentionally not editor objects. Treat them as
// transparent when walking the hierarchy so a hinged bone remains under its real parent.
export function editorChildren(node) {
  const out = [];
  const visit = parent => parent.getChildren().forEach(child => {
    if (isEditor(child)) out.push(child);
    else if (!child.metadata?.ui) visit(child);
  });
  visit(node);
  return out;
}
export function editorParent(node) {
  for (let p = node?.parent; p; p = p.parent) if (isEditor(p)) return p;
  return null;
}
export const editorRoots = () => allEditorNodes().filter(n => !editorParent(n)).sort((a, b) => (a.metadata.order ?? 0) - (b.metadata.order ?? 0));

export function walk(node, fn, depth = 0) { fn(node, depth); editorChildren(node).forEach(c => walk(c, fn, depth + 1)); }
export function descendants(node, includeSelf = true) { const out = []; walk(node, n => { if (includeSelf || n !== node) out.push(n); }); return out; }
export function meshesOf(node) { const out = []; walk(node, n => { if (n.getTotalVertices) out.push(n); }); return out; }

export function ownerOf(obj) {
  // climb from any picked Babylon node to the nearest editor object
  let n = obj; while (n && !isEditor(n)) n = n.parent; return n;
}

/* ---- rotation helpers: the editor animates Euler angles, so never leave a quaternion on a node ---- */
export function eulerize(node) {
  if (node.rotationQuaternion) { node.rotation.copyFrom(node.rotationQuaternion.toEulerAngles()); node.rotationQuaternion = null; }
}
export function eulerizeTree(root) { [root, ...root.getDescendants(false)].forEach(n => { if (n.rotation) eulerize(n); }); }
export const eulerOf = n => (n.rotationQuaternion ? n.rotationQuaternion.toEulerAngles() : n.rotation);

/* ---- world-space helpers ---- */
export const worldPos = n => { n.computeWorldMatrix(true); return n.getAbsolutePosition().clone(); };
export function setParentKeepWorld(node, parent) {
  node.computeWorldMatrix(true); parent?.computeWorldMatrix(true);
  const world = node.getWorldMatrix().clone();
  node.parent = parent || null;
  const local = parent ? world.multiply(parent.getWorldMatrix().clone().invert()) : world;
  const s = new Vector3(), q = new Quaternion(), p = new Vector3();
  local.decompose(s, q, p);
  node.position.copyFrom(p); node.scaling.copyFrom(s);
  if (node.rotation) { node.rotation.copyFrom(q.toEulerAngles()); }
}
export function wouldCycle(node, parent) { for (let p = parent; p; p = p.parent) if (p === node) return true; return false; }

/** Compute Euler rotation so that the node's local forward (-Z, camera convention) looks at `target` (world). */
export function aim(node, target) {
  node.computeWorldMatrix(true);
  const from = node.getAbsolutePosition();
  const dir = target.subtract(from); if (dir.lengthSquared() < 1e-10) return;
  dir.normalize();
  // camera-style basis: forward = -Z in node space (RH). Build world rotation, then remove parent rotation.
  const z = dir.scale(-1);
  let x = Vector3.Cross(Vector3.Up(), z); if (x.lengthSquared() < 1e-8) x = new Vector3(1, 0, 0); x.normalize();
  const y = Vector3.Cross(z, x);
  const m = Matrix.FromValues(x.x, x.y, x.z, 0, y.x, y.y, y.z, 0, z.x, z.y, z.z, 0, 0, 0, 0, 1);
  let q = Quaternion.FromRotationMatrix(m);
  if (node.parent) {
    const pw = node.parent.getWorldMatrix().clone(); const pq = new Quaternion(); pw.decompose(undefined, pq, undefined);
    q = pq.invert().multiply(q);
  }
  node.rotationQuaternion = null;
  node.rotation.copyFrom(q.toEulerAngles());
}

export function nodeDeg(n) { const e = eulerOf(n); return [e.x * R2D, e.y * R2D, e.z * R2D]; }
export function emitHierarchy() { bus.emit('hierarchy'); }

/** Give an editor node a specific id (used by project load so tracks / cuts / IK keep pointing at it). */
export function retag(node, id) { if (!id || node.metadata.id === id) return node; byIdMap.delete(node.metadata.id); node.metadata.id = id; byIdMap.set(id, node); return node; }

/** Hooks run after duplicate(): fn(Map<sourceNode, cloneNode>). Lets add-ons (faces) clone their attachments. */
export const duplicateHooks = [];
