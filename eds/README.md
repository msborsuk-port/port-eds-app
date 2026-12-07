# PORT EDS Designer

Electrical distribution system (EDS) design tool for PORT: components, connectors and pins, wires and bought cables, a live wiring diagram,
harness drawings, BoMs and checks. It runs as a claude.ai artifact, so anyone in the organisation opens it in a browser (or installs it
from Claude as a desktop app) and edits live with the rest of the team. Contributors edit projects; Editors also change the shared parts
library, release revisions and delete projects permanently.

Live app: https://claude.ai/artifact/S4hz6bSmH7dSVQMpnZiwWL
Backup of the 7 Dec 2026 version: https://claude.ai/artifact/YcUvU29PmoW7Zi3n2T6nTW (own data; load a project file into it)

## Layout

```
index.html            page shell: header markup, CDN libraries, then the scripts in load order
css/app.css           all styles
js/00-core.js …       the app, as plain scripts sharing one global scope (load order matters; no build step)
  00-09               model, diagram engine, harnesses, BoM, drawings, tabs, checks, Excel
  10-store.js         storage: sharded projects, shared parts library, live sync and conflicts
  11-projects.js      Projects dialog (new, duplicate, rename, delete, restore, 7 Dec snapshot)
  12-revisions.js     released revisions: release, open read-only, compare, export, fork
  13-migrate.js       one-time move from the 7 Dec layout, with a verification record
  20-26               undo, diagram view, editor, dialogs, actions, exports, events
  30-plugins-api.js   EDS.registerCheck / EDS.registerExport and the More ▾ menu
  99-main.js          start-up
plugins/              one file per plugin (see below)
tests/                in-memory database stand-in + browser tests (Playwright)
tools/check.sh        syntax check + tests
```

## Data (artifact database)

| Path | What |
|---|---|
| `edsProjects/<pid>` | project card: name, code (drawing prefix), desc, created/updated by + at, deleted |
| `edsProjects/<pid>/shards/<topic>-<page>` | the model, one topic per shard set: `topo` (components, connectors), `pins`, `wires` (wires, cables, options), `harn`, `layout` (positions, routes, labels, regions), `misc` |
| `edsLibrary/parts/shards/parts-<page>` | team-wide parts library (Editors write) |
| `edsRevs/<rid>` + `/shards/*` | released revision: frozen topics + library |
| `edsMeta/migration` | result of the one-time upgrade |
| `projects/*`, `arch/*` | the 7 Dec layout, read-only since the upgrade (kept as a snapshot) |

Each topic has its own version, so two people editing different topics never clash, and a save writes only the topics (and pages) that
changed. A topic over ~200 KB is split into pages; page 0 carries the version and a hash of every page, so readers never mix pages from
two saves. People are stored as opaque user ids; names come from the `user` capability when shown.

DB rules (declared on the artifact): `edsLibrary`, `edsRevs`, `edsMeta` → write admin (Editor/Owner); `projects`, `arch` → write owner
(frozen); everything else → default (read everyone admitted, write Contributor and up).

## Plugins

A plugin is a file in `plugins/` plus a `<script>` tag in `index.html` between `js/30-plugins-api.js` and `js/99-main.js`:

```js
EDS.registerCheck({ id: 'my-check', label: 'What it checks', run(ctx) {
  return ctx.model.wires.filter(w => !w.gauge).map(w => ({ sev: 'warn', comp: ctx.index.compOfPin(w.a)?.id, msg: 'No gauge' }));
} });
EDS.registerExport({ id: 'my-export', label: 'Export something', run(ctx) { ctx.saveFile('x.csv', new Blob(['…'])); } });
```

`ctx` gives the selected build (`model`), the full model (`fullModel`), lookups (`index`), `project`, `user`, `saveFile`, `toast`, `esc`.
Plugins read; changes go through the editor. Examples: `plugins/project-file.js` (project file export, also the backup format) and
`plugins/check-duplicate-names.js`.

## Working on it

1. Edit the files; keep each script's top-level names unique (they share one global scope).
2. `tools/check.sh` (needs Node, Python and `pip install playwright && playwright install chromium`).
3. Publish all files to the artifact (Claude does this with publish_files; the artifact keeps every version, so a bad publish can be rolled back).

Project file format (`port-eds-project`, version 1): `{ format, formatVersion, exportedAt, project: {name, code, desc}, model }`, or
`projects: [ {project, model}, … ]` for several. The backup app loads both.
