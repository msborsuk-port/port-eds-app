'use strict';
/* ---------------- purchase BoM: one line per part number across the whole system ----------------
   devices and bought cables by P/N, harness parts summed over all harnesses, contacts = connected pins per connector,
   terminations on bought cordsets (connectors in no harness) added, wire = one line per type / gauge / colour */
const PB_ORDER = ['Device', 'Bought cable', 'Option part', 'Relay', 'Fuse', 'Hardware', 'Housing', 'Wedgelock', 'Contact', 'Seal', 'Cavity plug', 'Backshell / boot', 'Splice', 'Ring terminal', 'Wire', 'Covering', 'Label / marker', 'Cable / cordset', 'Device part', 'Other'];
function purchaseBom(m) {
  const Ix = index(m); const lib = partsIndex(m); const out = new Map();
  const typeName = t => (PART_TYPES.find(x => x[0] === t) || [0, 'Other'])[1];
  const guess = d => /^AW|wedge/i.test(d) ? 'Wedgelock' : /ring|ferrule|lug/i.test(d) ? 'Ring terminal' : /contact/i.test(d) ? 'Contact' : /ring/i.test(d) ? 'Ring terminal' : /splice/i.test(d) ? 'Splice' : /marker|label/i.test(d) ? 'Label / marker' : /wedge/i.test(d) ? 'Wedgelock' : /connector|housing|plug|receptacle/i.test(d) ? 'Housing' : /cover|tube|tape/i.test(d) ? 'Covering' : 'Other';
  const catOf = (pn, d) => { const P = pn && lib.get(upk(pn)); return P && P.type ? typeName(P.type) : /^AW/i.test(pn || '') ? 'Wedgelock' : guess((pn || '') + ' ' + (d || '')); };
  const add = (key, base, qty, used, uq) => {
    let e = out.get(key); if (!e) { e = { ...base, qty: 0, used: new Map() }; out.set(key, e); }
    e.qty = typeof e.qty === 'number' && typeof qty === 'number' ? Math.round((e.qty + qty) * 1000) / 1000 : 'TBC';
    if (used) e.used.set(used, (e.used.get(used) || 0) + (uq != null ? uq : typeof qty === 'number' ? qty : 1));
    return e;
  };
  const part = pn => lib.get(upk(pn));
  for (const c of m.components) if (!c.kind && !c.optOut) {
    if (/^n\/?a$/i.test(String(c.pn || '').trim())) continue;
    { const H = lib.get(upk(c.label || '')); if (H && H.type === 'housing' && isTbc(c.pn)) continue; }
    const pn = isTbc(c.pn) ? '' : c.pn.trim();
    add('D|' + (pn ? upk(pn) : 'TBC|' + (c.label || c.name)), { cat: 'Device', pn: pn || 'TBC', mfr: c.mfr || '', desc: c.label || c.name, unit: 'pcs', own: c }, 1, c.name);
    for (const x of c.kit || []) {
      const kp = isTbc(x.pn) ? '' : String(x.pn).trim(); const P = kp && part(kp); const q = kitQty(x); const cat = x.cat || catOf(kp, x.desc);
      const ke = add((cat === 'Wire' ? 'K|' : 'P|') + (kp ? upk(kp) : 'TBC|' + (x.desc || '')), { cat, pn: kp || 'TBC', mfr: x.mfr || (P && P.mfr) || '', desc: x.desc || (P && P.desc) || '', unit: kitUnit(x), own: P || null, ...(cat === 'Wire' ? { cuts: 0 } : {}) }, q, c.name, cat === 'Wire' ? (+x.cuts || 1) : typeof q === 'number' ? q : 1);
      if (cat === 'Wire') ke.cuts += +x.cuts || 1;
    }
  }
  for (const c of m.cables) {
    const pn = isTbc(c.pn) ? '' : c.pn.trim(); if (/^(integral|none)\b/i.test(pn)) continue;
    add('C|' + (pn ? upk(pn) : 'TBC|' + c.code), { cat: String(c.id).startsWith('opt~') ? 'Option part' : 'Bought cable', pn: pn || 'TBC', mfr: c.mfr || '', desc: c.desc || '', unit: 'pcs', own: c }, 1, c.code);
  }
  const inHarness = new Set();
  for (const h of m.harnesses) {
    let D; try { D = harnessData(m, Ix, h, lib); } catch (e) { continue; }
    for (const x of D.conns) { inHarness.add(x.k.id); if (x.n.joint) for (const q of Ix.connsOf.get(x.c.id) || []) inHarness.add(q.id); }
    for (const b of D.bom) {
      if (b.unit === 'm' && /^Wire /.test(b.desc)) continue;
      const pn = b.pn && b.pn !== 'TBC' ? b.pn : ''; const P = pn && part(pn);
      const d = pn ? (P && P.desc) || b.desc : b.desc.replace(/ · .*$/, '');
      add('P|' + (pn ? upk(pn) : 'TBC|' + d), { cat: catOf(pn, d), pn: pn || 'TBC', mfr: (P && P.mfr) || '', desc: d, unit: b.unit, own: P || null }, b.qty, h.code);
    }
    for (const r of D.rows) {
      const g = fmtGauge(r.w) || 'gauge TBC', col = r.w.colour || 'colour TBC', type = r.type || 'TBC';
      const e = add('W|' + [type, g, col].join('|'), { cat: 'Wire', pn: 'TBC', mfr: '', desc: `Wire ${type} ${g} ${col}`, unit: 'm', cuts: 0, own: null }, r.len == null ? 'TBC' : r.len / 1000, h.code, 1);
      e.cuts++;
    }
  }
  // open cable conductors crimped into a harness connector (e.g. a bought cable's open end landing in J1-B): the harness BoM only counts its own wires
  for (const id of inHarness) {
    const k = Ix.conn.get(id); const H = k && part(k.pn); if (!H || H.type !== 'housing') continue;
    for (const p of Ix.pinsOf.get(k.id) || []) {
      const ws = Ix.wiresOf.get(p.id) || []; if (!ws.length || ws.some(w => w.harness)) continue;
      const ct = contactFor(k, ws, lib); const P = ct.pn && part(ct.pn); const ref = `${connRef(Ix, k)}-${p.pin} (cable conductor)`;
      add('P|' + (ct.pn ? upk(ct.pn) : 'TBC|Contact for ' + k.pn), { cat: 'Contact', pn: ct.pn || 'TBC', mfr: (P && P.mfr) || '', desc: (P && P.desc) || `Contact for ${k.pn}`, unit: 'pcs', own: P || null }, 1, ref);
    }
  }
  // ring terminals on bought-cable conductors that go to the frame, and lugs / ferrules on connectors that sit in no harness
  for (const w of m.wires) {
    if (!w.cable || !(w.ground || !w.b) || !w.ring) continue; const P = part(w.ring); const c = m.cables.find(x => x.id === w.cable);
    add('P|' + upk(w.ring), { cat: 'Ring terminal', pn: w.ring, mfr: (P && P.mfr) || '', desc: (P && P.desc) || 'Ring terminal', unit: 'pcs', own: P || null }, 1, `${c ? c.code : 'cable'} to frame`);
  }
  for (const k of m.connectors) {
    if (inHarness.has(k.id)) continue; const P = part(k.pn); if (!P || P.type === 'housing') continue;
    const n = (Ix.pinsOf.get(k.id) || []).reduce((t, p) => t + (Ix.wiresOf.get(p.id) || []).length, 0); if (!n) continue;
    add('P|' + upk(k.pn), { cat: typeName(P.type), pn: k.pn, mfr: P.mfr || '', desc: P.desc || k.pn, unit: 'pcs', own: P }, n, connRef(Ix, k) + ' (cable end)');
  }
  // cordset terminations: connectors with a library housing that sit in no harness (e.g. the open end of a bought cordset)
  for (const k of m.connectors) {
    if (inHarness.has(k.id)) continue; const c = Ix.comp.get(k.compId); if (!c || c.kind === 'splice' || c.optOut) continue;
    const H = part(k.pn); if (!H || H.type !== 'housing') continue;
    const pins = (Ix.pinsOf.get(k.id) || []).filter(p => (Ix.wiresOf.get(p.id) || []).length); if (!pins.length) continue;
    const ref = connRef(Ix, k) + ' (cordset end)';
    add('P|' + upk(k.pn), { cat: 'Housing', pn: k.pn, mfr: H.mfr || '', desc: H.desc || k.pn, unit: 'pcs', own: H }, 1, ref);
    for (const p of pins) {
      const ct = contactFor(k, Ix.wiresOf.get(p.id), lib); const P = ct.pn && part(ct.pn);
      add('P|' + (ct.pn ? upk(ct.pn) : 'TBC|Contact for ' + k.pn), { cat: 'Contact', pn: ct.pn || 'TBC', mfr: (P && P.mfr) || '', desc: (P && P.desc) || `Contact for ${k.pn}`, unit: 'pcs', own: P || null }, 1, ref);
    }
    const accs = String(k.accessory || '').split(/[,;]+/).map(s => s.trim()).filter(s => s && !isTbc(s));
    for (const a of accs.length ? accs : H.wedge ? [H.wedge] : []) { const P = part(a); add('P|' + upk(a), { cat: P ? typeName(P.type) : 'Wedgelock', pn: a, mfr: (P && P.mfr) || '', desc: (P && P.desc) || 'Wedgelock', unit: 'pcs', own: P || null }, 1, ref); }
    if (H.seal) add('P|' + upk(H.seal), { cat: 'Seal', pn: H.seal, mfr: '', desc: 'Wire seal', unit: 'pcs', own: part(H.seal) || null }, pins.length, ref);
    const cav = isFinite(+H.cavities) && +H.cavities > 0 ? +H.cavities : (Ix.pinsOf.get(k.id) || []).length;
    if (H.plug && cav > pins.length) add('P|' + upk(H.plug), { cat: 'Cavity plug', pn: H.plug, mfr: '', desc: 'Cavity plug', unit: 'pcs', own: part(H.plug) || null }, cav - pins.length, ref);
  }
  // bought wire: a Parts-library entry of type Wire whose description starts with the line's 'Wire <type> <gauge> <colour>'; unit like '30.5 m spool' gives the pack length
  for (const e of out.values()) {
    if (e.cat !== 'Wire' || e.pn !== 'TBC') continue; const key = e.desc.toLowerCase();
    const P = (m.parts || []).find(p => p.type === 'wire' && p.desc && (p.desc.toLowerCase() === key || p.desc.toLowerCase().startsWith(key + ' ')));
    if (!P) continue; const need = e.qty; const mm = String(P.unit || '').match(/([\d.]+)\s*m\b/); const pack = mm ? +mm[1] : null;
    Object.assign(e, { pn: isTbc(P.pn) ? 'TBC' : P.pn, mfr: P.mfr || '', own: P, desc: `${P.desc} · needed ${need === 'TBC' ? 'length TBC' : need + ' m'}`, unit: P.unit || 'spool', qty: typeof need === 'number' && pack ? Math.max(1, Math.ceil(need / pack)) : 1 });
  }
  for (const e of out.values()) if ((e.cat === 'Bought cable' || e.cat === 'Option part') && e.used.size > 1) e.desc = `Bought cable, ${e.used.size} off (see Used in)`;
  for (const e of out.values()) if (e.cat !== 'Device' && /^Connector for /.test(e.desc) && e.used.size + [...e.used.values()].reduce((a, b) => a + b, 0) > 2) e.desc = 'Connector / terminal, see Used in';
  const rank = c => { const i = PB_ORDER.indexOf(c); return i < 0 ? 99 : i; };
  return [...out.values()].map(e => ({ ...e, usedTxt: [...e.used].map(([r, q]) => e.cat === 'Wire' ? `${r} ×${q} cut${q > 1 ? 's' : ''}` : q > 1 || q % 1 ? `${r} ×${q}` : r).join(', ') }))
    .sort((a, b) => rank(a.cat) - rank(b.cat) || (a.pn === 'TBC') - (b.pn === 'TBC') || natKey(a.pn + a.desc).localeCompare(natKey(b.pn + b.desc)));
}
const pbQty = e => e.qty === 'TBC' ? 'TBC' : e.unit === 'm' ? `${e.qty} m` : e.unit && e.unit !== 'pcs' ? `${e.qty} × ${e.unit}` : String(e.qty);
function purchaseView() {
  const L = purchaseBom(model); let lastCat = '';
  let h = `<p class="hint" style="margin:0 0 8px">One line per part to order for the build shown. Harness parts are summed over all harnesses; contacts are counted from the connected pins of each connector (cordset ends that sit in no harness are included); wire is one line per type, gauge and colour; a Parts-tab entry of type Wire whose description starts with that line's text (e.g. “Wire TXL 20 AWG Red”) supplies the P/N and spool size, and the spool count follows the summed length once segment lengths are set (one spool until then). ${L.length} lines.</p>`;
  h += `<div style="overflow:auto;border:1px solid var(--line);border-radius:6px;background:var(--panel)"><table class="flat"><thead><tr><th>Category</th><th>Part number</th><th>Manufacturer</th><th>Description</th><th>Qty</th><th>Used in</th><th>Links</th></tr></thead><tbody>`;
  for (const e of L) {
    const head = e.cat !== lastCat; lastCat = e.cat;
    h += `<tr${head ? ' class="bhar"' : ''}><td>${head ? esc(e.cat) : ''}</td><td${e.pn === 'TBC' ? ' style="color:var(--warn)"' : ''}>${esc(e.pn)}</td><td>${esc(e.mfr)}</td><td>${esc(e.desc)}${e.cat === 'Wire' ? ` <span style="color:var(--muted)">· ${e.cuts} cut${e.cuts > 1 ? 's' : ''}</span>` : ''}</td><td style="white-space:nowrap${e.qty === 'TBC' ? ';color:var(--warn)' : ''}">${esc(pbQty(e))}</td><td style="font-size:11.5px;color:var(--muted)">${esc(e.usedTxt)}</td><td style="white-space:nowrap">${attLinks(e.own)}</td></tr>`;
  }
  return h + `</tbody></table></div>`;
}
function purchaseSheet() {
  const L = purchaseBom(model); const lk = (e, k) => attUrls(e.own, k)[0] || null;
  const s = XLSX.utils.aoa_to_sheet([['Category', 'Part number', 'Manufacturer', 'Description', 'Qty', 'Unit', 'Cuts', 'Used in', 'Spec / datasheet', 'CAD', 'Where to buy'],
    ...L.map(e => [e.cat, e.pn, e.mfr, e.desc, e.qty, e.unit, e.cat === 'Wire' ? e.cuts : null, e.usedTxt, lk(e, 'spec'), lk(e, 'cad'), lk(e, 'buy')])]);
  L.forEach((e, r) => ['spec', 'cad', 'buy'].forEach((k, j) => { const u = lk(e, k); const ref = XLSX.utils.encode_cell({ r: r + 1, c: 8 + j }); if (u && s[ref]) s[ref].l = { Target: u }; }));
  s['!cols'] = [14, 26, 18, 50, 8, 6, 6, 50, 40, 40, 40].map(w => ({ wch: w })); s['!autofilter'] = { ref: `A1:K${L.length + 1}` };
  return s;
}

function systemBom(m, opt = {}) {
  const Ix = index(m); const lines = []; const lib = partsIndex(m);
  for (const c of m.components) if (!c.kind && !c.optOut) {
    lines.push({ cat: 'Device', ref: c.name, pn: c.pn || 'TBC', mfr: c.mfr || '', desc: c.label || '', qty: 1, unit: 'pcs' });
    if (opt.parts !== false) (c.kit || []).forEach((x, i) => { const P = !isTbc(x.pn) && lib.get(upk(x.pn)); lines.push({ cat: 'Device part', ref: `${c.name}.${i + 1}`, parent: c.name, pn: isTbc(x.pn) ? 'TBC' : x.pn, mfr: x.mfr || (P && P.mfr) || '', desc: x.desc || (P && P.desc) || '', qty: kitQty(x), unit: kitUnit(x), note: x.note || '', lvl: 2 }); });
  }
  for (const c of m.cables) { const n = m.wires.filter(w => w.cable === c.id).length; lines.push({ cat: String(c.id).startsWith('opt~') ? 'Option part' : 'Bought cable', ref: c.code, pn: c.pn || 'TBC', mfr: c.mfr || '', desc: c.desc + (n ? ` (${n} conductor${n > 1 ? 's' : ''})` : ''), qty: 1, unit: 'pcs', len: c.length }); }
  for (const h of m.harnesses) {
    lines.push({ cat: 'Harness', ref: h.code, pn: h.drawingNo || 'TBC', mfr: 'PORT', desc: h.name, qty: 1, unit: 'pcs', lvl: 1 });
    if (opt.parts === false) continue;
    let D; try { D = harnessData(m, Ix, h, lib); } catch (e) { continue; }
    D.bom.forEach((b, i) => { const P = lib.get(upk(b.pn)); lines.push({ cat: 'Harness part', ref: `${h.code}.${i + 1}`, parent: h.code, pn: b.pn, mfr: (P && P.mfr) || '', desc: b.desc, qty: b.qty, unit: b.unit, note: b.note || '', lvl: 2 }); });
  }
  return lines;
}
