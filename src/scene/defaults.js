// The starting scene: sun, one camera, and the default character (the base for future avatar creation).
import { app } from '../core/app.js';
import { createLight } from './lights.js';
import { createCamera } from './cameras.js';
import { loadDefaultCharacter } from './character.js';
import { select } from './selection.js';
import { setActiveCamera } from '../anim/cuts.js';

export async function buildDefaultScene() {
  createLight('sun', { quiet: true });
  const cam = createCamera({ name: 'Cam A', position: [4.5, 2.4, 6.5], target: [0, 1, 0], fovDeg: 40, quiet: true });
  setActiveCamera(cam);
  await loadDefaultCharacter({ quiet: true });
  select(null);
}
