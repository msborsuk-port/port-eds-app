'use strict';
/* ---------------- projects dialog ---------------- */
function projectsDialog() {
  if (!db) { toast('Projects need shared storage, which isn’t available in this view'); return; }
  $('#modal').innerHTML = `<div class="overlay"><div class="dlg wide" role="dialog" aria-modal="true" aria-label="Projects">
    <div class="pjhd"><h3>Projects</h3>${state.readOnly ? '' : '<button class="btn primary" id="pjNew" type="button">New project</button>'}</div>
    <p>Each project has its own components, pin table, harnesses and drawings. Everyone with access to PORT EDS Designer sees the same list, and edits save for the whole team.</p>
    <input type="search" id="pjQ" class="pjq" placeholder="Find a project" aria-label="Find a project">
    <div id="pjList" class="pjlist"></div>
    <div class="row">${canPurge ? '<button class="btn" id="pjLegacy" type="button" style="margin-right:auto" title="The projects exactly as they were before the upgrade, for the backup app">Download 7 Dec snapshot</button>' : ''}<button class="btn" id="pjClose" type="button">Close</button></div></div></div>`;
  projDlg = true;
  const q = $('#pjQ'); q.value = projQ;
  q.addEventListener('input', () => { projQ = q.value; renderProjList(); });
  q.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
  if ($('#pjNew')) $('#pjNew').onclick = () => projectForm('new');
  $('#pjClose').onclick = closeModal;
  if ($('#pjLegacy')) $('#pjLegacy').onclick = downloadLegacySnapshot;
  $('#pjList').addEventListener('click', e => {
    const b = e.target.closest('[data-pa]'); if (!b) return;
    const id = b.closest('[data-pj]').dataset.pj, a = b.dataset.pa;
    if (a === 'open') { closeModal(); openProject(id); }
    else if (a === 'edit') projectForm('edit', id);
    else if (a === 'dup') projectForm('dup', id);
    else if (a === 'del') deleteProject(id);
    else if (a === 'restore') restoreProject(id);
    else if (a === 'purge') purgeProject(id);
    else if (a === 'revs') revisionsDialog(id);
  });
  renderProjList();
  (projects.size > 6 ? q : ($('#pjNew') || $('#pjClose'))).focus();
}
function renderProjList() {
  const box = projDlg && $('#pjList'); if (!box) return;
  const q = projQ.trim().toLowerCase();
  const match = p => !q || [p.name, p.code, p.desc].some(s => String(s || '').toLowerCase().includes(q));
  const live = liveProjects().filter(match);
  const gone = [...projects.values()].filter(p => p.deleted && match(p)).sort((a, b) => String(b.deletedAt || '').localeCompare(String(a.deletedAt || '')));
  const ro = state.readOnly;
  const row = p => `<div class="pjrow${p.id === curPid ? ' cur' : ''}" data-pj="${esc(p.id)}">
      <button class="pjopen" type="button" data-pa="open"${p.id === curPid ? ' aria-current="true"' : ''}>
        <span class="pjt"><span class="pjn">${esc(p.name || 'Untitled')}</span>${p.code ? `<span class="atb">${esc(String(p.code).toUpperCase())}</span>` : ''}${p.id === curPid ? '<span class="kindtag">Open</span>' : ''}</span>
        ${p.desc ? `<span class="pjd">${esc(p.desc)}</span>` : ''}
        <span class="pjm" data-when="Edited ${esc(relTime(p.updatedAt || p.createdAt) || '—')}" data-who="${esc(p.updatedBy || p.createdBy || '')}">Edited ${esc(relTime(p.updatedAt || p.createdAt) || '—')}</span>
      </button>
      ${ro ? `<span class="pjact"><button class="btn sm" type="button" data-pa="revs">Revisions</button></span>` : `<span class="pjact"><button class="btn sm" type="button" data-pa="revs">Revisions</button><button class="btn sm" type="button" data-pa="edit">Rename</button><button class="btn sm" type="button" data-pa="dup">Duplicate</button><button class="btn sm danger" type="button" data-pa="del">Delete</button></span>`}
    </div>`;
  const grow = p => `<div class="pjrow gone" data-pj="${esc(p.id)}">
      <span class="pjopen"><span class="pjt"><span class="pjn">${esc(p.name || 'Untitled')}</span>${p.code ? `<span class="atb">${esc(String(p.code).toUpperCase())}</span>` : ''}</span>
        <span class="pjm" data-when="Deleted ${esc(relTime(p.deletedAt) || '')}" data-who="${esc(p.deletedBy || '')}">Deleted ${esc(relTime(p.deletedAt) || '')}</span></span>
      ${ro ? '' : `<span class="pjact"><button class="btn sm" type="button" data-pa="restore">Restore</button>${canPurge ? '<button class="btn sm danger" type="button" data-pa="purge">Delete permanently</button>' : ''}</span>`}
    </div>`;
  box.innerHTML = (live.length ? live.map(row).join('') : `<p class="pjempty">${q ? 'No project matches that search.' : (projLoaded ? 'No projects yet. Create one to start a pinout and harness design.' : 'Loading projects…')}</p>`)
    + (gone.length ? `<details class="pjgone"><summary>Deleted projects (${gone.length})</summary>${gone.map(grow).join('')}</details>` : '');
  const els = [...box.querySelectorAll('[data-who]')].filter(el => el.dataset.who);
  if (els.length) namesOf(els.map(el => el.dataset.who)).then(ns => els.forEach(el => { const id = el.dataset.who; const n = id === myId ? 'you' : ns[id]; if (n && el.isConnected) el.textContent = el.dataset.when + ' by ' + n; }));
}
function projectForm(mode, pid) {
  if (state.readOnly) { toast('View only'); return; }
  const p = pid ? projects.get(pid) : null; if (pid && !p) return;
  const srcs = liveProjects().slice().sort((a, b) => natCmp(a.name || '', b.name || ''));
  const name0 = mode === 'edit' ? (p.name || '') : mode === 'dup' ? (p.name || 'Project') + ' copy' : '';
  const code0 = p ? (p.code || '') : '';
  const desc0 = p ? (p.desc || '') : '';
  const title = mode === 'edit' ? 'Rename project' : mode === 'dup' ? 'Duplicate project' : 'New project';
  $('#modal').innerHTML = `<div class="overlay"><div class="dlg" role="dialog" aria-modal="true" aria-label="${title}"><h3>${title}</h3>
    <div class="fields">
      <label class="f">Name<input id="pfName" maxlength="80" placeholder="e.g. PortBot AV, Gen 6 dock"></label>
      <label class="f">Drawing prefix<input id="pfCode" maxlength="8" placeholder="e.g. PB" style="text-transform:uppercase"></label>
      <label class="f" style="grid-column:1/-1">Description<input id="pfDesc" maxlength="160" placeholder="What this electrical system is"></label>
      ${mode === 'edit' ? '' : `<label class="f" style="grid-column:1/-1">Start from<select id="pfSrc"><option value="">Blank project</option>${srcs.map(s => `<option value="${esc(s.id)}">Copy of ${esc(s.name || 'Untitled')}</option>`).join('')}</select></label>`}
    </div>
    <p>The drawing prefix starts new harness drawing numbers, for example PB-HAR-001.${mode === 'edit' ? '' : ' A copy takes everything in the source project as it is now; the two then change independently.'}</p>
    <div class="row"><button class="btn" id="pfNo" type="button">Cancel</button><button class="btn primary" id="pfOk" type="button">${mode === 'edit' ? 'Save' : mode === 'dup' ? 'Duplicate' : 'Create project'}</button></div></div></div>`;
  projDlg = false;
  $('#pfName').value = name0; $('#pfCode').value = code0; $('#pfDesc').value = desc0;
  if ($('#pfSrc')) $('#pfSrc').value = mode === 'dup' ? pid : '';
  let busy = false;
  const ok = async () => {
    if (busy) return;
    const name = $('#pfName').value.trim(), code = $('#pfCode').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8), desc = $('#pfDesc').value.trim();
    if (!name) { $('#pfName').focus(); toast('Give the project a name'); return; }
    busy = true; $('#pfOk').disabled = true;
    try {
      if (mode === 'edit') { await db.doc('edsProjects/' + pid).update({ name, code, desc }); projectsDialog(); toast('Project updated'); renderProjHead(); }
      else await createProject({ name, code, desc, src: $('#pfSrc').value });
    } catch (e) {
      busy = false; if ($('#pfOk')) $('#pfOk').disabled = false;
      toast(e && e.code === 'quota_exceeded' ? 'Storage is full – delete an old project permanently first' : e && e.code === 'invalid_argument' ? 'You don’t have edit access' : 'Couldn’t save – ' + ((e && e.message) || 'try again'));
    }
  };
  $('#pfOk').onclick = ok; $('#pfNo').onclick = projectsDialog;
  $('#modal').querySelectorAll('input').forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } if (e.key === 'Escape') projectsDialog(); }));
  $('#pfName').focus(); $('#pfName').select();
}
async function readProjectModel(pid) {
  if (pid === curPid && !revView) { await flushSave(); return clone(model); }
  return assemble(await readShards('edsProjects/' + pid + '/shards'), libChan.docs);
}
async function createProject({ name, code, desc, src, body: given }) {
  const id = newPid(), t = nowIso();
  let body = given ? clone(given) : blank();
  if (!given && src && projects.has(src)) body = await readProjectModel(src);
  body = normalize(body);
  await writeShards('edsProjects/' + id + '/shards', PROJECT_CHUNKS, body);
  const meta = { name, code, desc, createdAt: t, createdBy: myId || null, updatedAt: t, updatedBy: myId || null };
  if (src) meta.copiedFrom = src;
  await db.doc('edsProjects/' + id).set(meta);
  projects.set(id, Object.assign({}, meta, { id }));
  closeModal(); await openProject(id);
  // Parts the new project brings (from a file or a revision) that the shared library lacks are added, where the library may be changed.
  const have = new Set((model.parts || []).map(x => upk(x.pn)));
  const extra = (given && Array.isArray(given.parts) ? given.parts : []).filter(x => x && x.pn && !have.has(upk(x.pn)));
  if (extra.length && canEditLibrary()) { model.parts = model.parts.concat(clone(extra)); I = index(model); scheduleSave(); }
  toast(src ? `Created ${name} as a copy` : `Created ${name}`);
}
async function deleteProject(id) {
  const p = projects.get(id); if (!p || state.readOnly) return;
  if (!(await confirmBox('Delete project?', `<b>${esc(p.name || 'Untitled')}</b> moves to Deleted projects for everyone. Anyone with edit access can restore it from there.`, 'Delete'))) { projectsDialog(); return; }
  try {
    await db.doc('edsProjects/' + id).update({ deleted: true, deletedAt: nowIso(), deletedBy: myId || null });
    p.deleted = true;
    if (id === curPid) { const next = liveProjects().find(x => x.id !== id); if (next) await openProject(next.id); }
    projectsDialog(); toast(`${p.name || 'Project'} deleted · restore it from Deleted projects`);
  } catch (e) { toast('Couldn’t delete – ' + ((e && e.message) || 'try again')); projectsDialog(); }
}
async function restoreProject(id) {
  const p = projects.get(id); if (!p || state.readOnly) return;
  try { await db.doc('edsProjects/' + id).update({ deleted: false, deletedAt: null, deletedBy: null }); p.deleted = false; checkCurProject(); renderProjList(); toast(`${p.name || 'Project'} restored`); }
  catch (e) { toast('Couldn’t restore – ' + ((e && e.message) || 'try again')); }
}
async function purgeProject(id) {
  const p = projects.get(id); if (!p || !canPurge) return;
  if (!(await confirmBox('Delete permanently?', `<b>${esc(p.name || 'Untitled')}</b> and all its components, pins, wires and harnesses will be erased for everyone. This can’t be undone.`, 'Delete permanently'))) { projectsDialog(); return; }
  try {
    if (id === curPid) { const next = liveProjects().find(x => x.id !== id); if (projChan && projChan.unsub) { try { projChan.unsub(); } catch (e) { } } clearTimeout(saveTimer); dirty = false; if (next) { curPid = null; await openProject(next.id); } }
    for (const sid of (await readShards('edsProjects/' + id + '/shards')).keys()) await db.doc('edsProjects/' + id + '/shards/' + sid).delete();
    await db.doc('edsProjects/' + id).delete();
    projects.delete(id); projectsDialog(); toast(`${p.name || 'Project'} deleted permanently`);
  } catch (e) { toast('Couldn’t delete – ' + ((e && e.message) || 'try again')); projectsDialog(); }
}

// The 7 Dec layout (projects/*, arch/*) is never changed by this version. Editors can download it for the backup app.
async function downloadLegacySnapshot() {
  try {
    const snap = await db.collection('projects').get(); const out = [];
    for (const d of snap.docs) {
      const p = d.data() || {}; const path = /^arch\/[A-Za-z0-9-]+$/.test(p.model || '') ? p.model : 'arch/' + d.id;
      const m = await db.doc(path).get(); if (!m.exists) continue;
      out.push({ project: { name: p.name || d.id, code: p.code || '', desc: p.desc || '' }, deleted: !!p.deleted, model: m.data() });
    }
    if (!out.length) { toast('No 7 Dec snapshot found'); return; }
    saveFile('PORT-EDS-snapshot-2026-12-07.json', new Blob([JSON.stringify({ format: 'port-eds-project', formatVersion: 1, exportedAt: nowIso(), note: 'Projects as they were before the 7 Dec 2026 upgrade', projects: out })], { type: 'application/json' }));
  } catch (e) { toast('Couldn’t read the snapshot – ' + ((e && e.message) || 'try again')); }
}
