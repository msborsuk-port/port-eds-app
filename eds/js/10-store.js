'use strict';
/* ---------------- storage: sharded projects, shared parts library ----------------
Database layout (artifact db):
  edsProjects/<pid>                  project card: name, code (drawing prefix), desc, created/updated by+at, deleted…
  edsProjects/<pid>/shards/<k>-<i>   the project's model, split by topic (PROJECT_CHUNKS) and paged when a topic is large
  edsLibrary/parts/shards/<k>-<i>    the team-wide parts library (model.parts); Editors write it
  edsRevs/<rid>                      a released revision (pid, name, note, counts); shards below it freeze model + library
  edsMeta/migration                  record of the one-time move from the 7 Dec layout (projects/*, arch/*), which stays untouched
A shard document: { k, i, d, and on page 0 only: n (pages), v (version of the topic), w (writer tab), by, at, h (page hashes) }.
Every topic carries its own version, so a layout drag and a pin edit by two people never clash, and only changed topics are written.
*/
let db = null, downloads = null, userApi = null, myId = null, canPurge = false, libRO = false, permRO = false;
let dirty = false, saving = false, saveAgain = false, saveTimer = null, loaded = false;
const LOCAL_KEY = 'pbw-model', PROJ_KEY = 'eds-project';
const SESSION = Math.random().toString(36).slice(2, 10);
const PAGE_BYTES = 200000;
const projects = new Map();
let projLoaded = false, curPid = null, openSeq = 0, metaTouchAt = 0, metaTouching = false, projDlg = false, projQ = '';
let projChan = null, libChan = null, revView = null;

/* ---- topics ---- */
const omit = (o, keys) => { const r = {}; for (const k of Object.keys(o)) if (!keys.includes(k)) r[k] = o[k]; return r; };
const pickPut = fields => ({
  get: m => { const d = {}; for (const f of fields) if (m[f] !== undefined) d[f] = m[f]; return d; },
  put: (m, d) => { for (const f of fields) { if (d && d[f] !== undefined) m[f] = d[f]; else delete m[f]; } }
});
const LAY_C = ['dgPos', 'dgH'], LAY_K = ['dgGap'];
const KNOWN = ['components', 'connectors', 'pins', 'wires', 'cables', 'options', 'harnesses', 'dgOff', 'dgRoutes', 'regions', 'parts', 'version', 'updatedAt', 'updatedBy'];
const PROJECT_CHUNKS = [
  { k: 'topo', label: 'components and connectors',
    get: m => ({ components: (m.components || []).map(c => omit(c, LAY_C)), connectors: (m.connectors || []).map(k => omit(k, LAY_K)) }),
    put: (m, d) => { const lay = LAYOUT.get(m); m.components = (d && d.components) || []; m.connectors = (d && d.connectors) || []; LAYOUT.put(m, lay, true); } },
  { k: 'pins', label: 'pins', ...pickPut(['pins']) },
  { k: 'wires', label: 'wires, bought cables and build options', ...pickPut(['wires', 'cables', 'options']) },
  { k: 'harn', label: 'harnesses', ...pickPut(['harnesses']) },
  { k: 'misc', label: 'project settings',
    get: m => { const d = {}; for (const f of Object.keys(m)) if (!KNOWN.includes(f)) d[f] = m[f]; return d; },
    put: (m, d) => { for (const f of Object.keys(m)) if (!KNOWN.includes(f)) delete m[f]; Object.assign(m, d || {}); } },
];
const LAYOUT = { k: 'layout', label: 'diagram layout',
  get: m => {
    const c = {}, k = {};
    for (const x of m.components || []) { const e = {}; for (const f of LAY_C) if (x[f] !== undefined) e[f] = x[f]; if (Object.keys(e).length) c[x.id] = e; }
    for (const x of m.connectors || []) if (x.dgGap !== undefined) k[x.id] = x.dgGap;
    const d = { c, k }; for (const f of ['dgOff', 'dgRoutes', 'regions']) if (m[f] !== undefined) d[f] = m[f];
    return d;
  },
  put: (m, d, posOnly) => {
    d = d || {};
    for (const x of m.components || []) { for (const f of LAY_C) delete x[f]; const e = (d.c || {})[x.id]; if (e) Object.assign(x, e); }
    for (const x of m.connectors || []) { delete x.dgGap; const g = (d.k || {})[x.id]; if (g !== undefined) x.dgGap = g; }
    if (posOnly) return;
    for (const f of ['dgOff', 'dgRoutes', 'regions']) { if (d[f] !== undefined) m[f] = d[f]; else delete m[f]; }
  } };
PROJECT_CHUNKS.push(LAYOUT);   // layout last: it decorates the components the other topics built
const LIB_CHUNKS = [{ k: 'parts', label: 'parts library', ...pickPut(['parts']) }];

/* ---- canonical JSON, sizes, hashes, paging ---- */
function canon(x) {
  if (Array.isArray(x)) return '[' + x.map(v => v === undefined ? 'null' : canon(v)).join(',') + ']';
  if (x && typeof x === 'object') return '{' + Object.keys(x).sort().filter(k => x[k] !== undefined).map(k => JSON.stringify(k) + ':' + canon(x[k])).join(',') + '}';
  return JSON.stringify(x === undefined ? null : x);
}
const enc = new TextEncoder();
const bytes = s => enc.encode(s).length;
function hash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + ':' + s.length; }
function pageChunk(d) {
  if (bytes(canon(d)) <= PAGE_BYTES) return [d];
  const first = {}, entries = [];
  for (const f of Object.keys(d)) {
    const v = d[f];
    if (Array.isArray(v)) { if (!v.length) first[f] = []; v.forEach(x => entries.push([f, 'a', x])); }
    else if (v && typeof v === 'object') { const ks = Object.keys(v); if (!ks.length) first[f] = {}; ks.forEach(key => entries.push([f, 'o', key, v[key]])); }
    else first[f] = v;
  }
  // Even split by item count keeps page boundaries stable, so an edit rewrites only the page it falls in.
  const sizes = entries.map(e => bytes(canon(e[1] === 'a' ? e[2] : e[3])) + e[0].length + 16), total = sizes.reduce((s, x) => s + x, 0) + bytes(canon(first));
  const nPages = Math.max(1, Math.ceil(total / (PAGE_BYTES * 0.7))), per = Math.ceil(entries.length / nPages);
  const put = (pg, e) => { if (e[1] === 'a') (pg[e[0]] = pg[e[0]] || []).push(e[2]); else (pg[e[0]] = pg[e[0]] || {})[e[2]] = e[3]; };
  let pages = [first];
  for (let i = 0; i < entries.length; i++) { const pi = Math.floor(i / per); while (pages.length <= pi) pages.push({}); put(pages[pi], entries[i]); }
  if (pages.every(pg => bytes(canon(pg)) <= PAGE_BYTES)) return pages;
  // Fallback for very uneven items: fill pages greedily.
  for (const f of Object.keys(first)) if (Array.isArray(first[f]) ? first[f].length : (first[f] && typeof first[f] === 'object' && Object.keys(first[f]).length)) delete first[f];
  for (const f of Object.keys(d)) { const v = d[f]; if (Array.isArray(v) && !v.length) first[f] = []; else if (v && typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length) first[f] = {}; }
  pages = [first]; let cur = first, size = bytes(canon(first));
  entries.forEach((e, i) => { if (size + sizes[i] > PAGE_BYTES && Object.keys(cur).length) { cur = {}; pages.push(cur); size = 2; } put(cur, e); size += sizes[i]; });
  return pages;
}
function mergePages(pages) {
  const d = {};
  for (const p of pages) for (const f of Object.keys(p || {})) {
    const v = p[f];
    if (Array.isArray(v)) d[f] = (Array.isArray(d[f]) ? d[f] : []).concat(v);
    else if (v && typeof v === 'object') d[f] = Object.assign(d[f] && typeof d[f] === 'object' && !Array.isArray(d[f]) ? d[f] : {}, v);
    else d[f] = v;
  }
  return d;
}
// Shard documents for one topic, ready to write: pages 1… first, page 0 (the head, with the version) last.
function shardDocs(k, d, v) {
  const pages = pageChunk(d), h = pages.map(p => hash(canon(p)));
  const docs = pages.map((p, i) => ({ sid: k + '-' + i, data: i ? { k, i, d: p } : { k, i: 0, n: pages.length, v, w: SESSION, by: myId || null, at: nowIso(), h, d: p } }));
  return docs.slice(1).concat(docs[0]);
}
// Read one topic from a map of shard documents (sid → data). null = never written; 'partial' = pages from different saves.
function readChunk(docs, k) {
  const head = docs.get(k + '-0'); if (!head) return null;
  const n = head.n || 1, pages = [];
  for (let i = 0; i < n; i++) {
    const p = i ? docs.get(k + '-' + i) : head; if (!p) return 'partial';
    if (n > 1 && head.h && head.h[i] !== hash(canon(p.d || {}))) return 'partial';
    pages.push(p.d || {});
  }
  const d = mergePages(pages);
  return { d, v: head.v || 0, w: head.w || '', by: head.by || null, at: head.at || '', c: canon(d) };
}
// Build a whole model from shard maps (project topics + library topic).
function assemble(projDocs, libDocs) {
  const m = blank();
  for (const ch of PROJECT_CHUNKS) { const r = projDocs ? readChunk(projDocs, ch.k) : null; if (r && r !== 'partial') ch.put(m, clone(r.d)); }
  const L = libDocs ? readChunk(libDocs, 'parts') : null; m.parts = L && L !== 'partial' ? clone(L.d.parts || []) : [];
  return m;
}
async function writeShards(collPath, chunks, m, v) {
  for (const ch of chunks) for (const s of shardDocs(ch.k, ch.get(m), v || 1)) await db.doc(collPath + '/' + s.sid).set(s.data);
}
async function readShards(collPath) { const snap = await db.collection(collPath).get(); const map = new Map(); snap.docs.forEach(d => map.set(d.id, d.data())); return map; }

/* ---- channels: a live, versioned mirror of one shard collection ---- */
function makeChannel(name, path, chunks) { return { name, path, chunks, docs: new Map(), synced: {}, written: {}, loaded: false, unsub: null, conflicts: new Map(), partialTimer: null }; }
function chanSyncAll(ch) { for (const c of ch.chunks) { const r = readChunk(ch.docs, c.k); ch.synced[c.k] = { c: canon(c.get(model)), v: r && r !== 'partial' ? r.v : 0, w: r && r !== 'partial' ? r.w : '' }; } }
function chanDirty(ch) { return ch.chunks.filter(c => { const s = ch.synced[c.k]; return !s || canon(c.get(model)) !== s.c; }); }
function onChannelSnap(ch, snap, seq) {
  if (seq !== undefined && seq !== openSeq) return;
  const docs = new Map(); snap.docs.forEach(d => docs.set(d.id, d.data())); ch.docs = docs;
  ch.written = {}; for (const [sid, x] of docs) if (x && x.i) ch.written[sid] = canon(x);   // what the store holds, so unchanged pages aren't rewritten
  if (!ch.loaded) {
    if (snap.metadata && snap.metadata.fromCache && snap.empty) return;
    ch.loaded = true; maybeFinishLoad(); return;
  }
  if (!loaded) return;
  handleRemote(ch);
}
function handleRemote(ch) {
  const applied = [], who = new Set(); let partial = false;
  for (const c of ch.chunks) {
    const r = readChunk(ch.docs, c.k); if (!r) continue;
    if (r === 'partial') { partial = true; continue; }
    const s = ch.synced[c.k] || { c: '', v: 0, w: '' };
    if (r.w === SESSION) continue;                          // our own save coming back
    if (r.v < s.v || (r.v === s.v && r.w === s.w)) continue;
    if (r.c === s.c) { s.v = r.v; s.w = r.w; ch.synced[c.k] = s; continue; }
    if (canon(c.get(model)) === s.c) {                      // untouched here: take theirs
      const m = clone(model); c.put(m, clone(r.d)); model = normalize(m);
      ch.synced[c.k] = { c: canon(c.get(model)), v: r.v, w: r.w };
      applied.push(c); if (r.by) who.add(r.by);
    } else ch.conflicts.set(c.k, r);                        // changed here too: ask
  }
  if (partial) { clearTimeout(ch.partialTimer); ch.partialTimer = setTimeout(() => repairPartial(ch), 5000); }
  if (applied.length) {
    I = index(model); if (ui.sel && !I.comp.has(ui.sel)) ui.sel = null; renderEditor(); renderDiagram(true); updateUndo();
    const ids = [...who];
    if (!dirty) { setStatus('ok', 'Updated by someone else ' + timeNow()); if (ids.length) namesOf(ids).then(ns => { if (!dirty) setStatus('ok', `Updated by ${ids.map(i => i === myId ? 'you' : (ns[i] || 'someone')).join(', ')} ${timeNow()}`); }); }
  }
  showConflicts(ch);
}
// Pages left from two overlapping saves: whoever still has the topic rewrites it, once things are quiet.
function repairPartial(ch) {
  if (!loaded || state.readOnly) return;
  for (const c of ch.chunks) if (readChunk(ch.docs, c.k) === 'partial' && ch.synced[c.k]) ch.synced[c.k].c = '';
  scheduleSave();
}
function showConflicts(ch) {
  if (!ch.conflicts.size) { removeBanner('conflict-' + ch.name); return; }
  const labels = ch.chunks.filter(c => ch.conflicts.has(c.k)).map(c => c.label);
  addBanner('conflict-' + ch.name, `Someone else changed the ${esc(labels.join(', '))} ${ch.name === 'lib' ? 'in the shared parts library ' : ''}while you were editing.`, true, [
    { label: 'Load their version', fn: () => resolveConflicts(ch, 'theirs') },
    { label: 'Keep mine', fn: () => resolveConflicts(ch, 'mine') }
  ]);
}
function resolveConflicts(ch, how) {
  const m = clone(model);
  for (const c of ch.chunks) {
    const r = ch.conflicts.get(c.k); if (!r) continue;
    if (how === 'theirs') { c.put(m, clone(r.d)); ch.synced[c.k] = { c: '', v: r.v, w: r.w }; }
    else ch.synced[c.k] = { c: ch.synced[c.k] ? ch.synced[c.k].c : '', v: r.v, w: r.w };
  }
  ch.conflicts.clear();
  if (how === 'theirs') { model = normalize(m); for (const c of ch.chunks) if (ch.synced[c.k] && ch.synced[c.k].c === '') ch.synced[c.k].c = canon(c.get(model)); I = index(model); renderEditor(); renderDiagram(true); setStatus('ok', 'Loaded latest'); }
  else save();
  removeBanner('conflict-' + ch.name);
}
async function flushChannel(ch) {
  for (const c of ch.chunks) {
    const d = c.get(model), cc = canon(d), s = ch.synced[c.k] || { c: '', v: 0, w: '' };
    if (cc === s.c || ch.conflicts.has(c.k)) continue;
    const v = (s.v || 0) + 1, docs = shardDocs(c.k, d, v), keep = new Set(docs.map(x => x.sid));
    for (const x of docs) {
      const key = canon(x.data.i ? x.data : null);
      if (x.data.i && ch.written[x.sid] === key) continue;
      await db.doc(ch.path + '/' + x.sid).set(x.data);
      if (x.data.i) ch.written[x.sid] = key;
    }
    for (const sid of [...ch.docs.keys()]) if (sid.startsWith(c.k + '-') && !keep.has(sid)) { await db.doc(ch.path + '/' + sid).delete(); delete ch.written[sid]; }
    ch.synced[c.k] = { c: cc, v, w: SESSION };
  }
}
function libDirty() { return libChan && libChan.loaded && chanDirty(libChan).length > 0; }
function canEditLibrary() { return !libRO && (canPurge || !userApi); }
function revertLibrary() {
  const s = libChan.synced.parts; if (!s || !s.c) return;
  LIB_CHUNKS[0].put(model, JSON.parse(s.c)); I = index(model); renderEditor(); diagramChanged();
}

/* ---- names, status, helpers ---- */
const curProj = () => projects.get(curPid) || null;
function projName() { const p = curProj(); const n = (p && p.name) || (db ? 'No project open' : 'Local copy'); return revView ? n + ' · ' + revView.name : n; }
function projCode() { const p = curProj(); const c = String((p && p.code) || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return c || 'EDS'; }
function fileBase() { return projName().replace(/[^A-Za-z0-9 _.-]+/g, '').trim().replace(/\s+/g, '-') || 'EDS'; }
const pidOk = id => /^[A-Za-z0-9-]{1,60}$/.test(id || '');
const newPid = (p = 'p') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const nowIso = () => new Date().toISOString();
function relTime(iso) {
  if (!iso) return ''; const t = Date.parse(iso); if (!t) return '';
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return Math.round(s / 3600) + ' h ago';
  return new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}
async function namesOf(ids) {
  ids = [...new Set(ids.filter(Boolean))]; const out = {};
  if (!userApi || !ids.length) return out;
  try { const ps = await userApi.profiles(ids); ids.forEach(id => { out[id] = (ps && ps[id] && ps[id].name) || ''; }); } catch (e) { }
  return out;
}
async function nameOf(id) { if (id && id === myId) return 'you'; const n = await namesOf([id]); return n[id] || 'someone'; }
function renderProjHead() {
  const el = $('#projName'); if (!el) return;
  el.textContent = projName();
  $('#projBtn').disabled = !db;
  $('#projBtn').title = db ? 'Switch, create or manage projects' : 'Projects need shared storage';
}
function setHash(pid) { try { if (location.hash.slice(1) !== pid) history.replaceState(null, '', '#' + pid); } catch (e) { try { location.hash = pid; } catch (e2) { } } }
function setStatus(kind, text) { const el = $('#status'); el.className = 'status ' + (kind === 'ok' ? '' : kind); $('#statusText').textContent = text; }
function timeNow() { return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }

/* ---- saving ---- */
function scheduleSave() { if (state.readOnly) return; dirty = true; setStatus('saving', 'Unsaved changes'); clearTimeout(saveTimer); saveTimer = setTimeout(save, 700); }
async function save(retry) {
  if (state.readOnly || revView) return;
  if (saving) { saveAgain = true; return; }
  if (!db) { lsSet(LOCAL_KEY, JSON.stringify(model)); dirty = false; setStatus('local', 'Saved in this browser only'); return; }
  if (!loaded || !curPid || !projChan) return;
  if (projLoaded && !projects.has(curPid)) { setStatus('err', 'Not saved – this project was deleted'); return; }
  if (libDirty() && !canEditLibrary()) { revertLibrary(); toast('Only Editors can change the shared parts library, so that change wasn’t kept'); }
  saving = true; setStatus('saving', 'Saving…');
  const pid = curPid; let err = null, wrote = false;
  try {
    if (chanDirty(projChan).length) { await flushChannel(projChan); wrote = true; }
    if (libDirty()) {
      try { await flushChannel(libChan); }
      catch (e) { if (e && e.code === 'invalid_argument') { libRO = true; revertLibrary(); toast('Only Editors can change the shared parts library, so that change wasn’t kept'); } else throw e; }
    }
  } catch (e) { err = e; }
  saving = false;
  if (err) {
    const code = err.code;
    if (code === 'invalid_argument') setReadOnly();
    else if (code === 'unavailable' && !retry) { setTimeout(() => save(true), 800 + Math.random() * 800); return; }
    else if (code === 'quota_exceeded') setStatus('err', 'Storage full – changes not saved');
    else setStatus('err', 'Not saved – ' + ((err && err.message) || code || 'error'));
  } else if (!saveAgain && pid === curPid) { dirty = false; setStatus('ok', 'Saved ' + timeNow()); if (wrote) touchMeta(pid); }
  if (saveAgain) { saveAgain = false; save(); }
}
// Keep the project list's "last edited" current without a second write on every save.
async function touchMeta(pid) {
  if (metaTouching || Date.now() - metaTouchAt < 60000 || !projects.has(pid)) return;
  metaTouching = true; metaTouchAt = Date.now();
  try { await db.doc('edsProjects/' + pid).update({ updatedAt: nowIso(), updatedBy: myId || null }); } catch (e) { }
  metaTouching = false;
}
async function flushSave() {
  if (!db || !projChan) return;
  if (dirty && !saving && !state.readOnly) { clearTimeout(saveTimer); await save(); }
  for (let i = 0; i < 80 && (saving || saveAgain); i++) await new Promise(r => setTimeout(r, 100));
}
function setReadOnly() {
  permRO = true; state.readOnly = true; document.body.classList.add('ro');
  setStatus('err', 'View only'); updateUndo();
  addBanner('ro', 'You can view these projects but not change them. Ask the owner for Contributor or Editor access.', false);
}
function addBanner(id, html, bad, actions) {
  let el = document.getElementById('bn-' + id);
  if (!el) { el = document.createElement('div'); el.id = 'bn-' + id; $('#banners').appendChild(el); }
  el.className = 'banner' + (bad ? ' bad' : '');
  el.innerHTML = `<span style="flex:1;min-width:200px">${html}</span>` + (actions || []).map((a, i) => `<button class="btn sm" type="button" data-bn="${i}">${esc(a.label)}</button>`).join('');
  (actions || []).forEach((a, i) => el.querySelector(`[data-bn="${i}"]`).addEventListener('click', () => { el.remove(); a.fn(); }));
}
function removeBanner(id) { const el = document.getElementById('bn-' + id); if (el) el.remove(); }

/* ---- start-up ---- */
async function initStore() {
  const use = n => (window.claude && window.claude.use) ? window.claude.use(n).catch(() => null) : Promise.resolve(null);
  [db, downloads, userApi] = await Promise.all([use('db'), use('downloads'), use('user')]);
  renderProjHead();
  if (!db) {
    const raw = lsGet(LOCAL_KEY); if (raw) { try { model = normalize(JSON.parse(raw)); } catch (e) { } }
    loaded = true; I = index(model); renderEditor(); renderDiagram(true);
    setStatus('local', 'Saved in this browser only');
    addBanner('local', 'Shared storage isn’t available in this view, so changes are kept in this browser only and projects can’t be switched.', false);
    return;
  }
  if (userApi) {
    try { myId = await userApi.id(); } catch (e) { myId = null; }
    try { if ((await Promise.resolve(userApi.can('data.write'))) === false) setReadOnly(); } catch (e) { }
    try { canPurge = !!(await Promise.resolve(userApi.canEdit())); } catch (e) { canPurge = false; }
  }
  setStatus('saving', 'Loading projects…');
  libChan = makeChannel('lib', 'edsLibrary/parts/shards', LIB_CHUNKS);
  libChan.unsub = db.collection(libChan.path).onSnapshot(s => onChannelSnap(libChan, s), err => { if (!libChan.loaded) { libChan.loaded = true; maybeFinishLoad(); } });
  const ptimer = setTimeout(() => { if (!projLoaded) setStatus('err', 'Can’t reach saved projects yet'); }, 10000);
  db.collection('edsProjects').onSnapshot(snap => {
    projects.clear();
    snap.docs.forEach(d => { if (pidOk(d.id)) projects.set(d.id, Object.assign({}, d.data() || {}, { id: d.id })); });
    if (!projLoaded && (!snap.metadata.fromCache || snap.size)) { projLoaded = true; clearTimeout(ptimer); startProject(); }
    renderProjHead(); renderProjList(); checkCurProject();
  }, err => {
    clearTimeout(ptimer);
    if (!projLoaded) { projLoaded = true; loaded = true; I = index(model); renderEditor(); renderDiagram(true); }
    setStatus('err', 'Live sync stopped – reload to reconnect');
  });
  window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h && h !== curPid && projects.has(h)) openProject(h); });
}
function liveProjects() { return [...projects.values()].filter(p => !p.deleted).sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))); }
async function startProject() {
  if (!projects.size) {
    if (await needsMigration()) return;   // 13-migrate.js
    if (!projects.size) { try { const s = await db.collection('edsProjects').get(); s.docs.forEach(d => { if (pidOk(d.id)) projects.set(d.id, Object.assign({}, d.data() || {}, { id: d.id })); }); } catch (e) { } renderProjHead(); }
  }
  const ok = id => id && projects.has(id) && !projects.get(id).deleted;
  let pid = location.hash.slice(1);
  if (!ok(pid)) pid = lsGet(PROJ_KEY);
  if (!ok(pid)) pid = (liveProjects()[0] || {}).id;
  if (pid) openProject(pid);
  else { loaded = true; I = index(model); renderEditor(); renderDiagram(true); setStatus('ok', 'No projects yet'); projectsDialog(); }
}
function checkCurProject() {
  if (!curPid || !projLoaded) return;
  const p = curProj();
  if (!p) { removeBanner('pdel'); addBanner('pgone', 'This project has been deleted permanently, so changes here can’t be saved.', true, [{ label: 'Open another project', fn: projectsDialog }]); return; }
  removeBanner('pgone');
  if (p.deleted) addBanner('pdel', `${esc(p.name || 'This project')} is in Deleted projects. Restore it to keep it in the project list.`, true, [{ label: 'Restore', fn: () => restoreProject(p.id) }, { label: 'Projects…', fn: projectsDialog }]);
  else removeBanner('pdel');
}
function leaveRevView() {
  if (!revView) return;
  revView = null; state.readOnly = permRO; if (!permRO) document.body.classList.remove('ro');
  removeBanner('rev');
}
async function openProject(pid, force) {
  if (!db || !projects.has(pid)) return;
  if (pid === curPid && !force && !revView) { setHash(pid); return; }
  const seq = ++openSeq;
  if (curPid && !revView) {
    await flushSave();
    if (dirty && !(await confirmBox('Unsaved changes', `Changes to ${esc(projName())} haven’t been saved yet. Open the other project anyway?`, 'Open anyway'))) return;
  }
  if (seq !== openSeq) return;
  if (projChan && projChan.unsub) { try { projChan.unsub(); } catch (e) { } }
  leaveRevView();
  clearTimeout(saveTimer); dirty = false; saveAgain = false;
  const switching = !!curPid;
  curPid = pid; lsSet(PROJ_KEY, pid); setHash(pid);
  loaded = false; metaTouchAt = 0;
  undoStack = []; redoStack = []; ui.sel = null;
  if (switching && /^H:/.test(ui.view || '')) { ui.view = 'all'; lsSet('pbw-view', 'all'); syncDgBar(); }
  ['pdel', 'pgone', 'conflict-project'].forEach(removeBanner);
  model = blank(); I = index(model); renderEditor(); renderDiagram(true); updateUndo(); renderProjHead(); checkCurProject();
  setStatus('saving', 'Opening ' + projName() + '…');
  projChan = makeChannel('project', 'edsProjects/' + pid + '/shards', PROJECT_CHUNKS);
  projChan.seq = seq;
  projChan.timer = setTimeout(() => { if (seq === openSeq && !loaded) setStatus('err', 'Can’t reach saved data yet'); }, 10000);
  const ch = projChan;
  ch.unsub = db.collection(ch.path).onSnapshot(s => onChannelSnap(ch, s, seq), err => {
    if (seq !== openSeq) return;
    clearTimeout(ch.timer);
    if (!loaded) { ch.loaded = true; maybeFinishLoad(); }
    setStatus('err', 'Live sync stopped – reload to reconnect');
  });
}
function maybeFinishLoad() {
  if (loaded || !projChan || !projChan.loaded || !libChan || !libChan.loaded) return;
  const seq = projChan.seq;
  clearTimeout(projChan.timer); loaded = true;
  model = normalize(assemble(projChan.docs, libChan.docs));
  chanSyncAll(projChan); chanSyncAll(libChan);
  I = index(model); renderEditor(); renderDiagram(true); updateUndo();
  const heads = PROJECT_CHUNKS.map(c => readChunk(projChan.docs, c.k)).filter(r => r && r !== 'partial').sort((a, b) => String(b.at).localeCompare(String(a.at)));
  if (!heads.length) { setStatus('ok', 'Empty project – add components or import a sheet'); return; }
  const last = heads[0], when = last.at ? new Date(last.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';
  setStatus('ok', 'Saved ' + when);
  if (last.by) nameOf(last.by).then(n => { if (seq === openSeq && !dirty && loaded) setStatus('ok', `Saved ${when} by ${n}`); });
}
