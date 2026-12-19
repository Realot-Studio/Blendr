// Expression library: named sets of morph-target (blendshape) weights that can be applied to any model with morph targets
// and keyed on the timeline. There is no built-in face: models bring their own blendshapes (e.g. an imported avatar head).
import { app, bus, status, fail } from '../core/app.js';
import { allEditorNodes, descendants, meshesOf } from '../scene/registry.js';
import { addKey } from '../anim/tracks.js';
import { registerProjectPart } from '../project/project.js';

const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
// Built-in presets use canonical shape keywords; each keyword matches any morph target whose name contains it.
export const BUILTIN = {
  neutral: {},
  happy: { smile: 1, cheeksquint: 0.5 },
  sad: { frown: 0.8, browinner: 0.9, browdown: 0.2 },
  angry: { browdown: 1, nosesneer: 0.4, mouthfrown: 0.4 },
  surprised: { jawopen: 0.6, browup: 1, eyewide: 1 },
  blink: { eyeblink: 1, blink: 1 },
  talk: { jawopen: 0.45, mouthfunnel: 0.2 },
  smirk: { smile: 0.5, mouthleft: 0.4 },
  scared: { eyewide: 1, browinner: 1, jawopen: 0.3 },
  disgust: { nosesneer: 1, mouthupperup: 0.6 },
};
let userLib = {};  // name -> {targetName: weight}

export const library = () => ({ ...Object.fromEntries(Object.keys(BUILTIN).map(k => [k, { builtin: true }])), ...Object.fromEntries(Object.keys(userLib).map(k => [k, { builtin: false }])) });
export const morphMeshes = root => (root ? meshesOf(root) : app.scene.meshes.filter(m => m.metadata?.ed)).filter(m => m.morphTargetManager?.numTargets);
export function targetsOf(root) { const out = []; morphMeshes(root).forEach(m => { const mgr = m.morphTargetManager; for (let i = 0; i < mgr.numTargets; i++) out.push({ mesh: m, index: i, target: mgr.getTarget(i), name: mgr.getTarget(i).name }); }); return out; }

function weightsFor(name, ts) {
  if (userLib[name]) {
    const saved = userLib[name], matched = ts.filter(t => Object.hasOwn(saved, t.name)).length;
    return { values: ts.map(t => saved[t.name] ?? 0), matched };
  }
  const def = BUILTIN[name]; if (!def) fail('Unknown expression ' + name);
  let matched = 0;
  const values = ts.map(t => {
    const n = norm(t.name); let w = 0;
    for (const [k, v] of Object.entries(def)) if (n.includes(k)) { w = Math.max(w, v); matched++; }
    return w;
  });
  return { values, matched };
}
function requireExpressionMatches(name, result) {
  if (name !== 'neutral' && result.matched === 0) fail(`No blendshape names matched the “${name}” preset. Use the sliders to pose this model, then Save it as a custom expression.`);
}
export function applyExpression(root, name, amount = 1) {
  const ts = targetsOf(root); if (!ts.length) fail('This object has no morph targets (blendshapes). Import a model that has them.');
  const result = weightsFor(name, ts); requireExpressionMatches(name, result);
  ts.forEach((t, i) => (t.target.influence = result.values[i] * amount)); bus.emit('transform'); bus.emit('expr'); return ts.length;
}
export function keyExpression(root, name, frame = app.frame, amount = 1) {
  const ts = targetsOf(root); if (!ts.length) fail('No morph targets on this object');
  const result = weightsFor(name, ts); requireExpressionMatches(name, result);
  ts.forEach((t, i) => { const owner = t.mesh.metadata?.id; if (owner) addKey(owner, 'morph:' + t.index, 'influence', frame, result.values[i] * amount); });
}
export function keyAllMorphs(root, frame = app.frame) { targetsOf(root).forEach(t => t.mesh.metadata?.id && addKey(t.mesh.metadata.id, 'morph:' + t.index, 'influence', frame)); }
export function saveExpression(root, name) {
  const ts = targetsOf(root); if (!ts.length) fail('No morph targets to save'); if (!name?.trim()) fail('Name the expression first');
  userLib[name.trim()] = Object.fromEntries(ts.filter(t => t.target.influence > 0.001).map(t => [t.name, +t.target.influence.toFixed(3)])); bus.emit('expr'); return name;
}
export function deleteExpression(name) { delete userLib[name]; bus.emit('expr'); }
export function resetMorphs(root) { targetsOf(root).forEach(t => (t.target.influence = 0)); bus.emit('expr'); }

registerProjectPart('expressions', { save: () => userLib, load: d => { userLib = d || {}; bus.emit('expr'); }, reset: () => { userLib = {}; } });
