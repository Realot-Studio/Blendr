// Menu bar: File / Edit / Add / Rig / Movie / View.
import { app, bus, status } from '../core/app.js';
import { $ } from '../core/dom.js';
import { addMenu } from './shell.js';
import { PRIMITIVES, addPrimitive, addEmpty, addGroup, duplicate, disposeNode } from '../scene/objects.js';
import { createLight, threePoint, LIGHTING_PRESETS, applyLighting } from '../scene/lights.js';
import { createCamera, cameraFromView } from '../scene/cameras.js';
import { FX_TYPES, createFx } from '../scene/particles.js';
import { addTitle } from '../scene/titles.js';
import { addCaptionClip } from '../captions/captions.js';
import { propTypes, addProp, addWater } from '../scene/props.js';
import { loadDefaultCharacter, autoRigCharacter } from '../scene/character.js';
import { importModelFile } from '../scene/importers.js';
import { select } from '../scene/selection.js';
import { createArmature } from '../rig/rig.js';
import { toggleGrid } from '../engine/environment.js';
import { setCameraView } from '../engine/camview.js';
import { go, keySelected } from '../anim/tracks.js';
import { saveProject, loadProjectFile, newProject } from '../project/project.js';
import { renderStill } from '../render/render.js';
import { undo, redo } from '../core/history.js';

export function initMenus() {
  addMenu('File', [['New project', newProject], ['Open project…', () => $('#fileProject').click()], ['Save project (.blendr)', saveProject], '—',
    ['Import model (GLB/GLTF/OBJ/STL/ZIP)…', () => $('#fileModel').click()], ['Save still (PNG)', renderStill]]);
  addMenu('Edit', [['Undo (Ctrl/Cmd+Z)', undo], ['Redo (Ctrl/Cmd+Shift+Z)', redo], ['Duplicate (D)', () => app.selected && select(duplicate(app.selected))], ['Delete (Del)', () => { if (app.selected) { disposeNode(app.selected); select(null); } }],
    ['Key selected (I)', () => app.selected && keySelected(app.selected)], ['Deselect', () => select(null)]]);
  addMenu('Add', [...Object.entries(PRIMITIVES).map(([k, v]) => [v.label, () => addPrimitive(k)]), 'Objects',
    ['Empty', () => addEmpty()], ['Group', () => addGroup()], 'Lights',
    ['Sun', () => createLight('sun')], ['Point light', () => createLight('point')], ['Spot light', () => createLight('spot')], ['Three-point lighting', () => threePoint()],
    'Camera', ['Camera', () => createCamera()], ['Camera from view', () => cameraFromView()], 'Effects',
    ...Object.keys(FX_TYPES).map(k => [k[0].toUpperCase() + k.slice(1), () => createFx(k)]),
    'Character', ['Default character', () => loadDefaultCharacter()], ['Default character + rig', () => loadDefaultCharacter({ rig: true })]]);
  addMenu('Rig', [['New armature', () => createArmature()], ['Auto-rig character', () => { const s = app.selected; if (s) autoRigCharacter(s); else status('Select the character root', true); }]]);
  addMenu('Movie', [['Title card', () => addTitle()], ['Caption', () => addCaptionClip()], 'Props', ...propTypes.map(p => [p, () => addProp(p)]), ['Water', () => addWater()],
    'Lighting', ...Object.keys(LIGHTING_PRESETS).map(k => [k.replace('_', ' '), () => applyLighting(k)])]);
  addMenu('View', [['Camera view (0)', () => setCameraView(!app.camView)], ['Toggle grid', toggleGrid], ['Frame start', () => go(app.start)]]);
  $('#fileModel').onchange = async e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) { try { await importModelFile(fs[0], fs); } catch (err) { status(err.message, true); } } };
  $('#fileProject').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) { try { await loadProjectFile(f); } catch (err) { status(err.message, true); } } };
}
