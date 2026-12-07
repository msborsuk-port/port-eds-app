'use strict';
/* ---------------- harness, parts and BoM tabs ---------------- */
const wireLabel = w => `${I.pinLabel(w.a)} → ${w.ground || !w.b ? 'frame' : I.pinLabel(w.b)}`;
function assignSelect(w) {
  const cur = w.harness ? 'h:' + w.harness : w.cable ? 'c:' + w.cable : '';
  return `<select data-k="wire" data-id="${w.id}" data-field="assign" data-rr="1" aria-label="Harness or cable">${opt('', cur, '— none —')}${model.harnesses.map(h => opt('h:' + h.id, cur, `${h.code} ${h.name}`)).join('')}${model.cables.map(c => opt('c:' + c.id, cur, `${c.code} ${c.desc || c.pn}`)).join('')}</select>`;
}
function materializeTopo(h) {
  let t = harnessTopo(model, I, h, model.wires.filter(w => w.harness === h.id && I.pin.has(w.a)));
  if (t.virtual) { h.breakouts.push({ id: uid('bo'), name: 'B1' }); t = harnessTopo(model, I, h, model.wires.filter(w => w.harness === h.id && I.pin.has(w.a))); }
  h.root = t.root || '';
  const nodes = {}; for (const n of t.nodes.values()) nodes[n.id] = { parent: n.parent || '', len: n.len, cover: n.cover }; h.nodes = nodes;
}
function harnessTab() {
  normalizeHarness(model);
  const lib = partsIndex(model);
  const un = model.wires.filter(w => !w.harness && !w.cable && I.pin.has(w.a));
  let h = `<div class="cl-top" id="clTop"><div class="toolrow"><button class="btn primary" data-act="suggest" type="button" title="Group every unassigned wire into harnesses and bought cables">Suggest harnesses & cables</button><button class="btn" data-act="regroup" type="button" title="Rebuild every harness from the wiring. Harness names, numbers and layouts are kept where a group matches.">Re-group</button><button class="btn" data-act="addharness" type="button">+ Harness</button><button class="btn" data-act="addcable" type="button">+ Cable</button></div><div class="clist">`;
  h += `<div class="colgrp"><h4>Harnesses (built by PORT)</h4>` + (model.harnesses.length ? model.harnesses.map(x => { const D = harnessData(model, I, x, lib); return `<div class="citem${ui.hsel === x.id ? ' sel' : ''}" data-act="hsel" data-id="${x.id}" role="button" tabindex="0"><span class="nm">${esc(x.code)}</span><span class="lb">${esc(x.name)}</span><span class="n">${D.rows.length} wires${D.missing.length ? ` · <span style="color:var(--warn)">${D.missing.length} missing</span>` : ''}</span></div>`; }).join('') : `<p class="hint" style="margin:0">None yet. “Suggest” groups the wires by connectivity, splitting at the inline connectors. Splices stay inside a harness.</p>`) + `</div>`;
  h += `<div class="colgrp"><h4>Bought cables and cordsets</h4>` + (model.cables.length ? model.cables.map(c => `<div class="citem${ui.hsel === c.id ? ' sel' : ''}" data-act="hsel" data-id="${c.id}" role="button" tabindex="0"><span class="nm">${esc(c.code)}</span><span class="lb">${esc(c.desc || c.pn)}</span>${attBadges(c)}<span class="n">${model.wires.filter(w => w.cable === c.id).length} wires</span></div>`).join('') : `<p class="hint" style="margin:0">None yet.</p>`) + `</div>`;
  h += `<div class="colgrp"><h4>Not assigned</h4><div class="citem${ui.hsel === 'un' ? ' sel' : ''}" data-act="hsel" data-id="un" role="button" tabindex="0"><span class="nm">${un.length}</span><span class="lb">wire${un.length === 1 ? '' : 's'} in no harness or cable</span></div></div>`;
  h += `</div></div><div class="hsplit" id="hsplit" role="separator" aria-orientation="horizontal" aria-label="Resize list" tabindex="0"></div><div class="cl-bot" id="clBot">`;
  const H = model.harnesses.find(x => x.id === ui.hsel), C = model.cables.find(x => x.id === ui.hsel);
  const lbl = t => `<b style="flex:1;font:600 12px var(--f-cond);letter-spacing:.1em">${t}</b>`;
  if (H) {
    const D = harnessData(model, I, H, lib); const T = D.topo;
    h += `<div class="detail"><div class="dhead"><h3>${esc(H.code)} · ${esc(H.name)}</h3><button class="btn sm primary" data-act="openhdraw" data-id="${H.id}" type="button">Open drawing</button><button class="btn sm danger" data-act="delharness" data-id="${H.id}" type="button">Delete</button></div>
    <div class="fields"><label class="f">Code<input data-k="harness" data-id="${H.id}" data-field="code" value="${esc(H.code)}"></label><label class="f">Name<input data-k="harness" data-id="${H.id}" data-field="name" value="${esc(H.name)}"></label><label class="f">Drawing no.<input data-k="harness" data-id="${H.id}" data-field="drawingNo" value="${esc(H.drawingNo)}"></label><label class="f">Revision<input data-k="harness" data-id="${H.id}" data-field="rev" value="${esc(H.rev)}"></label><label class="f">Default wire type<input data-k="harness" data-id="${H.id}" data-field="wireType" value="${esc(H.wireType)}" placeholder="e.g. FLRY-B"></label><label class="f" title="Added to the route length at each end for stripping and termination">Allowance per end (mm)<input data-k="harness" data-id="${H.id}" data-field="allowance" value="${esc(H.allowance)}"></label><label class="f">Wire marker P/N<input data-k="harness" data-id="${H.id}" data-field="labelPn" value="${esc(H.labelPn)}"></label></div>
    <label class="f" style="margin-top:8px">Drawing notes (one per line)<textarea data-k="harness" data-id="${H.id}" data-field="notes" rows="2" style="border:1px solid var(--line);border-radius:5px;padding:4px 6px;font-size:13px;text-transform:none;letter-spacing:0;color:var(--ink)">${esc(H.notes)}</textarea></label>`;
    const nodes = [...T.nodes.values()];
    const nname = n => n.kind === 'bo' ? `${n.label} (breakout)` : n.kind === 'ring' ? `${n.label} (ground ring)` : n.kind === 'splice' ? `${n.label} (splice)` : n.label;
    h += `<div class="toolrow" style="margin:16px 0 6px">${lbl('LAYOUT AND LENGTHS')}<label class="f" style="flex-direction:row;align-items:center;gap:6px">Start at<select data-k="harness" data-id="${H.id}" data-field="root" data-rr="1" style="width:auto">${nodes.filter(n => n.kind !== 'bo').map(n => opt(n.id, T.root, nname(n))).join('')}</select></label><button class="btn sm" data-act="addbo" data-id="${H.id}" type="button">+ Breakout</button></div>
    <div style="overflow-x:auto"><table class="pins" style="min-width:560px"><thead><tr><th>Point</th><th style="min-width:150px">Branches off</th><th style="width:90px">Length (mm)</th><th style="min-width:120px">Covering P/N</th><th style="width:26px"></th></tr></thead><tbody>`;
    const order = []; const kids = new Map(); for (const n of nodes) if (n.parent) { if (!kids.has(n.parent)) kids.set(n.parent, []); kids.get(n.parent).push(n); }
    const walk = (id, d) => { const n = T.nodes.get(id); if (!n) return; order.push([n, d]); (kids.get(id) || []).sort((a, b) => natKey(a.label).localeCompare(natKey(b.label))).forEach(c => walk(c.id, d + 1)); };
    walk(T.root, 0);
    for (const [n, d] of order) {
      const isRoot = n.id === T.root; const bo = n.kind === 'bo' && !n.virtual ? n.id.slice(2) : null;
      h += `<tr><td style="padding-left:${4 + d * 12}px;white-space:nowrap">${bo ? `<input data-k="bo" data-h="${H.id}" data-id="${bo}" data-field="name" value="${esc(n.label)}" style="width:70px" aria-label="Breakout name">` : esc(nname(n))}</td>
        <td>${isRoot ? '<span style="color:var(--muted)">start</span>' : `<select data-k="hnode" data-h="${H.id}" data-id="${n.id}" data-field="parent" data-rr="1">${nodes.filter(x => x.id !== n.id).map(x => opt(x.id, n.parent, nname(x))).join('')}</select>`}</td>
        <td>${isRoot ? '' : `<input data-k="hnode" data-h="${H.id}" data-id="${n.id}" data-field="len" value="${esc(n.len)}" placeholder="TBC" inputmode="decimal">`}</td>
        <td>${isRoot ? '' : `<input data-k="hnode" data-h="${H.id}" data-id="${n.id}" data-field="cover" value="${esc(n.cover)}" list="dlCover" placeholder="—">`}</td>
        <td>${bo ? `<button class="btn sm danger" data-act="delbo" data-h="${H.id}" data-id="${bo}" type="button" aria-label="Delete breakout">✕</button>` : ''}</td></tr>`;
    }
    h += `</tbody></table></div><datalist id="dlCover">${[...lib.values()].filter(p => p.type === 'covering').map(p => `<option value="${esc(p.pn)}">${esc(p.desc)}</option>`).join('')}</datalist>
    <p class="hint">Each point branches off another; its length runs back to that point. Wire cut lengths follow the route between their two ends plus the allowance.</p>`;
    h += `<div class="toolrow" style="margin:16px 0 6px">${lbl('WIRES')}</div><div style="overflow-x:auto"><table class="pins" style="min-width:760px"><thead><tr><th style="width:56px">Wire</th><th>From</th><th>To</th><th style="width:92px">Gauge</th><th style="width:80px">Colour</th><th style="width:96px">Type</th><th style="width:70px">Cut (mm)</th><th style="width:110px">Ring P/N</th><th style="min-width:130px">Harness / cable</th></tr></thead><tbody>`;
    for (const r of D.rows) h += `<tr><td><b style="font-family:var(--f-mono)">${esc(r.wid)}</b></td><td style="font-family:var(--f-mono);font-size:11.5px">${esc(r.from)}</td><td style="font-family:var(--f-mono);font-size:11.5px">${esc(r.to)}</td><td>${esc(fmtGauge(r.w) || '—')}</td><td>${swatch(r.w.colour)} ${esc(r.w.colour || '—')}</td><td><input data-k="wire" data-id="${r.w.id}" data-field="type" value="${esc(r.w.type || '')}" placeholder="${esc(H.wireType || 'TBC')}"></td><td style="font-family:var(--f-mono)">${r.len == null ? 'TBC' : r.len}</td><td>${r.b ? '' : `<input data-k="wire" data-id="${r.w.id}" data-field="ring" value="${esc(r.w.ring || '')}" placeholder="TBC">`}</td><td>${assignSelect(r.w)}</td></tr>`;
    h += `</tbody></table></div><p class="hint">Gauge and colour are edited on the wire itself (Components tab → pin → connection).</p>`;
    if (D.missing.length) h += `<div class="toolrow" style="margin:16px 0 6px">${lbl('MISSING BEFORE RELEASE')}</div><ul style="margin:0;padding-left:18px;color:var(--warn)">${D.missing.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`;
    h += `</div>`;
  } else if (C) {
    const ws = model.wires.filter(w => w.cable === C.id);
    h += `<div class="detail"><div class="dhead"><h3>${esc(C.code)} · bought cable</h3><button class="btn sm danger" data-act="delcable" data-id="${C.id}" type="button">Delete</button></div>
    <div class="fields"><label class="f">Code<input data-k="cable" data-id="${C.id}" data-field="code" value="${esc(C.code)}"></label><label class="f">Part number<input data-k="cable" data-id="${C.id}" data-field="pn" value="${esc(C.pn)}"></label><label class="f">Manufacturer<input data-k="cable" data-id="${C.id}" data-field="mfr" value="${esc(C.mfr)}"></label><label class="f">Description<input data-k="cable" data-id="${C.id}" data-field="desc" value="${esc(C.desc)}"></label><label class="f">Length (mm)<input data-k="cable" data-id="${C.id}" data-field="length" value="${esc(C.length)}" placeholder="TBC"></label></div>
    ${attBlock('cable', C)}<div class="toolrow" style="margin:16px 0 6px">${lbl('CONDUCTORS')}</div><table class="pins"><thead><tr><th>Connection</th><th style="min-width:130px">Harness / cable</th></tr></thead><tbody>${ws.map(w => `<tr><td style="font-family:var(--f-mono);font-size:11.5px">${esc(wireLabel(w))}</td><td>${assignSelect(w)}</td></tr>`).join('')}</tbody></table></div>`;
  } else if (ui.hsel === 'un') {
    h += `<div class="detail"><div class="dhead"><h3>Wires not in a harness or cable</h3></div>${un.length ? `<table class="pins"><thead><tr><th>Connection</th><th style="min-width:130px">Harness / cable</th></tr></thead><tbody>${un.map(w => `<tr><td style="font-family:var(--f-mono);font-size:11.5px">${esc(wireLabel(w))}</td><td>${assignSelect(w)}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">Every wire is assigned.</p>'}</div>`;
  } else h += `<p style="color:var(--muted);margin-top:14px">Select a harness or cable to edit it. A harness drawing opens in the diagram pane; the view list there has every harness.</p>`;
  return h + `</div>`;
}
function partsTab() {
  normalizeHarness(model);
  const q = (ui.pfilter || '').trim().toLowerCase();
  const rows = model.parts.filter(p => !q || [p.pn, p.type, p.mfr, p.desc].join(' ').toLowerCase().includes(q));
  const inp = (p, f, ph, w) => `<input data-k="part" data-id="${p.id}" data-field="${f}" value="${esc(p[f])}"${ph ? ` placeholder="${ph}"` : ''}${w ? ` style="min-width:${w}px"` : ''}>`;
  let h = `<div class="toolrow"><button class="btn primary" data-act="addpart" type="button">+ Part</button>${model.parts.length ? '' : '<button class="btn" data-act="seedparts" type="button" title="Amphenol AT / ATM / ATP housings and contacts used in this project">Add Amphenol AT/ATM/ATP starter set</button>'}<input type="search" id="partFilter" placeholder="Filter parts" value="${esc(ui.pfilter || '')}" aria-label="Filter parts"><span style="color:var(--muted);font-size:12px">${model.parts.length} parts</span></div>
  <p class="hint" style="margin:0 0 8px">Housings list the contacts they take; the BoM picks the contact whose wire range (mm²) fits each wire, adds the wedgelock and seals, and plugs the unused cavities. Starter-set ranges marked “check range” are from the Deutsch equivalents. Check them against the datasheet.</p>
  <div style="overflow:auto;border:1px solid var(--line);border-radius:6px;background:var(--panel)"><table class="pins" style="min-width:1250px"><thead><tr><th style="min-width:130px">P/N</th><th style="width:110px">Type</th><th style="width:110px">Manufacturer</th><th style="min-width:200px">Description</th><th style="width:62px">Wire min mm²</th><th style="width:62px">Wire max mm²</th><th style="min-width:140px">Contacts (housing)</th><th style="width:90px">Wedgelock</th><th style="width:90px">Seal</th><th style="width:90px">Cavity plug</th><th style="width:56px">Cavities</th><th style="width:120px">Links</th><th style="width:26px"></th></tr></thead><tbody>`;
  for (const p of rows) h += `<tr><td>${inp(p, 'pn')}</td><td><select data-k="part" data-id="${p.id}" data-field="type">${PART_TYPES.map(([v, t]) => opt(v, p.type, t)).join('')}</select></td><td>${inp(p, 'mfr')}</td><td>${inp(p, 'desc')}</td><td>${inp(p, 'gmin')}</td><td>${inp(p, 'gmax')}</td><td>${p.type === 'housing' ? inp(p, 'contacts', 'P/N, P/N') : ''}</td><td>${p.type === 'housing' ? inp(p, 'wedge') : ''}</td><td>${p.type === 'housing' ? inp(p, 'seal') : ''}</td><td>${p.type === 'housing' ? inp(p, 'plug') : ''}</td><td>${p.type === 'housing' ? inp(p, 'cavities') : ''}</td><td style="white-space:nowrap;font-size:12px">${attLinks(p)} <button class="btn sm" data-act="plinks" data-id="${p.id}" type="button" title="Datasheet, CAD and where-to-buy links for this part">${ui.plinks === p.id ? 'Close' : (p.att || []).length ? 'Edit' : '+ Link'}</button></td><td><button class="btn sm danger" data-act="delpart" data-id="${p.id}" type="button" aria-label="Delete part">✕</button></td></tr>${ui.plinks === p.id ? `<tr><td colspan="13" style="background:var(--bg);padding:4px 12px 12px">${attBlock('part', p)}</td></tr>` : ''}`;
  if (!rows.length) h += `<tr><td colspan="13" style="color:var(--muted);padding:12px">${model.parts.length ? 'No parts match the filter.' : 'The parts library is empty.'}</td></tr>`;
  return h + `</tbody></table></div>`;
}
function bomTab() {
  normalizeHarness(model);
  const lib = partsIndex(model); const scope = ui.bomScope || 'system';
  const H = model.harnesses.find(x => x.id === scope);
  let h = `<div class="toolrow"><label class="f" style="flex-direction:row;align-items:center;gap:6px">BoM<select id="bomScope" style="width:auto">${opt('purchase', scope, 'Purchase BoM (totals to order)')}${opt('system', scope, 'System (devices, cables, harnesses)')}${model.harnesses.map(x => opt(x.id, scope, `${x.code} ${x.name}`)).join('')}</select></label><span style="flex:1"></span><button class="btn" data-act="exportbom" type="button">Export BoM (Excel)</button><button class="btn" data-act="exportpdf" type="button">Drawings PDF</button><button class="btn" data-act="exportdrawio" type="button">Drawings draw.io</button></div>`;
  if (!model.harnesses.length && !model.cables.length) h += `<p class="hint" style="margin:0 0 10px">No harnesses yet. Use “Suggest harnesses & cables” on the Harnesses tab first.</p>`;
  if (scope === 'purchase') { h += purchaseView(); h += missingBlock(allMissing(lib)); }
  else if (H) {
    const D = harnessData(model, I, H, lib);
    h += `<div style="overflow:auto;border:1px solid var(--line);border-radius:6px;background:var(--panel)"><table class="flat"><thead><tr><th>#</th><th>Part number</th><th>Description</th><th>Qty</th><th>Unit</th><th>Note</th></tr></thead><tbody>${D.bom.map((b, i) => `<tr><td>${i + 1}</td><td${b.pn === 'TBC' ? ' style="color:var(--warn)"' : ''}>${esc(b.pn)}</td><td>${esc(b.desc)}</td><td>${esc(b.qty)}</td><td>${esc(b.unit)}</td><td>${esc(b.note)}</td></tr>`).join('')}</tbody></table></div>`;
    h += missingBlock([[`${H.code} ${H.name}`, D.missing]]);
  } else {
    if (ui.bomParts == null) ui.bomParts = lsGet('pbw-bomparts') !== '0';
    const L = systemBom(model, { parts: ui.bomParts });
    if ((model.options || []).length) h += `<p class="hint" style="margin:0 0 8px">Build shown: ${model.options.map(o => { const s = optSel(o); const others = (o.choices || []).filter(c => c !== s).map(c => c.name); return `<b>${esc(o.name)}</b> = ${esc(s ? s.name : '?')}${others.length ? ` (other choice${others.length > 1 ? 's' : ''}: ${esc(others.join(', '))})` : ''}`; }).join(' · ')}. Change it in the diagram toolbar; the Excel export follows the build shown and lists every choice on its Build options sheet.</p>`;
    const fq = b => b.lvl === 2 && b.unit && b.unit !== 'pcs' ? `${b.qty} ${b.unit}` : String(b.qty);
    const nParts = L.filter(b => b.lvl === 2).length;
    h += `<div class="toolrow" style="margin:0 0 8px"><label style="display:flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="bomParts"${ui.bomParts ? ' checked' : ''}> Show the parts inside each harness and device kit${ui.bomParts ? ` <span style="color:var(--muted)">(${nParts} lines)</span>` : ''}</label></div>`;
    h += `<div style="overflow:auto;border:1px solid var(--line);border-radius:6px;background:var(--panel)"><table class="flat"><thead><tr><th>Category</th><th>Ref</th><th>Part number</th><th>Manufacturer</th><th>Description</th><th>Qty</th><th>Length (mm)</th><th>Links</th></tr></thead><tbody>${L.map(b => b.lvl === 2
      ? `<tr class="bsub"><td></td><td>${esc(b.ref)}</td><td${b.pn === 'TBC' ? ' style="color:var(--warn)"' : ''}>${esc(b.pn)}</td><td>${esc(b.mfr)}</td><td>${esc(b.desc)}${b.note ? ` <span style="color:var(--muted)">· ${esc(b.note)}</span>` : ''}</td><td${b.qty === 'TBC' ? ' style="color:var(--warn)"' : ''}>${esc(fq(b))}</td><td></td><td style="white-space:nowrap">${attBomCell(b)}</td></tr>`
      : `<tr${b.cat === 'Harness' ? ' class="bhar"' : ''}><td>${esc(b.cat)}</td><td>${esc(b.ref)}</td><td${b.pn === 'TBC' ? ' style="color:var(--warn)"' : ''}>${esc(b.pn)}</td><td>${esc(b.mfr)}</td><td>${esc(b.desc)}</td><td>${b.qty}</td><td>${esc(b.len || '')}</td><td style="white-space:nowrap">${attBomCell(b)}</td></tr>`).join('')}</tbody></table></div>`;
    h += missingBlock(allMissing(lib));
  }
  return h;
}
function allMissing(lib) {
  const out = [];
  const dev = model.components.filter(c => !c.kind && isTbc(c.pn)).map(c => `${c.name}: device part number`);
  if (dev.length) out.push(['Devices', dev]);
  const cab = []; for (const c of model.cables) { if (isTbc(c.pn)) cab.push(`${c.code}: part number`); if (isTbc(c.length)) cab.push(`${c.code}: length`); }
  if (cab.length) out.push(['Bought cables', cab]);
  const docs = []; for (const o of model.components.filter(c => !c.kind).concat(model.cables)) { const nm = o.code || o.name; const miss = ['spec', 'cad'].filter(k => !attUrls(o, k).length); if (miss.length) docs.push(`${nm}: ${miss.map(k => k === 'spec' ? 'spec / datasheet' : 'CAD').join(' and ')} link`); }
  if (docs.length) out.push(['Documents & CAD', docs]);
  const kit = []; for (const c of model.components) for (const x of c.kit || []) { if (isTbc(x.pn) && x.cat !== 'Wire') kit.push(`${c.name}: ${x.desc || 'kit part'}: part number`); if (kitQty(x) === 'TBC') kit.push(`${c.name}: ${x.pn && !isTbc(x.pn) ? x.pn : x.desc || 'kit part'}: quantity${x.cat === 'Wire' ? ' (m)' : ''}`); }
  if (kit.length) out.push(['Device kits', kit]);
  for (const H of model.harnesses) { const D = harnessData(model, I, H, lib); if (D.missing.length) out.push([`${H.code} ${H.name}`, D.missing]); }
  const un = model.wires.filter(w => !w.harness && !w.cable && I.pin.has(w.a)).length; if (un) out.push(['Assignment', [`${un} wire${un > 1 ? 's' : ''} in no harness or cable`]]);
  return out;
}
function missingBlock(groups) {
  const n = groups.reduce((t, g) => t + g[1].length, 0);
  if (!n) return `<p class="hint" style="color:var(--ok)">Nothing missing.</p>`;
  return `<h4 style="margin:16px 0 6px;font:600 12px var(--f-cond);letter-spacing:.1em">MISSING DATA · ${n}</h4>` + groups.map(([t, l]) => `<details style="margin-bottom:6px"${groups.length < 4 ? ' open' : ''}><summary style="cursor:pointer"><b>${esc(t)}</b> <span style="color:var(--muted)">(${l.length})</span></summary><ul style="margin:4px 0 0;padding-left:18px">${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>`).join('');
}
function exportBom() { return withEff(exportBom0); }
function exportBom0() {
  if (!window.XLSX) { toast('The Excel library didn’t load'); return; }
  const lib = partsIndex(model); const wb = XLSX.utils.book_new();
  const sys = systemBom(model);
  const ownOf = attOwnOfBom;
  const lk = (b, k) => attUrls(ownOf(b), k).join('\n') || null;
  const s1 = XLSX.utils.aoa_to_sheet([['Level', 'Category', 'Ref', 'Parent', 'Part number', 'Manufacturer', 'Description', 'Qty', 'Unit', 'Length (mm)', 'Note', 'Spec / datasheet', 'Image', 'CAD', 'Folder', 'Other', 'Where to buy'], ...sys.map(b => [b.lvl || 1, b.cat, b.ref, b.parent || null, b.pn, b.mfr, b.desc, b.qty, b.unit, b.len ? num(b.len) : null, b.note || null, lk(b, 'spec'), lk(b, 'image'), lk(b, 'cad'), lk(b, 'folder'), lk(b, 'other'), lk(b, 'buy')])]);
  sys.forEach((b, r) => ['spec', 'image', 'cad', 'folder', 'other', 'buy'].forEach((k, j) => { const u = attUrls(ownOf(b), k)[0]; const ref = XLSX.utils.encode_cell({ r: r + 1, c: 11 + j }); if (u && s1[ref]) s1[ref].l = { Target: u }; }));
  s1['!cols'] = [6, 14, 10, 8, 26, 18, 50, 8, 6, 12, 24, 40, 40, 40, 40, 40, 40].map(w => ({ wch: w })); s1['!autofilter'] = { ref: `A1:Q${sys.length + 1}` }; XLSX.utils.book_append_sheet(wb, s1, 'System BoM');
  XLSX.utils.book_append_sheet(wb, purchaseSheet(), 'Purchase BoM'); const taken = new Set(['System BoM', 'Purchase BoM']); const nm = s => { let b = s.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28), t = b, i = 2; while (taken.has(t)) t = b.slice(0, 25) + ' ' + i++; taken.add(t); return t; };
  for (const H of model.harnesses) {
    const D = harnessData(model, I, H, lib);
    const s = XLSX.utils.aoa_to_sheet([[`${H.code} ${H.name}`, '', `Drawing ${H.drawingNo} rev ${H.rev}`], [], ['Item', 'Part number', 'Description', 'Qty', 'Unit', 'Note'], ...D.bom.map((b, i) => [i + 1, b.pn, b.desc, typeof b.qty === 'number' ? b.qty : b.qty, b.unit, b.note]), [], ['Wire', 'From', 'To', 'Signal', 'Type', 'Colour', 'Gauge', 'Cut length (mm)', 'Note'], ...D.rows.map(r => [r.wid, r.from, r.to, r.signal, r.type, r.w.colour, fmtGauge(r.w), r.len == null ? 'TBC' : r.len, r.w.note])]);
    s['!cols'] = [10, 26, 50, 10, 10, 14, 14, 14, 20].map(w => ({ wch: w })); XLSX.utils.book_append_sheet(wb, s, nm(`${H.code} ${H.name}`));
  }
  { const tot = new Map();
    for (const b of sys.filter(x => x.lvl === 2 && x.cat === 'Harness part')) { const key = upk(b.pn) + '|' + (b.pn === 'TBC' ? b.desc : '') + '|' + b.unit; const e = tot.get(key) || { pn: b.pn, mfr: b.mfr, desc: b.desc, qty: 0, unit: b.unit, used: [] }; e.qty = typeof e.qty === 'number' && typeof b.qty === 'number' ? Math.round((e.qty + b.qty) * 1000) / 1000 : 'TBC'; e.used.push(`${b.parent} ×${b.qty}`); tot.set(key, e); }
    const sT = XLSX.utils.aoa_to_sheet([['Part number', 'Manufacturer', 'Description', 'Total qty', 'Unit', 'Used in'], ...[...tot.values()].sort((p, q) => String(p.pn).localeCompare(String(q.pn))).map(e => [e.pn, e.mfr, e.desc, e.qty, e.unit, e.used.join(', ')])]);
    sT['!cols'] = [26, 18, 50, 10, 8, 60].map(w => ({ wch: w })); XLSX.utils.book_append_sheet(wb, sT, nm('Harness parts total')); }
  if ((model.options || []).length) { const rows = [['Option', 'Slot part', 'Choice', 'In this build', 'Selected for this export', 'Code', 'Part number', 'Manufacturer', 'Through-links', 'Parts']];
    for (const o of model.options) for (const ch of o.choices || []) { const c = model.components.find(x => x.id === o.slot); rows.push([o.name, c ? c.name : '?', ch.name, (OPT_KINDS.find(k => k[0] === ch.kind) || [])[1] || ch.kind, o.sel === ch.id ? 'yes' : '', ch.code || null, ch.pn || null, ch.mfr || null, ch.links || null, ch.parts || null]); }
    const so = XLSX.utils.aoa_to_sheet(rows); so['!cols'] = [18, 14, 26, 16, 10, 8, 16, 14, 26, 70].map(w => ({ wch: w })); XLSX.utils.book_append_sheet(wb, so, nm('Build options')); }
  const miss = allMissing(lib); const s3 = XLSX.utils.aoa_to_sheet([['Group', 'Missing item'], ...miss.flatMap(([g, l]) => l.map(x => [g, x]))]); s3['!cols'] = [{ wch: 30 }, { wch: 80 }]; XLSX.utils.book_append_sheet(wb, s3, 'Missing data');
  saveFile(fileBase() + '-BoM.xlsx', new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })]));
}
function exportDrawio() {
  if (!model.harnesses.length) { toast('No harnesses yet'); return; }
  const set = withEff(() => drawingSet(model)); const xml = '<mxfile host="app.diagrams.net">' + set.map(x => x.S.xml(x.W, x.H)).join('') + '</mxfile>';
  saveFile(fileBase() + '-Harness-Drawings.drawio', new Blob([xml], { type: 'application/xml' }));
}
async function exportPdf() {
  if (!model.harnesses.length) { toast('No harnesses yet'); return; }
  if (!window.jspdf || !window.jspdf.jsPDF) { toast('The PDF library didn’t load'); return; }
  const set = withEff(() => drawingSet(model)); const { jsPDF } = window.jspdf; const k = 0.75;
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:-99999px;top:0;width:10px;height:10px;overflow:hidden'; document.body.appendChild(host);
  toast('Building the PDF…');
  try {
    let doc = null;
    for (const x of set) {
      const fmt = [x.W * k, x.H * k], ori = x.W > x.H ? 'l' : 'p';
      if (!doc) doc = new jsPDF({ orientation: ori, unit: 'pt', format: fmt, compress: true }); else doc.addPage(fmt, ori);
      host.innerHTML = x.S.svg(x.W, x.H).replace(/→/g, '->').replace(/≈/g, '~').replace(/≤/g, '<=').replace(/≥/g, '>='); const el = host.firstChild;
      await doc.svg(el, { x: 0, y: 0, width: x.W * k, height: x.H * k });
    }
    saveFile(fileBase() + '-Harness-Drawings.pdf', doc.output('blob'));
  } catch (e) { console.error(e); toast('Couldn’t build the PDF: ' + (e && e.message || e)); }
  finally { host.remove(); }
}
function harnessDiagram(view) {
  const H = model.harnesses.find(x => 'H:' + x.id === view); if (!H) return null;
  const x = withEff(() => harnessSheet(model, H)); return { W: x.W, H: x.H, svg: x.S.svg(x.W, x.H), geo: { comps: new Map(), OX: 0, OY: 0 }, view, sheet: true };
}
// checks that need the harness / parts data
function harnessChecks(out) {
  const lib = partsIndex(model);
  // fuse rating against the smallest wire on the protected circuit
  const f = circuitFind(model, I); const circ = new Map();
  for (const p of model.pins) if (f.has(p.id)) { const r = f(p.id); if (!circ.has(r)) circ.set(r, { pins: [], wires: [] }); circ.get(r).pins.push(p); }
  for (const w of model.wires) if (I.pin.has(w.a) && f.has(w.a)) circ.get(f(w.a)).wires.push(w);
  for (const c of circ.values()) {
    const fp = c.pins.filter(p => isFinite(parseFloat(p.fuse)) && parseFloat(p.fuse) > 0); if (!fp.length) continue;
    const fuse = Math.min(...fp.map(p => parseFloat(p.fuse)));
    const ws = c.wires.filter(w => gaugeMm2(w) != null); if (!ws.length) continue;
    const thin = ws.reduce((a, b) => gaugeMm2(a) <= gaugeMm2(b) ? a : b); const amp = ampacity(gaugeMm2(thin));
    if (fuse > amp * 1.0001) out.push({ sev: 'error', comp: I.compOfPin(fp[0].id).id, msg: `${I.pinLabel(fp[0].id)}: ${fuse} A fuse protects ${fmtGauge(thin)} wire ${wireLabel(thin)}, which carries about ${amp.toFixed(1)} A. Use a smaller fuse or a heavier wire.` });
  }
  // contacts: wire range and more than one wire per crimp contact
  for (const k of model.connectors) {
    const comp = I.comp.get(k.compId); if (!comp || comp.kind === 'splice' || noCrimp(k.pn)) continue;
    for (const p of I.pinsOf.get(k.id) || []) {
      const ws = (I.wiresOf.get(p.id) || []).filter(w => !String(w.id).startsWith('opt~')); if (!ws.length) continue;
      if (ws.length > 1) out.push({ sev: 'warn', comp: comp.id, msg: `${I.pinLabel(p.id)}: ${ws.length} wires in one crimp contact. Use a splice, or a contact rated for ${ws.length} conductors.` });
      const ct = contactFor(k, ws, lib); const C = ct.pn && lib.get(upk(ct.pn)); const A = ws.reduce((s, w) => s + (gaugeMm2(w) || 0), 0);
      if (C && A > 0) { const lo = parseFloat(C.gmin), hi = parseFloat(C.gmax); if ((isFinite(lo) && A < lo * 0.95) || (isFinite(hi) && A > hi * 1.05)) out.push({ sev: 'warn', comp: comp.id, msg: `${I.pinLabel(p.id)}: ${A.toFixed(2)} mm² is outside contact ${ct.pn} (${C.gmin}–${C.gmax} mm²).` }); }
      const H = lib.get(upk(k.pn)); if (H && H.type === 'housing' && ct.pn && H.contacts && !H.contacts.split(/[,;\s]+/).map(upk).includes(upk(ct.pn))) out.push({ sev: 'warn', comp: comp.id, msg: `${comp.name} ${k.name}: contact ${ct.pn} is not one listed for housing ${k.pn}.` });
    }
  }
  const un = model.wires.filter(w => !w.harness && !w.cable && I.pin.has(w.a));
  if (un.length && (model.harnesses.length || model.cables.length)) out.push({ sev: 'info', comp: I.compOfPin(un[0].a).id, msg: `${un.length} wire${un.length > 1 ? 's are' : ' is'} not in a harness or bought cable (Harnesses tab).` });
}
