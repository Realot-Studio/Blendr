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
import { serializeProject, restoreProject, clearScene, hooks } from '../../project/project.js';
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
  } });

/* ---- scenes: several scenes in one project + IndexedDB autosave ---- */
const scenes = []; let cur = 0;
const DB = () => new Promise((res, rej) => { const r = indexedDB.open('blendr-babylon', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function idb(mode, fn) { const db = await DB(); return new Promise((res, rej) => { const tx = db.transaction('kv', mode), st = tx.objectStore('kv'), r = fn(st); tx.oncomplete = () => res(r?.result); tx.onerror = () => rej(tx.error); }); }
const snapshot = () => ({ data: serializeProject(), assets: new Map(assets) });
async function loadSnap(s) { clearScene(); const { addAsset } = await import('../../scene/assets.js'); s.assets.forEach(a => addAsset({ ...a })); await restoreProject(s.data); }
export async function autosave() { try { const d = serializeProject(); await idb('readwrite', st => st.put(JSON.stringify(d), 'autosave')); } catch (e) { console.warn('autosave', e); } }
setInterval(() => { if (!app.exporting && !app.playing) autosave(); }, 30000);

registerPanel({ id: 'scenes', title: 'Scenes', tab: ['Scenes'],
  build(b, p) {
    if (!scenes.length) scenes.push({ name: 'Scene 1', snap: null });
    b.append(row('', button('+ New scene', wrap(async () => { scenes[cur].snap = snapshot(); scenes.push({ name: 'Scene ' + (scenes.length + 1), snap: null }); cur = scenes.length - 1; clearScene(); await hooks.defaultScene?.(); bus.emit('keys'); })),
      button('Duplicate', wrap(() => { scenes[cur].snap = snapshot(); scenes.push({ name: scenes[cur].name + ' copy', snap: scenes[cur].snap }); bus.emit('keys'); }))));
    b.append(row('Autosave', button('Save now', wrap(async () => { await autosave(); status('Autosaved to this browser'); })), button('Restore autosave', wrap(async () => { const s = await idb('readonly', st => st.get('autosave')); if (!s) throw new Error('No autosave yet'); clearScene(); await restoreProject(JSON.parse(s)); }))));
    p.list = el('div'); b.append(p.list);
  },
  refresh(p) { p.list.textContent = ''; scenes.forEach((s, i) => p.list.append(row(i === cur ? '● ' + s.name : s.name, button('Open', wrap(async () => { if (i === cur) return; scenes[cur].snap = snapshot(); cur = i; if (scenes[i].snap) await loadSnap(scenes[i].snap); else { clearScene(); await hooks.defaultScene?.(); } bus.emit('keys'); })), scenes.length > 1 ? button('×', () => { scenes.splice(i, 1); cur = Math.min(cur, scenes.length - 1); bus.emit('keys'); }) : el('span')))); } });

registerPanel({ id: 'script', title: 'Script console', tab: ['Script'],
  build(b, p) {
    const ta = el('textarea', { rows: 9, spellcheck: false, style: { width: '100%', fontFamily: 'ui-monospace,monospace', fontSize: '11px' } });
    ta.value = "// window.Blendr is available. Examples:\nconst c = Blendr.add('cube', {position:[0,0.5,2]});\nBlendr.key(c, 'position.y', 0, 0.5);\nBlendr.key(c, 'position.y', 48, 3);\nBlendr.go(0);";
    const out = el('pre', { class: 'hint', style: { whiteSpace: 'pre-wrap', maxHeight: '120px', overflow: 'auto' } });
    b.append(ta, row('', button('Run', wrap(async () => { try { out.textContent = String(await runScript(ta.value) ?? 'ok'); } catch (e) { out.textContent = String(e); } })), button('Clear', () => (out.textContent = ''))), out,
      hint('Scripting API: Blendr.add / find / select / key / go / play / camera / light / lighting / grade / move / expr / render / project. See docs/README.'));
  } });
