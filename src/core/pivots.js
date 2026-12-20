// Pivot modes for ordinary scene objects. Helper wrappers preserve world transforms.
import { TransformNode, Vector3, MeshBuilder, StandardMaterial, Color3 } from 'babylon';
import { app, bus, status } from './app.js';
import { setParentKeepWorld } from '../scene/registry.js';
const wrappers = new WeakMap();
let cursorMarker = null;
function wrapperOf(n) { return n?.hingePivotNode || wrappers.get(n) || null; }
function worldPos(n) { n.computeWorldMatrix(true); return n.getAbsolutePosition().clone(); }
function ensureWrapper(n, point) {
  if (!n || n.isDisposed?.()) return null;
  let w = wrapperOf(n);
  if (w) { const p=w.parent; p?.computeWorldMatrix(true); w.position.copyFrom(p ? Vector3.TransformCoordinates(point,p.getWorldMatrix().clone().invert()) : point); w.rotation.setAll(0); w.scaling.setAll(1); setParentKeepWorld(n,w); if(n.hingePivotNode===w)n.metadata.hinge={p:w.position.asArray()}; return w; }
  const parent=n.parent||null, pivot=new TransformNode(`${n.name} pivot`,app.scene);
  pivot.metadata={editorPivotHelper:true}; pivot.parent=parent; parent?.computeWorldMatrix(true);
  pivot.position.copyFrom(parent ? Vector3.TransformCoordinates(point,parent.getWorldMatrix().clone().invert()) : point);
  pivot.rotation.setAll(0); pivot.scaling.setAll(1); setParentKeepWorld(n,pivot); wrappers.set(n,pivot); n.__editorPivotWrapper=pivot; return pivot;
}
function removeWrapper(n) { const w=wrapperOf(n); if(!w)return; setParentKeepWorld(n,w.parent||null); if(n.hingePivotNode===w){n.hingePivotNode=null;delete n.metadata.hinge;} wrappers.delete(n); n.__editorPivotWrapper=null; w.dispose(); }
export function getPivotTarget(n, mode=app.pivotMode) {
  if(!n)return null; if(mode==='origin'){removeWrapper(n);return n;}
  if(mode==='custom'){const pt=n.metadata?.customPivotWorld?Vector3.FromArray(n.metadata.customPivotWorld):worldPos(n);return ensureWrapper(n,pt);}
  return ensureWrapper(n,Vector3.FromArray(app.cursorPosition||[0,0,0]));
}
export function initPivotCursor() { updateCursorMarker(); }
export function setPivotMode(mode, { silent = false } = {}) { if(!['origin','custom','cursor'].includes(mode))return; app.pivotMode=mode; if(app.selected)getPivotTarget(app.selected,mode); bus.emit('pivot-mode',mode);bus.emit('transform',app.selected);if(!silent)status(`Pivot mode: ${mode==='origin'?'Object Origin':mode==='custom'?'Custom Pivot':'3D Cursor'}`); }
export function setCustomPivot(n,point) { if(!n)return; n.metadata.customPivotWorld=point.asArray(); setPivotMode('custom'); status(`Custom pivot placed for ${n.name}`); }
function updateCursorMarker() {
  if (!app.scene) return;
  if (!cursorMarker) {
    cursorMarker = new TransformNode('3D Cursor', app.scene);
    cursorMarker.metadata = { ui: true, pivotCursor: true };
    const dot = MeshBuilder.CreateSphere('3D Cursor center', { diameter: 0.10, segments: 12 }, app.scene);
    const mat = new StandardMaterial('3D Cursor material', app.scene);
    mat.emissiveColor = Color3.FromHexString('#ff4d78'); mat.disableLighting = true;
    dot.material = mat; dot.isPickable = false; dot.parent = cursorMarker; dot.metadata = { ui: true };
    const axes = [ ['x', new Vector3(0.22,0,0), new Vector3(0.09,0.012,0.012), '#ff5964'], ['y', new Vector3(0,0.22,0), new Vector3(0.012,0.09,0.012), '#66e39a'], ['z', new Vector3(0,0,0.22), new Vector3(0.012,0.012,0.09), '#5ca8ff'] ];
    axes.forEach(([name,pos,scale,color]) => { const bar=MeshBuilder.CreateBox(`3D Cursor ${name}`,{size:1},app.scene); const m=new StandardMaterial(`3D Cursor ${name} material`,app.scene);m.emissiveColor=Color3.FromHexString(color);m.disableLighting=true;bar.material=m;bar.position.copyFrom(pos);bar.scaling.copyFrom(scale);bar.isPickable=false;bar.parent=cursorMarker;bar.metadata={ui:true}; });
  }
  cursorMarker.position.copyFrom(Vector3.FromArray(app.cursorPosition));
  cursorMarker.setEnabled(!app.camView && !app.exporting);
}
export function setCursorPosition(point, { silent = false } = {}) { app.cursorPosition=point.asArray(); updateCursorMarker(); if(app.pivotMode==='cursor'&&app.selected)getPivotTarget(app.selected,'cursor');bus.emit('cursor-moved',app.cursorPosition);bus.emit('transform',app.selected);if(!silent)status(`3D Cursor: ${app.cursorPosition.map(v=>v.toFixed(2)).join(', ')}`); }
export function cursorToSelection() { if(!app.selected)return status('Select an object first',true);setCursorPosition(worldPos(app.selected)); }
export function beginPivotPick() { app.pivotPicking='custom';status('Click a visible surface to place the custom pivot. Press Esc to cancel.'); }
export function beginCursorPick() { app.pivotPicking='cursor';status('Click a visible surface to place the 3D Cursor. Press Esc to cancel.'); }
export function cancelPivotPick() { app.pivotPicking=false; }
export function acceptPivotPick(point) { const mode=app.pivotPicking;app.pivotPicking=false;if(!point)return;if(mode==='cursor')setCursorPosition(point);else if(app.selected)setCustomPivot(app.selected,point);else status('Select an object before placing its custom pivot',true); }
