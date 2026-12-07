'use strict';
/* ---------------- undo / mutations ---------------- */
let undoStack = [], redoStack = [];
function pushUndo() { undoStack.push(JSON.stringify(model)); if (undoStack.length > 80) undoStack.shift(); redoStack = []; }
function mutate(fn, structural = true) {
  if (state.readOnly) return;
  pushUndo(); fn(model); syncInline(model); I = index(model); scheduleSave();
  if (structural) renderEditor(); else refreshLight();
  diagramChanged(); updateUndo();
}
function refreshLight() { $('#chkCount').textContent = computeChecks().filter(c => c.sev !== 'info').length; }
function updateUndo() { $('#undo').disabled = !undoStack.length || state.readOnly; $('#redo').disabled = !redoStack.length || state.readOnly; }
function undo() { if (!undoStack.length || state.readOnly) return; redoStack.push(JSON.stringify(model)); model = JSON.parse(undoStack.pop()); I = index(model); scheduleSave(); renderEditor(); diagramChanged(); updateUndo(); }
function redo() { if (!redoStack.length || state.readOnly) return; undoStack.push(JSON.stringify(model)); model = JSON.parse(redoStack.pop()); I = index(model); scheduleSave(); renderEditor(); diagramChanged(); updateUndo(); }
