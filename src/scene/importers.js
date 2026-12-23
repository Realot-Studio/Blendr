// 3D model import through Babylon's SceneLoader (glTF/GLB, OBJ, ZIP bundles, Sketchfab downloads).
import { ImportMeshAsync, FilesInputStore, TransformNode, Vector3 } from 'babylon';
import JSZip from 'jszip';
import { app, bus, status, fail, uid } from '../core/app.js';
import { tag, uniqueName, isEditor, emitHierarchy, eulerizeTree, walk, byId } from './registry.js';
import { registerMeshForShadows } from '../engine/shadows.js';
import { addAsset, blobToDataURL } from './assets.js';
import { ensurePBR, captureTextureAssets } from './materials.js';
import { select } from './selection.js';
import { registerImportedSkeleton } from '../rig/import-rig.js';

export const importedClips = []; // {id, name, group, root, fps}

/**
 * Keep the imported model's world-space dimensions but normalize its editor root
 * to unit scale. glTF geometry is authored in metres; some exporters place a
 * unit-conversion factor on the synthetic root (for example 0.00175), which is
 * valid but confusing when users later resize/animate the model. Baking a
 * uniform root factor into its immediate children preserves the exact geometry
 * and hierarchy while making the top-level object scale read 1,1,1.
 *
 * Non-uniform root scales are left untouched because baking them through a
 * rotated hierarchy can introduce shear and change the model's appearance.
 */
export function normalizeImportedRootScale(root) {
  if (!root?.scaling || typeof root.getChildren !== 'function') return { normalized: false, reason: 'not-a-transform-node' };
  const scale = root.scaling.clone();
  const values = [scale.x, scale.y, scale.z];
  if (!values.every(v => Number.isFinite(v) && Math.abs(v) > 1e-10)) return { normalized: false, reason: 'invalid-root-scale' };
  const uniform = Math.max(...values.map(Math.abs)) - Math.min(...values.map(Math.abs)) < 1e-6;
  if (!uniform) return { normalized: false, reason: 'non-uniform-root-scale', originalScale: values };
  if (values.every(v => Math.abs(v - 1) < 1e-8)) return { normalized: false, reason: 'already-unit-scale' };
  for (const child of root.getChildren()) {
    if (child.position) child.position.multiplyInPlace(scale);
    if (child.scaling) child.scaling.multiplyInPlace(scale);
  }
  root.scaling.set(1, 1, 1);
  root.computeWorldMatrix(true);
  return { normalized: true, originalScale: values };
}

async function load(source, ext) {
  return await ImportMeshAsync(source, app.scene, { pluginExtension: ext });
}

/** Turn Babylon's loader result into editor objects under one group. */
export async function adoptResult(result, label, { credit, assetId, position, quiet } = {}) {
  const scene = app.scene;
  const top = new Set();
  const all = [...result.meshes, ...result.transformNodes];
  let root = all.find(n => n.name === '__root__');
  if (!root) { root = new TransformNode(label, scene); all.filter(n => !n.parent).forEach(n => { n.parent = root; }); }
  root.name = uniqueName(label || 'Imported Model');
  const rootScaleNormalization = normalizeImportedRootScale(root);
  tag(root, 'group', { imported: true, assetId, credit, order: app.counter, units: 'metres', rootScaleNormalization });
  const nodes = root.getDescendants(false);
  for (const n of nodes) {
    if (isEditor(n)) continue;
    if (n.getTotalVertices) {
      tag(n, 'mesh', {}); registerMeshForShadows(n);
      if (n.material) ensurePBR(n);
      if (n.skeleton) n.alwaysSelectAsActiveMesh = true;
    } else if (n.getClassName() === 'TransformNode') tag(n, 'group', {});
  }
  eulerizeTree(root);
  result.skeletons.forEach(sk => registerImportedSkeleton(sk, root));
  result.animationGroups.forEach((g, i) => { g.stop(); g.pause?.(); importedClips.push({ id: uid('ic'), name: g.name || `Clip ${i + 1}`, group: g, root: root.metadata.id, from: g.from, to: g.to }); });
  if (position) root.position.copyFromFloats(...position);
  await captureTextureAssets();
  emitHierarchy(); bus.emit('clips'); if (!quiet) select(root);
  return root;
}

/** A .gltf with external .bin / textures can't resolve relative URIs from in-memory Files, so inline them as data: URIs first. */
async function inlineGltf(main, allFiles) {
  const json = JSON.parse(await main.text()), byName = new Map(allFiles.map(f => [f.name.toLowerCase(), f]));
  const toData = async ref => {
    if (!ref.uri || ref.uri.startsWith('data:')) return;
    const key = decodeURIComponent(ref.uri).replace(/^\.\//, '').toLowerCase(), f = byName.get(key) || byName.get(key.split('/').pop());
    if (!f) fail(`${main.name}: missing file "${ref.uri}". Select the .gltf together with its .bin and textures, or import a ZIP.`);
    ref.uri = await blobToDataURL(f);
  };
  for (const b of json.buffers || []) await toData(b);
  for (const i of json.images || []) await toData(i);
  return new File([JSON.stringify(json)], main.name, { type: 'model/gltf+json' });
}

export async function importModelFile(file, allFiles = [file]) {
  const nm = file.name.toLowerCase();
  let result, label = file.name.replace(/\.[^.]+$/, '');
  if (nm.endsWith('.glb')) result = await load(file, '.glb');
  else if (nm.endsWith('.gltf')) result = await load(await inlineGltf(file, allFiles), '.gltf');
  else if (nm.endsWith('.stl')) result = await load(file, '.stl');
  else if (nm.endsWith('.obj')) {
    // Register companion MTL/texture files for Babylon's OBJ loader (common for ZIP downloads).
    const store = FilesInputStore.FilesToLoad || (FilesInputStore.FilesToLoad = {});
    const previous = new Map();
    for (const companion of allFiles) {
      const keys = new Set([companion.name, companion.name.toLowerCase()]);
      for (const key of keys) { previous.set(key, store[key]); store[key] = companion; }
    }
    try { result = await load(file, '.obj'); }
    finally { previous.forEach((value, key) => { if (value) store[key] = value; else delete store[key]; }); }
  }
  else if (nm.endsWith('.zip')) return importZip(file);
  else fail(`${file.name}: unsupported model type (use GLB, GLTF, OBJ, STL or ZIP)`);
  const asset = addAsset({ name: file.name, type: 'model', blob: file });
  return adoptResult(result, label, { assetId: asset.id });
}

async function importZip(file) {
  const zip = await JSZip.loadAsync(file);
  const entries = Object.values(zip.files).filter(f => !f.dir);
  const entry = entries.find(f => /\.gltf$/i.test(f.name)) || entries.find(f => /\.glb$/i.test(f.name)) || entries.find(f => /\.obj$/i.test(f.name)) || entries.find(f => /\.stl$/i.test(f.name));
  if (!entry) fail('ZIP does not contain a Babylon-supported .gltf, .glb, .obj or .stl model');
  const dir = entry.name.includes('/') ? entry.name.slice(0, entry.name.lastIndexOf('/') + 1) : '', files = [];
  // keep paths relative to the .gltf so its texture / .bin URIs ("textures/x.jpg") resolve
  for (const z of entries) if (z.name.startsWith(dir)) files.push(new File([await z.async('blob')], z.name.slice(dir.length)));
  const main = files.find(f => f.name === entry.name.slice(dir.length));
  return importModelFile(main, files);
}

export async function importFromBuffer(buffer, name, ext = '.glb', opts = {}) {
  const blob = new Blob([buffer], { type: 'model/gltf-binary' });
  const result = await load(new File([blob], name), ext);
  return adoptResult(result, name.replace(/\.[^.]+$/, ''), opts);
}

/** Import a directly linked model URL. Relative GLTF/OBJ resources are fetched when CORS allows it. */
export async function importModelUrl(url) {
  let u;
  try { u = new URL(url.trim()); } catch { fail('Enter a valid http(s) model URL'); }
  if (!/^https?:$/.test(u.protocol)) fail('Only http(s) model URLs can be imported');

  let response;
  try { response = await fetch(u.href); } catch { fail('Could not download the link (check CORS/network access)'); }
  if (!response.ok) fail(`Model link download failed (${response.status})`);

  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  let name = match?.[1] || u.pathname.split('/').filter(Boolean).pop() || 'linked-model';
  const blob = await response.blob();
  let ext = name.toLowerCase ? name.toLowerCase().match(/\.(glb|gltf|obj|stl|zip)(?:$|\?)/)?.[1] : null;
  if (!ext) {
    const type = (response.headers.get('content-type') || '').toLowerCase();
    ext = type.includes('glb') || type.includes('gltf-binary') ? 'glb'
      : type.includes('gltf') ? 'gltf'
      : type.includes('stl') ? 'stl'
      : type.includes('zip') ? 'zip'
      : null;
  }
  if (!ext) fail('The link must point to a GLB, GLTF, OBJ, STL or ZIP file');
  if (!name.toLowerCase().endsWith('.' + ext)) name += '.' + ext;

  if (ext === 'gltf') {
    const json = await blob.text();
    const parsed = JSON.parse(json);
    const fetchInline = async ref => {
      if (!ref || ref.startsWith('data:')) return ref;
      const resourceUrl = new URL(ref, u.href);
      const r = await fetch(resourceUrl.href);
      if (!r.ok) throw new Error(`Missing GLTF companion "${ref}" (${r.status})`);
      return blobToDataURL(await r.blob());
    };
    for (const buffer of parsed.buffers || []) if (buffer.uri) buffer.uri = await fetchInline(buffer.uri);
    for (const image of parsed.images || []) if (image.uri) image.uri = await fetchInline(image.uri);
    const file = new File([JSON.stringify(parsed)], name, { type: 'model/gltf+json' });
    return importModelFile(file, [file]);
  }

  if (ext === 'obj') {
    const main = new File([blob], name, { type: 'text/plain' });
    const companions = [main];
    const text = await blob.text();
    const mtllib = text.match(/^\s*mtllib\s+(.+)$/im)?.[1]?.trim();
    if (mtllib) {
      const mtlUrl = new URL(mtllib, u.href);
      const mr = await fetch(mtlUrl.href);
      if (mr.ok) {
        const mtlText = await mr.text();
        companions.push(new File([mtlText], mtllib.split('/').pop(), { type: 'text/plain' }));
        for (const line of mtlText.split(/\r?\n/)) {
          const tm = line.match(/^\s*(?:map_Kd|map_Ka|map_Ks|bump|map_bump|disp)\s+(.+)$/i);
          if (!tm) continue;
          const ref = tm[1].trim().replace(/^["']|["']$/g, '');
          const tr = await fetch(new URL(ref, mtlUrl.href).href);
          if (tr.ok) companions.push(new File([await tr.blob()], ref.split('/').pop()));
        }
      }
    }
    return importModelFile(main, companions);
  }

  return importModelFile(new File([blob], name));
}

export { importZip };
