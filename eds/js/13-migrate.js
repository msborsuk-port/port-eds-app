'use strict';
/* ---------------- one-time upgrade from the 7 Dec layout ----------------
Before: projects/<pid> (card) + arch/<pid> or arch/model (whole model, one document).
After:  edsProjects/<pid> + edsProjects/<pid>/shards/*, and the parts of every project merged into edsLibrary.
The old documents are only read, never changed or deleted. The first Editor to open the app runs this; it re-reads what it wrote,
compares every topic with the original and records the result in edsMeta/migration. Project ids are kept, so #links still work. */
async function needsMigration() {
  let legacy;
  try { legacy = await db.collection('projects').get(); } catch (e) { return false; }
  if (!legacy.size) return false;
  const rec = await db.doc('edsMeta/migration').get().catch(() => null);
  if (rec && rec.exists && rec.data().done) return false;
  if (!canPurge && userApi) {
    loaded = true; setStatus('err', 'Upgrade pending');
    addBanner('mig', 'PORT EDS Designer has been upgraded. An Editor needs to open it once to move the projects into the new storage; until then nothing can be edited. Reload once they have.', true);
    return true;
  }
  addBanner('mig', 'Upgrading: moving the projects into the new storage. This takes a few seconds; please keep this page open.', false);
  setStatus('saving', 'Upgrading storage…');
  try {
    const lease = await db.doc('edsMeta/migration').acquire({ holder: SESSION, ttlMs: 120000 });
    if (!lease.acquired) { removeBanner('mig'); addBanner('mig', 'Someone else is upgrading the storage right now. Reload in a minute.', false); loaded = true; return true; }
    const result = await migrateLegacy(legacy.docs);
    removeBanner('mig');
    if (!result.ok) { addBanner('mig', 'The upgrade copied the projects but a check didn’t match. Nothing old was changed. Please tell Claude: see edsMeta/migration.', true); }
    else toast(`Upgrade done: ${result.projects.length} project${result.projects.length === 1 ? '' : 's'} moved and checked`);
  } catch (e) {
    removeBanner('mig'); addBanner('mig', 'The upgrade didn’t finish (' + esc((e && e.message) || e.code || 'error') + '). Nothing old was changed. Reload to try again.', true);
    setStatus('err', 'Upgrade failed'); loaded = true; return true;
  }
  return false;   // the edsProjects listener now has the projects; carry on opening one
}
async function migrateLegacy(docs) {
  const report = [], libByPn = new Map(); let ok = true;
  const order = docs.slice().sort((a, b) => String((b.data() || {}).updatedAt || '').localeCompare(String((a.data() || {}).updatedAt || '')));
  for (const d of order) {
    const p = d.data() || {}, pid = d.id;
    if (!pidOk(pid)) continue;
    const path = /^arch\/[A-Za-z0-9-]{1,60}$/.test(p.model || '') ? p.model : 'arch/' + pid;
    const src = await db.doc(path).get(); if (!src.exists) { report.push({ pid, name: p.name || '', skipped: 'no model' }); continue; }
    const m = clone(src.data());
    for (const x of m.parts || []) { const k = upk(x.pn || ''); if (k && !libByPn.has(k)) libByPn.set(k, x); }   // newest project wins on a P/N clash
    const base = 'edsProjects/' + pid + '/shards';
    await writeShards(base, PROJECT_CHUNKS, m);
    const back = assemble(await readShards(base), null);
    const bad = PROJECT_CHUNKS.filter(c => canon(c.get(back)) !== canon(c.get(m))).map(c => c.k);
    if (bad.length) ok = false;
    const meta = { name: p.name || pid, code: p.code || '', desc: p.desc || '', createdAt: p.createdAt || nowIso(), createdBy: p.createdBy || null, updatedAt: p.updatedAt || nowIso(), updatedBy: p.updatedBy || m.updatedBy || null, migratedFrom: path };
    if (p.deleted) Object.assign(meta, { deleted: true, deletedAt: p.deletedAt || null, deletedBy: p.deletedBy || null });
    await db.doc('edsProjects/' + pid).set(meta);
    report.push({ pid, name: meta.name, from: path, topics: PROJECT_CHUNKS.map(c => c.k), mismatched: bad, bytes: bytes(canon(m)) });
  }
  // Shared library: only written if it doesn't exist yet.
  const lib = await readShards('edsLibrary/parts/shards');
  let libCount = 0;
  if (!lib.size) {
    const parts = [...libByPn.values()];
    // Parts without a P/N are kept too (they were in some project's library).
    for (const d of order) { const src = (await db.doc((/^arch\//.test((d.data() || {}).model || '') ? d.data().model : 'arch/' + d.id)).get()); if (src.exists) for (const x of src.data().parts || []) if (!upk(x.pn || '')) parts.push(x); }
    await writeShards('edsLibrary/parts/shards', LIB_CHUNKS, { parts });
    const back = assemble(null, await readShards('edsLibrary/parts/shards'));
    if (canon(back.parts) !== canon(parts)) ok = false;
    libCount = parts.length;
  }
  const rec = { done: true, ok, at: nowIso(), by: myId || null, projects: report, libraryParts: libCount, note: 'projects/* and arch/* were read only and are kept as the 7 Dec snapshot' };
  await db.doc('edsMeta/migration').set(rec);
  return rec;
}
