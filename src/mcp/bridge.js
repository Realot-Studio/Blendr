// Browser half of the MCP bridge. The Node server never imports Babylon; it sends a
// named tool call over SSE, and this module executes it against the live editor.
import { Blendr, runScript } from '../api/api.js';
import { app, bus, status, D2R, R2D } from '../core/app.js';
import { allEditorNodes, byId, kindOf, eulerOf } from '../scene/registry.js';
import { select } from '../scene/selection.js';
import { reparent, setVisible, duplicate, disposeNode, addGroup, addEmpty, duplicateArray } from '../scene/objects.js';
import { addKey, addValueKey, removeKeyAt, allTracks, tracksOf, go, play, pause, setRange, setFps, resolveBase, getValue, setValue, markDirty, evaluateValue } from '../anim/tracks.js';
import { INTERPS } from '../anim/easing.js';
import { listUIControls, getUIControl, setUIControl, clickUIControl, uiInventory } from './ui-controls.js';
import { setActiveCamera, cutTo } from '../anim/cuts.js';
import { cameraMove } from '../anim/moves.js';
import { createCamera, cameraFromView, cameraNodes } from '../scene/cameras.js';
import { createLight, applyLighting, threePoint, LIGHTING_PRESETS } from '../scene/lights.js';
import { addProp, scatter, addWater, propTypes } from '../scene/props.js';
import { createFx, updateFx, FX_TYPES } from '../scene/particles.js';
import { makeMaterial, ensurePBR, assignImage, clearSlot } from '../scene/materials.js';
import { generateProceduralTexture } from '../scene/procedural-textures.js';
import { projectUVs, transformUVs, getUVInfo } from '../scene/uv.js';
import { subdivideMesh, recalculateNormals, setShading, mirrorMesh, applyMeshTransforms, meshSummary } from '../scene/modeling.js';
import { assets, addAsset, removeAsset } from '../scene/assets.js';
import { createArmature, allBones, isBone } from '../rig/rig.js';
import { autoRigCharacter } from '../scene/character.js';
import { applyExpression, keyExpression, keyAllMorphs, library as expressionLibrary, morphMeshes, targetsOf, saveExpression, deleteExpression, resetMorphs } from '../expressions/expressions.js';
import * as Face from '../face/face.js';
import * as Wd from '../clothes/outfit.js';
import { renderThumb } from '../clothes/thumb.js';
import { addTitle, setCardBox } from '../scene/titles.js';
import { captionTools } from '../captions/tools.js';
import { setFxLook } from '../scene/particles.js';
import { addOverlay, overlays } from '../sequencer/sequencer.js';
import { addAudioFile, audioClips, removeAudio, splitAudio, duplicateAudio, clipEnd } from '../audio/audio.js';
import { serializeProject, exportProjectBlob } from '../project/project.js';
import { requestVideo, exportStatus, cancelExport, resumeExport, listRecoverableExports, discardExportCheckpoint, summarize as exportSummary, PRESETS as EXPORT_PRESETS } from '../render/export.js';
import { renderPNGSequenceBlob, captureFrameDataURL, captureStoryboardDataURL } from '../render/render.js';
import { Color3, Vector3 } from 'babylon';
import { world, setSky, setFog, clearHDR, toggleGrid } from '../engine/environment.js';
import { applyGrade, setSSAO, setDOF, resetFilm, applyFilm } from '../engine/film.js';
import { setTrackTo, cuts, looks, removeCutNear } from '../anim/cuts.js';
import { saveClip, applyClip, deleteClip, clipNames, walkCycle, playImported } from '../anim/clips.js';
import { importedClips, importModelUrl } from '../scene/importers.js';
import { rigs, addBone, addChildBone, addSiblingBone, setBoneLength, boneLength, rigOf, renameBone } from '../rig/rig.js';
import { createIK, removeIK, iks, bakeToFK, flipIK } from '../rig/ik.js';
import { bindMesh, unbindMesh, normalizeWeights, smoothWeights } from '../rig/skinning.js';
import { resetPose, keyPose, mirrorPose, captureRest, setXray } from '../rig/pose.js';
import { splitOverlay, duplicateOverlay, reorderOverlay, removeOverlay } from '../sequencer/sequencer.js';
import { phList, phFilter, phTexture, phHDRI, phGetAssetInfo, phGetFiles, phClearCache, addToScene, sfConnect, sfDisconnect, sfSearch, sfGetModel, sfSetDownloadToken, sketchfabStatus, importLibraryUrl, setAssetApiProxy } from '../library/online.js';
import { setPivotMode, setCustomPivot, setCursorPosition, cursorToSelection } from '../core/pivots.js';
import { connectRelay, newSecret, SECRET_RE } from './relay-client.js';
import { DOCS_TOOL, DOCS_RULE, refusalWithDocs, formatDocs } from './docs-gate.js';
import { getSetting, putSetting, deleteSetting } from '../project/storage.js';
import { listScenes, activeScene, createScene, duplicateScene, deleteScene, openScene, renameScene } from '../project/scenes.js';
import { setVfxOptions, setEditorVfx } from '../engine/vfx.js';
import { applyPerformanceSettings, performanceSettings } from '../engine/performance.js';

let source = null, active = false, connected = false, baseURL = '', authToken = '', clientId = '';
let relayLink = null, mode = 'server'; // mode: 'server' (Node companion over SSE) or 'relay' (Cloudflare Worker over WebSocket)
let restoreTimer = null;
const listeners = new Set();
const MCP_CONFIG_KEY = 'mcpConfig';
export const mcpStatus = () => ({ active, connected, baseURL, mode, endpoint: mode === 'relay' ? (relayLink?.endpoint || '') : (baseURL ? `${baseURL}/mcp` : ''), clientId: mode === 'relay' ? '' : clientId });
export function onMcpStatus(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function notify() { const s = mcpStatus(); listeners.forEach(fn => fn(s)); bus.emit('mcp-status', s); }
const nodeOf = (id, fallback = true) => id ? (byId(id) || allEditorNodes().find(n => n.name === id)) : (fallback ? app.selected : null);
const nodeInfo = n => ({ id: n.metadata?.id, name: n.name, kind: kindOf(n), parentId: n.parent?.metadata?.id || null, visible: n.isEnabled(false), position: [n.position.x, n.position.y, n.position.z], rotationDeg: [eulerOf(n).x * R2D, eulerOf(n).y * R2D, eulerOf(n).z * R2D], scale: [n.scaling.x, n.scaling.y, n.scaling.z], vertices: n.getTotalVertices?.() || 0, triangles: (n.getIndices?.()?.length || 0) / 3, material: n.material?.name || null });
const boneScope = id => {
  if (!id) return undefined;
  const root = nodeOf(id, false); if (!root) throw new Error(`Rig or bone not found: ${id}`);
  if (isBone(root)) return [root, ...root.getDescendants(false).filter(isBone)];
  return root.getDescendants(false).filter(isBone);
};
const decodeBase64 = s => Uint8Array.from(atob(String(s).replace(/^data:[^,]+,/, '')), c => c.charCodeAt(0));

const wdFor = id => { const node = id ? nodeOf(id, false) : app.selected; if (!node) throw new Error(id ? 'Object not found.' : 'Select a character or give an id.'); return node; };
const faceFor = (id, create) => { const node = id ? nodeOf(id, false) : app.selected; if (!node) throw new Error(id ? 'Object not found.' : 'Select a character or give an id.'); let f = Face.faceOf(node); if (!f && create) f = Face.attachFace(node, { preset: typeof create === 'string' ? create : 'smile' }); if (!f) throw new Error('This object has no face yet. Call face.apply with a preset to add one.'); return f; };
/** Keep numeric paths numeric: "14" -> 14, and reject non-numbers on numeric paths (never save a string key on a number). */
function fixValue(base, path, value) {
  let cur; try { cur = getValue(base, path); } catch { cur = undefined; }
  if (typeof cur === 'number') {
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`“${path}” is a numeric property; got ${JSON.stringify(value)}. Send a number.`);
  }
  return value;
}
const stateObjects = a => {
  const all = allEditorNodes(), kinds = {}; all.forEach(n => { const k = kindOf(n); kinds[k] = (kinds[k] || 0) + 1; });
  const detail = a.detail || 'summary';
  if (detail === 'summary' && !a.kind && !a.nameContains && a.offset == null) return { kinds, objects: all.filter(n => ['camera', 'light', 'character'].includes(kindOf(n)) || n.metadata?.isDefaultCharacter).slice(0, 40).map(n => ({ id: n.metadata?.id, name: n.name, kind: kindOf(n) })), note: 'Summary only. Pass detail:"full" with kind / nameContains / offset / limit to page through objects.' };
  let list = all; if (a.kind) list = list.filter(n => kindOf(n) === a.kind); if (a.nameContains) list = list.filter(n => n.name.toLowerCase().includes(String(a.nameContains).toLowerCase()));
  const off = a.offset || 0, lim = Math.min(200, a.limit || 50); return { kinds, total: list.length, offset: off, objects: list.slice(off, off + lim).map(nodeInfo), hasMore: off + lim < list.length };
};
let asT = null; const queueAutosave = () => { clearTimeout(asT); asT = setTimeout(() => { import('../project/scenes.js').then(m => m.autosave()).catch(() => {}); }, 1500); };
const bounds = n => { n.computeWorldMatrix(true); let lo = null, hi = null; [n, ...n.getChildMeshes(false)].forEach(m => { if (!m.getTotalVertices?.()) return; m.computeWorldMatrix(true); const b = m.getBoundingInfo().boundingBox; lo = lo ? { x: Math.min(lo.x, b.minimumWorld.x), y: Math.min(lo.y, b.minimumWorld.y), z: Math.min(lo.z, b.minimumWorld.z) } : { ...b.minimumWorld }; hi = hi ? { x: Math.max(hi.x, b.maximumWorld.x), y: Math.max(hi.y, b.maximumWorld.y), z: Math.max(hi.z, b.maximumWorld.z) } : { ...b.maximumWorld }; }); return lo && { lo, hi }; };
const sizeMeters = n => { const b = bounds(n); return b ? [+(b.hi.x - b.lo.x).toFixed(3), +(b.hi.y - b.lo.y).toFixed(3), +(b.hi.z - b.lo.z).toFixed(3)] : null; };
function fitHeight(n, h) { const b = bounds(n); if (!b) return; const cur = b.hi.y - b.lo.y; if (cur <= 0) return; const k = h / cur, y0 = b.lo.y; n.scaling.scaleInPlace(k); n.computeWorldMatrix(true); const b2 = bounds(n); n.position.y += y0 - b2.lo.y; } // keeps the model standing on the same ground level
const journal = []; const doneById = new Map(); const startedById = new Map(); const inFlightById = new Map();
const REQUEST_CACHE_KEY = 'mcpRequestCache';
let requestCacheReady = null;
async function ensureRequestCache() {
  if (!requestCacheReady) requestCacheReady = getSetting(REQUEST_CACHE_KEY).then(items => {
    for (const [id, value] of items || []) {
      // Read the old [requestId, result] format as well as the newer durable state entries.
      if (value && value.__mcpState === 'running') startedById.set(id, { state: 'interrupted', startedAt: value.startedAt });
      else if (value && value.__mcpState === 'failed') startedById.set(id, { state: 'failed', message: value.message });
      else if (value && value.__mcpState === 'no-replay') startedById.set(id, { state: 'completed', message: value.message });
      else doneById.set(id, value?.__mcpState === 'done' ? value.value : value);
    }
  }).catch(error => console.warn('MCP idempotency cache restore', error));
  await requestCacheReady;
}
async function persistRequestCache() {
  const completed = [...doneById.entries()].map(([id, value]) => [id, { __mcpState: 'done', value }]);
  const started = [...startedById.entries()].map(([id, value]) => [id, value.state === 'completed'
    ? { __mcpState: 'no-replay', message: value.message }
    : value.state === 'failed' ? { __mcpState: 'failed', message: value.message }
    : { __mcpState: 'running', startedAt: value.startedAt || Date.now() }]);
  try { await putSetting(REQUEST_CACHE_KEY, [...completed, ...started].slice(-80)); }
  catch (error) { console.warn('MCP idempotency cache save', error); }
}
const cacheableResult = r => {
  if (r?.__blob || r?.__imageDataUrl || r?.__imageFile || r?.__file) return false;
  try { return JSON.stringify(r).length <= 256000; } catch { return false; }
};
const note = (name, a, r) => { journal.push({ t: Date.now(), tool: name, id: a?.id || null, requestId: a?.requestId || null, created: r && r.id ? { id: r.id, name: r.name } : null }); if (journal.length > 80) journal.shift(); };
export async function dispatchMcpTool(name, a = {}) {
  const requestId = a?.requestId;
  if (requestId) {
    await ensureRequestCache();
    if (doneById.has(requestId)) return doneById.get(requestId);
    if (inFlightById.has(requestId)) return inFlightById.get(requestId);
    const previous = startedById.get(requestId);
    if (previous) return { requestId, status: previous.state === 'completed' ? 'already_executed' : 'interrupted_or_failed',
      message: previous.message || 'This request ID was already started. It was not repeated to avoid duplicate scene changes. Inspect studio.get_journal / studio.get_state, then retry only with a new requestId if needed.' };
    // Persist the intent before any side effect. If the editor reloads after a mutation
    // but before its reply is cached, the same request ID is not allowed to duplicate it.
    startedById.set(requestId, { state: 'running', startedAt: Date.now() });
    await persistRequestCache();
    const operation = (async () => {
      try {
        const result = await executeMcpTool(name, a);
        if (cacheableResult(result)) {
          doneById.set(requestId, result); if (doneById.size > 80) doneById.delete(doneById.keys().next().value);
          startedById.delete(requestId);
        } else startedById.set(requestId, { state: 'completed', message: 'The operation completed, but its result contains a non-replayable file or image. Do not repeat it with this request ID.' });
        await persistRequestCache();
        return result;
      } catch (error) {
        startedById.set(requestId, { state: 'failed', message: `The previous attempt failed (${error?.message || error}). The request was not automatically repeated.` });
        await persistRequestCache();
        throw error;
      }
    })();
    inFlightById.set(requestId, operation);
    try { return await operation; }
    finally { inFlightById.delete(requestId); }
  }
  return executeMcpTool(name, a);
}
async function executeMcpTool(name, a = {}) {
  const snapshot = /^library\.import_/.test(name) ? serializeProject() : null;
  const beforeAssets = snapshot ? new Set(assets.keys()) : null;
  let r;
  try {
    r = await dispatchInner(name, a);
    if (/^library\.import_/.test(name) && r && typeof r === 'object') {
      const t = r.id ? nodeOf(r.id, false) : r.selected?.id ? nodeOf(r.selected.id, false) : app.selected;
      if (t) { if (a.height > 0) fitHeight(t, Number(a.height)); r.size = sizeMeters(t); r.heightMeters = r.size?.[1]; }
    }
  } catch (error) {
    if (snapshot) {
      try { await restoreProject(snapshot, { keepAssets: true }); for (const id of [...assets.keys()]) if (!beforeAssets.has(id)) removeAsset(id); }
      catch (rollbackError) { console.error('Import rollback failed', rollbackError); }
    }
    throw error;
  }
  note(name, a, r);
  if (!/\.(get|list|preview|status|find|evaluate|inventory|inspect)|capture|storyboard|export|get_/.test(name)) queueAutosave();
  return r;
}
/** draft = very light editor while building; final = everything on, ready for the VFX pass and export. */
async function setQualityProfile(profile) {
  if (!['draft', 'final'].includes(profile)) throw new Error('profile must be "draft" or "final".');
  const final = profile === 'final';
  Object.assign(app.performance, final ? { vertexRatio: 1, shadows: true, lights: true, fpsLimit: 30, rawMode: false, batterySaver: false, cullingDistance: 800 }
    : { vertexRatio: 0.4, shadows: false, lights: true, fpsLimit: 15, rawMode: false });
  setEditorVfx(final);
  if (final) { app.fx.post = true; setVfxOptions({ gi: true, godrays: true }); setSSAO(true); }
  await applyPerformanceSettings();
  const sel = document.getElementById('editQ'); if (sel) { sel.value = final ? '1,60' : '0.5,30'; sel.dispatchEvent(new Event('change')); }
  return { profile, editorVfx: app.editFx, effects: { ...app.fx }, performance: performanceSettings() };
}
async function dispatchInner(name, a = {}) {
  const { movieTools } = await import('../movie/tools.js');
  if (movieTools[name]) return movieTools[name](a);
  if (captionTools[name]) return captionTools[name](a);
  const n = nodeOf(a.id || a.meshId || a.targetId || a.characterId);
  switch (name) {
    case 'docs.read': return readDocs();
    case 'performance.set_quality_profile': return setQualityProfile(a.profile);
    case 'studio.get_journal': return { recent: journal.slice(-(a.limit || 30)), note: 'Latest completed tool calls and created objects. Reusing a requestId replays a completed result; an uncertain request is not repeated automatically, to avoid duplicate scene changes.' };
    case 'studio.get_ui_inventory': await new Promise(resolve => requestAnimationFrame(() => resolve())); return uiInventory();
    case 'studio.get_state': return { project: app.projectName, fps: app.fps, frame: app.frame, start: app.start, end: app.end, resolution: app.res, playing: app.playing, selected: app.selected ? nodeInfo(app.selected) : null, activeCamera: app.activeCam ? nodeInfo(app.activeCam) : null, objectCount: allEditorNodes().length, ...stateObjects(a), assetCount: assets.size, performance: performanceSettings() };
    case 'performance.get_settings': return performanceSettings();
    case 'performance.set_settings': {
      const allowed = new Set(['vertexRatio','shadows','lights','frustumCulling','cullingDistance','rawMode','fpsLimit','batterySaver']);
      for (const [key, value] of Object.entries(a)) {
        if (key === 'clientId') continue;
        if (!allowed.has(key)) throw new Error(`Unsupported performance setting: ${key}`);
        if (['vertexRatio','cullingDistance','fpsLimit'].includes(key)) {
          const num = Number(value);
          if (!Number.isFinite(num)) throw new Error(`${key} must be numeric`);
          if (key === 'vertexRatio' && (num < 0.05 || num > 1)) throw new Error('vertexRatio must be between 0.05 and 1');
          if (key === 'cullingDistance' && (num < 10 || num > 800)) throw new Error('cullingDistance must be between 10 and 800');
          if (key === 'fpsLimit' && (num < 5 || num > 120)) throw new Error('fpsLimit must be between 5 and 120');
          app.performance[key] = num;
        } else app.performance[key] = !!value;
      }
      await applyPerformanceSettings();
      return performanceSettings();
    }
    case 'scene.list_objects': { let list = allEditorNodes(); if (a.kind) list = list.filter(o => kindOf(o) === a.kind); if (a.nameContains) list = list.filter(o => o.name.toLowerCase().includes(String(a.nameContains).toLowerCase())); if (a.includeHidden === false) list = list.filter(o => o.isEnabled(false)); const offset = Math.max(0, Math.round(a.offset || 0)), limit = Math.min(200, Math.max(1, Math.round(a.limit || 50))); return { total: list.length, offset, objects: list.slice(offset, offset + limit).map(nodeInfo), hasMore: offset + limit < list.length }; }
    case 'scene.find_objects': { const q = String(a.query || '').trim().toLowerCase(); const list = allEditorNodes().filter(o => (!a.kind || kindOf(o) === a.kind) && (!q || String(o.name || '').toLowerCase().includes(q) || kindOf(o).toLowerCase().includes(q))); const offset = Math.max(0, Math.round(a.offset || 0)), limit = Math.min(200, Math.max(1, Math.round(a.limit || 50))); return { total: list.length, offset, objects: list.slice(offset, offset + limit).map(nodeInfo), hasMore: offset + limit < list.length }; }
    case 'scene.add_object': {
      const o = { ...(a.options || {}), name: a.name || a.options?.name, position: a.position || a.options?.position, color: a.color || a.options?.color };
      if (a.type === 'light') return nodeInfo(Blendr.add('light', { ...o, type: a.options?.type || 'point' }));
      if (a.type === 'prop') return nodeInfo(Blendr.add('prop', { ...o, type: a.options?.propType || a.options?.type }));
      const made = Blendr.add(a.type, o); return made?.metadata?.ed ? nodeInfo(made) : made;
    }
    case 'scene.select_object': { const x = nodeOf(a.id, false); if (!x) throw new Error(`No object found: ${a.id}`); select(x); return nodeInfo(x); }
    case 'scene.duplicate_object': { const x = nodeOf(a.id, false); if (!x) throw new Error(`No object found: ${a.id}`); const c = duplicate(x, { offset: a.offset || [0.5, 0, 0] }); return nodeInfo(c); }
    case 'scene.delete_object': { const x = nodeOf(a.id, false); if (!x) throw new Error(`No object found: ${a.id}`); disposeNode(x); return { deleted: a.id }; }
    case 'scene.rename_object': { const x = nodeOf(a.id, false); if (!x) throw new Error(`No object found: ${a.id}`); x.name = a.name; bus.emit('hierarchy'); return nodeInfo(x); }
    case 'scene.set_transform': {
      const x = n; if (!x) throw new Error('Object not found.'); x.rotationQuaternion = null;
      if (a.position) x.position.copyFromFloats(...a.position);
      if (a.rotationDeg) x.rotation.copyFromFloats(...a.rotationDeg.map(v => v * D2R));
      if (a.scale) x.scaling.copyFromFloats(...a.scale);
      bus.emit('transform', x); return nodeInfo(x);
    }
    case 'scene.set_visible': { if (!n) throw new Error('Object not found.'); setVisible(n, !!a.visible); return nodeInfo(n); }
    case 'scene.set_parent': { const x = nodeOf(a.id, false), p = a.parentId ? nodeOf(a.parentId, false) : null; if (!x) throw new Error('Child object not found.'); if (a.parentId && !p) throw new Error('Parent object not found.'); reparent(x, p); return nodeInfo(x); }
    case 'scene.create_group': { const g = addGroup(a.name || 'Group'); if (a.position) g.position.copyFromFloats(...a.position); return nodeInfo(g); }
    case 'scene.create_empty': { const e = addEmpty(a.name || 'Empty', a.position || [0, 0, 0]); return nodeInfo(e); }
    case 'scene.list_scenes': return { active: activeScene(), scenes: listScenes() };
    case 'scene.create_scene': return { created: await createScene(a.name), active: activeScene(), scenes: listScenes() };
    case 'scene.duplicate_scene': return { duplicated: await duplicateScene(a.id, a.name), active: activeScene(), scenes: listScenes() };
    case 'scene.delete_scene': return { deleted: await deleteScene(a.id), active: activeScene(), scenes: listScenes() };
    case 'scene.open_scene': return { opened: await openScene(a.id), active: activeScene(), scenes: listScenes() };
    case 'scene.rename_scene': return { renamed: await renameScene(a.id, a.name), active: activeScene(), scenes: listScenes() };
    case 'scene.set_pivot_mode': { if (a.id) { const x = nodeOf(a.id, false); if (!x) throw new Error('Object not found.'); select(x); } if (!['origin','custom','cursor'].includes(a.mode)) throw new Error('Pivot mode must be origin, custom or cursor.'); setPivotMode(a.mode); return { mode: app.pivotMode, selected: app.selected ? nodeInfo(app.selected) : null }; }
    case 'scene.set_custom_pivot': { const x = nodeOf(a.id, false); if (!x) throw new Error('Object not found.'); if (!Array.isArray(a.position) || a.position.length !== 3) throw new Error('position must be [x,y,z].'); select(x); setCustomPivot(x, Vector3.FromArray(a.position)); return { object: x.name, pivotWorld: a.position, mode: app.pivotMode }; }
    case 'scene.set_3d_cursor': { if (!Array.isArray(a.position) || a.position.length !== 3) throw new Error('position must be [x,y,z].'); setCursorPosition(Vector3.FromArray(a.position)); return { cursorPosition: app.cursorPosition }; }
    case 'scene.cursor_to_selection': { if (a.id) { const x = nodeOf(a.id, false); if (!x) throw new Error('Object not found.'); select(x); } cursorToSelection(); return { cursorPosition: app.cursorPosition }; }
    case 'scene.duplicate_array': { const x = nodeOf(a.id, false); if (!x) throw new Error('Object not found.'); return duplicateArray(x, { count: a.count ?? 5, offset: a.offset || [2, 0, 0] }).map(nodeInfo); }
    case 'scene.set_property': {
      const owner = a.id === 'film' ? 'film' : n?.metadata?.id; if (!owner) throw new Error('Object not found.');
      const base = resolveBase(owner, a.sub || ''); if (!base) throw new Error(`Could not resolve property base ${a.sub || '(object)'}`);
      a = { ...a, value: fixValue(base, a.path, a.value) };
      if (a.frame != null) {
        if (typeof a.value === 'number' && Number.isFinite(a.value)) addKey(owner, a.sub || '', a.path, a.frame, a.value, a.interpolation || 'smooth');
        else addValueKey(owner, a.sub || '', a.path, a.frame, a.value);
      } else { setValue(base, a.path, a.value); bus.emit('transform', n); }
      return { id: a.id, sub: a.sub || '', path: a.path, value: a.value, frame: a.frame ?? null };
    }
    case 'model.subdivide': return subdivideMesh(n, a.levels || 1);
    case 'model.recalculate_normals': return recalculateNormals(n);
    case 'model.set_shading': return setShading(n, a.mode);
    case 'model.mirror': { const m = mirrorMesh(n, a.axis || 'x', a.offset ?? 1.5); select(m); return nodeInfo(m); }
    case 'model.apply_transforms': return applyMeshTransforms(n);
    case 'model.mesh_info': return meshSummary(n);
    case 'model.create_prop': { const p = addProp(a.type, { name: a.name, position: a.position, rotation_y: a.rotationY, scale: a.scale, color: a.color, roofColor: a.roofColor, trimColor: a.trimColor, accentColor: a.accentColor, style: a.style, ...(a.options || {}) }); return nodeInfo(p); }
    case 'model.create_props': {
      if (!Array.isArray(a.objects) || !a.objects.length || a.objects.length > 500) throw new Error('objects must contain 1 to 500 prop descriptions.');
      const made = [];
      try { for (const item of a.objects) { if (!item?.type) throw new Error('Every prop needs a type.'); const p = addProp(item.type, { name: item.name, position: item.position || [0,0,0], rotation_y: item.rotationY, scale: item.scale, color: item.color, roofColor: item.roofColor, trimColor: item.trimColor, accentColor: item.accentColor, style: item.style, ...(item.options || {}) }); made.push(p); } }
      catch (error) { made.forEach(p => { try { disposeNode(p); } catch {} }); throw error; }
      return { created: made.length, objects: made.map(nodeInfo) };
    }
    case 'scene.set_colors': {
      const items = Array.isArray(a.items) ? a.items : [{ id: a.id, color: a.color }];
      if (!items.length) throw new Error('Provide at least one {id,color} item.');
      const prepared = items.map(item => {
        const target = nodeOf(item.id, false); if (!target) throw new Error(`Object not found: ${item.id}`);
        const hex = item.color || a.color || '#ffffff';
        if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`Invalid color for ${target.name}: use #RRGGBB.`);
        const meshes = target.getTotalVertices?.() ? [target] : target.getChildMeshes?.(false) || [];
        if (!meshes.length) throw new Error(`${target.name} has no mesh to color.`);
        return { target, meshes, hex };
      });
      const changed = [];
      for (const { target, meshes, hex } of prepared) {
        for (const mesh of meshes) { const mat = ensurePBR(mesh); if (mat) mat.albedoColor = Color3.FromHexString(hex); }
        changed.push({ id: target.metadata?.id, name: target.name, color: hex });
      }
      bus.emit('material-changed'); return { changed };
    }
    case 'model.scatter_props': { const made = scatter(a.type, { count: a.count ?? 10, radius: a.radius ?? 15, center: a.center || [0, 0, 0], min_scale: a.minScale ?? 0.8, max_scale: a.maxScale ?? 1.3 }); return { type: a.type, count: made.length, objects: made.map(nodeInfo) }; }
    case 'model.create_water': { const m = addWater({ size: a.size ?? 60, color: a.color || '#2a6f9e', y: a.y ?? 0.05 }); return nodeInfo(m); }
    case 'model.list_prop_types': return propTypes;
    case 'fx.create_effect': { const x = createFx(a.type); if (a.position) x.position.copyFromFloats(...a.position); if (a.rate != null) x.metadata.opt.rate = a.rate; if (a.speed != null) x.metadata.opt.speed = a.speed; if (a.spread != null) x.metadata.opt.spread = a.spread; updateFx(x); setFxLook(x, { color: a.color, alpha: a.alpha }); return nodeInfo(x); }
    case 'uv.project': return projectUVs(n, a.mode);
    case 'uv.transform': return transformUVs(n, { scaleU: a.scaleU ?? 1, scaleV: a.scaleV ?? 1, offsetU: a.offsetU ?? 0, offsetV: a.offsetV ?? 0, rotate: (a.rotateDeg || 0) * D2R, flipU: !!a.flipU, flipV: !!a.flipV });
    case 'uv.get_layout': return getUVInfo(n);
    case 'material.create': { const m = makeMaterial(a.name, { color: a.color, roughness: a.roughness, metallic: a.metallic }); const target = a.meshId ? nodeOf(a.meshId, false) : n; if (target) target.material = m; return { name: m.name, uniqueId: m.uniqueId, assignedTo: target?.name || null }; }
    case 'material.set_properties': {
      if (!n?.getTotalVertices) throw new Error('Select a mesh first.'); const m = ensurePBR(n); if (!m) throw new Error('Could not create a PBR material.');
      const p = a.properties || {}; for (const [k, v] of Object.entries(p)) {
        if (['albedoColor', 'emissiveColor'].includes(k)) m[k] = Color3.FromHexString(v);
        else if (['roughness','metallic','alpha','emissiveIntensity','environmentIntensity','indexOfRefraction'].includes(k)) m[k] = Number(v);
        else if (k === 'clearCoatIntensity') { m.clearCoat.isEnabled = true; m.clearCoat.intensity = Number(v); }
        else if (k === 'sheenIntensity') { m.sheen.isEnabled = true; m.sheen.intensity = Number(v); }
        else if (k === 'backFaceCulling') { m.backFaceCulling = !!v; m.twoSidedLighting = !v; }
        else throw new Error(`Unsupported material property: ${k}`);
      }
      bus.emit('material-changed', n); return { mesh: n.name, material: m.name, properties: p };
    }
    case 'texture.generate': { const target = a.meshId ? nodeOf(a.meshId, false) : (a.meshId === '' ? null : app.selected); const asset = await generateProceduralTexture({ ...a, mesh: target }); return { id: asset.id, name: asset.name, type: 'image', url: asset.url, assignedTo: target?.name || null }; }
    case 'texture.assign_asset': { const target = a.meshId ? nodeOf(a.meshId, false) : n; if (!target) throw new Error('Target mesh not found.'); assignImage(target, a.slot, a.assetId); return { assigned: a.assetId, mesh: target.name, slot: a.slot }; }
    case 'texture.clear_slot': { const target = a.meshId ? nodeOf(a.meshId, false) : n; if (!target) throw new Error('Target mesh not found.'); clearSlot(target, a.slot); return { cleared: a.slot, mesh: target.name }; }
    case 'asset.list': return [...assets.values()].map(({ id, name, type, mime, blob }) => ({ id, name, type, mime, bytes: blob?.size || 0 }));
    case 'asset.import_image': { const blob = new Blob([decodeBase64(a.base64)], { type: a.mimeType }); const asset = addAsset({ name: a.name, type: 'image', mime: a.mimeType, blob }); return { id: asset.id, name: asset.name, type: asset.type, size: blob.size }; }
    case 'camera.create': { let tgt = a.target; if (typeof tgt === 'string') { const t = nodeOf(tgt, false); if (!t) throw new Error('Target object not found: ' + tgt); t.computeWorldMatrix(true); const p = t.getAbsolutePosition(); tgt = [p.x, p.y + 1, p.z]; } const c = createCamera({ name: a.name, position: a.position, target: tgt, fovDeg: a.fovDeg || 50 }); return nodeInfo(c); }
    case 'camera.activate': { const c = nodeOf(a.id, false); if (kindOf(c) !== 'camera') throw new Error('Camera not found.'); setActiveCamera(c); return { activeCamera: c.name, id: c.metadata.id }; }
    case 'camera.cut': { const c = nodeOf(a.id, false); if (kindOf(c) !== 'camera') throw new Error('Camera not found.'); cutTo(c, a.frame ?? Math.round(app.frame)); return { camera: c.name, frame: a.frame ?? Math.round(app.frame) }; }
    case 'camera.move': { const c = nodeOf(a.id, false); const t = a.targetId ? nodeOf(a.targetId, false) : null; cameraMove(c, a.type, { start: a.start ?? app.frame, length: a.length ?? 72, amount: a.amount ?? 1, target: t }); return { camera: c.name, move: a.type, start: a.start ?? app.frame, length: a.length ?? 72 }; }
    case 'camera.create_from_view': { const c = cameraFromView(); return nodeInfo(c); }
    case 'camera.list_cameras': return cameraNodes().map(c => ({ ...nodeInfo(c), active: c.metadata.id === app.activeCamId }));
    case 'camera.track_target': { const c = nodeOf(a.id, false), t = a.targetId ? nodeOf(a.targetId, false) : null; if (!c || kindOf(c) !== 'camera') throw new Error('Camera not found.'); if (a.targetId && !t) throw new Error('Target object not found.'); setTrackTo(c, t); return { camera: c.name, target: t?.name || null }; }
    case 'camera.list_cuts': return cuts.map(c => ({ frame: c.f, camera: nodeOf(c.cam, false)?.name || c.cam, cameraId: c.cam }));
    case 'camera.remove_cut': return { removed: removeCutNear(a.frame ?? app.frame, a.tolerance ?? 3), cuts: cuts.map(c => ({ ...c })) };
    case 'lighting.create': { const l = createLight(a.type, { name: a.name, position: a.position, color: a.color, intensity: a.intensity }); return nodeInfo(l); }
    case 'lighting.apply_preset': return { applied: applyLighting(a.preset, { keepHdr: a.keepEnvironment !== false, keepFog: a.keepFog !== false && a.keepEnvironment !== false }), hdr: world.hdr, fog: world.fog };
    case 'lighting.create_three_point': { const made = threePoint(a.center || [0, 1, 0]); return { lights: made.map(nodeInfo), count: made.length }; }
    case 'lighting.list_presets': return Object.keys(LIGHTING_PRESETS).map(name => ({ name, settings: LIGHTING_PRESETS[name] }));
    case 'world.get_settings': return { ...world, hdrLoaded: !!world.hdr, gridVisible: world.gridOn !== false };
    case 'world.set_sky': setSky(a.top || world.skyTop, a.bottom || world.skyBottom); return { skyTop: world.skyTop, skyBottom: world.skyBottom, hdr: world.hdr };
    case 'world.set_fog': setFog(a.enabled === false ? null : { color: a.color || '#a8b5c4', near: a.near ?? 10, far: a.far ?? 100 }); return { fog: world.fog };
    case 'world.set_ambient': { if (a.intensity != null) world.ambient = Math.max(0, Math.min(5, Number(a.intensity))); if (a.skyColor) world.ambientSky = a.skyColor; if (a.groundColor) world.ambientGround = a.groundColor; if (a.environmentIntensity != null) world.envIntensity = Math.max(0, Math.min(5, Number(a.environmentIntensity))); const { applyWorld } = await import('../engine/environment.js'); applyWorld(); return { ambient: world.ambient, skyColor: world.ambientSky, groundColor: world.ambientGround, environmentIntensity: world.envIntensity }; }
    case 'world.clear_hdri': clearHDR(); return { hdr: false };
    case 'world.toggle_grid': return { visible: toggleGrid() };
    case 'film.get_settings': return { film: { ...app.film }, effects: { ...app.fx }, qualityMbps: app.quality, resolution: app.res };
    case 'film.set_properties': { const allowed = new Set(['fade','exposure','contrast','warm','sat','bars','vig','grain','aber','bloom','bloomThreshold','dofFocus','dofFStop','dofFocal']); for (const [k,v] of Object.entries(a.properties || {})) { if (!allowed.has(k)) throw new Error(`Unsupported film property: ${k}`); const num = Number(v); if (!Number.isFinite(num)) throw new Error(`Film property ${k} must be numeric`); app.film[k] = num; } applyFilm(); bus.emit('film'); return { film: { ...app.film } }; }
    case 'film.apply_grade': return { applied: applyGrade(a.grade), film: { ...app.film } };
    case 'film.set_dof': setDOF(!!a.enabled); if (a.focus != null) app.film.dofFocus = Number(a.focus); if (a.fStop != null) app.film.dofFStop = Number(a.fStop); if (a.focalLength != null) app.film.dofFocal = Number(a.focalLength); applyFilm(); bus.emit('film'); return { enabled: app.fx.dof, focus: app.film.dofFocus, fStop: app.film.dofFStop, focalLength: app.film.dofFocal };
    case 'film.set_vfx': { if (a.showInEditor !== undefined) setEditorVfx(!!a.showInEditor); const fx = setVfxOptions(a); return { showInEditor: app.editFx, effects: fx }; }
    case 'film.set_ssao': setSSAO(!!a.enabled); return { enabled: app.fx.ssao };
    case 'film.reset': resetFilm(); return { film: { ...app.film } };
    case 'animation.set_frame': go(a.frame); return { frame: app.frame };
    case 'animation.play': play(); return { playing: app.playing };
    case 'animation.pause': pause(); return { playing: app.playing };
    case 'animation.set_range': setRange(a.start, a.end); return { start: app.start, end: app.end, durationSeconds: (app.end - app.start + 1) / app.fps };
    case 'animation.set_fps': setFps(a.fps); return { fps: app.fps };
    case 'animation.keyframe_set': {
      const owner = a.id === 'film' ? 'film' : nodeOf(a.id, false)?.metadata?.id; if (!owner) throw new Error('Object not found.');
      const base = resolveBase(owner, a.sub || ''); if (!base) throw new Error(`Could not resolve property base ${a.sub || '(object)'}.`);
      const value = a.value === undefined ? getValue(base, a.path) : fixValue(base, a.path, a.value);
      const t = typeof value === 'number' && Number.isFinite(value) ? addKey(owner, a.sub || '', a.path, a.frame ?? app.frame, value, a.interpolation || 'smooth') : addValueKey(owner, a.sub || '', a.path, a.frame ?? app.frame, value);
      return t;
    }
    case 'animation.keyframe_set_many': {
      if (!Array.isArray(a.keys) || !a.keys.length || a.keys.length > 2000) throw new Error('keys must contain 1 to 2000 keyframe descriptions.');
      const prepared = a.keys.map(k => {
        const owner = k.id === 'film' ? 'film' : nodeOf(k.id, false)?.metadata?.id; if (!owner) throw new Error(`Object not found: ${k.id}`);
        const base = resolveBase(owner, k.sub || ''); if (!base) throw new Error(`Could not resolve property base ${k.sub || '(object)'}.`);
        const value = k.value === undefined ? getValue(base, k.path) : fixValue(base, k.path, k.value);
        const numeric = typeof value === 'number';
        if (numeric && !Number.isFinite(value)) throw new Error(`${k.path} must be a finite number.`);
        if (!numeric && typeof value !== 'string' && typeof value !== 'boolean' && value !== null) throw new Error(`${k.path} must be a number, string, boolean or null.`);
        const interpolation = k.interpolation || (numeric ? 'smooth' : 'step');
        if (!INTERPS.includes(interpolation)) throw new Error(`Interpolation must be one of: ${INTERPS.join(', ')}.`);
        if (!numeric && interpolation !== 'step') throw new Error('Text, boolean and other discrete keys must use step interpolation.');
        return { owner, sub: k.sub || '', path: k.path, frame: Math.round(k.frame ?? app.frame), value, interpolation };
      });
      // Validate every target track type before writing the first key, so a mixed-type
      // request cannot leave a partially updated animation after a later conflict.
      const groups = new Map();
      for (const k of prepared) {
        const id = `${k.owner}|${k.sub}|${k.path}`, type = k.value === null ? 'null' : typeof k.value;
        if (groups.has(id) && groups.get(id) !== type) throw new Error(`Batch contains mixed value types for ${k.path}.`);
        groups.set(id, type);
      }
      for (const k of prepared) {
        const existing = tracksOf(k.owner).find(t => t.sub === k.sub && t.path === k.path);
        if (existing?.k.length) {
          const oldType = existing.k[0].v === null ? 'null' : typeof existing.k[0].v;
          if (oldType !== groups.get(`${k.owner}|${k.sub}|${k.path}`)) throw new Error(`Track ${k.path} already contains ${oldType} keys; remove them before writing a different value type.`);
        }
      }
      const result = [];
      for (const k of prepared) { const t = typeof k.value === 'number' && Number.isFinite(k.value) ? addKey(k.owner, k.sub, k.path, k.frame, k.value, k.interpolation) : addValueKey(k.owner, k.sub, k.path, k.frame, k.value); result.push({ ...k, interpolation: t?.k.find(x => x.f === k.frame)?.i || 'step' }); }
      return { created: result.length, keys: result };
    }
    case 'animation.keyframe_delete': { const owner = a.id === 'film' ? 'film' : nodeOf(a.id, false)?.metadata?.id; if (!owner) throw new Error('Object not found.'); return { deleted: removeKeyAt(owner, a.sub || '', a.path, a.frame ?? app.frame) }; }
    case 'animation.keyframe_list': { const owner = a.id ? (a.id === 'film' ? 'film' : nodeOf(a.id, false)?.metadata?.id) : null; return allTracks().filter(t => !owner || t.owner === owner); }
    case 'animation.get_property_value': { const owner = a.id === 'film' ? 'film' : nodeOf(a.id, false)?.metadata?.id; if (!owner) throw new Error('Object not found.'); const base = resolveBase(owner, a.sub || ''); if (!base) throw new Error(`Could not resolve property base ${a.sub || '(object)'}`); return { id: a.id, sub: a.sub || '', path: a.path, frame: app.frame, value: getValue(base, a.path) }; }
    case 'animation.key_selected': { const target = a.id ? nodeOf(a.id, false) : app.selected; if (!target) throw new Error('Select an object first.'); ['position','rotation','scaling'].forEach(path => ['x','y','z'].forEach(axis => addKey(target.metadata.id, '', `${path}.${axis}`))); return { keyed: target.name, frame: app.frame }; }
    case 'animation.save_clip': { const x = nodeOf(a.id, false); if (!x) throw new Error('Clip source object or rig not found.'); saveClip(x, a.name); return { saved: a.name, clips: clipNames() }; }
    case 'animation.apply_clip': { const x = nodeOf(a.id, false); if (!x) throw new Error('Clip target object or rig not found.'); applyClip(x, a.name, a.frame ?? app.frame, { loops: a.loops ?? 1 }); return { applied: a.name, target: x.name, frame: a.frame ?? app.frame, loops: a.loops ?? 1 }; }
    case 'animation.delete_clip': deleteClip(a.name); return { deleted: a.name, clips: clipNames() };
    case 'animation.list_clips': return { saved: clipNames(), imported: importedClips.map(c => ({ id: c.id, name: c.name, root: c.root, from: c.from, to: c.to })) };
    case 'animation.generate_walk_cycle': { const x = nodeOf(a.id, false); if (!x) throw new Error('Character root not found.'); walkCycle(x, { start: a.start ?? app.frame, steps: a.steps ?? 4, stepFrames: a.stepFrames ?? 12, swing: a.swing ?? 0.7, bob: a.bob ?? 0.04 }); return { keyed: x.name, start: a.start ?? app.frame, steps: a.steps ?? 4 }; }
    case 'animation.play_imported_clip': { const c = importedClips.find(c => c.id === a.id || c.name === a.name); if (!c) throw new Error('Imported animation clip not found. Use animation.list_clips first.'); playImported(c, a.loop !== false); return { playing: c.name, loop: a.loop !== false }; }
    case 'rig.create_armature': { const r = createArmature(a.name); return { armature: nodeInfo(r.armature || r), bones: allBones().map(b => ({ id: b.metadata.id, name: b.name })) }; }
    case 'rig.auto_rig': { const target = n; if (!target) throw new Error('Select a character root.'); await autoRigCharacter(target); const bones = target.getDescendants(false).filter(isBone).map(b => ({ id: b.metadata?.id, name: b.name })); return { rigged: target.name, boneCount: bones.length, bones }; }
    case 'rig.list_bones': return allBones().map(b => ({ id: b.metadata.id, name: b.name, parentId: b.parent?.metadata?.id || null, position: b.position.asArray(), rotationDeg: b.rotation.asArray().map(v => v * R2D) }));
    case 'rig.add_bone': { const rig = rigs.get(a.rigId) || rigOf(nodeOf(a.parentId, false)); if (!rig) throw new Error('Rig not found. Provide rigId or a parent bone from a rig.'); const parent = a.parentId ? nodeOf(a.parentId, false) : rig.armature; if (a.parentId && !parent) throw new Error('Parent bone not found.'); const b = addBone(rig, { name: a.name || 'Bone', parent, position: a.position || [0, 1, 0], visualLengthWorld: a.length }); return nodeInfo(b); }
    case 'rig.add_child_bone': { const p = nodeOf(a.id, false); if (!p) throw new Error('Parent bone not found.'); return nodeInfo(addChildBone(p, a.length)); }
    case 'rig.add_sibling_bone': { const p = nodeOf(a.id, false); if (!p) throw new Error('Reference bone not found.'); return nodeInfo(addSiblingBone(p)); }
    case 'rig.set_bone_length': { const b = nodeOf(a.id, false); if (!b) throw new Error('Bone not found.'); setBoneLength(b, Number(a.length)); return { bone: b.name, length: boneLength(b) }; }
    case 'rig.rename_bone': { const b = nodeOf(a.id, false); if (!b) throw new Error('Bone not found.'); renameBone(b, a.name); return nodeInfo(b); }
    case 'rig.bind_mesh': { const mesh = nodeOf(a.meshId, false), arm = rigs.get(a.rigId) || rigOf(nodeOf(a.rigId, false)); if (!mesh?.getTotalVertices) throw new Error('Mesh not found.'); if (!arm) throw new Error('Armature not found.'); bindMesh(mesh, arm, { power: a.power ?? 3, influences: a.influences ?? 3 }); return { mesh: mesh.name, rig: arm.name, bones: arm.skeleton.bones.length }; }
    case 'rig.unbind_mesh': { const mesh = nodeOf(a.meshId, false); if (!mesh?.getTotalVertices) throw new Error('Mesh not found.'); unbindMesh(mesh); return { mesh: mesh.name, unbound: true }; }
    case 'rig.normalize_weights': { const mesh = nodeOf(a.meshId, false); if (!mesh?.skeleton) throw new Error('Select a skinned mesh.'); normalizeWeights(mesh); return { mesh: mesh.name, normalized: true }; }
    case 'rig.smooth_weights': { const mesh = nodeOf(a.meshId, false); if (!mesh?.skeleton) throw new Error('Select a skinned mesh.'); smoothWeights(mesh, a.passes ?? 1); return { mesh: mesh.name, passes: a.passes ?? 1 }; }
    case 'rig.create_ik': { const tip = nodeOf(a.tipId, false); if (!tip) throw new Error('Tip bone not found.'); const chain = createIK(tip, a.length ?? 3); return { ...chain, tipName: tip.name }; }
    case 'rig.remove_ik': { const i = a.tipId ? iks.findIndex(c => c.tip === nodeOf(a.tipId, false)?.metadata?.id) : Number(a.index); if (i < 0 || i >= iks.length) throw new Error('IK chain not found.'); removeIK(i); return { removed: true, remaining: iks.length }; }
    case 'rig.flip_ik': { const i = Number(a.index); const chain = iks[i]; if (!chain) throw new Error('IK chain index not found.'); flipIK(chain); return { index: i, flip: chain.flip }; }
    case 'rig.bake_ik_to_fk': { const i = Number(a.index); const chain = iks[i]; if (!chain) throw new Error('IK chain index not found.'); await bakeToFK(chain, a.step ?? 1); return { baked: true, index: i, step: a.step ?? 1 }; }
    case 'rig.reset_pose': resetPose(boneScope(a.id)); return { reset: true, bones: boneScope(a.id)?.length ?? allBones().length };
    case 'rig.capture_rest_pose': captureRest(boneScope(a.id)); return { captured: true, bones: boneScope(a.id)?.length ?? allBones().length };
    case 'rig.key_pose': keyPose(boneScope(a.id)); return { keyed: true, frame: app.frame, bones: boneScope(a.id)?.length ?? allBones().length };
    case 'rig.mirror_pose': mirrorPose(boneScope(a.id)); return { mirrored: true, bones: boneScope(a.id)?.length ?? allBones().length };
    case 'rig.set_xray': setXray(!!a.enabled); return { xray: app.xray };
    case 'wardrobe.list_items': return { slots: Wd.SLOTS.map(x => ({ id: x.id, name: x.name, group: x.group })), items: Wd.listItems(a.slot, a.gender || 'all') };
    case 'wardrobe.list_outfits': return Wd.listOutfits(a.gender || 'all');
    case 'wardrobe.list_skins': return Wd.SKINS.map(([name, color]) => ({ name, color }));
    case 'wardrobe.get': { const r = Wd.rootOf(wdFor(a.id)); if (!r) throw new Error('No default character found.'); Wd.ensureState(r); return Wd.describe(r); }
    case 'wardrobe.equip': { const d = Wd.equip(wdFor(a.id), a.slot, a.item === undefined ? null : a.item, a.colors, { key: a.frame !== undefined, frame: a.frame ?? app.frame }); go(app.frame); return d; }
    case 'wardrobe.unequip': { const d = Wd.unequip(wdFor(a.id), a.slot, { key: a.frame !== undefined, frame: a.frame ?? app.frame }); go(app.frame); return d; }
    case 'wardrobe.set_color': { const d = Wd.setColor(wdFor(a.id), a.slot, a.index ?? 1, a.color, { key: a.frame !== undefined, frame: a.frame ?? app.frame }); go(app.frame); return d; }
    case 'wardrobe.set_offset': { const d = Wd.setOffset(wdFor(a.id), a.slot, a, { key: a.frame !== undefined, frame: a.frame ?? app.frame }); go(app.frame); return d; }
    case 'wardrobe.set_skin': { const d = Wd.setSkin(wdFor(a.id), a.color || '', { key: a.frame !== undefined, frame: a.frame ?? app.frame }); go(app.frame); return d; }
    case 'wardrobe.apply_outfit': { const o = a.outfit || (a.slots ? { slots: a.slots, skin: a.skin, clear: a.clear } : null); if (!o) throw new Error('Give outfit (id from wardrobe.list_outfits) or slots.'); const d = Wd.applyOutfit(wdFor(a.id), o, { key: a.frame !== undefined, frame: a.frame ?? app.frame }); go(app.frame); return d; }
    case 'wardrobe.animate': { const d = Wd.animateOutfit(wdFor(a.id), a.steps); go(app.frame); return d; }
    case 'wardrobe.clear': { const d = Wd.clearAll(wdFor(a.id), { key: a.frame !== undefined, frame: a.frame ?? app.frame }); go(app.frame); return d; }
    case 'wardrobe.refit': return Wd.refit(wdFor(a.id));
    case 'wardrobe.preview': { const it = Wd.itemById(a.item); if (!it) throw new Error('Unknown item. Use wardrobe.list_items.'); const cols = Wd.defaultColors(it).map((c, i) => a.colors?.[i] || c); return { __imageDataUrl: renderThumb(it, cols, 256).toDataURL('image/png'), name: it.name }; }
    case 'face.list_presets': { const q = String(a.query || '').toLowerCase(); return Face.allPresets().filter(p => (!a.category || p.cat.toLowerCase() === String(a.category).toLowerCase()) && (!q || (p.id + ' ' + p.name + ' ' + p.cat).toLowerCase().includes(q))).map(p => ({ id: p.id, name: p.name, category: p.cat, eyes: p.eye, brows: p.brow, mouth: p.mouth, effects: Object.keys(p.fx || {}).filter(k => p.fx[k] > 0) })); }
    case 'face.list_options': return { categories: Face.PRESET_CATEGORIES, eyeStyles: Object.entries(Face.EYES).map(([id, d]) => ({ id, label: d.label })), browStyles: Object.entries(Face.BROWS).map(([id, d]) => ({ id, label: d.label })), mouthStyles: Object.entries(Face.MOUTHS).map(([id, d]) => ({ id, label: d.label })), effects: Face.EFFECT_ORDER.map(id => ({ control: 'fx.' + id, label: Face.EFFECTS[id].label, range: [0, 1.5] })),
      poseControls: Face.PARAMS.map(p => ({ control: p.key, group: p.group, label: p.label, range: [p.min, p.max], default: 0, description: p.desc })), strengthControls: Face.STRENGTH_PARAMS.map(p => ({ control: p.key, range: [0, 2], default: 1, description: p.desc })), otherControls: Face.EXTRA_PARAMS.map(p => ({ control: p.key, range: [p.min, p.max], description: p.desc })), colorControls: ['ink', 'iris', 'accent'], keyGroups: Object.keys(Face.KEY_GROUPS).concat('all'),
      note: 'Pose controls are ADJUSTMENTS added on top of the face (0 = as designed). Numeric controls blend between keys; style/colour controls are step keys.' };
    case 'face.get': { const f = faceFor(a.id); return Face.faceInfo(f); }
    case 'face.apply': { const f = faceFor(a.id, a.preset); const key = a.frame !== undefined; if (a.preset) Face.applyPreset(f, a.preset, { keepAdjustments: !!a.keepAdjustments, key, frame: a.frame ?? app.frame, interp: a.interp }); if (a.strength !== undefined) Face.setControl(f, 'strength', a.strength, { key, frame: a.frame ?? app.frame, interp: a.interp }); go(app.frame); return { face: f.name, preset: f.metadata.face.style, keyedAt: key ? a.frame : null }; }
    case 'face.set': { const f = faceFor(a.id, 'smile'); const v = { ...(a.params || {}) }; for (const k of ['eyeStyle', 'browStyle', 'mouthStyle', 'ink', 'iris', 'accent']) if (a[k] !== undefined) v[k] = a[k]; for (const [e, x] of Object.entries(a.effects || {})) v['fx.' + e] = x; const key = !!a.key || a.frame !== undefined; Face.setControls(f, v, { key, frame: a.frame ?? app.frame, interp: a.interp }); go(app.frame); return { face: f.name, set: Object.keys(v), keyedAt: key ? (a.frame ?? app.frame) : null }; }
    case 'face.key': { const f = faceFor(a.id); const n2 = Face.keyControls(f, a.controls || a.group || 'all', a.frame ?? app.frame, { interp: a.interp }); return { face: f.name, controlsKeyed: n2, frame: a.frame ?? app.frame }; }
    case 'face.animate': { const f = faceFor(a.id, 'smile'); const c = Face.animateFace(f, a.keys || []); go(app.frame); return { face: f.name, keysWritten: c, tracks: Face.faceInfo(f).tracks.map(t => t.control) }; }
    case 'face.remove': { Face.removeFace(faceFor(a.id)); return { removed: true }; }
    case 'face.refit': { Face.refitFace(faceFor(a.id)); return { refit: true }; }
    case 'face.randomize': { const f = faceFor(a.id, 'smile'); return Face.randomizeFace(f, a.seed); }
    case 'face.save_preset': { const f = faceFor(a.id); return { saved: Face.saveAsPreset(f, a.name) }; }
    case 'face.delete_preset': Face.deletePreset(a.id); return { deleted: a.id };
    case 'face.preview': { const ids = a.presets?.length ? a.presets : null, size = Math.max(64, Math.min(512, a.size || 256)); let cv;
      if (ids) { const cols = Math.min(ids.length, a.columns || 4), rows2 = Math.ceil(ids.length / cols); cv = document.createElement('canvas'); cv.width = cols * size; cv.height = rows2 * size; const cx = cv.getContext('2d'); ids.forEach((id, i) => { if (!Face.getPreset(id)) throw new Error(`Unknown face preset ${id}`); cx.drawImage(Face.renderPreview(id, size), (i % cols) * size, Math.floor(i / cols) * size); }); }
      else cv = Face.renderPreview(faceFor(a.id).metadata.face, size);
      return { __imageDataUrl: cv.toDataURL('image/png'), name: ids ? ids.join(', ') : 'current face' }; }
    case 'expression.apply': { const target = n; if (!target) throw new Error('Select a character or face mesh.'); return { targetsUpdated: applyExpression(target, a.name, a.amount ?? 1) }; }
    case 'expression.key': { const target = n; if (!target) throw new Error('Select a character or face mesh.'); keyExpression(target, a.name, a.frame ?? app.frame, a.amount ?? 1); return { keyed: a.name, frame: a.frame ?? app.frame }; }
    case 'expression.list': return expressionLibrary();
    case 'expression.list_morphs': { const root = a.id ? nodeOf(a.id, false) : null; if (a.id && !root) throw new Error('Object not found.'); return targetsOf(root).map(t => ({ meshId: t.mesh.metadata?.id, mesh: t.mesh.name, index: t.index, name: t.name, influence: t.target.influence })); }
    case 'expression.save': { const x = nodeOf(a.id, false); if (!x) throw new Error('Character root not found.'); return { saved: saveExpression(x, a.name), library: expressionLibrary() }; }
    case 'expression.delete': deleteExpression(a.name); return { deleted: a.name, library: expressionLibrary() };
    case 'expression.reset': { const root = a.id ? nodeOf(a.id, false) : null; if (a.id && !root) throw new Error('Object not found.'); resetMorphs(root); return { reset: true, affectedMeshes: morphMeshes(root).length }; }
    case 'expression.key_all_morphs': { const root = a.id ? nodeOf(a.id, false) : null; if (a.id && !root) throw new Error('Object not found.'); keyAllMorphs(root, a.frame ?? app.frame); return { keyed: true, frame: a.frame ?? app.frame, morphCount: targetsOf(root).length }; }
    case 'title.layout': { const t = nodeOf(a.id); if (!t) throw new Error('Title card not found.'); return { id: t.metadata.id, ...setCardBox(t, a) }; }
    case 'fx.set_appearance': { const x = nodeOf(a.id); if (!x) throw new Error('Effect not found.'); return { id: x.metadata.id, ...setFxLook(x, { color: a.color, alpha: a.alpha }) }; }
    case 'title.add': { const cam = a.cameraId || a.camera; if (cam && !nodeOf(cam, false)) throw new Error('Camera not found: ' + cam); const t = addTitle({ ...a, camera: cam ? nodeOf(cam, false).metadata.id : undefined, start: a.startFrame ?? a.start, end: a.endFrame ?? a.end }); return nodeInfo(t); }
    case 'audio.import': { const blob = new Blob([decodeBase64(a.base64)], { type: a.mimeType }); const f = new File([blob], a.name, { type: a.mimeType }); const clip = await addAudioFile(f); return { id: clip.id, name: clip.name, start: clip.start, duration: clip.duration }; }
    case 'audio.list_clips': return audioClips.map(({ buffer, peaks, ...c }) => c);
    case 'audio.remove_clip': removeAudio(a.id); return { removed: a.id };
    case 'audio.split_clip': { const c = audioClips.find(c => c.id === a.id); if (!c) throw new Error('Audio clip not found.'); const x = splitAudio(c, a.frame ?? app.frame); return { id: x.id, name: x.name, start: x.start, end: clipEnd(x) }; }
    case 'audio.duplicate_clip': { const c = audioClips.find(c => c.id === a.id); if (!c) throw new Error('Audio clip not found.'); const x = duplicateAudio(c); return { id: x.id, name: x.name, start: x.start, end: clipEnd(x) }; }
    case 'audio.update_clip': { const c = audioClips.find(c => c.id === a.id); if (!c) throw new Error('Audio clip not found.'); const allowed = ['start','inPoint','outPoint','volume','pitch','speed','fadeIn','fadeOut','mute','name']; for (const [k,v] of Object.entries(a.properties || {})) { if (!allowed.includes(k)) throw new Error(`Unsupported audio property: ${k}`); c[k] = v; } bus.emit('audio'); const { buffer, peaks, ...summary } = c; return summary; }
    case 'sequencer.add_overlay': { const c = addOverlay(a.assetId, a.start ?? app.frame, a.frames ?? app.fps * 3); return c; }
    case 'sequencer.list_overlays': return overlays.map(c => ({ ...c }));
    case 'sequencer.remove_overlay': removeOverlay(a.id); return { removed: a.id };
    case 'sequencer.split_overlay': { const c = overlays.find(c => c.id === a.id); if (!c) throw new Error('Overlay clip not found.'); return splitOverlay(c, a.frame ?? app.frame); }
    case 'sequencer.duplicate_overlay': { const c = overlays.find(c => c.id === a.id); if (!c) throw new Error('Overlay clip not found.'); return duplicateOverlay(c); }
    case 'sequencer.reorder_overlay': { const c = overlays.find(c => c.id === a.id); if (!c) throw new Error('Overlay clip not found.'); reorderOverlay(c, a.direction === 'up' ? -1 : 1); return overlays.map(x => ({ ...x })); }
    case 'render.capture_frame': return { __imageDataUrl: await captureFrameDataURL(a.frame ?? app.frame, { includeHelpers: !!a.includeHelpers }), name: `${app.projectName}-frame-${a.frame ?? app.frame}.png` };
    case 'render.storyboard': return { __imageDataUrl: await captureStoryboardDataURL(a), name: `${app.projectName}-storyboard.png` };
    case 'render.request_video': return requestVideo(a);
    case 'render.export_summary': return { ...exportSummary(a), presets: Object.fromEntries(Object.entries(EXPORT_PRESETS).map(([k, v]) => [k, `${v.w}x${v.h}`])) };
    case 'render.export_status': return exportStatus(a.jobId);
    case 'render.cancel_export': return cancelExport(a.jobId);
    case 'render.list_recoverable_exports': return listRecoverableExports();
    case 'render.resume_export': return resumeExport(a.jobId);
    case 'render.discard_export_checkpoint': return discardExportCheckpoint(a.jobId);
    case 'render.export_png_sequence': return { __blob: await renderPNGSequenceBlob(), name: `${app.projectName}-frames.zip`, mime: 'application/zip' };
    case 'render.export_video': return requestVideo({ ...a, preset: a.preset || 'standard' });
    case 'render.get_settings': return { resolution: app.res, qualityMbps: app.quality, fps: app.fps, frameRange: [app.start, app.end] };
    case 'render.set_settings': { if (a.width != null || a.height != null) { const w = Number(a.width ?? app.res[0]), h = Number(a.height ?? app.res[1]); if (!(w >= 160 && w <= 7680 && h >= 90 && h <= 4320)) throw new Error('Render resolution must be between 160×90 and 7680×4320.'); app.res = [Math.round(w), Math.round(h)]; } if (a.qualityMbps != null) { const q = Number(a.qualityMbps); if (!(q >= 1 && q <= 60)) throw new Error('Video quality must be 1–60 Mbps.'); app.quality = q; } if (a.fps != null) setFps(a.fps); bus.emit('range'); return { resolution: app.res, qualityMbps: app.quality, fps: app.fps }; }
    case 'library.status': return { sketchfab: (s => ({ ...s, canImport: s.hasApiToken || s.hasDownloadToken, auth: s.hasDownloadToken ? 'oauth-download-token' : s.hasApiToken ? 'api-token' : 'none', note: s.hasApiToken && !s.hasDownloadToken ? 'API token only: search works; page-URL downloads need an OAuth download token (imports of downloadable models can still work).' : undefined }))(sketchfabStatus()), polyhaven: { available: true, types: ['hdris','models','textures'], apiProxyConfigured: !!baseURL } };
    case 'library.sketchfab_connect': await sfConnect(a.apiToken); return { ...sketchfabStatus() };
    case 'library.sketchfab_set_oauth_token': return await sfSetDownloadToken(a.oauthAccessToken);
    case 'library.sketchfab_disconnect': sfDisconnect(); return { disconnected: true };
    case 'library.search_sketchfab': { const r = await sfSearch(a.query || '', null, a.sortBy || '-relevance'); return { results: r.items.slice(0, Math.max(1, Math.min(24, a.limit ?? 12))).map(x => ({ ...x, thumbnailUrl: x.thumb, page: x.page })), count: r.items.length, next: r.next, note: 'Use library.preview_thumbnail with a result thumbnailUrl before importing. Imports try the connected API token first; a previously saved OAuth token is only a fallback.' }; }
    case 'library.get_sketchfab_model': return await sfGetModel(a.modelId);
    case 'library.get_polyhaven_asset': return await phGetAssetInfo(a.assetId, a.type || 'models');
    case 'library.get_polyhaven_files': return await phGetFiles(a.assetId);
    case 'library.refresh_polyhaven': return phClearCache(a.type);
    case 'library.search_polyhaven': { const all = await phList(a.type || 'models'), found = phFilter(all, a.query || ''), limit = Math.max(1, Math.min(50, a.limit ?? 20)); return { source: 'Poly Haven', type: a.type || 'models', license: 'CC0', totalMatches: found.length, results: found.slice(0, limit).map(x => ({ ...x, thumbnailUrl: x.thumb, page: `https://polyhaven.com/a/${x.id}` })), attribution: 'Powered by Poly Haven · https://polyhaven.com' }; }
    case 'library.import_polyhaven_asset': { const type = a.type || 'models'; if (type === 'textures') { const list = await phList('textures'), item = list.find(x => x.id === a.assetId); if (!item) throw new Error('Poly Haven texture not found in the current asset index. Search first.'); const target = a.meshId ? nodeOf(a.meshId, false) : null; if (a.meshId && !target) throw new Error('Target mesh not found.'); return await phTexture(item, a.resolution || '2k', target); } if (!['models','hdris'].includes(type)) throw new Error('Asset type must be models, hdris or textures.'); const list = await phList(type), item = list.find(x => x.id === a.assetId); if (!item) throw new Error('Poly Haven asset not found in the current asset index. Search first.'); const root = await addToScene(item, { res: a.resolution || '1k', at: a.position }); return root ? nodeInfo(root) : { applied: item.name, type: 'hdri', environment: world.hdr }; }
    case 'library.import_sketchfab_url': await importLibraryUrl(a.url); return { imported: a.url, selected: app.selected ? nodeInfo(app.selected) : null };
    case 'library.import_model_url': { const root = await importModelUrl(a.url); return nodeInfo(root); }
    case 'project.get_data': return serializeProject();
    case 'project.export': return { __blob: await exportProjectBlob(), name: `${app.projectName}.blendr`, mime: 'application/zip' };
    case 'ui.list_controls': await new Promise(resolve => requestAnimationFrame(() => resolve())); return listUIControls({ query: a.query || '', group: a.group || '', tab: a.tab || '', type: a.type || '', includeHidden: a.includeHidden !== false, limit: a.limit ?? 500 });
    case 'ui.inspect_control': { const { info } = getUIControl(a.controlId); return info; }
    case 'ui.set_control': return setUIControl(a.controlId, a.value);
    case 'ui.click_control': return clickUIControl(a.controlId);
    case 'graph.list_curves': {
      const owner = a.id ? (a.id === 'film' ? 'film' : nodeOf(a.id, false)?.metadata?.id) : app.selected?.metadata?.id;
      if (a.id && !owner) throw new Error(`Object or track owner not found: ${a.id}`);
      const list = allTracks().filter(t => !owner || t.owner === owner);
      return list.map(t => ({ id: t.id, owner: t.owner, ownerName: t.owner === 'film' ? 'Film / Post Processing' : nodeOf(t.owner, false)?.name || t.owner, sub: t.sub, path: t.path, valueType: t.k[0] ? typeof t.k[0].v : 'unknown', keys: t.k.map(k => ({ frame: k.f, value: k.v, interpolation: k.i || 'smooth' })), currentValue: evaluateValue(t, app.frame) }));
    }
    case 'graph.evaluate_curve': {
      const owner = a.id === 'film' ? 'film' : nodeOf(a.id, false)?.metadata?.id;
      if (!owner) throw new Error(`Object or track owner not found: ${a.id}`);
      const t = allTracks().find(x => x.owner === owner && x.sub === (a.sub || '') && x.path === a.path);
      if (!t) throw new Error(`Curve not found: ${owner}|${a.sub || ''}|${a.path}`);
      const from = Math.max(0, Math.round(a.from ?? app.start)), to = Math.max(from, Math.round(a.to ?? app.end));
      const count = Math.max(2, Math.min(1000, Math.round(a.samples ?? 100)));
      return { owner, sub: t.sub, path: t.path, keys: t.k.map(k => ({ frame: k.f, value: k.v, interpolation: k.i || 'smooth' })), samples: Array.from({ length: count }, (_, i) => { const frame = from + (to - from) * i / (count - 1); return { frame, value: evaluateValue(t, frame) }; }) };
    }
    case 'graph.add_keyframe': {
      const owner = a.id === 'film' ? 'film' : nodeOf(a.id, false)?.metadata?.id;
      if (!owner) throw new Error(`Object or track owner not found: ${a.id}`);
      const base = resolveBase(owner, a.sub || ''); if (!base) throw new Error(`Could not resolve property base ${a.sub || '(object)'}.`);
      const value = a.value === undefined ? getValue(base, a.path) : fixValue(base, a.path, a.value);
      const frame = Math.round(a.frame ?? app.frame);
      const numeric = typeof value === 'number' && Number.isFinite(value);
      const interpolation = a.interpolation || (numeric ? 'smooth' : 'step');
      if (!INTERPS.includes(interpolation)) throw new Error(`Interpolation must be one of: ${INTERPS.join(', ')}.`);
      if (!numeric && interpolation !== 'step') throw new Error('Text, boolean and other discrete keys must use step interpolation.');
      const track = typeof value === 'number' && Number.isFinite(value) ? addKey(owner, a.sub || '', a.path, frame, value, interpolation) : addValueKey(owner, a.sub || '', a.path, frame, value);
      if (!track) throw new Error('Could not create a keyframe for this property.');
      return { owner, sub: a.sub || '', path: a.path, frame, value, interpolation: track.k.find(k => k.f === frame)?.i || 'step' };
    }
    case 'graph.update_keyframe': {
      const owner = a.id === 'film' ? 'film' : nodeOf(a.id, false)?.metadata?.id;
      if (!owner) throw new Error(`Object or track owner not found: ${a.id}`);
      const t = allTracks().find(x => x.owner === owner && x.sub === (a.sub || '') && x.path === a.path);
      if (!t) throw new Error('Curve not found. Call graph.list_curves first.');
      const key = t.k.find(k => k.f === Math.round(a.frame)); if (!key) throw new Error(`No keyframe exists at frame ${a.frame}.`);
      const targetFrame = a.newFrame == null ? key.f : Math.max(0, Math.round(a.newFrame));
      if (targetFrame !== key.f && t.k.some(k => k !== key && k.f === targetFrame)) throw new Error(`A keyframe already exists at frame ${targetFrame}.`);
      if (a.value !== undefined) {
        if (typeof key.v === 'number' && (typeof a.value !== 'number' && !(typeof a.value === 'string' && a.value.trim() !== '' && Number.isFinite(Number(a.value))))) throw new Error('Numeric curve values must be finite numbers.');
        if (typeof key.v !== 'number' && typeof a.value !== typeof key.v) throw new Error(`This is a ${typeof key.v} discrete curve; the replacement value must have the same type.`);
        key.v = typeof key.v === 'number' ? Number(a.value) : a.value;
      }
      if (a.newFrame != null) key.f = targetFrame;
      if (a.interpolation != null) {
        if (!INTERPS.includes(a.interpolation)) throw new Error(`Interpolation must be one of: ${INTERPS.join(', ')}.`);
        if (typeof key.v !== 'number' && a.interpolation !== 'step') throw new Error('Text, boolean and other discrete keys must use step interpolation.');
        key.i = a.interpolation;
      }
      t.k.sort((x, y) => x.f - y.f); markDirty(); go(app.frame);
      return { owner, sub: t.sub, path: t.path, keys: t.k.map(k => ({ frame: k.f, value: k.v, interpolation: k.i || 'smooth' })) };
    }
    case 'graph.set_interpolation': {
      const owner = a.id === 'film' ? 'film' : nodeOf(a.id, false)?.metadata?.id;
      if (!owner) throw new Error(`Object or track owner not found: ${a.id}`);
      if (!INTERPS.includes(a.interpolation)) throw new Error(`Interpolation must be one of: ${INTERPS.join(', ')}.`);
      const t = allTracks().find(x => x.owner === owner && x.sub === (a.sub || '') && x.path === a.path);
      if (!t) throw new Error('Curve not found. Call graph.list_curves first.');
      const keys = a.frame == null ? t.k : t.k.filter(k => k.f === Math.round(a.frame));
      if (!keys.length) throw new Error('No matching keyframe exists.');
      if (typeof t.k[0].v !== 'number' && a.interpolation !== 'step') throw new Error('Discrete keyframes only support step interpolation.');
      keys.forEach(k => { k.i = a.interpolation; }); markDirty(); go(app.frame);
      return { owner, sub: t.sub, path: t.path, updated: keys.length, interpolation: a.interpolation };
    }
    case 'graph.delete_keyframe': {
      const owner = a.id === 'film' ? 'film' : nodeOf(a.id, false)?.metadata?.id;
      if (!owner) throw new Error(`Object or track owner not found: ${a.id}`);
      const deleted = removeKeyAt(owner, a.sub || '', a.path, a.frame);
      go(app.frame); return { owner, sub: a.sub || '', path: a.path, frame: Math.round(a.frame), deleted };
    }
    case 'graph.delete_curve': {
      const owner = a.id === 'film' ? 'film' : nodeOf(a.id, false)?.metadata?.id;
      if (!owner) throw new Error(`Object or track owner not found: ${a.id}`);
      const t = allTracks().find(x => x.owner === owner && x.sub === (a.sub || '') && x.path === a.path);
      if (!t) throw new Error('Curve not found.');
      const frames = t.k.map(k => k.f); frames.forEach(frame => removeKeyAt(owner, a.sub || '', a.path, frame));
      go(app.frame); return { owner, sub: a.sub || '', path: a.path, deleted: true, keyframesRemoved: frames.length };
    }
    case 'timeline.set_loop': { app.loop = !!a.enabled; bus.emit('range'); return { loop: app.loop }; }
    case 'script.execute': return { result: await runScript(a.code) };
    default: throw new Error(`Tool is not implemented in the active editor: ${name}`);
  }
}

async function postResult(command, result) {
  let outgoing = result;
  let uploadBlob = result?.__blob instanceof Blob ? result.__blob : null;
  let uploadName = result?.name || 'blendr-export.bin';
  let uploadMime = result?.mime || uploadBlob?.type || 'application/octet-stream';
  let uploadKind = 'file';
  if (result?.__imageDataUrl) {
    const match = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(result.__imageDataUrl);
    if (!match) throw new Error('Editor returned an invalid image data URL.');
    uploadBlob = new Blob([decodeBase64(match[2])], { type: match[1] });
    uploadName = result.name || 'blendr-render.png'; uploadMime = match[1]; uploadKind = 'image';
  }
  if (uploadBlob) {
    const uploadURL = `${baseURL}/bridge/upload?id=${encodeURIComponent(command.id)}&name=${encodeURIComponent(uploadName)}`;
    const upload = await fetch(uploadURL, { method: 'POST', headers: { 'Content-Type': uploadMime, ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}) }, body: uploadBlob });
    const data = await upload.json(); if (!upload.ok) throw new Error(data.error || `Export upload failed (${upload.status}).`);
    outgoing = uploadKind === 'image' ? { __imageFile: data.file } : { __file: data.file };
  }
  const response = await fetch(`${baseURL}/bridge/result`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}) }, body: JSON.stringify({ id: command.id, clientId, result: outgoing }) });
  const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.error || `MCP result failed (${response.status}).`);
}

// ---- relay support -------------------------------------------------------------------------
const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  del: k => { try { localStorage.removeItem(k); } catch {} },
};
const secretKey = origin => `blendr.relay.secret:${origin}`;
/** The secret is part of the URL you give Claude, so it is remembered per relay and survives page reloads. */
function relaySecret(origin, fresh) {
  let s = fresh ? null : store.get(secretKey(origin));
  if (!s || !SECRET_RE.test(s)) { s = newSecret(); store.set(secretKey(origin), s); }
  return s;
}
export async function loadToolCatalogue() {
  const r = await fetch(new URL('../../mcp-server/tool-definitions.json', import.meta.url));
  if (!r.ok) throw new Error(`Tool catalogue not found (${r.status}).`);
  const list = await r.json(); if (!Array.isArray(list)) throw new Error('Tool catalogue is not a list.');
  return list;
}
function downloadBlob(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
}
/** Asks /health what is at the address: our relay Worker, or the Node companion server. */
async function probe(base, token) {
  const get = headers => fetch(`${base}/health`, { headers }).catch(() => { throw new Error(`Could not reach ${base}. Check the address and that the server / Worker is running.`); });
  let r = await get({}); // no custom header first: avoids a CORS preflight against the Worker
  if (r.status === 401 && token) r = await get({ Authorization: `Bearer ${token}` });
  if (r.status === 401) throw new Error('The server requires a token. Add it in the MCP panel.');
  const body = await r.text(); let info = null; try { info = JSON.parse(body); } catch {}
  if (info?.relay || /Blendr relay is running/i.test(body)) return { kind: 'relay', info: info || {} };
  if (!r.ok) throw new Error(`MCP server health check failed (${r.status}).`);
  if (!info) throw new Error('That address answered, but it is not a Blendr MCP server or relay.');
  return { kind: 'server', info };
}
async function readDocs() {
  const base = new URL('../../Skill/docs/', import.meta.url), get = async name => { const r = await fetch(new URL(name, base), { cache: 'no-store' }); if (!r.ok) throw new Error(`Instruction document missing: ${name}`); return r; };
  const names = await (await get('index.json')).json();
  return formatDocs(await Promise.all(names.map(async name => ({ name, text: await (await get(name)).text() }))));
}
/** Relay calls carry no session id, so the documents count as read until the link is reopened or idle for 30 minutes. */
function gatedDispatch() {
  let read = false, last = 0;
  return async (name, args) => {
    if (Date.now() - last > 30 * 60 * 1000) read = false;
    last = Date.now();
    if (name === DOCS_TOOL) { const text = await readDocs(); read = true; return text; }
    if (!read) { const docs = await readDocs(); read = true; return { __error: refusalWithDocs(docs) }; }
    return dispatchMcpTool(name, args);
  };
}
async function connectViaRelay(fresh) {
  mode = 'relay';
  const secret = relaySecret(baseURL, fresh);
  const tools = await loadToolCatalogue().catch(() => []); // if missing, the Worker falls back to its built-in copy
  setAssetApiProxy(baseURL, ''); // Poly Haven proxy is served by the Worker too
  const link = connectRelay({
    baseURL, secret, tools, instructions: DOCS_RULE, dispatch: gatedDispatch(), download: downloadBlob,
    onState: state => {
      if (relayLink && link !== relayLink) return;
      connected = state === 'connected'; active = state === 'connecting' || state === 'connected' || state === 'reconnecting';
      notify();
      if (state === 'connected') status('Relay connected. Give Claude the endpoint shown in the MCP tab.');
      else if (state === 'reconnecting') status('Relay connection lost; reconnecting…', true);
      else if (state === 'replaced') status('Another Blendr tab is now using this relay secret and took over. Press Connect to take it back.', true);
    },
  });
  relayLink = link;
  try { await link.ready; }
  catch (e) { relayLink = null; mode = 'server'; active = false; connected = false; setAssetApiProxy('', ''); notify(); throw e; }
  return { endpoint: link.endpoint, tools: tools.length, clientId: '', mode: 'relay' };
}
/** Drops the stored secret (invalidating the URL Claude has) and reconnects with a fresh one. */
export async function resetRelaySecret() {
  if (mode !== 'relay' || !baseURL) throw new Error('Connect to a relay first.');
  const url = baseURL; return connectMcpBridge(url, '', { freshSecret: true });
}

export async function restoreMcpConnection() {
  let config;
  try { config = await getSetting(MCP_CONFIG_KEY); } catch (error) { console.warn('MCP config restore', error); return false; }
  if (!config?.serverURL) return false;
  const attempt = async () => {
    try { await connectMcpBridge(config.serverURL, config.token || ''); return true; }
    catch (error) {
      console.warn('MCP auto-connect', error);
      restoreTimer = setTimeout(attempt, 10000);
      return false;
    }
  };
  return attempt();
}

export async function connectMcpBridge(serverURL, token = '', opts = {}) {
  if (restoreTimer) { clearTimeout(restoreTimer); restoreTimer = null; }
  disconnectMcpBridge(false);
  let u; try { u = new URL(serverURL); } catch { throw new Error('Enter a complete server URL such as http://localhost:8787 or https://blendr-relay.yourname.workers.dev'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('MCP server URL must use HTTP or HTTPS.');
  // Accept a pasted endpoint too. (URL.pathname can never be '', so strip the slash on the string, not the URL.)
  const path = u.pathname.replace(/\/s\/[^/]+\/mcp\/?$/, '').replace(/\/mcp\/?$/, '').replace(/\/+$/, '');
  baseURL = u.origin + path; authToken = token.trim(); clientId = globalThis.crypto?.randomUUID?.() || `blendr-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const found = await probe(baseURL, authToken);
  let result;
  if (found.kind === 'relay') result = await connectViaRelay(!!opts.freshSecret);
  else {
  mode = 'server'; setAssetApiProxy(baseURL, authToken);
  const info = found.info;
  const query = new URLSearchParams({ clientId }); if (authToken) query.set('token', authToken);
  source = new EventSource(`${baseURL}/bridge/events?${query.toString()}`);
  source.addEventListener('ready', () => { connected = true; active = true; notify(); status(`MCP bridge connected · ${info.tools || 0} tools available`); });
  let commandChain = Promise.resolve();
  source.addEventListener('command', event => {
    let command; try { command = JSON.parse(event.data); } catch { return; }
    commandChain = commandChain.then(async () => {
      try { const result = await dispatchMcpTool(command.name, command.arguments || {}); await postResult(command, result); }
      catch (error) { try { await postResult(command, { __error: String(error?.message || error) }); } catch (postError) { status(`MCP result error: ${postError.message}`, true); } }
    }).catch(error => status(`MCP command queue error: ${error.message}`, true));
  });
  source.onerror = () => { if (connected) status('MCP bridge connection interrupted; reconnecting…', true); connected = false; notify(); };
  active = true; notify();
    result = { endpoint: `${baseURL}/mcp`, tools: info.tools || 0, clientId, mode: 'server' };
  }
  try { await putSetting(MCP_CONFIG_KEY, { serverURL: baseURL, token: authToken, mode: result.mode, savedAt: Date.now() }); }
  catch (error) { console.warn('MCP config save', error); }
  return result;
}
export function disconnectMcpBridge(clearConfig = true) {
  if (restoreTimer) { clearTimeout(restoreTimer); restoreTimer = null; }
  source?.close(); source = null;
  const link = relayLink; relayLink = null; link?.close();
  connected = false; active = false; mode = 'server'; setAssetApiProxy('', ''); notify();
  if (clearConfig) void deleteSetting(MCP_CONFIG_KEY).catch(error => console.warn('MCP config clear', error));
}
