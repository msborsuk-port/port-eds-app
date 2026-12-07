'use strict';
/* ---------------- excel rows ---------------- */
const num = v => (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim())) ? Number(v) : (v === '' ? null : v);
function orderedComponents() { const ok = c => c.kind ? (c.kind === 'inline' ? 1000 : 1001) : c.col; return [...model.components].sort((a, b) => (ok(a) - ok(b)) || (model.components.indexOf(a) - model.components.indexOf(b))); }
function exportRows() {
  const rows = [];
  for (const c of orderedComponents()) for (const k of I.connsOf.get(c.id) || []) for (const p of I.pinsOf.get(k.id) || []) {
    const ws = I.wiresOf.get(p.id) || [];
    const base = [c.name, k.name, num(p.pin), p.signal || null, p.type || null, num(p.voltage), num(p.current)];
    const tail = [k.pn || null, k.contact || null, k.accessory || null];
    const kd = c.kind === 'inline' ? 'Inline' : c.kind === 'splice' ? 'Splice' : null, psv = k.gender === 'M' ? 'Pin' : k.gender === 'F' ? 'Socket' : (p.ps || null);
    if (!ws.length) { rows.push({ comp: c.id, cont: false, r: [...base, 'NC', 'NC', 'NC', psv, null, null, ...tail, p.comment || null, kd] }); continue; }
    ws.forEach((w, i) => {
      let dest;
      if (w.ground) dest = ['CHASSIS', null, null];
      else { const q = w.a === p.id ? w.b : w.a; const qq = I.pin.get(q); const kk = qq && I.conn.get(qq.connId); const cc = kk && I.comp.get(kk.compId); dest = [cc ? cc.name : '?', kk ? kk.name : '?', qq ? num(qq.pin) : '?']; }
      const wc = [gaugeCell(w), w.colour || null];
      const cm = [p.comment, w.ground ? 'To chassis frame' : '', w.note && !w.ground ? w.note : ''].filter(Boolean).join('; ') || null;
      if (i === 0) rows.push({ comp: c.id, cont: false, r: [...base, ...dest, psv, ...wc, ...tail, cm, kd] });
      else rows.push({ comp: c.id, cont: true, r: [null, null, null, null, null, null, null, ...dest, null, ...wc, null, null, null, w.ground ? 'To chassis frame' : (w.note || null), null] });
    });
  }
  return rows;
}

/* ---------------- import ---------------- */
function parseSheet(rows, prev) {
  const hdr = (rows[0] || []).map(h => String(h ?? '').trim().toLowerCase());
  const col = (...names) => { for (const n of names) { const i = hdr.indexOf(n); if (i >= 0) return i; } for (const n of names) { const i = hdr.findIndex(h => h.startsWith(n)); if (i >= 0) return i; } return -1; };
  const ix = { C: col('component'), K: col('connector'), P: col('pin'), S: col('signal'), T: col('type'), V: col('voltage (v)', 'voltage'), A: col('current (a)', 'current'), TC: col('to component'), TK: col('to connector'), TP: col('to pin'), PS: col('pin/socket'), G: col('gauge'), CO: col('colour', 'color'), PN: col('connector p/n'), CPN: col('contact p/n'), ACC: col('accessory pns', 'accessory'), CM: col('comments', 'comment'), KD: col('kind') };
  const gDef = ix.G >= 0 && /awg/.test(hdr[ix.G]) ? 'awg' : 'mm2';
  if (ix.C < 0 || ix.K < 0 || ix.P < 0) throw new Error('The sheet needs Component, Connector and Pin columns in its first row.');
  const s = (r, i) => (i < 0 || r[i] == null) ? '' : String(r[i]).trim();
  const m = blank(); const warnings = [];
  const comps = new Map(), conns = new Map(), pins = new Map(), realPins = new Set();
  const prevComp = new Map((prev ? prev.components : []).map(c => [c.name.toUpperCase(), c]));
  const ensureComp = n => { const key = n.toUpperCase(); if (!comps.has(key)) { const pc = prevComp.get(key); const c = { id: uid('c'), name: n, label: pc ? pc.label : '', col: pc ? pc.col : 0, kind: pc ? (pc.kind || '') : '' }; if (pc && pc.at != null) c.at = pc.at; comps.set(key, c); m.components.push(c); } return comps.get(key); };
  const ensureConn = (cn, kn) => { const c = ensureComp(cn); const key = c.id + '|' + kn.toUpperCase(); if (!conns.has(key)) { const k = { id: uid('k'), compId: c.id, name: kn, pn: '', contact: '', accessory: '', side: 'auto' }; conns.set(key, k); m.connectors.push(k); } return conns.get(key); };
  const ensurePin = (cn, kn, pn, sig, typ) => { const k = ensureConn(cn, kn); const key = k.id + '|' + pn.toUpperCase(); if (!pins.has(key)) { const p = { id: uid('p'), connId: k.id, pin: pn, signal: sig || '', type: typ || '', voltage: '', current: '', ps: '', comment: '' }; pins.set(key, p); m.pins.push(p); } return pins.get(key); };
  let cur = null; const links = [];
  for (const r of rows.slice(1)) {
    if (!r) continue;
    const C = s(r, ix.C);
    if (C) {
      const K = s(r, ix.K) || 'X1'; let P = s(r, ix.P) || '?'; const sig = s(r, ix.S), typ = s(r, ix.T).toUpperCase();
      const k = ensureConn(C, K);
      { const kd = s(r, ix.KD).toLowerCase(); const cc = ensureComp(C); if (/inline/.test(kd)) cc.kind = 'inline'; else if (/splice/.test(kd)) cc.kind = 'splice'; else if (/device|component/.test(kd)) cc.kind = ''; if (s(r, ix.PS) && k._ps == null) k._ps = s(r, ix.PS); }
      if (s(r, ix.PN) && !k.pn) k.pn = s(r, ix.PN); if (s(r, ix.CPN) && !k.contact) k.contact = s(r, ix.CPN); if (s(r, ix.ACC) && !k.accessory) k.accessory = s(r, ix.ACC);
      let key = k.id + '|' + P.toUpperCase();
      if (realPins.has(key)) { warnings.push(`${C} ${K} pin ${P} appears twice; the second ("${sig}") was imported as pin ${P}b.`); P = P + 'b'; key = k.id + '|' + P.toUpperCase(); }
      const p = ensurePin(C, K, P, sig, typ); realPins.add(key);
      Object.assign(p, { signal: sig || p.signal, type: typ || p.type, voltage: s(r, ix.V), current: s(r, ix.A), ps: s(r, ix.PS), comment: s(r, ix.CM) });
      cur = { pid: p.id, colour: s(r, ix.CO), gauge: s(r, ix.G), sig, typ, name: `${C} ${K}-${P}` };
    } else if (!s(r, ix.TC)) continue;
    if (!cur) continue;
    const TC = s(r, ix.TC); if (!TC || TC.toUpperCase() === 'NC') continue;
    links.push({ from: cur.pid, name: cur.name, TC, TK: s(r, ix.TK), TP: s(r, ix.TP), colour: s(r, ix.CO) || (C ? '' : cur.colour), gauge: s(r, ix.G) || (C ? '' : cur.gauge), sig: cur.sig, typ: cur.typ, cm: s(r, ix.CM) });
  }
  const wires = new Map(); const skipped = [];
  for (const L of links) {
    if (!L.TK) {
      if (L.TC.toUpperCase() === 'CHASSIS' || /frame|chassis/i.test(L.cm) || L.typ === 'GROUND') { if (![...wires.values()].some(w => w.ground && w.a === L.from)) wires.set('g' + L.from, { id: uid('w'), a: L.from, b: null, ground: true, colour: L.colour, gauge: L.gauge, note: 'Chassis frame' }); }
      else skipped.push(L);
      continue;
    }
    const tp = ensurePin(L.TC, L.TK, L.TP || '?', L.sig, L.typ);
    if (tp.id === L.from) continue;
    const key = [L.from, tp.id].sort().join('|');
    if (wires.has(key)) { const w = wires.get(key); w.colour = w.colour || L.colour; w.gauge = w.gauge || L.gauge; }
    else wires.set(key, { id: uid('w'), a: L.from, b: tp.id, ground: false, colour: L.colour, gauge: L.gauge, note: '' });
  }
  m.wires = [...wires.values()];
  { const Ix0 = index(m); for (const L of skipped) { const covered = (Ix0.wiresOf.get(L.from) || []).some(w => { const o = w.a === L.from ? w.b : w.a; const oc = o && Ix0.compOfPin(o); return oc && oc.name.toUpperCase() === L.TC.toUpperCase(); }); if (!covered) warnings.push(`${L.name} → ${L.TC}: no connector given, link skipped.`); } }
  for (const w of m.wires) { const g = parseGauge(w.gauge, gDef); w.gauge = g.gauge; w.gaugeUnit = g.unit; }
  for (const k of m.connectors) { const c = m.components.find(x => x.id === k.compId); if (c && c.kind === 'inline' && k._ps) k.gender = /^(pin|male|m)$/i.test(k._ps) ? 'M' : /^(socket|female|f)$/i.test(k._ps) ? 'F' : ''; delete k._ps; }
  m.components.forEach(c => { if (c.kind) c.col = null; });
  syncInline(m);
  // columns for components that are new
  const Ix = index(m); const deg = new Map(), nbr = new Map();
  for (const [id, nb] of deviceGraph(m)) { if (!nb.size) continue; deg.set(id, [...nb.values()].reduce((t, v) => t + v, 0)); nbr.set(id, new Set(nb.keys())); }
  const fresh = m.components.filter(c => !c.kind && !c.col);
  if (fresh.length) {
    const hub = [...m.components].filter(c => !c.kind).sort((a, b) => (deg.get(b.id) || 0) - (deg.get(a.id) || 0))[0];
    if (!hub.col) hub.col = 3;
    const rest = fresh.filter(c => c !== hub);
    for (const c of rest) { const nb = nbr.get(c.id); if (nb && nb.size === 1 && nb.has(hub.id)) c.col = 4; }
    const left = rest.filter(c => !c.col);
    if (left.length) { const big = [...left].sort((a, b) => (Ix.connsOf.get(b.id) || []).length - (Ix.connsOf.get(a.id) || []).length)[0]; big.col = 1; }
    for (const c of left) if (!c.col) c.col = 2;
  }
  // keep previous ordering for known components and connectors
  if (prev && prev.components.length) {
    const ord = new Map(prev.components.map((c, i) => [c.name.toUpperCase(), i]));
    m.components.sort((a, b) => (ord.has(a.name.toUpperCase()) ? ord.get(a.name.toUpperCase()) : 1e6) - (ord.has(b.name.toUpperCase()) ? ord.get(b.name.toUpperCase()) : 1e6));
    const PI = index(prev); const kord = new Map(); prev.connectors.forEach((k, i) => { const c = PI.comp.get(k.compId); if (c) kord.set(c.name.toUpperCase() + '|' + k.name.toUpperCase(), { i, side: k.side }); });
    const cn = new Map(m.components.map(c => [c.id, c.name.toUpperCase()]));
    m.connectors.forEach(k => { const o = kord.get(cn.get(k.compId) + '|' + k.name.toUpperCase()); if (o) k.side = o.side; });
    m.connectors.sort((a, b) => { const oa = kord.get(cn.get(a.compId) + '|' + a.name.toUpperCase()), ob = kord.get(cn.get(b.compId) + '|' + b.name.toUpperCase()); return (oa ? oa.i : 1e6) - (ob ? ob.i : 1e6); });
  }
  return { model: normalize(m), warnings };
}
