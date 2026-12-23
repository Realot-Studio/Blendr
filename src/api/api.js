// window.Blendr — small scripting API (replaces the old Three.js MCP relay). Used by the Script console and by anything embedding the studio.
import { app, bus, status } from '../core/app.js';
import { addPrimitive, addEmpty, addGroup, duplicate, disposeNode, PRIMITIVES } from '../scene/objects.js';
import { createLight, applyLighting } from '../scene/lights.js';
import { createCamera, cameraFromView } from '../scene/cameras.js';
import { createFx } from '../scene/particles.js';
import { addProp, scatter } from '../scene/props.js';
import { addTitle } from '../scene/titles.js';
import { addCaptionClip } from '../captions/captions.js';
import { loadDefaultCharacter, autoRigCharacter } from '../scene/character.js';
import { allEditorNodes, byId } from '../scene/registry.js';
import { select } from '../scene/selection.js';
import { addKey, go, play, pause, setRange, setFps } from '../anim/tracks.js';
import { cutTo, setActiveCamera } from '../anim/cuts.js';
import { cameraMove } from '../anim/moves.js';
import { applyGrade } from '../engine/film.js';
import { setCameraView } from '../engine/camview.js';
import { applyExpression, keyExpression } from '../expressions/expressions.js';
import * as Face from '../face/face.js';
import * as Wd from '../clothes/outfit.js';
import { renderStill, renderPNGSequence } from '../render/render.js';
import { requestVideo as renderVideo, exportStatus as renderStatus, listRecoverableExports as recoverableExports, resumeExport as resumeRender, discardExportCheckpoint as discardRenderCheckpoint } from '../render/export.js';
import { saveProject, serializeProject, exportProjectBlob } from '../project/project.js';
import { projectUVs, transformUVs, getUVInfo } from '../scene/uv.js';
import { subdivideMesh, recalculateNormals, setShading, mirrorMesh, applyMeshTransforms, meshSummary } from '../scene/modeling.js';
import { makeMaterial, assignImage, clearSlot, setTiling } from '../scene/materials.js';
import { generateProceduralTexture } from '../scene/procedural-textures.js';
import { assets, addAsset } from '../scene/assets.js';
import { createArmature, allBones } from '../rig/rig.js';
import { addOverlay, overlays } from '../sequencer/sequencer.js';
import { addAudioFile, audioClips } from '../audio/audio.js';
import { renderPNGSequenceBlob, captureFrameDataURL, captureStoryboardDataURL } from '../render/render.js';

const resolve = n => (typeof n === 'string' ? (byId(n) || allEditorNodes().find(x => x.name === n)) : n);
export const Blendr = {
  app, bus,
  add(type, o = {}) { if (PRIMITIVES[type]) return addPrimitive(type, o); if (type === 'empty') return addEmpty(o.name, o.position); if (type === 'group') return addGroup(o.name);
    if (type === 'light' || ['sun', 'point', 'spot'].includes(type)) return createLight(o.type || (type === 'light' ? 'point' : type), o); if (type === 'camera') return createCamera(o);
    if (type === 'fx') return createFx(o.type || 'rain'); if (type === 'prop') return addProp(o.type, o); if (type === 'character') return loadDefaultCharacter(o); if (type === 'title') return addTitle(o); if (type === 'caption') return addCaptionClip(o); throw new Error('Unknown type ' + type); },
  find: n => resolve(n), all: () => allEditorNodes(), select: n => select(resolve(n)), remove: n => disposeNode(resolve(n)), duplicate: n => duplicate(resolve(n)),
  key(n, path, frame, value, interp) { const o = resolve(n); const [sub, p] = path.includes(':') ? path.split(':') : ['', path]; return addKey(o.metadata.id, sub, p, frame, value, interp); },
  go, play, pause, range: setRange, fps: setFps,
  camera: { make: createCamera, fromView: cameraFromView, active: n => setActiveCamera(resolve(n)), cut: (n, f) => cutTo(resolve(n), f), view: setCameraView, move: (n, t, o) => cameraMove(resolve(n), t, o) },
  lighting: applyLighting, grade: applyGrade, title: addTitle, caption: addCaptionClip, scatter, autoRig: n => autoRigCharacter(resolve(n)),
  wardrobe: { equip: (n, slot, item, colors, o) => Wd.equip(resolve(n) || app.selected, slot, item, colors, o), unequip: (n, slot, o) => Wd.unequip(resolve(n) || app.selected, slot, o), color: (n, slot, i, c, o) => Wd.setColor(resolve(n) || app.selected, slot, i, c, o), skin: (n, c, o) => Wd.setSkin(resolve(n) || app.selected, c, o), outfit: (n, o, opt) => Wd.applyOutfit(resolve(n) || app.selected, o, opt), animate: (n, steps) => Wd.animateOutfit(resolve(n) || app.selected, steps), clear: (n, o) => Wd.clearAll(resolve(n) || app.selected, o), items: (slot, g) => Wd.listItems(slot, g), outfits: g => Wd.listOutfits(g), get: n => Wd.describe(Wd.rootOf(resolve(n) || app.selected)) },
  face: { attach: (n, preset) => Face.attachFace(resolve(n) || app.selected, { preset }), of: n => Face.faceOf(resolve(n) || app.selected), apply: (n, id, o) => Face.applyPreset(Face.faceOf(resolve(n) || app.selected), id, o), set: (n, path, v, o) => Face.setControl(Face.faceOf(resolve(n) || app.selected), path, v, o), key: (n, what, f) => Face.keyControls(Face.faceOf(resolve(n) || app.selected), what, f), animate: (n, keys) => Face.animateFace(Face.faceOf(resolve(n) || app.selected), keys), presets: () => Face.allPresets().map(p => p.id), remove: n => Face.removeFace(Face.faceOf(resolve(n) || app.selected)) },
  expr: { apply: (n, e, a) => applyExpression(resolve(n), e, a), key: (n, e, f) => keyExpression(resolve(n), e, f) },
  model: { subdivide: (n, levels) => subdivideMesh(resolve(n) || app.selected, levels), normals: n => recalculateNormals(resolve(n) || app.selected), shading: (n, mode) => setShading(resolve(n) || app.selected, mode), mirror: (n, axis, offset) => mirrorMesh(resolve(n) || app.selected, axis, offset), applyTransforms: n => applyMeshTransforms(resolve(n) || app.selected), summary: n => meshSummary(resolve(n) || app.selected) },
  uv: { project: (n, mode) => projectUVs(resolve(n) || app.selected, mode), transform: (n, o) => transformUVs(resolve(n) || app.selected, o), info: n => getUVInfo(resolve(n) || app.selected) },
  material: { create: o => makeMaterial(o?.name || 'Material', o || {}), assign: (n, slot, assetId) => assignImage(resolve(n) || app.selected, slot, assetId), clear: (n, slot) => clearSlot(resolve(n) || app.selected, slot), tile: (n, u, v, ou, ov) => setTiling(resolve(n) || app.selected, u, v, ou, ov), generate: o => generateProceduralTexture({ ...o, mesh: resolve(o?.mesh) || (o?.apply ? app.selected : null) }) },
  assets: { list: () => [...assets.values()].map(({ blob, url, ...a }) => ({ ...a, url })), add: o => addAsset(o) },
  rig: { create: o => createArmature(o?.name), auto: n => autoRigCharacter(resolve(n) || app.selected), bones: () => allBones().map(n => ({ id: n.metadata.id, name: n.name })) },
  sequencer: { addOverlay: (assetId, start, frames) => addOverlay(assetId, start, frames), overlays: () => overlays.map(c => ({ ...c })) },
  audio: { add: file => addAudioFile(file), clips: () => audioClips.map(({ buffer, peaks, ...c }) => c) },
  render: { still: renderStill, frames: renderPNGSequence, video: renderVideo, status: renderStatus, recoverable: recoverableExports, resume: resumeRender, discardCheckpoint: discardRenderCheckpoint, frameImage: captureFrameDataURL, storyboard: captureStoryboardDataURL, framesBlob: renderPNGSequenceBlob }, project: { save: saveProject, json: serializeProject, archive: exportProjectBlob },
};
window.Blendr = Blendr;
export async function runScript(code) { const AsyncFn = Object.getPrototypeOf(async function () {}).constructor; return await new AsyncFn('Blendr', code)(Blendr); }
