import { app, bus } from '../core/app.js';
import { applyFilm } from '../engine/film.js';
import { setEditorVfx } from '../engine/vfx.js';
export function initStats() {
  const box = document.createElement('div'); box.style.cssText = 'position:absolute;right:8px;top:8px;z-index:60;background:#1c1f26e6;color:#ddd;border:1px solid #444;border-radius:8px;padding:4px;font:11px monospace';
  const stats = document.createElement('button'), out = document.createElement('pre'); out.hidden = true; out.style.margin = '4px';
  const fx = document.createElement('button'); fx.id = 'btnVfx'; fx.title = 'Show VFX, shadows, god rays and light bounce in the editor (off = faster; renders always include them)';
  const label = () => { stats.textContent = 'Stats'; fx.textContent = 'VFX: ' + (app.editFx ? 'On' : 'Off'); fx.classList.toggle('on', app.editFx); };
  stats.onclick = () => { out.hidden = !out.hidden; tick(); };
  fx.onclick = () => { setEditorVfx(!app.editFx); applyFilm(); };
  bus.on('editor-vfx', label);
  function tick() {
    if (out.hidden) return; const s = app.scene, e = s.getEngine();
    out.textContent = [`fps ${e.getFps().toFixed(0)}`, `draw calls ${e._drawCalls?.current ?? 'n/a'}`, `triangles ${Math.round(s.getActiveIndices() / 3)}`, `meshes ${s.getActiveMeshes().length}/${s.meshes.length}`, `textures ${s.textures.length}`, `render ${e.getRenderWidth()}x${e.getRenderHeight()}`, `mode ${app.mode}`].join('\n');
  }
  app.scene.onBeforeRenderObservable.add(() => app.scene.getEngine()._drawCalls?.fetchNewFrame());
  setInterval(tick, 1000); bus.on('mode', applyFilm); box.append(stats, fx, out); (app.host || app.canvas.parentElement).append(box); label(); applyFilm();
}
