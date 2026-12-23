// Project save/load (.blendr): plain JSON + embedded assets. Scene graph is serialized generically from editor nodes.
import { Mesh, VertexData, TransformNode, Vector3, VertexBuffer, Color3 } from 'babylon';
import JSZip from 'jszip';
import { app, bus, status, DEFAULT_FILM } from '../core/app.js';
import { download } from '../core/dom.js';
import { allEditorNodes, byId, clearRegistry, tag, retag, kindOf, isEditor, uniqueName, editorRoots, editorParent, walk } from '../scene/registry.js';
import { buildPrimitiveMesh, addEmpty, addGroup, disposeNode } from '../scene/objects.js';
import { makeMaterial, isPBR, assignImage } from '../scene/materials.js';
import { assets, clearAssets, addAsset } from '../scene/assets.js';
import { createLight } from '../scene/lights.js';
import { createCamera } from '../scene/cameras.js';
import { createFx } from '../scene/particles.js';
import { rebuildCardFromData } from '../scene/titles.js';
import { createArmature, addBone, rigs, clearRigs } from '../rig/rig.js';
import { registerMeshForShadows } from '../engine/shadows.js';
import { select } from '../scene/selection.js';
import { serializeTracks, restoreTracks, clearTracks, rebuildAfterSceneChange, go } from '../anim/tracks.js';
import { serializeCuts, restoreCuts, setActiveCamera, cuts, looks } from '../anim/cuts.js';
import { serializeWorld, restoreWorld, applyWorld } from '../engine/environment.js';
import { applyFilm, setSSAO } from '../engine/film.js';
import { applyPerformanceSettings } from '../engine/performance.js';
import { captureTextureAssets } from '../scene/materials.js';

export const FORMAT = 'BLENDR_BABYLON_PROJECT';
const parts = new Map(); // extension name -> {save():data, load(data), reset()}
export const registerProjectPart = (name, p) => parts.set(name, p);
export const hooks = { defaultScene: null };

const f3 = v => [v.x, v.y, v.z];
const META = ['rig', 'ikTarget', 'parts', 'isDefaultCharacter', 'part', 'imported', 'credit', 'rigId', 'lightType', 'prim', 'rest', 'hinge', 'customPivotWorld', 'visualLengthWorld', 'noShadow', 'hidden', 'fx', 'opt', 'title', 'order'];
const pickMeta = m => { const o = {}; META.forEach(k => { if (m[k] !== undefined && typeof m[k] !== 'function') o[k] = JSON.parse(JSON.stringify(m[k])); }); return o; };
const arr = a => (a ? Array.from(a) : null);

function ser(n) {
  const d = { id: n.metadata.id, kind: kindOf(n), name: n.name, parent: editorParent(n)?.metadata?.id || null, meta: pickMeta(n.metadata),
    pos: f3(n.position), rot: f3(n.rotationQuaternion ? n.rotationQuaternion.toEulerAngles() : n.rotation), scl: f3(n.scaling), vis: n.isEnabled(false) };
  const k = d.kind;
  if (k === 'mesh' || k === 'title') {
    if (n.visibility !== 1) d.visibility = n.visibility;
    d.receive = n.receiveShadows;
    if (k === 'mesh' && n.getTotalVertices()) {
      if (!n.metadata.prim) {
        d.geo = { p: arr(n.getVerticesData(VertexBuffer.PositionKind)), n: arr(n.getVerticesData(VertexBuffer.NormalKind)), uv: arr(n.getVerticesData(VertexBuffer.UVKind)), i: arr(n.getIndices()),
          mi: arr(n.getVerticesData(VertexBuffer.MatricesIndicesKind)), mw: arr(n.getVerticesData(VertexBuffer.MatricesWeightsKind)) };
      }
      if (n.skeleton) d.skin = { rig: n.skeleton.id, inf: n.numBoneInfluences };
      const m = n.material; if (m && isPBR(m)) d.mat = { c: m.albedoColor.toHexString(), r: m.roughness, m: m.metallic, e: m.emissiveColor.toHexString(), ei: m.emissiveIntensity, a: m.alpha, env: m.environmentIntensity, bf: m.backFaceCulling,
        cc: m.clearCoat.isEnabled ? m.clearCoat.intensity : 0, sh: m.sheen.isEnabled ? m.sheen.intensity : 0, ior: m.indexOfRefraction, slots: m.metadata?.slots || {}, tile: m.metadata?.tile || null };
    }
  } else if (k === 'light') { const l = n.metadata.light; d.light = { c: l.diffuse.toHexString(), i: l.intensity, range: l.range, angle: l.angle, exp: l.exponent, sh: !!l.getShadowGenerator?.() }; }
  else if (k === 'camera') d.cam = { fov: n.metadata.camera.fov, near: n.metadata.camera.minZ, far: n.metadata.camera.maxZ };
  else if (k === 'armature') d.rig = { name: n.name, skid: n.skeleton?.id };
  return d;
}

export function serializeProject() {
  const nodes = []; editorRoots().forEach(r => walk(r, n => { if (!n.metadata.pickHandle && !n.metadata.persistent && n.metadata.kind && n.metadata.kind !== 'face') nodes.push(ser(n)); }));
  const ext = {}; parts.forEach((p, k) => { try { ext[k] = p.save(); } catch (e) { console.warn('save part', k, e); } });
  return { format: FORMAT, version: 1, name: app.projectName, fps: app.fps, start: app.start, end: app.end, res: app.res, quality: app.quality, counter: app.counter, fx: { ...app.fx }, film: { ...app.film }, performance: { ...app.performance },
    world: serializeWorld(), nodes, tracks: serializeTracks(), cuts: serializeCuts(), ext, groundId: app.groundId };
}

export async function exportProjectBlob() {
  await captureTextureAssets();
  const data = serializeProject(), zip = new JSZip();
  zip.file('project.json', JSON.stringify(data));
  const index = [];
  for (const a of assets.values()) { zip.file(`assets/${a.id}`, a.blob); index.push({ id: a.id, name: a.name, type: a.type, mime: a.mime }); }
  zip.file('assets.json', JSON.stringify(index));
  return await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
export async function saveProject() {
  download(await exportProjectBlob(), `${app.projectName}.blendr`);
  status('Project saved');
}

export function clearScene({ keepAssets = false } = {}) {
  app.playing = false; select(null);
  editorRoots().filter(r => !r.metadata.persistent).forEach(r => { try { disposeNode(r); } catch (e) { console.warn(e); } });
  clearRigs(); clearTracks(); cuts.length = 0; looks.length = 0;
  if (!keepAssets) clearAssets();
  app.activeCam = null; app.activeCamId = null;
  parts.forEach(p => p.reset?.());
}

export async function newProject() { clearScene(); Object.assign(app.fx, { post: false, dof: false, ssao: false, gi: false, giAmount: 1, giRadius: 4, godrays: false, godrayStrength: 0.6 }); setSSAO(false); Object.assign(app.film, DEFAULT_FILM); app.projectName = 'My Movie'; await hooks.defaultScene?.(); go(0); await applyPerformanceSettings(); bus.emit('hierarchy'); status('New project'); }

export async function loadProjectFile(file) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const data = JSON.parse(await zip.file('project.json').async('string'));
  if (data.format !== FORMAT) throw new Error('Not a Blendr Babylon project (old Three.js .blendr files cannot be opened)');
  const index = JSON.parse(await zip.file('assets.json')?.async('string') || '[]');
  clearAssets();
  for (const a of index) addAsset({ id: a.id, name: a.name, type: a.type, mime: a.mime, blob: new Blob([await zip.file(`assets/${a.id}`).async('arraybuffer')], { type: a.mime }) });
  await restoreProject(data, { keepAssets: true }); status('Project loaded');
}

export async function restoreProject(data, { keepAssets = false } = {}) {
  clearScene({ keepAssets: true });
  app.projectName = data.name || 'My Movie'; app.fps = data.fps || 24; app.start = data.start ?? 0; app.end = data.end ?? 120; app.res = data.res || [1280, 720]; app.quality = data.quality ?? 8; app.counter = data.counter ?? app.counter;
  Object.assign(app.fx, { gi: false, giAmount: 1, giRadius: 4, godrays: false, godrayStrength: 0.6 }, data.fx || {}); Object.assign(app.film, DEFAULT_FILM, data.film || {}); await restoreWorld(data.world); app.groundId = data.groundId;
  Object.assign(app.performance, data.performance || {});
  const depth = n => { let d = 0, p = n.parent; while (p) { d++; p = data.nodes.find(x => x.id === p); } return d; };
  const byIdD = Object.fromEntries(data.nodes.map(n => [n.id, n])); const dep = n => { let d = 0, p = n.parent; while (p) { d++; p = byIdD[p]?.parent; } return d; };
  const order = [...data.nodes].sort((a, b) => dep(a) - dep(b));
  for (const d of order) { const n = build(d); if (!n) continue; n.name = d.name; Object.assign(n.metadata, d.meta || {}, { id: n.metadata.id });
    const par = d.parent && byId(d.parent); if (par && !(kindOf(n) === 'bone' && n.hingePivotNode)) n.parent = par; n.position.copyFromFloats(...d.pos); n.rotationQuaternion = null; n.rotation.copyFromFloats(...d.rot); n.scaling.copyFromFloats(...d.scl); if (d.vis === false) n.setEnabled(false); }
  afterLoadSkins(data); restoreTracks(data.tracks); restoreCuts(data.cuts);
  for (const [k, p] of parts) { if (data.ext?.[k] !== undefined) try { await p.load(data.ext[k]); } catch (e) { console.warn('load part', k, e); } }
  if (data.cuts?.active && byId(data.cuts.active)) setActiveCamera(byId(data.cuts.active)); else if (!app.activeCam) { const c = allEditorNodes().find(x => kindOf(x) === 'camera'); if (c) setActiveCamera(c); }
  // SSAO is a separate pipeline: reconcile it after restored cameras have registered.
  setSSAO(!!app.fx.ssao);
  applyWorld(); applyFilm(); rebuildAfterSceneChange(); bus.emit('hierarchy'); bus.emit('film'); bus.emit('world'); bus.emit('range'); go(0);
  await applyPerformanceSettings();
}

function build(d) {
  const quiet = true;
  switch (d.kind) {
    case 'mesh': {
      let m;
      if (d.meta?.prim) m = buildPrimitiveMesh(d.meta.prim.type, d.meta.prim.params || {});
      else if (d.geo) { m = new Mesh(d.name, app.scene); const vd = new VertexData(); vd.positions = d.geo.p; vd.indices = d.geo.i; if (d.geo.n) vd.normals = d.geo.n; if (d.geo.uv) vd.uvs = d.geo.uv; if (d.geo.mi) { vd.matricesIndices = d.geo.mi; vd.matricesWeights = d.geo.mw; } vd.applyToMesh(m, !!d.geo.mi); }
      else m = new Mesh(d.name, app.scene);
      tag(m, 'mesh', { id: d.id }); m.receiveShadows = d.receive ?? true; if (d.visibility != null) m.visibility = d.visibility;
      if (d.mat) { const mt = makeMaterial(d.name + ' Material', { color: d.mat.c, roughness: d.mat.r, metallic: d.mat.m, emissive: d.mat.e, emissiveIntensity: d.mat.ei, alpha: d.mat.a });
        mt.environmentIntensity = d.mat.env ?? 1; mt.backFaceCulling = d.mat.bf !== false; if (d.mat.cc) { mt.clearCoat.isEnabled = true; mt.clearCoat.intensity = d.mat.cc; } if (d.mat.sh) { mt.sheen.isEnabled = true; mt.sheen.intensity = d.mat.sh; } mt.indexOfRefraction = d.mat.ior ?? 1.5;
        m.material = mt; for (const [slot, aid] of Object.entries(d.mat.slots || {})) {
          try { assignImage(m, slot, aid, d.mat.tile); }
          catch (error) { console.warn('restore model texture', d.name, slot, error); }
        } }
      registerMeshForShadows(m); return m;
    }
    case 'group': { const n = new TransformNode(d.name, app.scene); return tag(n, 'group', { id: d.id }); }
    case 'empty': { const n = addEmpty(d.name); retag(n, d.id); select(null); return n; }
    case 'light': { const n = createLight(d.meta.lightType, { name: d.name, quiet }); retag(n, d.id); const l = n.metadata.light, c = d.light; l.diffuse = Color3.FromHexString(c.c); l.specular = l.diffuse.clone(); l.intensity = c.i; if (c.range != null && l.range !== undefined) l.range = c.range; if (c.angle != null && l.angle !== undefined) l.angle = c.angle; if (c.exp != null && l.exponent !== undefined) l.exponent = c.exp; return n; }
    case 'camera': { const n = createCamera({ name: d.name, quiet, id: d.id }); const c = n.metadata.camera; c.fov = d.cam.fov; c.minZ = d.cam.near; c.maxZ = d.cam.far; return n; }
    case 'particles': { const n = createFx(d.meta.fx, { quiet }); retag(n, d.id); return n; }
    case 'title': { const n = rebuildCardFromData(d); return retag(n, d.id); }
    case 'armature': { const r = createArmature(d.name); retag(r.armature, d.id); rigs.delete(r.id); r.id = d.id; r.armature.metadata.rigId = d.id; rigs.set(d.id, r); if (d.rig?.skid) r.skeleton.id = d.rig.skid; return r.armature; }
    case 'bone': { const rig = rigs.get(d.meta.rig); return rig ? addBone(rig, { name: d.name, parent: byId(d.parent), position: d.pos, hinge: d.meta.hinge || null, visualLengthWorld: d.meta.visualLengthWorld, quiet, id: d.id }) : null; }
  }
  return null;
}
export const afterLoadSkins = data => { /* skinned meshes: link meshes to skeleton */
  data.nodes.filter(d => d.skin).forEach(d => { const m = byId(d.id), rig = [...rigs.values()].find(r => r.skeleton.id === d.skin.rig); if (m && rig) { m.skeleton = rig.skeleton; m.numBoneInfluences = d.skin.inf || 4; } });
};
