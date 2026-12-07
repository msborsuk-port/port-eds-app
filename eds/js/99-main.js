'use strict';
bind(); setMode(ui.mode); updateUndo(); syncDgBar();
I = index(model); renderEditor(); renderDiagram(true); setStatus('local', 'Loading…');
initStore();
