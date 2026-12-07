'use strict';
/* ---------------- diagram view ---------------- */
let dgTimer = null, lastDg = null;
function diagramChanged() {
  if (ui.mode === 'live') { clearTimeout(dgTimer); dgTimer = setTimeout(() => renderDiagram(true), 180); }
  else { state.stale = true; $('#stale').hidden = false; }
}
let dgSeq = 0;
const dgOpts = extra => ({ view: ui.view, showUnused: ui.showUnused, expand: ui.expand, ...extra });
async function renderDiagram(force) {
  if (!force && ui.mode !== 'live') return;
  const seq = ++dgSeq; const busy = setTimeout(() => { if (seq === dgSeq) $('#dgBusy').hidden = false; }, 120);
  let d;
  if (/^H:/.test(ui.view) && !model.harnesses.some(x => 'H:' + x.id === ui.view)) ui.view = loaded ? 'all' : ui.view;
  try { d = /^H:/.test(ui.view) ? harnessDiagram(ui.view) : await autoDiagram(effModel(model), ui.sel, dgOpts()); if (!d) d = await autoDiagram(effModel(model), ui.sel, dgOpts({ view: 'all' })); }
  catch (e) { console.error(e); if (seq !== dgSeq) return; clearTimeout(busy); $('#dgBusy').hidden = true; $('#dgwrap').innerHTML = `<div class="empty"><b>The diagram couldn’t be drawn</b>${esc(e && e.message || e)}</div>`; return; }
  clearTimeout(busy); if (seq !== dgSeq) return; $('#dgBusy').hidden = true;
  const wrap = $('#dgwrap'); const sx = wrap.scrollLeft, sy = wrap.scrollTop;
  const old = lastDg && lastDg.geo && lastDg.view === d.view ? lastDg.geo : null;
  lastDg = d; wrap.innerHTML = d.svg; state.stale = false; $('#stale').hidden = true;
  applyZoom();
  const z = ui.zoom || fitZoom();
  wrap.scrollLeft = sx + (old && ui.zoom ? (d.geo.OX - old.OX) * z : 0); wrap.scrollTop = sy + (old && ui.zoom ? (d.geo.OY - old.OY) * z : 0);
  wrap.querySelectorAll('.rgtab').forEach(t => { try { const tx = t.querySelector('text'), r = t.querySelector('rect'); r.setAttribute('width', Math.ceil(tx.getComputedTextLength() + 18)); } catch (e) { } });
  highlightSel(); syncDgBar();
  // parts that had no place in this view keep the place the layout gave them
  if (d.placed && d.placed.size && !state.readOnly) {
    for (const [id, p] of d.placed) { const c = model.components.find(x => x.id === id); if (c) c.dgPos = { ...(c.dgPos || {}), [d.view]: { x: p.x, y: p.y } }; }
    I = index(model); scheduleSave();
  }
}
async function arrangeView(kind) {
  if (state.readOnly) return;
  $('#dgBusy').hidden = false;
  let pos;
  try { pos = await arrangePositions(model, dgOpts(), kind); }
  catch (e) { $('#dgBusy').hidden = true; toast('Couldn’t arrange: ' + (e && e.message || e)); return; }
  const v = ui.view;
  mutate(m => { for (const c of m.components) if (pos.has(c.id)) { const p = pos.get(c.id); c.dgPos = { ...(c.dgPos || {}), [v]: { x: p.x, y: p.y } }; delete c.dgPin; } if (kind === 'global' && m.dgRoutes) delete m.dgRoutes[v]; });
  await renderDiagram(true);
  toast(kind === 'global' ? 'Laid out this view automatically' : 'Lined up the parts in this view');
}
function arrangeDialog() {
  if (state.readOnly) { toast('View only'); return; }
  const name = (DG_VIEWS.find(x => x[0] === ui.view) || DG_VIEWS[0])[1];
  $('#modal').innerHTML = `<div class="overlay"><div class="dlg" role="dialog" aria-modal="true" aria-label="Arrange"><h3>Arrange · ${esc(name)}</h3>
    <p>Only this view is changed. Undo brings the previous arrangement back.</p>
    <div class="row" style="justify-content:stretch;flex-direction:column;align-items:stretch">
      <button class="btn" id="arLocal" type="button" style="text-align:left;white-space:normal;padding:10px 12px"><b>Local tidy</b><br><span style="color:var(--muted)">Keeps your arrangement. Lines parts up in columns, levels short wires and opens up the spacing so nothing overlaps.</span></button>
      <button class="btn" id="arGlobal" type="button" style="text-align:left;white-space:normal;padding:10px 12px"><b>Global re-layout</b><br><span style="color:var(--muted)">Places every part in this view again using the automatic layout, with wide spacing. Your manual positions and wire runs in this view are replaced.</span></button>
      <button class="btn" id="arOff" type="button" style="text-align:left;white-space:normal;padding:10px 12px"><b>Draw all wires</b><br><span style="color:var(--muted)">Turns every to / from label in this view back into a drawn wire${(() => { const n = ((model.dgOff || {})[ui.view] || []).length; return n ? ` (${n} wire${n > 1 ? 's' : ''})` : ' (none at the moment)'; })()}. Right-click a wire to show it as labels.</span></button>
      <button class="btn" id="arWires" type="button" style="text-align:left;white-space:normal;padding:10px 12px"><b>Re-route all wires</b><br><span style="color:var(--muted)">Keeps the parts where they are and drops the wire runs you moved by hand in this view${(() => { const n = Object.keys((model.dgRoutes || {})[ui.view] || {}).length; return n ? ` (${n} wire${n > 1 ? 's' : ''})` : ' (none at the moment)'; })()}.</span></button>
    </div>
    <div class="row"><button class="btn" id="arNo" type="button">Cancel</button></div></div></div>`;
  $('#arNo').onclick = closeModal;
  $('#arLocal').onclick = () => { closeModal(); arrangeView('local'); };
  $('#arGlobal').onclick = () => { closeModal(); arrangeView('global'); };
  $('#arOff').onclick = () => { closeModal(); const v = ui.view; if (!(model.dgOff && model.dgOff[v])) { toast('No to / from labels in this view'); return; } mutate(m => { delete m.dgOff[v]; if (!Object.keys(m.dgOff).length) delete m.dgOff; }); renderDiagram(true); toast('All wires drawn again'); };
  $('#arWires').onclick = () => { closeModal(); const v = ui.view; if (!(model.dgRoutes && model.dgRoutes[v])) { toast('No hand-routed wires in this view'); return; } mutate(m => { delete m.dgRoutes[v]; }); renderDiagram(true); toast('All wires in this view re-routed automatically'); };
}
function regionDialog(id, init) {
  if (state.readOnly) { toast('View only'); return; }
  const r = id ? (model.regions || []).find(x => x.id === id) : null; if (id && !r) return;
  const view = r ? r.view : init.view, vname = (DG_VIEWS.find(x => x[0] === view) || DG_VIEWS[0])[1];
  const col = r ? rgCol(r) : (init.color || RG_COLS[((model.regions || []).length) % RG_COLS.length][0]);
  $('#modal').innerHTML = `<div class="overlay"><div class="dlg" role="dialog" aria-modal="true" aria-label="Region"><h3>${r ? 'Edit region' : 'New region'}</h3>
    <p style="margin:0;color:var(--muted)">Visual only: a region doesn’t change wiring, harnesses or the BoM. It belongs to the ${esc(vname)} view.</p>
    <div class="fields"><label class="f">Name<input id="rgName" value="${esc(r ? r.name : (init.name || 'Power enclosure'))}" placeholder="e.g. Power enclosure, Roof, Cab"></label></div>
    <div class="rgsw" role="radiogroup" aria-label="Colour">${RG_COLS.map(([c, n]) => `<label title="${n}"><input type="radio" name="rgCol" value="${c}"${c === col ? ' checked' : ''} aria-label="${n}"><i style="background:${c}"></i></label>`).join('')}</div>
    <label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer"><input type="checkbox" id="rgFill"${!r || r.fill !== false ? ' checked' : ''}> Light fill inside the boundary</label>
    <div class="row">${r ? '<button class="btn" id="rgDel" type="button" style="margin-right:auto">Delete region</button>' : ''}<button class="btn" id="rgNo" type="button">Cancel</button><button class="btn primary" id="rgOk" type="button">${r ? 'Save' : 'Add region'}</button></div></div></div>`;
  const ok = () => {
    const name = $('#rgName').value.trim() || 'Region', color = (document.querySelector('input[name="rgCol"]:checked') || {}).value || col, fill = $('#rgFill').checked;
    closeModal();
    mutate(m => {
      m.regions = m.regions || [];
      if (r) { const x = m.regions.find(o => o.id === id); if (!x) return; x.name = name; x.color = color; if (fill) delete x.fill; else x.fill = false; }
      else { const x = { id: uid('r'), view, name, color, pts: init.pts }; if (!fill) x.fill = false; m.regions.push(x); }
    }, false);
    renderDiagram(true); toast(r ? 'Region updated' : 'Region added · drag its edge to move it, a corner to reshape it');
  };
  $('#rgOk').onclick = ok; $('#rgNo').onclick = closeModal;
  if (r) $('#rgDel').onclick = () => { closeModal(); deleteRegion(id); };
  $('#rgName').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } if (e.key === 'Escape') closeModal(); });
  $('#rgName').focus(); $('#rgName').select();
}
function deleteRegion(id) {
  if (state.readOnly) { toast('View only'); return; }
  mutate(m => { m.regions = (m.regions || []).filter(o => o.id !== id); if (!m.regions.length) delete m.regions; }, false);
  renderDiagram(true); toast('Region deleted · Ctrl+Z brings it back');
}
function syncDgBar() {
  const sel = $('#dgView'); const hs = (model.harnesses || []);
  const want = DG_VIEWS.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('') + (hs.length ? `<optgroup label="Harness drawings">${hs.map(x => `<option value="H:${x.id}">${esc(x.code + ' · ' + x.name)}</option>`).join('')}</optgroup>` : '');
  if (sel.dataset.sig !== want) { sel.innerHTML = want; sel.dataset.sig = want; }
  const sheet = /^H:/.test(ui.view); ['#tgUnused', '#tgCables', '#arrangeBtn', '#rgnBtn'].forEach(s => { $(s).hidden = sheet; });
  $('#dgView').value = ui.view; $('#tgUnused').setAttribute('aria-pressed', ui.showUnused); $('#tgCables').setAttribute('aria-pressed', ui.expand);
  $('#arrangeBtn').disabled = state.readOnly; $('#rgnBtn').disabled = state.readOnly; $('#rgnBtn').setAttribute('aria-pressed', !!rgDraw);
  { const ob = $('#optBar'); const want = optToolbar(); if (ob.dataset.sig !== want) { ob.innerHTML = want; ob.dataset.sig = want; } ob.querySelectorAll('select').forEach(s => { const o = (model.options || []).find(x => x.id === s.dataset.optsel); if (o && s.value !== o.sel) s.value = o.sel; s.disabled = state.readOnly; }); }
}
function fitZoom() { const w = $('#dgwrap').clientWidth - 4; return lastDg ? Math.max(0.15, Math.min(1.5, w / lastDg.W)) : 1; }
function applyZoom() {
  const svg = $('#dgwrap svg'); if (!svg || !lastDg) return;
  const z = ui.zoom || fitZoom();
  svg.setAttribute('width', Math.round(lastDg.W * z)); svg.setAttribute('height', Math.round(lastDg.H * z));
  $('#zLabel').textContent = Math.round(z * 100) + '%';
}
function setZoom(z) { ui.zoom = z; lsSet('pbw-zoom', String(z)); applyZoom(); }
function highlightSel() { document.querySelectorAll('#dgwrap .g-comp').forEach(g => g.classList.toggle('sel', g.dataset.comp === ui.sel)); }
function setMode(mode) {
  ui.mode = mode; lsSet('pbw-mode', mode);
  $('#modeLive').setAttribute('aria-pressed', mode === 'live'); $('#modeManual').setAttribute('aria-pressed', mode === 'manual');
  $('#updateDg').hidden = mode === 'live';
  if (mode === 'live' && state.stale) renderDiagram(true);
}
