'use strict';
// Export the open project (or the open revision) as a project file: a full backup that the
// PORT EDS Designer backup app can load (Projects → Load backup file), and a plain JSON for scripts.
EDS.registerExport({
  id: 'project-file', label: 'Export project file (.json)',
  run(ctx) {
    const m = JSON.parse(JSON.stringify(ctx.fullModel));
    const name = String(ctx.project.name || 'Project').replace(/[^A-Za-z0-9 _.-]+/g, '').trim().replace(/\s+/g, '-') || 'Project';
    const doc = { format: 'port-eds-project', formatVersion: 1, exportedAt: new Date().toISOString(),
      project: { name: ctx.project.name, code: ctx.project.code, desc: ctx.project.desc }, model: m };
    if (ctx.project.revision) doc.revision = { name: ctx.project.revision };
    ctx.saveFile(name + '.json', new Blob([JSON.stringify(doc)], { type: 'application/json' }));
  }
});
