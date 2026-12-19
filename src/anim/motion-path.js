// Motion paths: a Babylon lines mesh through an object's keyed positions (read from the track data, so it is exact).
import { MeshBuilder, Color3, Vector3 } from 'babylon';
import { app, bus } from '../core/app.js';
import { tracksOf, evaluateValue, trackOf } from './tracks.js';

let line = null, on = false;
export const motionPathOn = () => on;
export function setMotionPath(v) { on = v; refresh(); }
export function refresh() {
  line?.dispose(); line = null; const n = app.selected; if (!on || !n || app.camView) return;
  const id = n.metadata.id, tx = trackOf(id, '', 'position.x'), ty = trackOf(id, '', 'position.y'), tz = trackOf(id, '', 'position.z');
  if (![tx, ty, tz].some(Boolean)) return;
  const pts = [], s = app.start, e = app.end, st = Math.max(1, Math.round((e - s) / 160));
  const v = (t, f, fallback) => (t ? evaluateValue(t, f) : fallback);
  for (let f = s; f <= e; f += st) pts.push(new Vector3(v(tx, f, n.position.x), v(ty, f, n.position.y), v(tz, f, n.position.z)));
  if (pts.length < 2) return;
  line = MeshBuilder.CreateLines('Motion path', { points: pts }, app.scene); line.color = Color3.FromHexString('#ffb020'); line.metadata = { ui: true }; line.isPickable = false;
  line.parent = n.parent && n.parent.metadata?.ed ? n.parent : null; line.renderingGroupId = 1;
}
['selection', 'keys', 'range', 'camera-view'].forEach(e => bus.on(e, refresh));
