// Selection: one active editor object, Babylon HighlightLayer feedback, gizmo attachment.
import { HighlightLayer, Color3 } from 'babylon';
import { app, bus } from '../core/app.js';
import { isEditor, kindOf, meshesOf } from './registry.js';
import { attachGizmo } from '../engine/gizmos.js';
import { getPivotTarget } from '../core/pivots.js';

let hl = null;
export function initSelection() {
  hl = new HighlightLayer('selection', app.scene, { blurHorizontalSize: 0.7, blurVerticalSize: 0.7, mainTextureRatio: 0.5 });
  hl.innerGlow = false;
  bus.on('hierarchy', () => { if (app.selected?.isDisposed?.()) select(null); });
}
export function setHighlightEnabled(on) { if (hl) hl.isEnabled = on; }
export const isHighlightEnabled = () => !!hl?.isEnabled;

export function select(node, { quiet = false } = {}) {
  if (node && (node.isDisposed?.() || !isEditor(node))) node = null;
  app.selected = node;
  if (node?.metadata?.kind === 'bone') app.lastBone = node;
  refreshHighlight();
  if (node && app.pivotMode !== 'origin') getPivotTarget(node, app.pivotMode);
  attachGizmo(node, { small: kindOf(node) === 'bone' });
  if (!quiet) bus.emit('selection', node);
}

export function refreshHighlight() {
  if (!hl) return;
  hl.removeAllMeshes();
  const n = app.selected; if (!n || app.camView) return;
  const col = kindOf(n) === 'bone' ? Color3.FromHexString('#ffb020') : Color3.FromHexString('#ff9a2e');
  meshesOf(n).forEach(m => { if (!m.metadata?.pickFor && m.isEnabled() && m.getTotalVertices() > 0) hl.addMesh(m, col); });
}
bus.on('camera-view', () => refreshHighlight());
