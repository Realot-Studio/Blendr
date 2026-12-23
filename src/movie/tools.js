// Shot list, coverage check, looks, transitions, health, versions, batch, town generator.
import { Vector3 } from 'babylon';
import { app, bus, status } from '../core/app.js';
import { byId } from '../scene/registry.js';
import { cuts, applyLooks, setActiveCamera } from '../anim/cuts.js';
import { go, addEvaluator, addKey } from '../anim/tracks.js';
import { cameraMove, MOVES } from '../anim/moves.js';
import { propTypes } from '../scene/props.js';
import { assets, removeAsset } from '../scene/assets.js';
import { undo, redo } from '../core/history.js';
import { serializeProject, restoreProject } from '../project/project.js';
import { getKv, putKv } from '../project/storage.js';
import { addMenu } from '../ui/shell.js';
import { dispatchMcpTool } from '../mcp/bridge.js';

const lensOf = cam => cam?.metadata?.camera?.fov ? +(12 / Math.tan(cam.metadata.camera.fov / 2)).toFixed(1) : null;
const shots = () => cuts.map((c, i) => {
  const end = (cuts[i + 1]?.f ?? app.end + 1) - 1, cam = byId(c.cam);
  return { index: i, id: c.id || `shot-${i + 1}`, name: c.name || `Shot ${i + 1}`, camera: cam?.name || c.cam, cameraId: c.cam,
    lensMm: lensOf(cam), move: c.move || null, start: c.f, end, frames: end - c.f + 1, transition: c.t || 'cut' };
});
function setShot({ index, frames, moveTo, transition, name, cameraId, lensMm, move, moveAmount = 1 }) {
  if (!Number.isInteger(Number(index)) || !cuts[index]) throw new Error('No such shot');
  const current = shots(), list = cuts.map((c, i) => ({ c: { ...c }, len: current[i].frames })), first = cuts[0].f;
  const selected = list[index];
  if (frames != null) { const n = Number(frames); if (!Number.isFinite(n) || n < 1 || n > 100000) throw new Error('Shot frames must be between 1 and 100000.'); selected.len = Math.round(n); }
  if (transition != null) { if (!['cut', 'fade', 'dip'].includes(transition)) throw new Error('Transition must be cut, fade or dip.'); selected.c.t = transition === 'cut' ? undefined : transition; }
  if (name != null) selected.c.name = String(name).trim().slice(0, 80) || `Shot ${index + 1}`;
  let chosenCamera = cameraId != null ? (byId(cameraId) || app.scene.getNodes().find(n => n.name === cameraId && n.metadata?.kind === 'camera')) : byId(selected.c.cam);
  if (cameraId != null) {
    if (!chosenCamera || chosenCamera.metadata?.kind !== 'camera') throw new Error(`Camera not found: ${cameraId}`);
    selected.c.cam = chosenCamera.metadata.id;
  }
  let nextLens = null;
  if (lensMm != null) {
    const mm = Number(lensMm); if (!Number.isFinite(mm) || mm < 8 || mm > 300) throw new Error('Lens must be between 8 and 300 mm.');
    if (!chosenCamera?.metadata?.camera) throw new Error('Choose a camera before setting its lens.');
    nextLens = 2 * Math.atan(12 / mm);
  }
  let nextMove = null;
  if (move !== undefined) {
    if (move === null) delete selected.c.move;
    else {
      if (!MOVES.includes(move)) throw new Error(`Camera move must be one of: ${MOVES.join(', ')}.`);
      if (!chosenCamera) throw new Error('Choose a camera before adding a move.');
      const amount = Number(moveAmount); if (!Number.isFinite(amount) || amount <= 0 || amount > 20) throw new Error('moveAmount must be between 0 and 20.');
      selected.c.move = move; nextMove = { name: move, amount };
    }
  }
  if (moveTo != null) {
    const target = Math.max(0, Math.min(list.length - 1, Math.round(moveTo)));
    list.splice(target, 0, ...list.splice(index, 1));
  }
  let frame = first;
  for (const item of list) { item.start = frame; item.c.f = frame; cuts[list.indexOf(item)] = item.c; frame += item.len; }
  cuts.length = list.length; app.end = Math.max(app.start, frame - 1);
  const selectedStart = selected.start, selectedEnd = selected.start + selected.len - 1;
  if (nextLens != null) { addKey(chosenCamera.metadata.id, 'camera', 'fov', selectedStart, nextLens, 'step'); chosenCamera.metadata.camera.fov = nextLens; }
  if (nextMove) cameraMove(chosenCamera, nextMove.name, { start: selectedStart, length: selected.len, amount: nextMove.amount });
  if (chosenCamera && app.frame >= selectedStart && app.frame <= selectedEnd) setActiveCamera(chosenCamera);
  bus.emit('keys'); bus.emit('range'); bus.emit('hierarchy');
  return shots();
}
// fade: in from black. dip: out to black then back in.
let fading = false;
addEvaluator(frame => {
  const half = Math.max(1, app.fps / 3); let v = 0;
  for (const c of cuts) { if (!c.t) continue; const d = frame - c.f; if (c.t === 'fade' ? d >= 0 && d < half : Math.abs(d) < half) v = Math.max(v, 1 - Math.abs(d) / half); }
  if (v || fading) app.film.fade = v; fading = v > 0;
});

async function coverage({ threshold = 0.45, samples = 3 } = {}) {
  const was = app.frame, flagged = [], list = shots().length ? shots() : [{ index: 0, start: app.start, end: app.end }];
  for (const s of list) for (let k = 0; k < samples; k++) {
    const f = Math.round(s.start + (s.end - s.start) * (samples < 2 ? 0 : k / (samples - 1)));
    await go(f); applyLooks();
    const cam = app.activeCam?.metadata?.camera; if (!cam) throw new Error('Add a camera first');
    const world = cam.getViewMatrix(true).clone().invert(), t = Math.tan(cam.fov / 2), asp = app.res[0] / app.res[1], z = app.scene.useRightHandedSystem ? -1 : 1;
    const origin = Vector3.TransformCoordinates(Vector3.Zero(), world);
    let empty = 0;
    for (let x = 0; x < 8; x++) for (let y = 0; y < 6; y++) {
      const dir = Vector3.TransformNormal(new Vector3(((x + .5) / 4 - 1) * t * asp, ((y + .5) / 3 - 1) * t, z), world).normalize();
      const hit = app.scene.pickWithRay(Object.assign(app.scene.createPickingRay(0, 0, null, cam), { origin, direction: dir, length: 1000 }), m => m.isEnabled() && m.isVisible && !m.metadata?.ui);
      if (!hit?.hit || hit.pickedMesh.metadata?.id === app.groundId) empty++;
    }
    if (empty / 48 > threshold) flagged.push({ shot: s.index, frame: f, emptyPercent: Math.round(empty / 48 * 100) });
  }
  await go(was); return { checkedShots: list.length, flagged, ok: !flagged.length };
}

const LOOKS = {
  golden_hour: { exposure: 1.05, warm: .35, sat: 1.15, contrast: 1.1, bloom: .35 },
  teal_orange: { warm: .15, sat: 1.25, contrast: 1.3, vig: .35 },
  noir: { sat: 0, contrast: 1.5, vig: .5, grain: .08, warm: 0 },
  dreamy: { bloom: .6, bloomThreshold: .65, contrast: .95, sat: 1.05, warm: .1 },
  vivid: { sat: 1.4, contrast: 1.2, exposure: 1.05 },
  letterbox: { bars: .12 },
  neutral: { exposure: 1, warm: 0, sat: 1.05, contrast: 1.15, bloom: .22, bloomThreshold: .85, vig: .28, grain: .012, bars: 0 },
};
function look({ name }) { if (!LOOKS[name]) throw new Error('Looks: ' + Object.keys(LOOKS).join(', ')); Object.assign(app.film, LOOKS[name]); bus.emit('film'); return { look: name }; } // HDRI and fog untouched

function health() {
  const warnings = [], seen = new Map();
  for (const m of app.scene.meshes) {
    if (m.metadata?.ui || !m.getTotalVertices?.()) continue;
    if (m.getTotalVertices() > 100000) warnings.push(`Heavy mesh: ${m.name} (${m.getTotalVertices()} vertices)`);
    const p = m.getAbsolutePosition(), k = `${m.getTotalVertices()}@${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`;
    if (seen.has(k) && m.parent === null) warnings.push(`Possible duplicate: ${m.name} on ${seen.get(k)}`); else seen.set(k, m.name);
    const b = m.getBoundingInfo().boundingBox;
    for (const c of new Set(cuts.map(c => byId(c.cam)))) { const cp = c?.metadata?.camera?.globalPosition; if (cp && m.metadata?.id !== app.groundId && b.intersectsPoint(cp)) warnings.push(`Camera ${c.name} is inside ${m.name}`); }
  }
  return { ok: !warnings.length, warnings: warnings.slice(0, 50) };
}

const versions = async () => (await getKv('versions')) || [];
async function saveVersion() { const data = JSON.parse(JSON.stringify(serializeProject())), s = JSON.stringify(data), v = await versions(); if (v[0]?.s === s) return { id: v[0].id }; v.unshift({ id: Date.now(), s }); await putKv('versions', v.slice(0, 10)); return { id: v[0].id }; }
async function restoreVersion({ id }) { const v = (await versions()).find(x => x.id === Number(id)); if (!v) throw new Error('No such version'); await saveVersion(); await restoreProject(JSON.parse(v.s), { keepAssets: true }); bus.emit('hierarchy'); return { restored: v.id }; }
setInterval(() => { if (!document.hidden && !app.exporting) saveVersion().catch(e => console.warn('version', e)); }, 180000);

const NON_TRANSACTIONAL = /^(render\.|project\.export$|project\.import$)/;
async function batch({ calls = [], dryRun = false }) {
  if (!Array.isArray(calls) || !calls.length || calls.length > 100) throw new Error('calls must contain 1 to 100 tool calls.');
  const plan = calls.map((c, i) => {
    if (!c || typeof c.name !== 'string' || !c.name.trim()) throw new Error(`Call ${i + 1} needs a tool name.`);
    if (c.name === 'studio.batch' || NON_TRANSACTIONAL.test(c.name)) throw new Error(`studio.batch cannot include ${c.name}; that operation cannot be rolled back safely.`);
    return { index: i, name: c.name, arguments: c.arguments && typeof c.arguments === 'object' ? c.arguments : {} };
  });
  if (dryRun) return { dryRun: true, transactional: true, callCount: plan.length, wouldRun: plan.map(({ index, name }) => ({ index, name })) };
  const before = serializeProject(), beforeAssets = new Set(assets.keys()), results = [];
  for (const c of plan) {
    try {
      const result = await dispatchMcpTool(c.name, c.arguments);
      results.push({ index: c.index, name: c.name, ok: true, result });
    } catch (error) {
      let rollbackError = null;
      try {
        await restoreProject(before, { keepAssets: true });
        for (const id of [...assets.keys()]) if (!beforeAssets.has(id)) removeAsset(id);
      } catch (e) { rollbackError = e.message; }
      bus.emit('hierarchy'); bus.emit('keys'); bus.emit('world');
      return { committed: false, rolledBack: !rollbackError, rollbackError, failedAt: c.index, failedTool: c.name, error: error.message, results };
    }
  }
  return { committed: true, rolledBack: false, results };
}

async function town({ length = 72, spacing, roadWidth = 10, density = 'normal', style = 'suburban', trees = true, lamps = true, cars = true } = {}) {
  const len = Math.max(20, Math.min(600, Number(length) || 72)), rw = Math.max(5, Math.min(30, Number(roadWidth) || 10));
  if (!['sparse', 'normal', 'dense'].includes(density)) throw new Error('density must be sparse, normal or dense.');
  if (!['village', 'suburban', 'downtown', 'modern'].includes(style)) throw new Error('style must be village, suburban, downtown or modern.');
  const gap = Math.max(6, Math.min(30, Number(spacing) || ({ sparse: 18, normal: 11, dense: 7 }[density])));
  const palettes = {
    village: ['#dfc99e', '#b9c8a0', '#d7ad86', '#c4b6a3'],
    suburban: ['#c96f4a', '#d9b56c', '#6f9ab5', '#8fae7e', '#b98ba8'],
    downtown: ['#82909e', '#9ca8b2', '#6f7b89', '#c3b7a3'],
    modern: ['#c7cbd0', '#6e8495', '#b7a38d', '#8ca7a3'],
  };
  const specs = [{ type: 'road', name: 'Town Road', position: [0, 0, 0], options: { length: len, width: rw }, color: '#30343a' }];
  let row = 0;
  for (let z = -len / 2 + gap / 2; z <= len / 2 - gap / 2; z += gap, row++) for (const side of [-1, 1]) {
    const color = palettes[style][(row * 2 + (side > 0 ? 1 : 0)) % palettes[style].length];
    const x = side * (rw / 2 + (style === 'downtown' ? 7 : 5));
    const isTall = style === 'downtown' || style === 'modern' || (style === 'suburban' && row % 3 === 2);
    const type = style === 'village' || style === 'suburban' && !isTall ? 'house' : 'building';
    specs.push({ type, name: `${style} ${type} ${row + 1}-${side < 0 ? 'L' : 'R'}`, position: [x, 0, z], rotationY: side < 0 ? 90 : -90, color,
      roofColor: style === 'modern' ? '#424d59' : '#75483a', trimColor: '#ece6d8', style: style === 'modern' ? 'matte' : 'flat',
      options: type === 'building' ? { width: style === 'downtown' ? 5.5 : 4.5, depth: Math.max(4, gap * .48), height: style === 'downtown' ? 16 + (row % 4) * 5 : style === 'modern' ? 11 + (row % 3) * 3 : 8 + (row % 3) * 2 } : {} });
    if (trees && ['village','suburban'].includes(style) && row % (density === 'dense' ? 2 : 1) === 0) specs.push({ type: 'tree', position: [side * (rw / 2 + 1.7), 0, z + gap * .38], scale: .85 + (row % 3) * .12 });
    if (lamps && row % (density === 'sparse' ? 2 : 1) === 0) specs.push({ type: 'lamp', position: [side * (rw / 2 + 1.1), 0, z - gap * .35], scale: .9 });
    if (cars && row % 4 === 1 && style !== 'village') specs.push({ type: 'car', position: [side * (rw / 2 - 2), 0, z + gap * .2], rotationY: side < 0 ? 180 : 0, color: palettes[style][(row + 2) % palettes[style].length] });
  }
  if (specs.length > 500) throw new Error(`Town would create ${specs.length} props; reduce length or density (limit 500).`);
  const result = await dispatchMcpTool('model.create_props', { objects: specs });
  return { style, density, length: len, spacing: gap, roadWidth: rw, created: result.created, objects: result.objects, typeCounts: specs.reduce((o, x) => (o[x.type] = (o[x.type] || 0) + 1, o), {}) };
}

import { extraTools } from './extras.js';
export const movieTools = {
  ...extraTools,
  'shots.list': shots, 'shots.set': setShot, 'shots.coverage_check': coverage, 'film.apply_look': look, 'project.health': health,
  'project.save_version': saveVersion, 'project.list_versions': async () => (await versions()).map(v => ({ id: v.id, saved: new Date(v.id).toLocaleString() })), 'project.restore_version': restoreVersion,
  'studio.batch': batch, 'studio.undo': async () => (await undo(), { done: true }), 'studio.redo': async () => (await redo(), { done: true }), 'scene.generate_town': town,
};

const report = async p => { try { alert(JSON.stringify(await p, null, 1)); } catch (e) { status(e.message, true); } };
addMenu('Shots', [
  ['Shot list…', () => { const s = shots(); const a = prompt(s.map(x => `${x.index}: ${x.camera} ${x.frames}f ${x.transition}`).join('\n') + '\n\nEdit: number frames cut|fade|dip newPosition'); if (!a) return; const [i, f, t, to] = a.split(' '); try { setShot({ index: +i, frames: f ? +f : null, transition: t, moveTo: to ? +to : null }); } catch (e) { status(e.message, true); } }],
  ['Coverage check', () => report(coverage())], ['Health check', () => report(health())], ['Generate town', () => town().then(r => status(`Town: ${r.created} props`))],
  ['Save version', () => saveVersion().then(() => status('Version saved'))],
  ['Restore version…', async () => { const v = await movieTools['project.list_versions'](); const n = prompt(v.map((x, i) => `${i}: ${x.saved}`).join('\n') || 'No versions'); if (n && v[+n]) report(restoreVersion(v[+n])); }],
  'Looks', ...Object.keys(LOOKS).map(k => [k.replace('_', ' '), () => look({ name: k })]),
]);
