import { initStats } from './ui/stats.js';
// Blendr Studio · Babylon — boot sequence.
import { app, bus, status } from './core/app.js';
import { initPivotCursor } from './core/pivots.js';
import { $ } from './core/dom.js';
import { initEngine, startRenderLoop } from './engine/engine.js';
import { initEnvironment, ground } from './engine/environment.js';
import { initFilm, applyFilm } from './engine/film.js';
import { initVfx } from './engine/vfx.js';
import { initGizmos } from './engine/gizmos.js';
import { initSelection } from './scene/selection.js';
import { buildShell } from './ui/shell.js';
import { initOutliner } from './ui/outliner.js';
import { initToolbar } from './ui/toolbar.js';
import { initMenus } from './ui/menus.js';
import { initPicking } from './ui/picking.js';
import { initTimelineUI } from './ui/timeline-ui.js';
import { tick } from './anim/tracks.js';
import { buildDefaultScene } from './scene/defaults.js';
import { hooks } from './project/project.js';
import { eulerizeBones } from './rig/rig.js';
import { solveLive } from './rig/ik.js';
import './ui/panels/index.js';
import './sequencer/sequencer.js';
import './audio/audio.js';
import { initHistory } from './core/history.js';
import { initScenes } from './project/scenes.js';
import { restoreMcpConnection } from './mcp/bridge.js';
import { clearStaleExportMarker } from './render/export.js';
import { restoreSketchfabConnection } from './library/online.js';

async function boot() {
  initEngine($('#vp')); initPivotCursor();
  initEnvironment(); app.groundId = ground.metadata.id;
  initVfx(); initFilm(); initSelection(); initGizmos();
  buildShell(); initOutliner(); initToolbar(); initMenus(); initPicking(); initTimelineUI();
  hooks.defaultScene = buildDefaultScene;
  await initScenes();
  await clearStaleExportMarker();
  initHistory();
  await import('./movie/tools.js');
  startRenderLoop(dt => { tick(dt); solveLive(); eulerizeBones(); applyFilm(); });
  bus.emit('hierarchy'); bus.emit('selection', null); initStats(); window.__blendr = { app, ready: true };
  void restoreMcpConnection();
  void restoreSketchfabConnection();
  status('Ready — Add ▸ shapes, lights, cameras; press Space to play');
}
boot().catch(e => { console.error(e); window.__blendr = { error: String(e.stack || e) }; document.body.append(Object.assign(document.createElement('pre'), { textContent: 'Boot failed:\n' + (e.stack || e), style: 'position:fixed;inset:20px;color:#f88;background:#000a;z-index:99;padding:12px;overflow:auto' })); });
