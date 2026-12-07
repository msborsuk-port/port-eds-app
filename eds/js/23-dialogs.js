'use strict';
/* ---------------- dialogs ---------------- */
function closeModal() { $('#modal').innerHTML = ''; projDlg = false; }
function confirmBox(title, msg, ok = 'Delete', danger = true) {
  return new Promise(res => {
    $('#modal').innerHTML = `<div class="overlay"><div class="dlg" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h3>${esc(title)}</h3><p>${msg}</p><div class="row"><button class="btn" id="mNo" type="button">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" id="mYes" type="button">${esc(ok)}</button></div></div></div>`;
    $('#mYes').onclick = () => { closeModal(); res(true); }; $('#mNo').onclick = () => { closeModal(); res(false); };
    $('#mYes').focus();
  });
}
function wireDialog(pinId, wireId) {
  const p = I.pin.get(pinId); const w = wireId ? model.wires.find(x => x.id === wireId) : null;
  const otherId = w && !w.ground ? (w.a === pinId ? w.b : w.a) : null;
  const op = otherId && I.pin.get(otherId); const ok_ = op && I.conn.get(op.connId); const oc = ok_ && I.comp.get(ok_.compId);
  const comps = orderedComponents();
  const st = { target: w && w.ground ? 'frame' : 'pin', comp: oc ? oc.id : (comps.find(c => c.id !== I.compOfPin(pinId).id) || comps[0]).id, conn: ok_ ? ok_.id : null, pin: otherId };
  const draw = () => {
    const ks = I.connsOf.get(st.comp) || []; if (!ks.find(k => k.id === st.conn)) st.conn = ks[0] ? ks[0].id : null;
    const cv = st.keepCol ?? (w ? w.colour : ''), gv = st.keepG ?? (w ? w.gauge : ''), gu = st.keepGU ?? (w && w.gauge ? w.gaugeUnit : (lsGet('pbw-gu') === 'awg' ? 'awg' : 'mm2')), nv = st.keepN ?? (w ? w.note : '');
    const ps = st.conn ? (I.pinsOf.get(st.conn) || []) : []; if (st.pin !== '__new' && !ps.find(x => x.id === st.pin)) st.pin = ps[0] ? ps[0].id : '__new';
    $('#modal').innerHTML = `<div class="overlay"><div class="dlg" role="dialog" aria-modal="true" aria-label="Connection"><h3>${w ? 'Edit connection' : 'New connection'} from ${esc(I.pinLabel(pinId))}</h3>
      <div class="seg" role="group" aria-label="Connect to"><button type="button" id="tPin" aria-pressed="${st.target === 'pin'}">Another pin</button><button type="button" id="tFrame" aria-pressed="${st.target === 'frame'}">Chassis frame (earth)</button></div>
      <div class="fields" ${st.target === 'frame' ? 'hidden' : ''}><label class="f">Component<select id="wComp">${comps.map(c => opt(c.id, st.comp, c.name + (c.kind === 'inline' ? ' (inline)' : c.kind === 'splice' ? ' (splice)' : ''))).join('')}</select></label><label class="f">Connector<select id="wConn">${ks.map(k => opt(k.id, st.conn, k.name)).join('')}${ks.length ? '' : '<option value="">(no connectors)</option>'}</select></label><label class="f">Pin<select id="wPin">${ps.map(x => opt(x.id, st.pin, `${x.pin} · ${x.signal || '—'}`)).join('')}${!st.conn ? '' : !(I.comp.get(st.comp) || {}).kind ? opt('__new', st.pin, '+ New pin') : (I.comp.get(st.comp) || {}).kind === 'inline' ? opt('__new', st.pin, '+ New position') : ''}</select></label></div>
      <div class="fields"><label class="f">Wire colour<select id="wCol">${opt('', cv, 'Not specified')}${Object.keys(COLOURS).map(c => opt(c, cv)).join('')}</select></label><label class="f">Gauge<span class="gin"><input id="wGauge" value="${esc(gv)}" list="wGList" autocomplete="off" aria-label="Gauge value"><select id="wGU" aria-label="Gauge unit">${opt('mm2', gu, 'mm²')}${opt('awg', gu, 'AWG')}</select></span><datalist id="wGList">${(gu === 'awg' ? AWG_STD : MM2_STD).map(v => `<option value="${v}">`).join('')}</datalist><span class="ghint" id="wGHint"></span></label><label class="f">Note<input id="wNote" value="${esc(nv)}"></label></div>
      <div class="row">${w ? '<button class="btn danger" id="wDel" type="button">Remove connection</button>' + (!w.ground && w.b ? '<button class="btn" id="wIns" type="button" title="Cut this wire at an inline connector or splice">Insert inline / splice…</button>' : '') + '<span style="flex:1"></span>' : ''}<button class="btn" id="wCancel" type="button">Cancel</button><button class="btn primary" id="wSave" type="button">${w ? 'Save' : 'Connect'}</button></div></div></div>`;
    const gHint = () => { const g = parseGauge($('#wGauge').value, $('#wGU').value); const t = { gauge: g.gauge, gaugeUnit: g.unit }; $('#wGHint').textContent = !g.gauge ? '' : (gaugeMm2(t) == null ? 'Not a recognised size' : (g.unit !== $('#wGU').value ? 'Read as ' + fmtGauge(t) + ', ' : '') + gaugeAlt(t)); };
    $('#wGauge').oninput = gHint;
    $('#wGU').onchange = e => { const u = e.target.value; const g = parseGauge($('#wGauge').value, u === 'awg' ? 'mm2' : 'awg'); const a = gaugeMm2({ gauge: g.gauge, gaugeUnit: g.unit }); keep(); if (a != null && g.unit !== u) st.keepG = u === 'awg' ? nearestAwg(a) : nearestMm2(a); st.keepGU = u; draw(); };
    gHint();
    $('#tPin').onclick = () => { keep(); st.target = 'pin'; draw(); }; $('#tFrame').onclick = () => { keep(); st.target = 'frame'; draw(); };
    const wc = $('#wComp'); if (wc) wc.onchange = e => { st.comp = e.target.value; st.conn = null; st.pin = null; keep(); draw(); };
    const wk = $('#wConn'); if (wk) wk.onchange = e => { st.conn = e.target.value; st.pin = null; keep(); draw(); };
    const wp = $('#wPin'); if (wp) wp.onchange = e => { st.pin = e.target.value; };
    $('#wCancel').onclick = closeModal;
    { const wi = $('#wIns'); if (wi) wi.onclick = () => insertDialog(w); }
    if (w) $('#wDel').onclick = () => { closeModal(); mutate(m => { m.wires = m.wires.filter(x => x.id !== w.id); }); };
    $('#wSave').onclick = () => {
      const colour = $('#wCol').value, gp = parseGauge($('#wGauge').value, $('#wGU').value), gauge = gp.gauge, gaugeUnit = gp.unit, note = $('#wNote').value.trim(); lsSet('pbw-gu', $('#wGU').value);
      if (st.target === 'pin' && !st.conn) { toast('Pick a connector first'); return; }
      closeModal();
      mutate(m => {
        let target = null;
        if (st.target === 'pin') {
          target = st.pin;
          if (target === '__new') { const ps = (index(m).pinsOf.get(st.conn) || []); const nums = ps.map(x => parseInt(x.pin, 10)).filter(n => !isNaN(n)); const np = { id: uid('p'), connId: st.conn, pin: String(nums.length ? Math.max(...nums) + 1 : ps.length + 1), signal: p.signal, type: p.type, voltage: '', current: '', ps: '', comment: '' }; m.pins.push(np); target = np.id; }
          if (target === pinId) return;
        }
        const nw = { id: w ? w.id : uid('w'), a: pinId, b: st.target === 'frame' ? null : target, ground: st.target === 'frame', colour, gauge, gaugeUnit, note };
        if (w) { const i = m.wires.findIndex(x => x.id === w.id); m.wires[i] = nw; } else m.wires.push(nw);
      });
    };
  };
  const keep = () => { const c = $('#wCol'), g = $('#wGauge'), u = $('#wGU'), n = $('#wNote'); if (c) { st.keepCol = c.value; st.keepG = g.value; st.keepGU = u.value; st.keepN = n.value; } };
  draw();
}
// re-import from Excel: keep harnesses, cables, parts, diagram positions and wire assignments by name
function carryOver(prev, m) {
  const PI = index(prev), NI = index(m);
  const compBy = new Map(prev.components.map(c => [upk(c.name), c]));
  for (const c of m.components) { const o = compBy.get(upk(c.name)); if (o) for (const f of ['dgPos', 'mfr', 'pn', 'att', 'kit']) if (o[f] != null) c[f] = JSON.parse(JSON.stringify(o[f])); }
  const kLab = (Ix, k) => { const c = Ix.comp.get(k.compId); return c ? upk(c.name) + '|' + upk(k.name) : ''; };
  const newK = new Map(m.connectors.map(k => [kLab(NI, k), k.id]));
  const kMap = new Map(prev.connectors.map(k => [k.id, newK.get(kLab(PI, k))]));
  const pLab = (Ix, id) => { const p = Ix.pin.get(id); if (!p) return 'FRAME'; const k = Ix.conn.get(p.connId); return kLab(Ix, k) + '|' + upk(p.pin); };
  const wKey = (Ix, w) => { const a = pLab(Ix, w.a), b = w.ground || !w.b ? 'FRAME' : pLab(Ix, w.b); return a < b ? a + '>' + b : b + '>' + a; };
  const oldW = new Map(prev.wires.map(w => [wKey(PI, w), w])); const wMap = new Map();
  for (const w of m.wires) { const o = oldW.get(wKey(NI, w)); if (!o) continue; wMap.set(o.id, w.id); for (const f of ['harness', 'cable', 'type', 'ring']) if (o[f]) w[f] = o[f]; }
  const pinBy = new Map(m.pins.map(p => [pLab(NI, p.id), p])); for (const p of prev.pins) if (p.fuse) { const q = pinBy.get(pLab(PI, p.id)); if (q) q.fuse = p.fuse; }
  const remap = id => { if (!id) return id; if (id.startsWith('k:')) { const n = kMap.get(id.slice(2)); return n ? 'k:' + n : null; } if (id.startsWith('g:')) { const n = wMap.get(id.slice(2)); return n ? 'g:' + n : null; } return id; };
  const harnesses = JSON.parse(JSON.stringify(prev.harnesses || []));
  for (const h of harnesses) { h.root = remap(h.root) || ''; const nodes = {}; for (const [id, n] of Object.entries(h.nodes || {})) { const nid = remap(id); if (nid) nodes[nid] = { ...n, parent: remap(n.parent) || '' }; } h.nodes = nodes; }
  const dgRoutes = {}; for (const [v, R] of Object.entries(prev.dgRoutes || {})) { const o = {}; for (const [id, pts] of Object.entries(R)) { const nid = id.startsWith('b~') ? (kMap.get(id.slice(2)) ? 'b~' + kMap.get(id.slice(2)) : null) : wMap.get(id); if (nid) o[nid] = pts; } if (Object.keys(o).length) dgRoutes[v] = o; }
  for (const k of m.connectors) { const o = prev.connectors.find(q => kMap.get(q.id) === k.id); if (o && o.dgGap) k.dgGap = o.dgGap; }
  for (const c of m.components) { const o = prev.components.find(q => upk(q.name) === upk(c.name)); if (o && o.dgH) c.dgH = o.dgH; }
  const dgOff = {}; for (const [v, L] of Object.entries(prev.dgOff || {})) { const o = (L || []).map(id => id.startsWith('b~') ? (kMap.get(id.slice(2)) ? 'b~' + kMap.get(id.slice(2)) : null) : wMap.get(id)).filter(Boolean); if (o.length) dgOff[v] = o; }
  const options = (prev.options || []).map(o => { const pc = prev.components.find(c => c.id === o.slot); const nc = pc && m.components.find(c => upk(c.name) === upk(pc.name)); return nc ? { ...JSON.parse(JSON.stringify(o)), slot: nc.id } : null; }).filter(Boolean);
  return { harnesses, cables: JSON.parse(JSON.stringify(prev.cables || [])), parts: JSON.parse(JSON.stringify(prev.parts || [])), dgRoutes, dgOff, ...(options.length ? { options } : {}) };
}
function importDialog(res) {
  const m = res.model; const w = res.warnings;
  $('#modal').innerHTML = `<div class="overlay"><div class="dlg" role="dialog" aria-modal="true" aria-label="Import"><h3>Replace the architecture with this sheet?</h3>
    <p>${m.components.length} components, ${m.connectors.length} connectors, ${m.pins.length} pins and ${m.wires.length} connections were read. This replaces everything currently saved; Undo can bring it back.</p>
    ${w.length ? `<p style="color:var(--warn)">${w.length} note${w.length > 1 ? 's' : ''} from the import:</p><pre>${esc(w.join('\n'))}</pre>` : ''}
    <div class="row"><button class="btn" id="iNo" type="button">Cancel</button><button class="btn primary" id="iYes" type="button">Replace</button></div></div></div>`;
  $('#iNo').onclick = closeModal;
  $('#iYes').onclick = () => { closeModal(); mutate(cur => { const keep = carryOver(cur, m); Object.assign(cur, m, { version: cur.version, updatedAt: cur.updatedAt }, keep); }); ui.sel = null; renderEditor(); renderDiagram(true); toast('Imported'); };
}
let toastT = null;
function toast(t) { let el = document.querySelector('.toast'); if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); } el.textContent = t; clearTimeout(toastT); toastT = setTimeout(() => el.remove(), 2600); }
