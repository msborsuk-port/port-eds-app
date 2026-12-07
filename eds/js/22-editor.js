'use strict';
/* ---------------- editor ---------------- */
const opt = (v, cur, label) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(label ?? (v === '' ? '—' : v))}</option>`;
function swatch(col) { const c = col ? COLOURS[col] : null; if (!c) return `<span class="sw" style="background:${GREY}"></span>`; return Array.isArray(c) ? `<span class="sw" style="background:repeating-linear-gradient(90deg,${c[0]} 0 4px,${c[1]} 4px 8px)"></span>` : `<span class="sw" style="background:${c}"></span>`; }
function renderEditor() {
  if (!I) I = index(model);
  document.querySelectorAll('.tabs [data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === ui.tab));
  const checks = computeChecks(); $('#chkCount').textContent = checks.filter(c => c.sev !== 'info').length;
  const ed = $('#ed'); const sc = $('#edScroll').scrollTop;
  const st = $('#clTop') ? $('#clTop').scrollTop : 0, sb = $('#clBot') ? $('#clBot').scrollTop : 0;
  if (ui.tab === 'comp') ed.innerHTML = compTab();
  else if (ui.tab === 'table') ed.innerHTML = tableTab();
  else if (ui.tab === 'harness') ed.innerHTML = harnessTab();
  else if (ui.tab === 'parts') ed.innerHTML = partsTab();
  else if (ui.tab === 'bom') ed.innerHTML = withEff(bomTab);
  else ed.innerHTML = checksTab(checks);
  $('#edScroll').classList.toggle('split', !!$('#clTop'));
  $('#edScroll').scrollTop = sc;
  if ($('#clTop')) { $('#clTop').scrollTop = st; $('#clBot').scrollTop = sb; }
  highlightSel(); updateUndo();
}
function compTab() {
  if (!loaded) return `<div class="empty"><b>Loading the architecture…</b></div>`;
  if (!model.components.length) return `<div class="empty"><b>No architecture yet</b>Import your Excel sheet, or add the first component.<div class="toolrow" style="justify-content:center;margin-top:14px"><button class="btn primary" data-act="import" type="button">Import Excel…</button><button class="btn" data-act="addcomp" type="button">+ Component</button></div></div>`;
  const q = ui.filter.trim().toLowerCase();
  const cols = [...new Set(model.components.filter(c => !c.kind).map(c => c.col))].sort((a, b) => a - b);
  let h = `<div class="cl-top" id="clTop"><div class="toolrow"><button class="btn primary" data-act="addcomp" type="button">+ Component</button><button class="btn" data-act="addinline" type="button" title="A mating connector pair in the harness">+ Inline</button><button class="btn" data-act="addsplice" type="button" title="A joint where wires are crimped or welded together">+ Splice</button><input type="search" id="compFilter" placeholder="Filter components" value="${esc(ui.filter)}" aria-label="Filter components"></div><div class="clist">`;
  for (const col of cols) {
    const cs = model.components.filter(c => !c.kind && c.col === col && (!q || (c.name + ' ' + c.label).toLowerCase().includes(q)));
    if (!cs.length) continue;
    h += `<div class="colgrp"><h4>Group ${col}</h4>` + cs.map(c => `<div class="citem${c.id === ui.sel ? ' sel' : ''}" data-act="select" data-id="${c.id}" role="button" tabindex="0"><span class="nm">${esc(c.name)}</span><span class="lb">${esc(c.label)}</span>${optOf(c.id) ? `<span class="atb" title="Build option: ${esc(optOf(c.id).name)}">OPT</span>` : ''}${attBadges(c)}<span class="n">${(I.connsOf.get(c.id) || []).length} conn</span></div>`).join('') + `</div>`;
  }
  for (const [kind, title] of [['inline', 'Inline connectors'], ['splice', 'Splices']]) {
    const cs = model.components.filter(c => c.kind === kind && (!q || (c.name + ' ' + c.label).toLowerCase().includes(q)));
    if (cs.length) h += `<div class="colgrp"><h4>${title}</h4>` + cs.map(c => { const k0 = (I.connsOf.get(c.id) || [])[0]; const ps = k0 ? (I.pinsOf.get(k0.id) || []) : []; const n = kind === 'inline' ? `${ps.length} pos` : `${ps.reduce((t, p) => t + (I.wiresOf.get(p.id) || []).length, 0)} wires`; return `<div class="citem${c.id === ui.sel ? ' sel' : ''}" data-act="select" data-id="${c.id}" role="button" tabindex="0"><span class="nm">${esc(c.name)}</span><span class="lb">${esc(c.label)}</span><span class="n">${n}</span></div>`; }).join('') + `</div>`;
  }
  h += `</div></div><div class="hsplit" id="hsplit" role="separator" aria-orientation="horizontal" aria-label="Resize component list" tabindex="0" title="Drag to resize · double-click to reset"></div><div class="cl-bot" id="clBot">`;
  const c = ui.sel && I.comp.get(ui.sel);
  if (!c) return h + `<p style="color:var(--muted);margin-top:14px">Select a component to edit its connectors and pins, or click one in the diagram.</p></div>`;
  if (c.kind) return h + linkDetail(c) + `</div></div>`;
  h += `<div class="detail" id="detail"><div class="dhead"><h3 id="dTitle">${esc(c.name)}</h3><button class="btn sm" data-act="mvcomp" data-id="${c.id}" data-dir="-1" type="button" title="Move up in the list">↑</button><button class="btn sm" data-act="mvcomp" data-id="${c.id}" data-dir="1" type="button" title="Move down in the list">↓</button>${(c.dgPos && c.dgPos[ui.view]) ? `<button class="btn sm" data-act="resetpos" data-id="${c.id}" type="button" title="Put it where the automatic layout would place it in the current diagram view">Auto-place</button>` : ''}${(c.dgH || (I.connsOf.get(c.id) || []).some(k => k.dgGap)) ? `<button class="btn sm" data-act="resetsize" data-id="${c.id}" type="button" title="Remove the extra height and connector spacing set by dragging">Reset size</button>` : ''}<button class="btn sm danger" data-act="delcomp" data-id="${c.id}" type="button">Delete</button></div>
  <div class="fields"><label class="f">Name<input data-k="comp" data-id="${c.id}" data-field="name" value="${esc(c.name)}"></label><label class="f">Make / model<input data-k="comp" data-id="${c.id}" data-field="label" value="${esc(c.label)}"></label><label class="f">Manufacturer<input data-k="comp" data-id="${c.id}" data-field="mfr" value="${esc(c.mfr || '')}"></label><label class="f">Part number<input data-k="comp" data-id="${c.id}" data-field="pn" value="${esc(c.pn || '')}" placeholder="for the system BoM"></label><label class="f" title="Groups the component list. The diagram places parts automatically.">List group<select data-k="comp" data-id="${c.id}" data-field="col">${[1, 2, 3, 4, 5, 6].map(n => opt(n, c.col)).join('')}</select></label></div>
  ${attBlock('comp', c)}${kitBlock(c)}${optBlock(c)}<div class="toolrow" style="margin:16px 0 0"><b style="flex:1;font:600 12px var(--f-cond);letter-spacing:.1em">CONNECTORS</b><button class="btn sm" data-act="addconn" data-id="${c.id}" type="button">+ Connector</button></div>`;
  for (const k of I.connsOf.get(c.id) || []) {
    h += `<div class="conn" id="conn-${k.id}"><div class="ch"><b data-title="${k.id}">${esc(k.name)}</b><button class="btn sm" data-act="mvconn" data-id="${k.id}" data-dir="-1" type="button" title="Move up">↑</button><button class="btn sm" data-act="mvconn" data-id="${k.id}" data-dir="1" type="button" title="Move down">↓</button><button class="btn sm" data-act="addpin" data-id="${k.id}" type="button">+ Pin</button><button class="btn sm danger" data-act="delconn" data-id="${k.id}" type="button">Delete</button></div>
    <div class="cf"><label class="f">Name<input data-k="conn" data-id="${k.id}" data-field="name" value="${esc(k.name)}"></label><label class="f">Connector P/N<input data-k="conn" data-id="${k.id}" data-field="pn" value="${esc(k.pn)}"></label><label class="f">Contact P/N<input data-k="conn" data-id="${k.id}" data-field="contact" value="${esc(k.contact)}"></label><label class="f">Accessory P/N<input data-k="conn" data-id="${k.id}" data-field="accessory" value="${esc(k.accessory)}"></label><label class="f" title="Auto puts each pin on the side facing the part it is wired to">Pins face<select data-k="conn" data-id="${k.id}" data-field="side">${opt('auto', k.side, 'Auto')}${opt('L', k.side, 'Left')}${opt('R', k.side, 'Right')}</select></label></div>
    <div style="overflow-x:auto"><table class="pins" style="min-width:720px"><thead><tr><th style="width:48px">Pin</th><th style="min-width:120px">Signal</th><th style="width:84px">Type</th><th style="width:46px">V</th><th style="width:46px">A</th><th style="width:50px" title="Fuse rating protecting this pin's circuit">Fuse A</th><th style="width:66px">P/S</th><th style="min-width:170px">Connections</th><th style="width:90px">Note</th><th style="width:26px"></th></tr></thead><tbody>`;
    for (const p of I.pinsOf.get(k.id) || []) {
      const ws = I.wiresOf.get(p.id) || [];
      const chips = ws.map(w => { const other = w.ground ? 'Chassis frame' : I.pinLabel(w.a === p.id ? w.b : w.a); return `<span class="chip" data-act="editwire" data-id="${w.id}" data-pin="${p.id}" role="button" tabindex="0" title="${esc((w.colour || 'No colour') + (w.gauge ? ' · ' + fmtGauge(w) + (gaugeAlt(w) ? ' (' + gaugeAlt(w) + ')' : '') : '') + (w.note ? ' · ' + w.note : ''))}">${swatch(w.colour)}${esc(other)}</span>`; }).join('');
      h += `<tr><td><input class="pn" data-k="pin" data-id="${p.id}" data-field="pin" value="${esc(p.pin)}" aria-label="Pin number"></td><td><input data-k="pin" data-id="${p.id}" data-field="signal" value="${esc(p.signal)}" aria-label="Signal"></td><td><select data-k="pin" data-id="${p.id}" data-field="type" aria-label="Type">${TYPES.concat(TYPES.includes(p.type) ? [] : [p.type]).map(t => opt(t, p.type)).join('')}</select></td><td><input data-k="pin" data-id="${p.id}" data-field="voltage" value="${esc(p.voltage)}" aria-label="Voltage"></td><td><input data-k="pin" data-id="${p.id}" data-field="current" value="${esc(p.current)}" aria-label="Current"></td><td><input data-k="pin" data-id="${p.id}" data-field="fuse" value="${esc(p.fuse || '')}" aria-label="Fuse rating" placeholder="—"></td><td><select data-k="pin" data-id="${p.id}" data-field="ps" aria-label="Pin or socket">${PS.concat(PS.includes(p.ps) ? [] : [p.ps]).map(t => opt(t, p.ps)).join('')}</select></td><td><div class="wires">${chips}<span class="chip add" data-act="addwire" data-pin="${p.id}" role="button" tabindex="0">+ Connect</span></div></td><td><input data-k="pin" data-id="${p.id}" data-field="comment" value="${esc(p.comment)}" aria-label="Note"></td><td><button class="btn sm danger" data-act="delpin" data-id="${p.id}" type="button" aria-label="Delete pin">✕</button></td></tr>`;
    }
    h += `</tbody></table></div></div>`;
  }
  if (!(I.connsOf.get(c.id) || []).length) h += `<p style="color:var(--muted)">No connectors yet. Add one to start listing pins.</p>`;
  return h + `</div></div>`;
}
function wireChips(pid) {
  return (I.wiresOf.get(pid) || []).map(w => { const other = w.ground ? 'Chassis frame' : I.pinLabel(w.a === pid ? w.b : w.a); return `<span class="chip" data-act="editwire" data-id="${w.id}" data-pin="${pid}" role="button" tabindex="0" title="${esc((w.colour || 'No colour') + (w.gauge ? ' · ' + fmtGauge(w) + (gaugeAlt(w) ? ' (' + gaugeAlt(w) + ')' : '') : '') + (w.note ? ' · ' + w.note : ''))}">${swatch(w.colour)}${esc(other)}</span>`; }).join('') + `<span class="chip add" data-act="addwire" data-pin="${pid}" role="button" tabindex="0">+ Connect</span>`;
}
function linkDetail(c) {
  const ks = I.connsOf.get(c.id) || [];
  const moved = !!(c.dgPos && c.dgPos[ui.view]);
  const lbl = t => `<b style="flex:1;font:600 12px var(--f-cond);letter-spacing:.1em">${t}</b>`;
  let h = `<div class="detail" id="detail"><div class="dhead"><h3 id="dTitle">${esc(c.name)}</h3><span class="kindtag">${c.kind === 'inline' ? 'Inline connector' : 'Splice'}</span>${moved ? `<button class="btn sm" data-act="resetpos" data-id="${c.id}" type="button" title="Put it where the automatic layout would place it in the current diagram view">Auto-place</button>` : ''}${(c.dgH || (I.connsOf.get(c.id) || []).some(k => k.dgGap)) ? `<button class="btn sm" data-act="resetsize" data-id="${c.id}" type="button" title="Remove the extra height and connector spacing set by dragging">Reset size</button>` : ''}<button class="btn sm danger" data-act="delcomp" data-id="${c.id}" type="button">Delete</button></div>
  <div class="fields"><label class="f">Name<input data-k="comp" data-id="${c.id}" data-field="name" value="${esc(c.name)}"></label><label class="f">Description<input data-k="comp" data-id="${c.id}" data-field="label" value="${esc(c.label)}" placeholder="${c.kind === 'inline' ? 'e.g. LiDAR power break' : 'e.g. 0.75 to 3 × 0.14 mm² join'}"></label>${c.kind === 'inline' ? `<label class="f" title="A mating connector splits a harness in two. A lever connector (WAGO) or other inline splice is part of one harness, like a splice.">In harnesses<select data-k="comp" data-id="${c.id}" data-field="joint" data-rr="1">${opt('', c.joint === 'yes' ? 'yes' : '', 'Splits the harness (default)')}${opt('yes', c.joint || '', 'Joins wires: like a splice')}</select></label>` : ''}</div>`;
  if (c.kind === 'splice') {
    const k = ks[0]; if (!k) return h;
    const p = (I.pinsOf.get(k.id) || [])[0];
    h += `<div class="fields" style="margin-top:8px"><label class="f">Splice P/N<input data-k="conn" data-id="${k.id}" data-field="pn" value="${esc(k.pn)}"></label><label class="f">Sleeve / heat-shrink P/N<input data-k="conn" data-id="${k.id}" data-field="accessory" value="${esc(k.accessory)}"></label></div>`;
    return h + `<div class="toolrow" style="margin:16px 0 6px">${lbl('WIRES JOINED HERE')}</div>${p ? `<div class="wires">${wireChips(p.id)}</div>` : ''}<p class="hint">Every wire listed here is joined. On the diagram each wire leaves the splice on the side facing the part it goes to. Drag the splice in the diagram to move it; its wires re-route.</p>`;
  }
  const [A, B] = ks; if (!A || !B) return h;
  const half = k => `<div class="conn"><div class="ch"><b data-title="${k.id}">${esc(k.name)}</b><span style="color:var(--muted);font-size:12px">half</span></div><div class="cf"><label class="f">Name<input data-k="conn" data-id="${k.id}" data-field="name" value="${esc(k.name)}"></label><label class="f">Contacts<select data-k="conn" data-id="${k.id}" data-field="gender">${opt('', k.gender, '—')}${opt('F', k.gender, 'Sockets (female)')}${opt('M', k.gender, 'Pins (male)')}</select></label><label class="f">Connector P/N<input data-k="conn" data-id="${k.id}" data-field="pn" value="${esc(k.pn)}"></label><label class="f">Contact P/N<input data-k="conn" data-id="${k.id}" data-field="contact" value="${esc(k.contact)}"></label><label class="f">Accessory P/N<input data-k="conn" data-id="${k.id}" data-field="accessory" value="${esc(k.accessory)}"></label></div></div>`;
  h += `<div class="halves">${half(A)}${half(B)}</div>`;
  h += `<div class="toolrow" style="margin:16px 0 0">${lbl('POSITIONS')}<button class="btn sm" data-act="addpos" data-id="${c.id}" type="button">+ Position</button></div>
  <div style="overflow-x:auto"><table class="pins" style="min-width:620px"><thead><tr><th style="width:48px">Pin</th><th style="min-width:110px">Signal</th><th style="width:84px">Type</th><th style="min-width:150px">Half ${esc(A.name)}</th><th style="min-width:150px">Half ${esc(B.name)}</th><th style="width:90px">Note</th><th style="width:26px"></th></tr></thead><tbody>`;
  for (const p of I.pinsOf.get(A.id) || []) {
    const q = I.pin.get(p.twin);
    h += `<tr><td><input class="pn" data-k="pin" data-id="${p.id}" data-field="pin" value="${esc(p.pin)}" aria-label="Pin number"></td><td><input data-k="pin" data-id="${p.id}" data-field="signal" value="${esc(p.signal)}" aria-label="Signal"></td><td><select data-k="pin" data-id="${p.id}" data-field="type" aria-label="Type">${TYPES.concat(TYPES.includes(p.type) ? [] : [p.type]).map(t => opt(t, p.type)).join('')}</select></td><td><div class="wires">${wireChips(p.id)}</div></td><td><div class="wires">${q ? wireChips(q.id) : ''}</div></td><td><input data-k="pin" data-id="${p.id}" data-field="comment" value="${esc(p.comment)}" aria-label="Note"></td><td><button class="btn sm danger" data-act="delpos" data-id="${p.id}" type="button" aria-label="Delete position">✕</button></td></tr>`;
  }
  return h + `</tbody></table></div><p class="hint">Each position runs straight through: pin 1 of one half mates with pin 1 of the other. On the diagram the connector sits between the parts it joins and turns to face them; drag it in the diagram to move it; its wires re-route.</p>`;
}
function insertDialog(w) {
  const links = orderedComponents().filter(c => c.kind);
  $('#modal').innerHTML = `<div class="overlay"><div class="dlg" role="dialog" aria-modal="true" aria-label="Insert inline connector or splice"><h3>Insert into ${esc(I.pinLabel(w.a))} → ${esc(I.pinLabel(w.b))}</h3>
    <p>The wire is cut in two at the inline connector or splice. Both parts keep this wire’s colour, gauge and note; you can change either part afterwards.</p>
    <label class="f">Insert<select id="insWhat">${opt('new-inline', 'new-inline', 'New inline connector')}${opt('new-splice', '', 'New splice')}${links.map(c => opt(c.id, '', `${c.name}${c.label ? ' – ' + c.label : ''} (${c.kind === 'inline' ? 'inline connector, next free position' : 'splice'})`)).join('')}</select></label>
    <div class="row"><button class="btn" id="insNo" type="button">Cancel</button><button class="btn primary" id="insYes" type="button">Insert</button></div></div></div>`;
  $('#insNo').onclick = closeModal;
  $('#insYes').onclick = () => {
    const v = $('#insWhat').value; closeModal(); let sel = null;
    mutate(m => {
      const ww = m.wires.find(x => x.id === w.id); if (!ww || !ww.b) return;
      const c = v === 'new-inline' ? newInline(m) : v === 'new-splice' ? newSplice(m) : m.components.find(x => x.id === v); if (!c) return;
      syncInline(m); const Ix = index(m); sel = c.id;
      let ea, eb;
      if (c.kind === 'splice') { const k = (Ix.connsOf.get(c.id) || [])[0]; const p = k && (Ix.pinsOf.get(k.id) || [])[0]; if (!p) return; ea = eb = p.id; }
      else {
        const A = (Ix.connsOf.get(c.id) || [])[0]; const busy = id => (Ix.wiresOf.get(id) || []).length > 0;
        let pa = (Ix.pinsOf.get(A.id) || []).find(p => !busy(p.id) && !busy(p.twin)) || addPosition(m, c.id);
        const src = Ix.pin.get(ww.a); if (src && !pa.signal) { pa.signal = src.signal; if (!pa.type) pa.type = src.type; }
        ea = pa.id; eb = pa.twin;
      }
      const props = { colour: ww.colour, gauge: ww.gauge, gaugeUnit: ww.gaugeUnit, note: ww.note }; for (const f of ['harness', 'cable', 'type']) if (ww[f]) props[f] = ww[f];
      m.wires = m.wires.filter(x => x.id !== ww.id);
      m.wires.push({ id: uid('w'), a: ww.a, b: ea, ground: false, ...props }, { id: uid('w'), a: eb, b: ww.b, ground: false, ...props });
    });
    if (sel) { selectComp(sel, true); toast('Inserted ' + (I.comp.get(sel) || {}).name); }
  };
}
function tableTab() {
  const rows = exportRows(); const q = ui.tfilter.trim().toLowerCase();
  const vis = q ? rows.filter(r => r.r.some(v => v != null && String(v).toLowerCase().includes(q))) : rows;
  return `<div class="toolrow"><input type="search" id="tableFilter" placeholder="Filter rows (e.g. POWERBOX, CAN, Red)" value="${esc(ui.tfilter)}" aria-label="Filter rows"><span style="color:var(--muted);font-size:12px">${vis.length} rows · same layout as the Excel export</span></div>
  <div style="overflow:auto;border:1px solid var(--line);border-radius:6px;background:var(--panel)"><table class="flat"><thead><tr>${XL_HEAD.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${vis.map(r => `<tr class="${r.cont ? 'cont' : ''}" data-act="gocomp" data-id="${r.comp}">${r.r.map(v => `<td>${esc(v ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function checksTab(checks) {
  if (!checks.length) return `<div class="empty"><b>No problems found</b>Shorts, duplicate pins and missing part numbers are checked as you edit.</div>`;
  return `<p style="margin:0 0 10px;color:var(--muted)">Checked live: fuse rating against the thinnest wire it protects, contact wire ranges, several wires in one crimp contact, shorts between power and ground, duplicate or missing pin numbers, missing connector P/Ns, unconnected power pins, inline connectors and splices wired on one side only.</p><div class="checks">` + checks.map(c => `<div class="chk"><span class="sev ${c.sev}">${c.sev === 'warn' ? 'warning' : c.sev}</span><span class="msg">${esc(c.msg)}</span><button class="btn sm" data-act="gocomp" data-id="${c.comp}" type="button">Go to</button></div>`).join('') + `</div>`;
}
function selectComp(id, scroll) {
  ui.sel = id; ui.tab = 'comp'; renderEditor();
  if (scroll) { const b = $('#clBot'); if (b) b.scrollTop = 0; const it = document.querySelector('.citem.sel'); if (it) it.scrollIntoView({ block: 'nearest' }); }
}
