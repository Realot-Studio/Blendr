// Camera & FX tab: scene cameras + cuts, cinematic post stack (keyable), world (sky / fog / HDR / lighting presets).
import { app, bus, status } from '../../core/app.js';
import { $, el, row, hint, button, select, checkbox, colorInput, numberInput, rangeInput } from '../../core/dom.js';
import { registerPanel } from '../shell.js';
import { keyField } from '../fields.js';
import { cameraNodes, createCamera, cameraFromView } from '../../scene/cameras.js';
import { cuts, setActiveCamera, cutTo, removeCutNear } from '../../anim/cuts.js';
import { go } from '../../anim/tracks.js';
import { byId } from '../../scene/registry.js';
import { select as selectNode } from '../../scene/selection.js';
import { GRADES, applyGrade, setPost, setDOF, setSSAO, resetFilm, applyFilm } from '../../engine/film.js';
import { world, setSky, setFog, applyWorld, loadHDR, clearHDR, toggleGrid } from '../../engine/environment.js';
import { LIGHTING_PRESETS, applyLighting, threePoint } from '../../scene/lights.js';
import { setVfxOptions, setEditorVfx, lookTowardSun } from '../../engine/vfx.js';
import { setCameraView } from '../../engine/camview.js';

registerPanel({ id: 'vfx', title: 'VFX & light bounce', tab: ['Camera & FX', 'Movie'],
  build(b, p) {
    p.editor = checkbox(app.editFx, v => setEditorVfx(v));
    p.rays = checkbox(app.fx.godrays, v => { setVfxOptions({ godrays: v }); if (v) status('God rays show when the camera faces the sun (try "Look toward sun")'); });
    p.gi = checkbox(app.fx.gi, v => setVfxOptions({ gi: v }));
    const slider = (key, min, max) => { const i = rangeInput(app.fx[key], v => setVfxOptions({ [key]: v }), { min, max }); (p.sliders ||= []).push([key, i]); return i; };
    p.sliders = [];
    b.append(row('Show VFX in editor', p.editor, el('span', { text: 'off = faster; renders still include them' })),
      row('God rays', p.rays, button('Look toward sun', () => { if (!lookTowardSun()) status('Add a Sun light first', true); })),
      row('Ray strength', slider('godrayStrength', 0, 2)),
      row('Light bounce (GI)', p.gi),
      row('Bounce amount', slider('giAmount', 0, 3)),
      row('Bounce distance (m)', slider('giRadius', 0.5, 12)),
      hint('Light bounce is screen-space: coloured light spills between surfaces the camera can see, plus warm fill from the ground.'));
  },
  refresh(p) { p.editor.checked = !!app.editFx; p.rays.checked = !!app.fx.godrays; p.gi.checked = !!app.fx.gi;
    p.sliders.forEach(([key, i]) => { const input = i.matches?.('input') ? i : i.querySelector('input'); if (input && document.activeElement !== input) input.value = app.fx[key]; }); } });

registerPanel({ id: 'cameras', title: 'Cameras & cuts', tab: ['Camera & FX'],
  build(b, p) { p.sig = ''; },
  refresh(p) {
    const cams = cameraNodes(), sig = cams.map(c => c.metadata.id).join() + '|' + app.activeCamId + '|' + cuts.map(c => c.f + c.cam).join();
    if (sig === p.sig) return; p.sig = sig; const B = p.body; B.textContent = '';
    B.append(row('', button('+ Camera', () => createCamera()), button('From view', () => cameraFromView()), button('Camera view', () => setCameraView(!app.camView))));
    cams.forEach(c => B.append(row(c.name, el('span', { class: 'chip', text: c === app.activeCam ? 'ACTIVE' : '' }), button('Active', () => setActiveCamera(c)), button('Select', () => selectNode(c)), button('Cut here', () => cutTo(c)))));
    if (!cams.length) B.append(hint('No cameras. Add one, then use Camera view to see through it.'));
    B.append(el('h4', { text: 'Shot list (cuts)' }));
    cuts.forEach((c, i) => B.append(row(`f ${c.f}`, el('span', { text: byId(c.cam)?.name || '?' }), button('Go', () => go(c.f)), button('×', () => { cuts.splice(i, 1); bus.emit('keys'); }))));
    if (!cuts.length) B.append(hint('Cuts switch the active camera during playback and export.'));
  } });

registerPanel({ id: 'postfx', title: 'Cinematic post FX', tab: ['Camera & FX'],
  build(b, p) {
    p.upd = [];
    p.postToggle = checkbox(app.fx.post, v => { setPost(v); bus.emit('film'); bus.emit('fx'); });
    p.dofToggle = checkbox(app.fx.dof, v => setDOF(v));
    p.ssaoToggle = checkbox(app.fx.ssao, v => setSSAO(v));
    b.append(hint('All post-processing is off by default. Enable it only when you want the cinematic look. These controls are settings, not effects that are forced onto every new scene.'),
      row('Enable post-processing', p.postToggle, el('span', { text: 'ACES · bloom · grade · grain' })),
      row('Depth of field', p.dofToggle), row('SSAO', p.ssaoToggle));
    b.append(row('Grade', select(['—', ...Object.keys(GRADES)], '—', v => { if (v !== '—') applyGrade(v); }), button('Reset', () => { resetFilm(); bus.emit('film'); })));
    const F = (l, path, o) => b.append(keyField(p.upd, l, 'film', '', path, o));
    F('Exposure', 'exposure', { step: 0.05, min: 0 }); F('Contrast', 'contrast', { step: 0.05 }); F('Saturation', 'sat', { step: 0.05, min: 0 }); F('Warmth', 'warm', { step: 0.05, min: -1, max: 1 });
    F('Bloom', 'bloom', { step: 0.05, min: 0 }); F('Vignette', 'vig', { step: 0.05, min: 0 }); F('Grain', 'grain', { step: 0.005, min: 0 }); F('Aberration', 'aber', { step: 0.02, min: 0 });
    F('Letterbox bars', 'bars', { step: 0.01, min: 0, max: 0.4 }); F('Fade to black', 'fade', { step: 0.05, min: 0, max: 1 });
    F('DOF focus (m)', 'dofFocus', { step: 0.5, min: 0.2 }); F('DOF f-stop', 'dofFStop', { step: 0.2, min: 0.7 });
    b.append(button('Focus DOF on selection', () => { const s = app.selected, c = app.activeCam; if (!s || !c) return status('Select an object and have an active camera', true); app.film.dofFocus = Math.max(0.3, s.getAbsolutePosition().subtract(c.getAbsolutePosition()).length()); setDOF(true); applyFilm(); bus.emit('film'); }));
  },
  refresh(p) { p.upd.forEach(u => u()); if (p.postToggle) p.postToggle.checked = !!app.fx.post; if (p.dofToggle) p.dofToggle.checked = !!app.fx.dof; if (p.ssaoToggle) p.ssaoToggle.checked = !!app.fx.ssao; } });

registerPanel({ id: 'world', title: 'World & lighting', tab: ['Camera & FX', 'Movie'], open: false,
  build(b, p) {
    const apply = () => { applyWorld(); };
    b.append(row('Lighting preset', select(['—', ...Object.keys(LIGHTING_PRESETS)], '—', v => { if (v !== '—') applyLighting(v); })), row('', button('Three-point lights', () => threePoint())));
    b.append(row('Sky top / bottom', colorInput(world.skyTop, v => { world.skyTop = v; apply(); }), colorInput(world.skyBottom, v => { world.skyBottom = v; apply(); })));
    b.append(row('Ambient', rangeInput(world.ambient, v => { world.ambient = v; apply(); }, { min: 0, max: 1.5 })));
    b.append(row('Environment ×', rangeInput(world.envIntensity, v => { world.envIntensity = v; apply(); }, { min: 0, max: 3 })));
    const fog = world.fog || { color: '#c4ccd4', near: 20, far: 120 };
    b.append(row('Fog', checkbox(!!world.fog, v => setFog(v ? { ...fog } : null)), colorInput(fog.color, v => { if (world.fog) { world.fog.color = v; apply(); } })));
    b.append(row('Fog near / far', numberInput(fog.near, v => { if (world.fog) { world.fog.near = v; apply(); } }, { step: 1 }), numberInput(fog.far, v => { if (world.fog) { world.fog.far = v; apply(); } }, { step: 5 })));
    b.append(row('HDR environment', button('Load .hdr…', () => $('#fileHdr').click()), button('Clear', () => clearHDR())), row('Grid', button('Toggle', toggleGrid)));
    $('#fileHdr').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadHDR(f); };
  } });
