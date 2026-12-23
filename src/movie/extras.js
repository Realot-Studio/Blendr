// Path walking with auto-ground, character clips, lenses, talk mode, beat snap, ducking roles, stats overlay.
import { Vector3 } from 'babylon';
import { app, bus, status } from '../core/app.js';
import { byId, descendants } from '../scene/registry.js';
import { addKey } from '../anim/tracks.js';
import { walkCycle } from '../anim/clips.js';
import { cuts } from '../anim/cuts.js';
import { audioClips } from '../audio/audio.js';
import { faceOf, keyPath } from '../face/face.js';
import { addMenu } from '../ui/shell.js';

const node = id => { const n = id ? byId(id) || app.scene.getNodes().find(x => x.name === id && x.metadata) : app.selected; if (!n) throw new Error('Select an object or pass its id'); return n; };
const K = (n, path, f, v) => addKey(n.metadata.id, '', path, Math.round(f), v);

function groundAt(x, z, self) {
  const skip = new Set([self, ...descendants(self)]);
  const ray = Object.assign(app.scene.createPickingRay(0, 0, null, app.editorCam), { origin: new Vector3(x, 1.5, z), direction: new Vector3(0, -1, 0), length: 50 });
  const hit = app.scene.pickWithRay(ray, m => m.isEnabled() && m.isVisible && !m.metadata?.ui && !skip.has(m));
  return hit?.hit ? hit.pickedPoint.y : 0;
}
function walkPath({ id, points, speed = 1.4, start = Math.round(app.frame), facingOffset = 0, autoGround = true, run = false }) {
  const n = node(id); if (!points || points.length < 2) throw new Error('Give at least 2 [x,z] points');
  const v = run ? speed * 2.2 : speed, lift = autoGround ? n.position.y - groundAt(n.position.x, n.position.z, n) : 0;
  let f = start, heading = null;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i], d = Math.hypot(bx - ax, bz - az); if (!d) continue;
    let h = Math.atan2(bx - ax, bz - az) + facingOffset;
    if (heading !== null) { while (h - heading > Math.PI) h -= 2 * Math.PI; while (h - heading < -Math.PI) h += 2 * Math.PI; K(n, 'rotation.y', f, heading); }
    K(n, 'rotation.y', f + (heading === null ? 0 : 6), h); heading = h;
    const len = Math.max(1, Math.round(d / v * app.fps)), parts = Math.max(1, Math.ceil(d / 2));
    for (let j = 0; j <= parts; j++) { const u = j / parts, x = ax + (bx - ax) * u, z = az + (bz - az) * u, t = f + len * u; addKey(n.metadata.id, '', 'position.x', Math.round(t), x, 'linear'); addKey(n.metadata.id, '', 'position.z', Math.round(t), z, 'linear'); if (autoGround) K(n, 'position.y', t, groundAt(x, z, n) + lift); }
    f += len;
  }
  let limbs = true;
  const stepFrames = Math.max(3, Math.round(app.fps * (run ? 0.3 : 0.5)));
  try { walkCycle(n, { start, stepFrames, steps: Math.max(1, Math.round((f - start) / stepFrames)), swing: run ? 1.1 : 0.6 }); } catch { limbs = false; }
  app.end = Math.max(app.end, f); bus.emit('keys'); bus.emit('range'); return { start, end: f, limbsAnimated: limbs };
}

function action({ id, name, start = Math.round(app.frame), returnToNeutral = true, blend = 8 }) {
  const n = node(id), bones = descendants(n).filter(x => x.metadata?.kind === 'bone'), get = s => bones.find(b => b.name === s), fps = app.fps;
  const H = get('Hips'), arm = get('Right Arm Bone'), legs = [get('Left Leg Bone'), get('Right Leg Bone')];
  const touched = new Map(); let duration = 0;
  const pose = (b, path, keys) => {
    if (!b) throw new Error('Auto-rig the character first');
    const [p, axis] = path.split('.'), base = b[p][axis], key = `${b.metadata.id}|${path}`;
    touched.set(key, { bone: b, path, value: base });
    for (const [t, d] of keys) { K(b, path, start + t * fps, base + d); duration = Math.max(duration, t); }
  };
  if (name === 'jump') { pose(n, 'position.y', [[0, 0], [.2, -.1], [.5, .8], [.85, 0], [1, 0]]); legs.forEach(l => pose(l, 'rotation.x', [[0, 0], [.2, -.4], [.5, -.7], [.85, -.3], [1, 0]])); }
  else if (name === 'wave') pose(arm, 'rotation.z', [[0, 0], [.4, -2.4], [.65, -1.9], [.9, -2.4], [1.15, -1.9], [1.4, -2.4], [1.8, 0]]);
  else if (name === 'sit') { pose(H, 'position.y', [[0, 0], [.8, -.4]]); legs.forEach(l => pose(l, 'rotation.x', [[0, 0], [.8, -1.5]])); }
  else if (name === 'idle') pose(H, 'position.y', [[0, 0], [1, .02], [2, 0], [3, .02], [4, 0]]);
  else throw new Error('Actions: jump, wave, sit, idle');
  const neutralFrame = Math.round(start + (duration + Math.max(0, blend) / fps) * fps);
  if (returnToNeutral) for (const { bone, path, value } of touched.values()) K(bone, path, neutralFrame, value);
  bus.emit('keys'); bus.emit('range');
  return { action: name, start, end: Math.round(start + duration * fps), returnToNeutral: !!returnToNeutral, neutralFrame: returnToNeutral ? neutralFrame : null };
}

function lens({ mm = 35, focus, blur = false }) {
  const cam = app.activeCam?.metadata?.camera; if (!cam) throw new Error('Add a camera first');
  cam.fov = 2 * Math.atan(12 / mm); app.film.dofFocal = mm; if (focus != null) app.film.dofFocus = focus; app.fx.dof = blur; bus.emit('film'); return { mm, blur };
}

const times = c => ({ t0: c.start / app.fps, len: (c.outPoint - c.inPoint) / c.speed });
const clip = id => { const c = id ? audioClips.find(a => a.id === id) : audioClips[0]; if (!c) throw new Error('No audio clip'); return c; };
function loud(c, frame) { // RMS of the clip during one timeline frame
  const data = c.buffer.getChannelData(0), t = (frame - c.start) / app.fps * c.speed + c.inPoint;
  if (t < c.inPoint || t >= c.outPoint) return 0;
  const a = Math.floor(t * c.buffer.sampleRate), b = Math.min(data.length, a + Math.ceil(c.buffer.sampleRate / app.fps)); let s = 0;
  for (let i = a; i < b; i++) s += data[i] * data[i];
  return Math.sqrt(s / Math.max(1, b - a));
}
function talk({ id, audioId }) {
  const face = faceOf(node(id)); if (!face) throw new Error('This character has no face yet');
  const c = clip(audioId), end = Math.round(c.start + times(c).len * app.fps); let keys = 0;
  for (let f = Math.round(c.start); f <= end; f += 2) { keyPath(face, 'mouthOpen', f === end ? 0 : Math.min(1, loud(c, f) * 6), f); keys++; }
  return { keys };
}
function snapCuts({ audioId, sensitivity = 1.6 } = {}) {
  const c = clip(audioId), end = c.start + times(c).len * app.fps, beats = []; let avg = 0;
  for (let f = Math.round(c.start); f < end; f++) { const v = loud(c, f); if (v > avg * sensitivity && v > .03 && f - (beats.at(-1) ?? -99) > app.fps / 4) beats.push(f); avg = avg * .9 + v * .1; }
  let moved = 0;
  cuts.forEach((s, i) => { if (!i || !beats.length) return; const b = beats.reduce((p, q) => Math.abs(q - s.f) < Math.abs(p - s.f) ? q : p); if (Math.abs(b - s.f) <= app.fps / 2 && b > cuts[i - 1].f) { s.f = b; moved++; } });
  bus.emit('keys'); return { beats: beats.length, cutsMoved: moved };
}
function audioRole({ audioId, role }) { const c = clip(audioId); c.role = role; bus.emit('audio'); return { id: c.id, role }; }

let box = null, timer = null;
function toggleStats() {
  if (box) { clearInterval(timer); box.remove(); box = null; return { stats: false }; }
  box = document.createElement('div'); box.style.cssText = 'position:absolute;left:8px;bottom:8px;z-index:20;background:#000a;color:#ddd;font:11px monospace;padding:6px 8px;border-radius:6px;pointer-events:none;white-space:pre';
  document.getElementById('vp').append(box);
  timer = setInterval(() => {
    const p = app.activeCam?.metadata?.camera?.globalPosition;
    const inside = p && app.scene.meshes.find(m => m.isEnabled() && m.isVisible && !m.metadata?.ui && m.getTotalVertices() && m.metadata?.id !== app.groundId && m.getBoundingInfo().boundingBox.intersectsPoint(p));
    box.textContent = `${app.engine.getFps().toFixed(0)} fps · ${Math.round(app.scene.getActiveIndices() / 3)} tris` + (inside ? `\n⚠ camera inside ${inside.name}` : '');
  }, 500);
  return { stats: true };
}

export const extraTools = { 'character.walk_path': walkPath, 'character.action': action, 'camera.lens': lens, 'face.talk': talk, 'audio.snap_cuts_to_beats': snapCuts, 'audio.set_role': audioRole, 'view.toggle_stats': toggleStats };

const run = f => { try { const r = f(); status(JSON.stringify(r)); } catch (e) { status(e.message, true); } };
const ask = (q, d) => prompt(q, d);
addMenu('Animate', [
  ['Walk path…', () => { const s = ask('x,z points separated by spaces', '0,0 0,6 4,10'); if (s) run(() => walkPath({ points: s.trim().split(/\s+/).map(p => p.split(',').map(Number)) })); }],
  ...['jump', 'wave', 'sit', 'idle'].map(name => [name, () => run(() => action({ name }))]),
  ['Talk from audio', () => run(() => talk({}))], ['Snap cuts to beats', () => run(() => snapCuts())],
  ['Mark audio as voice/music…', () => { const s = ask(audioClips.map((a, i) => `${i}: ${a.name}`).join('\n') + '\n\nType: number voice|music'); if (!s) return; const [i, role] = s.split(' '); run(() => audioRole({ audioId: audioClips[+i]?.id, role })); }],
  ...[24, 35, 50, 85].map(mm => [`${mm} mm lens`, () => run(() => lens({ mm }))]),
  ['Stats overlay', () => run(toggleStats)],
]);

// Weather, whip pan, object animate in/out (titles too), snap to surface, waveform lane.
async function weather({ type }) {
  const { dispatchMcpTool: call } = await import('../mcp/bridge.js');
  const set = { rain: ['rain', { color: '#8c99a8', near: 8, far: 70 }], snow: ['snow', { color: '#cfd8e3', near: 10, far: 80 }], fog: [null, { color: '#b8c0c8', near: 4, far: 45 }] }[type];
  if (!set && type !== 'clear') throw new Error('Weather: rain, snow, fog, clear');
  if (set?.[0]) await call('fx.create_effect', { type: set[0] });
  await call('world.set_fog', set ? set[1] : { enabled: false });
  return { weather: type, note: type === 'clear' ? 'Fog off. Delete rain/snow objects in the outliner.' : undefined };
}
function whip({ start = Math.round(app.frame), frames = 8, degrees = 90 }) {
  const n = app.activeCam; if (!n) throw new Error('Add a camera first');
  if (n.rotationQuaternion) { n.rotation = n.rotationQuaternion.toEulerAngles(); n.rotationQuaternion = null; }
  const y = n.rotation.y; K(n, 'rotation.y', start, y); K(n, 'rotation.y', start + frames, y + degrees * Math.PI / 180); bus.emit('keys'); return { start, end: start + frames };
}
function animate({ id, style = 'pop', start = Math.round(app.frame), frames = Math.round(app.fps / 2), out = false }) {
  const n = node(id), a = out ? start + frames : start, b = out ? start : start + frames; // a = hidden pose, b = shown pose
  if (style === 'pop') for (const ax of ['x', 'y', 'z']) { K(n, 'scaling.' + ax, a, 0.001); K(n, 'scaling.' + ax, b, n.scaling[ax]); }
  else if (style === 'rise' || style === 'slide') { const ax = style === 'rise' ? 'y' : 'x', v = n.position[ax]; K(n, 'position.' + ax, a, v - (style === 'rise' ? 1 : 6)); K(n, 'position.' + ax, b, v); }
  else throw new Error('Styles: pop, rise, slide');
  bus.emit('keys'); return { style, start };
}
function snapToSurface({ id }) {
  const n = node(id); n.computeWorldMatrix(true);
  const low = n.getHierarchyBoundingVectors().min.y; n.position.y += groundAt(n.position.x, n.position.z, n) - low; bus.emit('transform', n); return { y: n.position.y };
}
let lane = null, laneTimer = null;
function toggleWaveform() {
  if (lane) { clearInterval(laneTimer); lane.remove(); lane = null; return { waveform: false }; }
  lane = Object.assign(document.createElement('canvas'), { height: 48 }); lane.style.cssText = 'display:block;width:100%;height:48px;background:#111;cursor:pointer';
  document.getElementById('tlwrap').prepend(lane);
  lane.onclick = async e => { const { go } = await import('../anim/tracks.js'); go(Math.round(app.start + e.offsetX / lane.clientWidth * (app.end - app.start))); };
  const draw = () => {
    const w = lane.width = lane.clientWidth, g = lane.getContext('2d'), span = Math.max(1, app.end - app.start), X = f => (f - app.start) / span * w;
    for (const c of audioClips) { g.fillStyle = c.role === 'voice' ? '#ffb35c' : '#5cc8ff'; for (let x = 0; x < w; x += 2) { const h = Math.min(48, loud(c, app.start + x / w * span) * 140); g.fillRect(x, 24 - h / 2, 1, h); } }
    g.fillStyle = '#777'; for (const s of cuts) g.fillRect(X(s.f), 0, 1, 48); g.fillStyle = '#fff'; g.fillRect(X(app.frame), 0, 2, 48);
  };
  draw(); laneTimer = setInterval(draw, 200); return { waveform: true };
}
Object.assign(extraTools, { 'world.weather': weather, 'camera.whip_pan': whip, 'object.animate_in_out': animate, 'scene.snap_to_surface': snapToSurface, 'view.toggle_waveform': toggleWaveform });
const arun = async f => { try { status(JSON.stringify(await f())); } catch (e) { status(e.message, true); } };
addMenu('Effects', [
  ...['rain', 'snow', 'fog', 'clear'].map(type => ['Weather: ' + type, () => arun(() => weather({ type }))]),
  ['Whip pan', () => arun(() => whip({}))], ...['pop', 'rise', 'slide'].map(style => ['Animate in: ' + style, () => arun(() => animate({ style }))]),
  ['Animate out: pop', () => arun(() => animate({ out: true }))], ['Snap to surface', () => arun(() => snapToSurface({}))], ['Waveform lane', () => arun(toggleWaveform)],
]);

// Layout grid snapping, plus light leak / lens flare (composited into the exported video).
let grid = 0;
function layoutGrid({ size = grid ? 0 : 1 }) { grid = Math.max(0, +size); return { gridSize: grid }; }
bus.on('drag-end', () => { const n = app.selected; if (!grid || !n?.position || n.metadata?.kind === 'bone') return; n.position.x = Math.round(n.position.x / grid) * grid; n.position.z = Math.round(n.position.z / grid) * grid; bus.emit('transform', n); });
function overlay({ leak = 0, flare = 0 }) { app.film.leak = Math.min(1, Math.max(0, leak)); app.film.flare = Math.min(1, Math.max(0, flare)); bus.emit('film'); return { leak: app.film.leak, flare: app.film.flare, note: 'Visible in the exported video only.' }; }
Object.assign(extraTools, { 'scene.layout_grid': layoutGrid, 'film.light_overlay': overlay });
addMenu('Light FX', [
  ['Grid snap on/off', () => run(() => layoutGrid({}))], ['Light leak', () => run(() => overlay({ leak: .6, flare: app.film.flare || 0 }))],
  ['Lens flare', () => run(() => overlay({ flare: .6, leak: app.film.leak || 0 }))], ['Clear light FX', () => run(() => overlay({}))],
]);
