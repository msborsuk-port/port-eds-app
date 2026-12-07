'use strict';
/* ---------------- released revisions ----------------
edsRevs/<rid> = { pid, name, note, createdAt, createdBy, counts }; edsRevs/<rid>/shards/* freeze the project's topics and the parts library.
Editors release; everyone can open a release read-only, compare it with the working copy, export it or start a new project from it. */
async function listRevisions(pid) {
  const snap = await db.collection('edsRevs').where('pid', '==', pid).get();
  return snap.docs.map(d => Object.assign({}, d.data(), { id: d.id })).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}
async function readRevisionModel(rid) { const docs = await readShards('edsRevs/' + rid + '/shards'); return assemble(docs, docs); }
const modelCounts = m => ({ components: (m.components || []).length, connectors: (m.connectors || []).length, pins: (m.pins || []).length, wires: (m.wires || []).length, harnesses: (m.harnesses || []).length });

async function revisionsDialog(pid) {
  pid = pid || curPid; const p = projects.get(pid); if (!p) return;
  const canRelease = canPurge && !permRO;
  $('#modal').innerHTML = `<div class="overlay"><div class="dlg wide" role="dialog" aria-modal="true" aria-label="Revisions">
    <div class="pjhd"><h3>Revisions · ${esc(p.name || 'Untitled')}</h3>${canRelease ? '<button class="btn primary" id="rvNew" type="button">Release revision…</button>' : ''}</div>
    <p>A released revision is a frozen copy of the project and the parts library at that moment. Drawings and exports opened from it carry its name.${canRelease ? '' : ' Editors release revisions.'}</p>
    <div id="rvList" class="pjlist"><p class="pjempty">Loading revisions…</p></div>
    <div class="row"><button class="btn" id="rvBack" type="button" style="margin-right:auto">All projects</button><button class="btn" id="rvClose" type="button">Close</button></div></div></div>`;
  projDlg = false;
  $('#rvClose').onclick = closeModal; $('#rvBack').onclick = projectsDialog;
  if ($('#rvNew')) $('#rvNew').onclick = () => releaseForm(pid);
  let revs = [];
  try { revs = await listRevisions(pid); } catch (e) { if ($('#rvList')) $('#rvList').innerHTML = `<p class="pjempty">Couldn’t load revisions – ${esc((e && e.message) || 'try again')}</p>`; return; }
  const box = $('#rvList'); if (!box) return;
  box.innerHTML = revs.length ? revs.map(r => `<div class="pjrow${revView && revView.rid === r.id ? ' cur' : ''}" data-rv="${esc(r.id)}">
      <span class="pjopen"><span class="pjt"><span class="pjn">${esc(r.name || 'Revision')}</span>${revView && revView.rid === r.id ? '<span class="kindtag">Open</span>' : ''}</span>
        ${r.note ? `<span class="pjd">${esc(r.note)}</span>` : ''}
        <span class="pjm" data-when="Released ${esc(relTime(r.createdAt))}" data-who="${esc(r.createdBy || '')}">Released ${esc(relTime(r.createdAt))}</span></span>
      <span class="pjact"><button class="btn sm" type="button" data-ra="view">Open</button><button class="btn sm" type="button" data-ra="cmp">Compare</button><button class="btn sm" type="button" data-ra="file">Export file</button>${permRO ? '' : '<button class="btn sm" type="button" data-ra="fork">New project from this</button>'}</span>
    </div>`).join('') : `<p class="pjempty">No revisions released yet.${canRelease ? ' Release one to freeze this design, for example before a build.' : ''}</p>`;
  const els = [...box.querySelectorAll('[data-who]')].filter(el => el.dataset.who);
  if (els.length) namesOf(els.map(el => el.dataset.who)).then(ns => els.forEach(el => { const id = el.dataset.who; const n = id === myId ? 'you' : ns[id]; if (n && el.isConnected) el.textContent = el.dataset.when + ' by ' + n; }));
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-ra]'); if (!b) return;
    const r = revs.find(x => x.id === b.closest('[data-rv]').dataset.rv); if (!r) return;
    const a = b.dataset.ra;
    if (a === 'view') { closeModal(); openRevision(pid, r); }
    else if (a === 'cmp') compareRevision(pid, r);
    else if (a === 'file') exportRevisionFile(p, r);
    else if (a === 'fork') projectFromRevision(p, r);
  });
}
function releaseForm(pid) {
  const p = projects.get(pid); if (!p) return;
  $('#modal').innerHTML = `<div class="overlay"><div class="dlg" role="dialog" aria-modal="true" aria-label="Release revision"><h3>Release revision · ${esc(p.name || '')}</h3>
    <div class="fields"><label class="f">Name<input id="rvName" maxlength="40" placeholder="e.g. Rev E, Build 2"></label>
    <label class="f" style="grid-column:1/-1">Note<input id="rvNote" maxlength="200" placeholder="What changed, or what it was released for"></label></div>
    <p>Freezes the project as it is now, with the parts library. The working copy carries on unchanged.</p>
    <div class="row"><button class="btn" id="rvNo" type="button">Cancel</button><button class="btn primary" id="rvOk" type="button">Release</button></div></div></div>`;
  let busy = false;
  const ok = async () => {
    if (busy) return; const name = $('#rvName').value.trim(), note = $('#rvNote').value.trim();
    if (!name) { $('#rvName').focus(); toast('Give the revision a name'); return; }
    busy = true; $('#rvOk').disabled = true;
    try {
      const m = await readProjectModel(pid), rid = newPid('r'), base = 'edsRevs/' + rid + '/shards';
      await writeShards(base, PROJECT_CHUNKS, m); await writeShards(base, LIB_CHUNKS, m);
      await db.doc('edsRevs/' + rid).set({ pid, name, note, createdAt: nowIso(), createdBy: myId || null, counts: modelCounts(m) });
      toast(`${name} released`); revisionsDialog(pid);
    } catch (e) {
      busy = false; if ($('#rvOk')) $('#rvOk').disabled = false;
      toast(e && e.code === 'invalid_argument' ? 'Only Editors can release revisions' : 'Couldn’t release – ' + ((e && e.message) || 'try again'));
    }
  };
  $('#rvOk').onclick = ok; $('#rvNo').onclick = () => revisionsDialog(pid);
  $('#modal').querySelectorAll('input').forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } if (e.key === 'Escape') revisionsDialog(pid); }));
  $('#rvName').focus();
}
async function openRevision(pid, r) {
  if (pid !== curPid || revView) { await openProject(pid, true); }
  await flushSave();
  let m; try { m = normalize(await readRevisionModel(r.id)); } catch (e) { toast('Couldn’t open the revision – ' + ((e && e.message) || 'try again')); return; }
  if (projChan && projChan.unsub) { try { projChan.unsub(); } catch (e) { } projChan.unsub = null; }
  ++openSeq;
  revView = { rid: r.id, name: r.name || 'Revision' };
  state.readOnly = true; document.body.classList.add('ro');
  undoStack = []; redoStack = []; ui.sel = null;
  model = m; I = index(model); renderEditor(); renderDiagram(true); updateUndo(); renderProjHead();
  setStatus('local', 'Released ' + (r.createdAt ? new Date(r.createdAt).toLocaleDateString([], { dateStyle: 'medium' }) : ''));
  addBanner('rev', `You’re looking at <b>${esc(revView.name)}</b>, a released revision. It can’t be changed; exports from here carry its name.`, false, [{ label: 'Back to the working copy', fn: () => openProject(pid, true) }]);
}
// What changed between a revision and the working copy, by id.
function diffModels(a, b) {
  const IA = index(a), IB = index(b);
  const named = {
    components: (x) => x.name, connectors: (x, Ix) => { const c = Ix.comp.get(x.compId); return (c ? c.name + ' ' : '') + x.name; },
    pins: (x, Ix) => Ix.pinLabel(x.id) + (x.signal ? ' ' + x.signal : ''), wires: (x, Ix) => (Ix.pin.has(x.a) ? Ix.pinLabel(x.a) : '?') + ' → ' + (x.ground ? 'frame' : Ix.pin.has(x.b) ? Ix.pinLabel(x.b) : '?'),
    harnesses: (x) => (x.code ? x.code + ' ' : '') + (x.name || ''), cables: (x) => (x.code ? x.code + ' ' : '') + (x.desc || '')
  };
  const out = [];
  for (const key of Object.keys(named)) {
    const A = new Map((a[key] || []).map(x => [x.id, x])), B = new Map((b[key] || []).map(x => [x.id, x]));
    const lay = key === 'components' ? LAY_C : key === 'connectors' ? LAY_K : [];
    const added = [...B.values()].filter(x => !A.has(x.id)).map(x => named[key](x, IB));
    const removed = [...A.values()].filter(x => !B.has(x.id)).map(x => named[key](x, IA));
    const changed = [...B.values()].filter(x => A.has(x.id) && canon(omit(A.get(x.id), lay)) !== canon(omit(x, lay))).map(x => named[key](x, IB));
    out.push({ key, added, removed, changed });
  }
  return out;
}
async function compareRevision(pid, r) {
  let a, b;
  try { a = normalize(await readRevisionModel(r.id)); b = await readProjectModel(pid); if (!b.parts) b.parts = []; b = normalize(b); }
  catch (e) { toast('Couldn’t compare – ' + ((e && e.message) || 'try again')); return; }
  const d = diffModels(a, b), total = d.reduce((s, x) => s + x.added.length + x.removed.length + x.changed.length, 0);
  const list = (t, xs) => xs.length ? `<div><b>${t} (${xs.length})</b><div class="hint" style="margin:2px 0 6px">${xs.slice(0, 25).map(esc).join(' · ')}${xs.length > 25 ? ` · and ${xs.length - 25} more` : ''}</div></div>` : '';
  $('#modal').innerHTML = `<div class="overlay"><div class="dlg wide" role="dialog" aria-modal="true" aria-label="Compare"><h3>${esc(r.name || 'Revision')} → working copy</h3>
    <p>${total ? `${total} change${total === 1 ? '' : 's'} since this revision was released (diagram positions not counted).` : 'No changes since this revision was released (diagram positions not counted).'}</p>
    <div style="display:grid;gap:8px;max-height:56vh;overflow:auto">${d.map(x => (x.added.length + x.removed.length + x.changed.length) ? `<div><h4 style="margin:4px 0;font:600 13px var(--f-cond);text-transform:capitalize">${x.key}</h4>${list('Added', x.added)}${list('Removed', x.removed)}${list('Changed', x.changed)}</div>` : '').join('')}</div>
    <div class="row"><button class="btn" id="cmBack" type="button">Back</button></div></div></div>`;
  $('#cmBack').onclick = () => revisionsDialog(pid);
}
async function exportRevisionFile(p, r) {
  try { const m = await readRevisionModel(r.id); saveFile(`${fileName(p.name)}-${fileName(r.name)}.json`, projectFileBlob(p, m, r)); }
  catch (e) { toast('Couldn’t export – ' + ((e && e.message) || 'try again')); }
}
async function projectFromRevision(p, r) {
  try { const m = await readRevisionModel(r.id); await createProject({ name: `${p.name || 'Project'} (${r.name || 'revision'})`, code: p.code || '', desc: p.desc || '', src: '', body: m }); }
  catch (e) { toast('Couldn’t create the project – ' + ((e && e.message) || 'try again')); }
}
const fileName = s => String(s || 'EDS').replace(/[^A-Za-z0-9 _.-]+/g, '').trim().replace(/\s+/g, '-') || 'EDS';
// The project file format, shared by "Export project file", revision exports and the backup app's "Load backup file".
function projectFileBlob(p, m, r) {
  const doc = { format: 'port-eds-project', formatVersion: 1, exportedAt: nowIso(), project: { name: (p && p.name) || 'Project', code: (p && p.code) || '', desc: (p && p.desc) || '' }, model: m };
  if (r) doc.revision = { name: r.name || '', note: r.note || '', releasedAt: r.createdAt || '' };
  return new Blob([JSON.stringify(doc)], { type: 'application/json' });
}
