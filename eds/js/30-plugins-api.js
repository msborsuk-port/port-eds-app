'use strict';
/* ---------------- plugin API ----------------
A plugin is one .js file in plugins/, added with a <script> tag in index.html after this file and before js/99-main.js.
It registers itself:
  EDS.registerCheck({ id, label, run(ctx) })   → return [{ sev: 'error' | 'warn' | 'info', comp: componentId (optional), msg }]
                                                  shown on the Checks tab with the built-in checks
  EDS.registerExport({ id, label, run(ctx) })  → listed under More ▾ in the toolbar
ctx (read-only; change the design through the editor, not from a plugin):
  model      the selected build (build options applied)        fullModel  every option, as edited
  index      lookups on model: comp, conn, pin (Maps by id), pinsOf, connsOf, wiresOf, pinLabel(id), compOfPin(id)
  project    { id, name, code, desc, revision }                 user       { id, canEdit }
  saveFile(name, blob), toast(text), esc(text)
Plugin errors are caught and logged, so one broken plugin can't stop the app. */
const EDS = { apiVersion: 1, checks: [], exports: [] };
EDS.registerCheck = def => { if (def && def.id && typeof def.run === 'function' && !EDS.checks.some(x => x.id === def.id)) EDS.checks.push(def); };
EDS.registerExport = def => { if (def && def.id && typeof def.run === 'function' && !EDS.exports.some(x => x.id === def.id)) EDS.exports.push(def); };
window.EDS = EDS;
function pluginCtx() {
  const p = curProj() || {};
  return { model, fullModel: model, index: I, project: { id: curPid, name: p.name || projName(), code: p.code || '', desc: p.desc || '', revision: revView ? revView.name : null },
    user: { id: myId, canEdit: canPurge }, saveFile, toast, esc };
}
// Called from computeChecks0 (which already runs on the selected build).
function runPluginChecks(out) {
  const ctx = pluginCtx(); ctx.fullModel = fullModelRef || model;
  for (const c of EDS.checks) {
    try { for (const r of c.run(ctx) || []) if (r && r.msg) out.push({ sev: ['error', 'warn', 'info'].includes(r.sev) ? r.sev : 'warn', comp: r.comp, msg: String(r.msg) }); }
    catch (e) { console.error('Plugin check ' + c.id + ' failed', e); }
  }
}
let fullModelRef = null;
function moreMenu(btn) {
  closeMoreMenu();
  const items = [{ id: '_revs', label: 'Revisions…', run: () => revisionsDialog(curPid) }, ...EDS.exports];
  const mn = document.createElement('div'); mn.id = 'moreMenu'; mn.className = 'ctxmenu'; mn.setAttribute('role', 'menu');
  mn.innerHTML = items.map((x, i) => `<button type="button" role="menuitem" data-mi="${i}">${esc(x.label || x.id)}</button>`).join('');
  document.body.appendChild(mn);
  const r = btn.getBoundingClientRect(); mn.style.top = (r.bottom + 4) + 'px'; mn.style.left = Math.max(8, Math.min(window.innerWidth - mn.offsetWidth - 8, r.right - mn.offsetWidth)) + 'px';
  mn.addEventListener('click', e => {
    const b = e.target.closest('[data-mi]'); if (!b) return; const it = items[+b.dataset.mi]; closeMoreMenu();
    if (it.id === '_revs') { if (!db || !curPid) toast('Open a project first'); else it.run(); return; }
    fullModelRef = model;
    try { withEff(() => it.run(Object.assign(pluginCtx(), { fullModel: fullModelRef }))); } catch (err) { console.error(err); toast('That export failed: ' + ((err && err.message) || err)); }
    finally { fullModelRef = null; }
  });
  mn.addEventListener('keydown', e => { const bs = [...mn.querySelectorAll('button')]; const i = bs.indexOf(document.activeElement); if (e.key === 'ArrowDown') { e.preventDefault(); bs[(i + 1) % bs.length].focus(); } if (e.key === 'ArrowUp') { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); } if (e.key === 'Escape') { closeMoreMenu(); btn.focus(); } });
  setTimeout(() => { document.addEventListener('pointerdown', moreOutside, true); (mn.querySelector('button') || mn).focus(); }, 0);
}
function moreOutside(e) { const mn = document.getElementById('moreMenu'); if (mn && !mn.contains(e.target) && e.target.id !== 'moreBtn') closeMoreMenu(); }
function closeMoreMenu() { const mn = document.getElementById('moreMenu'); if (mn) mn.remove(); document.removeEventListener('pointerdown', moreOutside, true); }
