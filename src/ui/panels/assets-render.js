// Assets, Render, Scenes and Script tabs.
import { app, bus, status } from '../../core/app.js';
import { $, el, row, hint, button, select, checkbox, numberInput, textInput } from '../../core/dom.js';
import { registerPanel } from '../shell.js';
import { assets, removeAsset, importImageFile } from '../../scene/assets.js';
import { importModelFile } from '../../scene/importers.js';
import { audioClips, addAudioFile, removeAudio, audioCtx } from '../../audio/audio.js';
import { renderStill, renderPNGSequence, renderVideo } from '../../render/render.js';
import { setRange } from '../../anim/tracks.js';
import { layoutViewport } from '../../engine/engine.js';
import { listScenes, createScene, duplicateScene, deleteScene, openScene, saveCurrentScene } from '../../project/scenes.js';
import { applyPerformanceSettings, performanceSettings } from '../../engine/performance.js';
import { runScript } from '../../api/api.js';

const wrap = fn => async (...a) => { try { await fn(...a); } catch (e) { status(e.message, true); console.error(e); } };

registerPanel({ id: 'assets', title: 'Assets', tab: ['Assets'],
  build(b, p) {
    b.append(row('', button('Image…', () => $('#fileImage').click()), button('3D model…', () => $('#fileModel').click()), button('Audio…', () => $('#fileAudio').click())));
    $('#fileImage').onchange = wrap(async e => { for (const f of e.target.files) await importImageFile(f); e.target.value = ''; });
    $('#fileAudio').onchange = wrap(async e => { for (const f of e.target.files) await addAudioFile(f); e.target.value = ''; });
    p.list = el('div'); b.append(p.list);
  },
  refresh(p) {
    p.list.textContent = ''; p.list.append(el('h4', { text: 'Images' })); const imgs = [...assets.values()].filter(a => a.type === 'image');
    imgs.forEach(a => p.list.append(el('div', { class: 'f' }, el('img', { src: a.url, style: { width: '34px', height: '34px', objectFit: 'cover', borderRadius: '4px' } }), el('span', { text: a.name }), button('×', () => removeAsset(a.id)))));
    if (!imgs.length) p.list.append(hint('Import images, then assign them in the Material panel (Layout tab).'));
    p.list.append(el('h4', { text: 'Audio' }));
    [...assets.values()].filter(x => x.type === 'audio').forEach(x => p.list.append(el('div', { class: 'f' }, el('span', { text: x.name }), button('Place at playhead', wrap(async () => { const { makeClip, audioClips: AC } = await import('../../audio/audio.js'); const buf = await audioCtx().decodeAudioData(await x.blob.arrayBuffer()); AC.push(makeClip(buf, { name: x.name, assetId: x.id })); bus.emit('audio'); })), button('×', () => removeAsset(x.id)))));
    if (!audioClips.length) p.list.append(hint('Import audio, then drag/trim its bar on the timeline.'));
  } });
['audio', 'assets'].forEach(e => bus.on(e, () => bus.emit('keys')));

registerPanel({ id: 'render', title: 'Render', tab: ['Render'],
  build(b) {
    b.append(row('Resolution', select([['1280x720', '1280×720'], ['1920x1080', '1920×1080'], ['1080x1920', '1080×1920 (Short)'], ['1080x1080', '1080×1080'], ['2560x1440', '2560×1440']], app.res.join('x'), v => { app.res = v.split('x').map(Number); layoutViewport(); bus.emit('range'); })));
    b.append(row('Range', numberInput(app.start, v => setRange(v, app.end), { step: 1 }), numberInput(app.end, v => setRange(app.start, v), { step: 1 })), row('Bitrate (Mbps)', numberInput(app.quality, v => (app.quality = v), { step: 1, min: 1 })));
    b.append(row('', button('Still PNG', wrap(renderStill)), button('PNG sequence (.zip)', wrap(renderPNGSequence))), row('', button('Video · frame-by-frame (.webm)', wrap(() => renderVideo())), button('Video · realtime', wrap(() => renderVideo({ realtime: true })))),
      hint('Frame-by-frame renders every frame exactly (slow but perfect). Realtime follows the clock. Audio tracks are mixed in.'));
    b.append(el('h4', { text: 'Edit performance' }));
    const p = performanceSettings();
    const apply = async () => { await applyPerformanceSettings(); status('Edit performance updated'); };
    b.append(row('Low-poly edit quality', numberInput(p.vertexRatio, v => { app.performance.vertexRatio = v; }, { step: 0.05, min: 0.05, max: 1 })),
      row('Render shadows', checkbox(p.shadows, v => { app.performance.shadows = v; })),
      row('Render lights', checkbox(p.lights, v => { app.performance.lights = v; })),
      row('Frustum culling', checkbox(p.frustumCulling, v => { app.performance.frustumCulling = v; })),
      row('Culling distance', numberInput(p.cullingDistance, v => { app.performance.cullingDistance = v; }, { step: 10, min: 10, max: 800 })),
      row('Raw mode (textures off)', checkbox(p.rawMode, v => { app.performance.rawMode = v; })),
      row('', button('Apply edit settings', wrap(apply))),
      hint('Edit mode uses the selected quality, shadows/lights, culling and raw texture mode. Final video, still and PNG renders temporarily use full quality, shadows, lights, textures and maximum view distance.'));
  } });

registerPanel({ id: 'scenes', title: 'Scenes', tab: ['Scenes'],
  build(b, p) {
    b.append(row('', button('+ New scene', wrap(() => createScene())),
      button('Duplicate', wrap(() => duplicateScene()))));
    b.append(row('Autosave', button('Save now', wrap(async () => { await saveCurrentScene(); status('Autosaved to IndexedDB'); }))));
    p.list = el('div'); b.append(p.list);
  },
  refresh(p) {
    p.list.textContent = '';
    listScenes().forEach(s => p.list.append(row(s.active ? '● ' + s.name : s.name,
      button('Open', wrap(() => openScene(s.id))),
      listScenes().length > 1 ? button('×', wrap(() => deleteScene(s.id))) : el('span'))));
  } });

registerPanel({ id: 'script', title: 'Script console', tab: ['Script'],
  build(b, p) {
    const ta = el('textarea', { rows: 9, spellcheck: false, style: { width: '100%', fontFamily: 'ui-monospace,monospace', fontSize: '11px' } });
    ta.value = "// window.Blendr is available. Examples:\nconst c = Blendr.add('cube', {position:[0,0.5,2]});\nBlendr.key(c, 'position.y', 0, 0.5);\nBlendr.key(c, 'position.y', 48, 3);\nBlendr.go(0);";
    const out = el('pre', { class: 'hint', style: { whiteSpace: 'pre-wrap', maxHeight: '120px', overflow: 'auto' } });
    b.append(ta, row('', button('Run', wrap(async () => { try { out.textContent = String(await runScript(ta.value) ?? 'ok'); } catch (e) { out.textContent = String(e); } })), button('Clear', () => (out.textContent = ''))), out,
      hint('Scripting API: Blendr.add / find / select / key / go / play / camera / light / lighting / grade / move / expr / render / project. See docs/README.'));
  } });
