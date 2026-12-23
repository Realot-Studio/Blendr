import { bus, status } from './app.js';
import { serializeProject, restoreProject } from '../project/project.js';

const undoStack = [];
const redoStack = [];
const MAX_HISTORY = 100;
let baseline = null;
let groupPending = false;
let idleTimer = null;
let restoring = false;

const snapshot = () => JSON.parse(JSON.stringify(serializeProject()));

function pushUndo() {
  if (!baseline) return;
  undoStack.push(baseline);
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack.length = 0;
}

export function markHistoryChange() {
  if (restoring) return;
  if (!baseline) baseline = snapshot();
  if (!groupPending) {
    pushUndo();
    groupPending = true;
  }
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    baseline = snapshot();
    groupPending = false;
    bus.emit('history');
  }, 300);
  bus.emit('history');
}

export async function undo() {
  if (restoring) return;
  clearTimeout(idleTimer);
  if (groupPending) {
    baseline = snapshot();
    groupPending = false;
  }
  const previous = undoStack.pop();
  if (!previous) { status('Nothing to undo'); return; }
  redoStack.push(snapshot());
  await restore(previous);
  status('Undo');
}

export async function redo() {
  if (restoring) return;
  clearTimeout(idleTimer);
  const next = redoStack.pop();
  if (!next) { status('Nothing to redo'); return; }
  undoStack.push(snapshot());
  await restore(next);
  status('Redo');
}

async function restore(data) {
  restoring = true;
  try {
    await restoreProject(data, { keepAssets: true });
    baseline = snapshot();
  } catch (e) {
    console.error(e);
    status(e.message, true);
  } finally {
    restoring = false;
    bus.emit('history');
  }
}

export function initHistory() {
  baseline = snapshot();
  ['hierarchy', 'transform', 'keys', 'world', 'film', 'material-changed', 'clips', 'captions', 'ik', 'range'].forEach(evt => bus.on(evt, markHistoryChange));
  bus.on('drag-end', markHistoryChange);
  addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'z') {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
    } else if (k === 'y') {
      e.preventDefault();
      redo();
    }
  });
  bus.emit('history');
}

export const canUndo = () => undoStack.length > 0;
export const canRedo = () => redoStack.length > 0;
