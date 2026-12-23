// IndexedDB-backed multi-scene workspace. Only the active scene's assets are
// kept in memory; other scene snapshots remain in IndexedDB until opened.
import { app, bus, uid, status } from '../core/app.js';
import { serializeProject, restoreProject, clearScene, hooks } from './project.js';
import { assets, clearAssets, addAsset } from '../scene/assets.js';
import { byId } from '../scene/registry.js';
import { select } from '../scene/selection.js';
import { go } from '../anim/tracks.js';
import { setActiveCamera } from '../anim/cuts.js';
import { setCameraView } from '../engine/camview.js';
import { setTool, setSpace, setSnap } from '../engine/gizmos.js';
import { setPivotMode, setCursorPosition } from '../core/pivots.js';
import { currentTab, getShellState, restoreShellState } from '../ui/shell.js';
import { getOutlinerState, restoreOutlinerState } from '../ui/outliner.js';
import { getTimelineState, restoreTimelineState } from '../ui/timeline-ui.js';
import { applyPerformanceSettings } from '../engine/performance.js';
import { captureTextureAssets } from '../scene/materials.js';
import { getKv, getSetting, putSetting, getAssetRecord, putAssetRecord, getSceneRecord, putSceneRecord, deleteSceneRecord, listSceneRecords } from './storage.js';

const WORKSPACE_KEY = 'workspace';
let scenes = [];
let activeId = null;
let autosaveTimer = null;
let initialized = false;

const sceneInfo = s => ({ id: s.id, name: s.name, active: s.id === activeId });
const findScene = id => scenes.find(s => s.id === id);
const emit = () => bus.emit('scenes');

async function saveWorkspaceMeta() {
  await putSetting(WORKSPACE_KEY, {
    activeId,
    order: scenes.map(s => ({ id: s.id, name: s.name })),
    updatedAt: Date.now(),
  });
}

async function saveAssets() {
  for (const asset of assets.values()) {
    await putAssetRecord({ id: asset.id, name: asset.name, type: asset.type, mime: asset.mime, blob: asset.blob });
  }
}

function captureEditorState() {
  const cam = app.editorCam;
  return {
    frame: app.frame,
    playing: app.playing,
    loop: app.loop,
    selectedId: app.selected?.metadata?.id || null,
    lastBoneId: app.lastBone?.metadata?.id || null,
    hingePickBoneId: app.hingePickBone?.metadata?.id || null,
    activeCameraId: app.activeCam?.metadata?.id || null,
    camView: app.camView,
    tool: app.tool,
    space: app.space,
    snap: app.snap,
    autoKey: app.autoKey,
    pivotMode: app.pivotMode,
    cursorPosition: [...app.cursorPosition],
    rigDrawing: app.rigDrawing,
    pivotPicking: app.pivotPicking,
    tab: currentTab(),
    editorCamera: cam ? {
      alpha: cam.alpha,
      beta: cam.beta,
      radius: cam.radius,
      target: cam.target.asArray(),
      position: cam.position.asArray(),
      inertialAlphaOffset: cam.inertialAlphaOffset,
      inertialBetaOffset: cam.inertialBetaOffset,
      inertialRadiusOffset: cam.inertialRadiusOffset,
    } : null,
    shell: getShellState(),
    outliner: getOutlinerState(),
    timeline: getTimelineState(),
  };
}

function restoreEditorState(state) {
  if (!state) return;
  app.loop = !!state.loop;
  app.autoKey = !!state.autoKey;
  app.rigDrawing = !!state.rigDrawing;
  app.pivotPicking = state.pivotPicking || false;
  app.cursorPosition = Array.isArray(state.cursorPosition) ? state.cursorPosition : [0, 0, 0];

  const cam = app.editorCam;
  const savedCam = state.editorCamera;
  if (cam && savedCam) {
    cam.target.copyFromFloats(...savedCam.target);
    cam.position.copyFromFloats(...savedCam.position);
    if (Number.isFinite(savedCam.alpha)) cam.alpha = savedCam.alpha;
    if (Number.isFinite(savedCam.beta)) cam.beta = savedCam.beta;
    if (Number.isFinite(savedCam.radius)) cam.radius = savedCam.radius;
    if (Number.isFinite(savedCam.inertialAlphaOffset)) cam.inertialAlphaOffset = savedCam.inertialAlphaOffset;
    if (Number.isFinite(savedCam.inertialBetaOffset)) cam.inertialBetaOffset = savedCam.inertialBetaOffset;
    if (Number.isFinite(savedCam.inertialRadiusOffset)) cam.inertialRadiusOffset = savedCam.inertialRadiusOffset;
  }

  setCameraView(false);
  const activeCamera = state.activeCameraId ? byId(state.activeCameraId) : null;
  setActiveCamera(activeCamera);
  if (state.camView && activeCamera) setCameraView(true);

  select(state.selectedId ? byId(state.selectedId) : null);
  app.lastBone = state.lastBoneId ? byId(state.lastBoneId) : null;
  app.hingePickBone = state.hingePickBoneId ? byId(state.hingePickBoneId) : null;
  setTool(state.tool || 'select');
  setSpace(state.space || 'local');
  setSnap(!!state.snap);
  setPivotMode(state.pivotMode || 'origin', { silent: true });
  setCursorPosition({ asArray: () => app.cursorPosition }, { silent: true });
  go(Number.isFinite(state.frame) ? state.frame : 0);
  app.playing = !!state.playing;

  restoreShellState(state.shell);
  restoreOutlinerState(state.outliner);
  restoreTimelineState(state.timeline);
  bus.emit('range');
  bus.emit('transport');
}

async function captureScene() {
  await captureTextureAssets();
  await saveAssets();
  return { data: serializeProject(), assetIds: [...assets.keys()], ui: captureEditorState() };
}

async function saveSceneRecord(id, name, snapshot) {
  await putSceneRecord({
    id,
    name,
    data: snapshot.data,
    assetIds: snapshot.assetIds,
    ui: snapshot.ui,
    updatedAt: Date.now(),
  });
}

async function restoreSceneRecord(id) {
  const record = await getSceneRecord(id);
  if (!record) throw new Error(`Scene not found: ${id}`);
  clearScene({ keepAssets: true });
  clearAssets();
  for (const assetId of record.assetIds || []) {
    const a = await getAssetRecord(assetId);
    if (a?.blob) addAsset({ id: a.id, name: a.name, type: a.type, mime: a.mime, blob: a.blob });
  }
  await restoreProject(record.data, { keepAssets: true });
  restoreEditorState(record.ui);
  activeId = id;
  await saveWorkspaceMeta();
  emit();
}

export async function saveCurrentScene() {
  if (!activeId) return;
  const scene = findScene(activeId);
  if (!scene) return;
  const snapshot = await captureScene();
  await saveSceneRecord(activeId, scene.name, snapshot);
  await saveWorkspaceMeta();
}

export async function autosave() {
  if (app.exporting) return;   // never persist the temporary export-mode resolution
  try {
    await saveCurrentScene();
    const legacy = await getKv('autosave');
    if (legacy) await putSetting('legacyAutosave', legacy);
  } catch (error) {
    console.warn('workspace autosave', error);
  }
}

export async function createScene(name = `Scene ${scenes.length + 1}`) {
  if (activeId) await saveCurrentScene();
  clearScene();
  await hooks.defaultScene?.();
  go(0);
  await applyPerformanceSettings();
  const id = uid('scene');
  scenes.push({ id, name });
  activeId = id;
  await saveCurrentScene();
  emit();
  status(`Created ${name}`);
  return sceneInfo(scenes.at(-1));
}

export async function duplicateScene(id = activeId, name) {
  const source = findScene(id);
  if (!source) throw new Error(`Scene not found: ${id}`);
  if (activeId === id) await saveCurrentScene();
  const record = await getSceneRecord(id);
  if (!record) throw new Error(`Scene snapshot not found: ${id}`);
  const duplicate = { id: uid('scene'), name: name || `${source.name} copy` };
  scenes.push(duplicate);
  await saveSceneRecord(duplicate.id, duplicate.name, { data: record.data, assetIds: record.assetIds, ui: record.ui });
  activeId = duplicate.id;
  await restoreSceneRecord(duplicate.id);
  status(`Duplicated ${source.name}`);
  return sceneInfo(duplicate);
}

export async function deleteScene(id = activeId) {
  if (scenes.length <= 1) throw new Error('A project must keep at least one scene.');
  const index = scenes.findIndex(s => s.id === id);
  if (index < 0) throw new Error(`Scene not found: ${id}`);
  const removed = scenes[index];
  if (activeId === id) await saveCurrentScene();
  scenes.splice(index, 1);
  await deleteSceneRecord(id);
  if (activeId === id) {
    activeId = scenes[Math.min(index, scenes.length - 1)].id;
    await restoreSceneRecord(activeId);
  } else {
    await saveWorkspaceMeta();
  }
  emit();
  status(`Deleted ${removed.name}`);
  return { deleted: id, activeId };
}

export async function openScene(id) {
  if (!findScene(id)) throw new Error(`Scene not found: ${id}`);
  if (activeId && activeId !== id) await saveCurrentScene();
  if (activeId === id) return sceneInfo(findScene(id));
  await restoreSceneRecord(id);
  return sceneInfo(findScene(id));
}

export async function renameScene(id, name) {
  const scene = findScene(id);
  if (!scene) throw new Error(`Scene not found: ${id}`);
  scene.name = String(name || '').trim() || scene.name;
  await saveWorkspaceMeta();
  if (activeId === id) await saveCurrentScene();
  emit();
  return sceneInfo(scene);
}

export const listScenes = () => scenes.map(sceneInfo);
export const activeScene = () => activeId ? sceneInfo(findScene(activeId)) : null;

async function restoreLegacyAutosave() {
  const raw = await getKv('autosave');
  if (!raw) return false;
  const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
  clearScene();
  await restoreProject(data);
  const id = uid('scene');
  scenes = [{ id, name: data.name || 'Scene 1' }];
  activeId = id;
  await saveCurrentScene();
  return true;
}

export async function initScenes() {
  if (initialized) return;
  initialized = true;
  const meta = await getSetting(WORKSPACE_KEY);
  const records = await listSceneRecords();
  const recordIds = new Set(records.map(r => r.id));
  if (meta?.order?.length) {
    scenes = meta.order.filter(s => recordIds.has(s.id)).map(s => ({ id: s.id, name: s.name }));
  } else if (records.length) {
    scenes = records.map(r => ({ id: r.id, name: r.name }));
  }
  if (scenes.length) {
    activeId = scenes.some(s => s.id === meta?.activeId) ? meta.activeId : scenes[0].id;
    await restoreSceneRecord(activeId);
  } else if (await restoreLegacyAutosave()) {
    status('Restored the previous autosave');
  } else {
    await createScene('Scene 1');
  }
  if (!autosaveTimer) {
    autosaveTimer = setInterval(() => {
      if (!app.exporting && !app.playing) void autosave();
    }, 30000);
    addEventListener('pagehide', () => { void autosave(); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void autosave();
    });
  }
}

