'use strict';
/* ---------------- harnesses, bought cables, parts library, BoM and harness drawings ----------------
   m.harnesses: [{ id, code, name, drawingNo, rev, wireType, allowance, labelPn, notes, root, nodes: { nodeId: { parent, len, cover } }, breakouts: [{ id, name }] }]
     node ids: 'k:' + connector id (device mating connector, inline half or splice), 'g:' + wire id (ground ring), 'b:' + breakout id
   m.cables: [{ id, code, pn, mfr, desc, length }]       wire.harness / wire.cable say where a wire belongs; wire.type = wire spec override; wire.ring = ring terminal P/N
   m.parts: [{ id, pn, type, mfr, desc, gmin, gmax, contacts, wedge, seal, plug, cavities, unit }]  (gauge range in mm²)
   pin.fuse = fuse rating in A protecting that pin's circuit; component.mfr / component.pn for the system BoM */
const PART_TYPES = [['housing', 'Housing'], ['contact', 'Contact'], ['wedge', 'Wedgelock'], ['seal', 'Seal'], ['plug', 'Cavity plug'], ['backshell', 'Backshell / boot'], ['splice', 'Splice'], ['ring', 'Ring terminal'], ['wire', 'Wire'], ['covering', 'Covering'], ['label', 'Label / marker'], ['cable', 'Cable / cordset'], ['device', 'Device'], ['other', 'Other']];
const AMPACITY = [[0.13, 1.5], [0.22, 3], [0.35, 5], [0.5, 7], [0.75, 9], [1, 11], [1.5, 14], [2.5, 20], [4, 27], [6, 35], [10, 48], [16, 65], [25, 85], [35, 105], [50, 135]];
const ampacity = a => { let r = AMPACITY[0][1] * a / AMPACITY[0][0]; for (const [x, i] of AMPACITY) if (a >= x - 1e-6) r = i; return r; };
const upk = s => String(s || '').trim().toUpperCase();
const isTbc = s => !String(s || '').trim() || /^tbc$/i.test(String(s).trim());
const noCrimp = pn => /wago|ring|flying|terminal|lead|solder|screw/i.test(pn || '') || (() => { const P = typeof model !== 'undefined' && model && (model.parts || []).find(q => q.pn && upk(q.pn) === upk(pn || '')); return !!P && P.type !== 'housing'; })();
function normalizeHarness(m) {
  if (!Array.isArray(m.harnesses)) m.harnesses = [];
  if (!Array.isArray(m.cables)) m.cables = [];
  if (!Array.isArray(m.parts)) m.parts = [];
  m.harnesses.forEach(h => { for (const f of ['code', 'name', 'drawingNo', 'rev', 'wireType', 'labelPn', 'notes', 'root']) h[f] = h[f] == null ? '' : String(h[f]); if (h.allowance == null || h.allowance === '') h.allowance = 50; if (!h.nodes || typeof h.nodes !== 'object') h.nodes = {}; if (!Array.isArray(h.breakouts)) h.breakouts = []; });
  m.cables.forEach(c => { for (const f of ['code', 'pn', 'mfr', 'desc', 'length']) c[f] = c[f] == null ? '' : String(c[f]); });
  m.parts.forEach(p => { for (const f of ['pn', 'type', 'mfr', 'desc', 'gmin', 'gmax', 'contacts', 'wedge', 'seal', 'plug', 'cavities', 'unit']) p[f] = p[f] == null ? '' : String(p[f]); if (!p.type) p.type = 'other'; });
  const hs = new Set(m.harnesses.map(h => h.id)), cs = new Set(m.cables.map(c => c.id));
  m.wires.forEach(w => { if (w.harness && !hs.has(w.harness)) delete w.harness; if (w.cable && !cs.has(w.cable)) delete w.cable; });
  m.pins.forEach(p => { if (p.fuse == null) p.fuse = ''; });
  m.components.forEach(c => { if (c.mfr == null) c.mfr = ''; if (c.pn == null) c.pn = ''; });
}
const partsIndex = m => { const L = new Map(); for (const p of m.parts || []) if (p.pn) L.set(upk(p.pn), p); return L; };
const connRef = (Ix, k) => { const c = Ix.comp.get(k.compId); if (!c) return '?'; return c.kind === 'inline' ? `${c.name}-${k.name}` : c.kind === 'splice' ? c.name : `${c.name} ${k.name}`; };
const natKey = s => String(s).split(/(\d+)/).map(t => /^\d+$/.test(t) ? t.padStart(6, '0') : t).join('');

// suggest harnesses (built by PORT) and bought cables for every wire not yet assigned
// inline connectors split harnesses (lever connectors included) unless set to 'Joins wires' (c.joint === 'yes')
const isJoint = (c, Ix) => !!c && c.kind === 'inline' && c.joint === 'yes';
const jointKey = (Ix, connId) => { const k = Ix.conn.get(connId); const c = k && Ix.comp.get(k.compId); if (isJoint(c, Ix)) { const A = (Ix.connsOf.get(c.id) || [])[0]; return A ? A.id : connId; } return connId; };
function suggestHarnesses(m, opt = {}) {
  const Ix = index(m); normalizeHarness(m);
  // re-group: drop every harness assignment and rebuild, keeping each old harness record (code, name, layout) for the group holding most of its wires
  const oldOf = new Map(); const oldH = opt.regroup ? m.harnesses.slice() : [];
  if (opt.regroup) { for (const w of m.wires) if (w.harness) { oldOf.set(w.id, w.harness); delete w.harness; } m.harnesses = []; }
  const reused = new Set();
  const par = new Map(); const f = x => { if (!par.has(x)) par.set(x, x); while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; };
  let todo = m.wires.filter(w => !w.harness && !w.cable && Ix.pin.has(w.a));
  // cordsets first: every unassigned wire on a CAB/… or CPN/… connector belongs to that bought cable
  const cordOf = w => [w.a, w.b].filter(e => e && Ix.pin.has(e)).map(e => Ix.conn.get(Ix.pin.get(e).connId)).find(k => /^(CAB|CPN)\//i.test(k.pn || ''));
  const cords = new Map(); for (const w of todo) { const k = cordOf(w); if (k) { if (!cords.has(k.id)) cords.set(k.id, []); cords.get(k.id).push(w); } }
  let nC0 = 0;
  for (const [kid, ws] of cords) {
    const k = Ix.conn.get(kid); const ends = [...new Set(ws.flatMap(w => [w.a, w.b]).filter(e => e && Ix.pin.has(e)).map(e => Ix.pin.get(e).connId))].map(x => connRef(Ix, Ix.conn.get(x)));
    const taken = new Set(m.cables.map(x => upk(x.code))); let i = 1; while (taken.has('C' + String(i).padStart(2, '0'))) i++;
    const c = { id: uid('cb'), code: 'C' + String(i).padStart(2, '0'), pn: k.pn, mfr: '', desc: ends.join(' – '), length: '' }; m.cables.push(c); ws.forEach(w => w.cable = c.id); nC0++;
  }
  todo = todo.filter(w => !w.cable);
  for (const w of todo) { const a = jointKey(Ix, Ix.pin.get(w.a).connId); f(a); if (w.b && Ix.pin.has(w.b)) par.set(f(a), f(jointKey(Ix, Ix.pin.get(w.b).connId))); }
  const groups = new Map(); for (const w of todo) { const r = f(jointKey(Ix, Ix.pin.get(w.a).connId)); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(w); }
  // connectors already used by an existing harness or cable
  const owner = new Map();
  for (const w of m.wires) { const o = w.harness ? 'h:' + w.harness : null; if (!o) continue; for (const e of [w.a, w.b]) if (e && Ix.pin.has(e)) owner.set(jointKey(Ix, Ix.pin.get(e).connId), o); }
  let nH = 0, nC = 0, nJ = 0;
  const nextCode = (pre, list, pad) => { let i = 1; const taken = new Set(list.map(x => upk(x.code))); while (taken.has(upk(pre + String(i).padStart(pad, '0')))) i++; return pre + String(i).padStart(pad, '0'); };
  for (const ws of groups.values()) {
    const ks = [...new Set(ws.flatMap(w => [w.a, w.b].filter(e => e && Ix.pin.has(e)).map(e => Ix.pin.get(e).connId)))];
    const joined = ks.map(k => owner.get(jointKey(Ix, k))).find(Boolean);
    if (joined) { for (const w of ws) { if (joined[0] === 'h') w.harness = joined.slice(2); else w.cable = joined.slice(2); } nJ += ws.length; continue; }
    const kk = ks.map(k => Ix.conn.get(k)); const comps = kk.map(k => Ix.comp.get(k.compId));
    const pns = kk.map(k => k.pn || '');
    const cordset = '';
    const plain = comps.every(c => !c.kind) && ks.length <= 2;
    const isCable = cordset || ws.every(w => w.ground) || (plain && pns.some(p => /rj45|fakra|sma\b|usb|hdmi|m12.*x-?code/i.test(p)));
    if (isCable) {
      const c = { id: uid('cb'), code: nextCode('C', m.cables, 2), pn: cordset || '', mfr: '', desc: ws.every(w => w.ground) ? `Earth strap ${kk.map(k => connRef(Ix, k)).join(' – ')} to frame` : kk.map(k => connRef(Ix, k)).join(' – '), length: '' };
      m.cables.push(c); ws.forEach(w => w.cable = c.id); nC++;
    } else {
      const cnt = new Map(); for (const w of ws) for (const e of [w.a, w.b]) if (e && Ix.pin.has(e)) { const k = Ix.pin.get(e).connId; if (!Ix.comp.get(Ix.conn.get(k).compId).kind) cnt.set(k, (cnt.get(k) || 0) + 1); }
      const rootK = [...cnt].sort((a, b) => b[1] - a[1])[0]; const rk = rootK ? Ix.conn.get(rootK[0]) : kk[0];
      const votes = new Map(); for (const w of ws) { const o = oldOf.get(w.id); if (o && !reused.has(o)) votes.set(o, (votes.get(o) || 0) + 1); }
      const best = [...votes].sort((a, b) => b[1] - a[1])[0]; const old = best && oldH.find(x => x.id === best[0]);
      if (old) { reused.add(old.id); m.harnesses.push(old); ws.forEach(w => w.harness = old.id); nH++; continue; }
      const code = nextCode('H', oldH.filter(x => !reused.has(x.id)).concat(m.harnesses), 1);
      const h = { id: uid('hn'), code, name: `${connRef(Ix, rk)} harness`, drawingNo: projCode() + '-HAR-' + code.slice(1).padStart(3, '0'), rev: '0.1', wireType: 'FLRY-B', allowance: 50, labelPn: '', notes: '', root: rk ? 'k:' + rk.id : '', nodes: {}, breakouts: [] };
      m.harnesses.push(h); ws.forEach(w => w.harness = h.id); nH++;
    }
  }
  m.harnesses.sort((a, b) => natKey(a.code).localeCompare(natKey(b.code)));
  return { nH, nC: nC + nC0, nJ, dropped: oldH.filter(x => !reused.has(x.id)).length };
}

// layout tree of one harness (stored parents, with a star around B1 as the default)
function harnessTopo(m, Ix, h, ws) {
  const nodes = new Map();
  const add = (id, kind, label, sub, k) => { if (!nodes.has(id)) nodes.set(id, { id, kind, label, sub, k, wires: 0 }); return nodes.get(id); };
  let ring = 0;
  for (const w of ws) {
    for (const e of [w.a, w.b]) { if (!e || !Ix.pin.has(e)) continue; const k0 = Ix.conn.get(Ix.pin.get(e).connId); const k = Ix.conn.get(jointKey(Ix, k0.id)); const c = Ix.comp.get(k.compId); const jt = isJoint(c, Ix); const nd = add('k:' + k.id, c.kind === 'splice' || jt ? 'splice' : 'conn', jt ? c.name : connRef(Ix, k), c.kind === 'splice' || jt ? '' : (k.pn || 'P/N TBC'), k); nd.wires++; if (jt) nd.joint = true; }
    if (w.ground || !w.b) add('g:' + w.id, 'ring', 'E' + (++ring), 'ring terminal to frame').wires++;
  }
  const ends = [...nodes.values()];
  for (const b of h.breakouts || []) add('b:' + b.id, 'bo', b.name || 'B', '');
  const virtual = !(h.breakouts || []).length && ends.filter(n => n.kind !== 'splice').length > 2;
  if (virtual) add('b:auto', 'bo', 'B1', '').virtual = true;
  const devEnds = ends.filter(n => n.kind === 'conn');
  let root = h.root && nodes.has(h.root) ? h.root : (devEnds.sort((a, b) => b.wires - a.wires)[0] || ends[0] || {}).id;
  const st = h.nodes || {};
  const isDesc = (x, y, par) => { let t = y, n = 0; while (t && n++ < 500) { if (t === x) return true; t = par.get(t); } return false; };
  const par = new Map();
  const firstBo = (h.breakouts || [])[0] ? 'b:' + h.breakouts[0].id : (virtual ? 'b:auto' : null);
  // default: splices sit one after another along the trunk from the start connector, then the breakout, then the branches
  const spl = ends.filter(n => n.kind === 'splice' && n.id !== root).sort((a, b) => natKey(a.label).localeCompare(natKey(b.label)));
  const lastSp = spl.length ? spl[spl.length - 1].id : root;
  const defParent = n => { if (n.kind === 'splice') { const i = spl.findIndex(x => x.id === n.id); return i > 0 ? spl[i - 1].id : root; } if (n.id === firstBo) return lastSp; return firstBo || lastSp; };
  for (const n of nodes.values()) { if (n.id === root) continue; const s = st[n.id]; let p = s && nodes.has(s.parent) && s.parent !== n.id ? s.parent : null; if (!p) p = defParent(n); if (p === n.id) p = root; par.set(n.id, p); }
  for (const [id, p] of [...par]) if (isDesc(id, p, par)) par.set(id, root);
  for (const n of nodes.values()) { const s = st[n.id] || {}; n.parent = n.id === root ? null : par.get(n.id); n.len = s.len === 0 || s.len ? String(s.len) : ''; n.cover = s.cover || ''; }
  return { nodes, root, virtual };
}
function pathLen(topo, a, b) {
  if (!topo.nodes.has(a) || !topo.nodes.has(b)) return null;
  const up = x => { const out = []; let t = x, n = 0; while (t && n++ < 500) { out.push(t); t = topo.nodes.get(t).parent; } return out; };
  const A = up(a), B = up(b); const setB = new Set(B); const lca = A.find(x => setB.has(x));
  let sum = 0; for (const list of [A, B]) for (const x of list) { if (x === lca) break; const L = topo.nodes.get(x).len; if (L === '' || !isFinite(+L)) return null; sum += +L; }
  return sum;
}
// pick the contact for one cavity: the connector's own contact P/N, else the housing's listed contact whose wire range fits
function contactFor(k, ws, lib) {
  if (!isTbc(k.contact)) return { pn: k.contact.trim(), src: 'set' };
  const H = lib.get(upk(k.pn)); if (!H || H.type !== 'housing') return { pn: '', why: 'housing not in the parts library' };
  const list = (H.contacts || '').split(/[,;\s]+/).filter(Boolean); if (!list.length) return { pn: '', why: 'no contacts listed for the housing' };
  const areas = ws.map(w => gaugeMm2(w)); if (areas.some(a => a == null)) return list.length === 1 ? { pn: list[0], src: 'lib' } : { pn: '', why: 'wire gauge missing' };
  const A = areas.reduce((s, a) => s + a, 0);
  for (const pn of list) { const c = lib.get(upk(pn)); if (!c) continue; const lo = parseFloat(c.gmin), hi = parseFloat(c.gmax); if ((!isFinite(lo) || A >= lo * 0.95) && (!isFinite(hi) || A <= hi * 1.05)) return { pn, src: 'lib' }; }
  return { pn: '', why: `no listed contact takes ${A.toFixed(2)} mm²` };
}

// everything needed for one harness: wire list with IDs and cut lengths, cavity tables, BoM, missing data
function harnessData(m, Ix, h, lib) {
  lib = lib || partsIndex(m);
  const ws = m.wires.filter(w => w.harness === h.id && Ix.pin.has(w.a) && (w.ground || !w.b || Ix.pin.has(w.b)));
  const topo = harnessTopo(m, Ix, h, ws);
  const rank = e => { if (!e) return 9; const k = jointKey(Ix, Ix.pin.get(e).connId); const c = Ix.comp.get(Ix.conn.get(k).compId); return 'k:' + k === topo.root ? 0 : c.kind === 'splice' || isJoint(c, Ix) ? 1 : 2; };
  const lab = e => { const p = Ix.pin.get(e); const k = Ix.conn.get(p.connId); const c = Ix.comp.get(k.compId); return c.kind === 'splice' ? c.name : isJoint(c, Ix) ? `${c.name}-${p.pin}` : `${connRef(Ix, k)}-${p.pin}`; };
  const ringOf = new Map(); for (const n of topo.nodes.values()) if (n.kind === 'ring') ringOf.set(n.id.slice(2), n.label);
  const rows = ws.map(w => { let a = w.a, b = w.ground ? null : w.b; if (b && rank(b) < rank(a)) [a, b] = [b, a]; return { w, a, b }; });
  rows.sort((p, q) => rank(p.a) - rank(q.a) || natKey(lab(p.a)).localeCompare(natKey(lab(q.a))) || natKey(p.b ? lab(p.b) : 'zz').localeCompare(natKey(q.b ? lab(q.b) : 'zz')));
  const allow = isFinite(+h.allowance) ? +h.allowance : 50;
  const sigOf = r => { for (const e of [r.a, r.b]) { if (!e) continue; const p = Ix.pin.get(e); const c = Ix.compOfPin(e); if (c && !c.kind && p.signal) return p.signal; } for (const e of [r.a, r.b]) if (e && Ix.pin.get(e).signal) return Ix.pin.get(e).signal; return ''; };
  rows.forEach((r, i) => {
    r.wid = `${h.code || 'H'}-${String(i + 1).padStart(2, '0')}`;
    r.from = lab(r.a); r.to = r.b ? lab(r.b) : `${ringOf.get(r.w.id)} ring → frame`; r.signal = sigOf(r);
    const na = 'k:' + jointKey(Ix, Ix.pin.get(r.a).connId), nb = r.b ? 'k:' + jointKey(Ix, Ix.pin.get(r.b).connId) : 'g:' + r.w.id;
    const L = pathLen(topo, na, nb); r.len = L == null ? null : Math.round((L + 2 * allow) / 5) * 5;
    r.type = r.w.type || h.wireType || '';
  });
  const widOf = new Map(rows.map(r => [r.w.id, r]));
  // connectors and cavities
  const conns = [];
  for (const n of topo.nodes.values()) {
    if (n.kind !== 'conn' && n.kind !== 'splice') continue; const k = n.k; const c = Ix.comp.get(k.compId);
    const all = n.joint ? (Ix.connsOf.get(c.id) || []).flatMap(q => Ix.pinsOf.get(q.id) || []) : (Ix.pinsOf.get(k.id) || []); const cav = [];
    for (const p of all) {
      const pw = ws.filter(w => w.a === p.id || w.b === p.id); if (!pw.length) continue;
      const ct = n.kind === 'conn' && !noCrimp(k.pn) ? contactFor(k, pw, lib) : null;
      for (const w of pw) { const r = widOf.get(w.id); const other = w.a === p.id ? (w.ground ? null : w.b) : w.a; cav.push({ p, w, r, to: other ? lab(other) : `${ringOf.get(w.id)} ring → frame`, contact: ct }); }
    }
    const usedPins = new Set(cav.map(x => x.p.id));
    const unused = all.filter(p => !usedPins.has(p.id) && !(p.twin && ws.some(w => w.a === p.twin || w.b === p.twin) && false));
    conns.push({ n, k, c, cav, unused, H: lib.get(upk(k.pn)) });
  }
  conns.sort((a, b) => (a.n.id === topo.root ? -1 : b.n.id === topo.root ? 1 : 0) || (a.n.kind === 'splice') - (b.n.kind === 'splice') || natKey(a.n.label).localeCompare(natKey(b.n.label)));
  // BoM
  const bom = new Map(); const missing = [];
  const add = (pn, desc, qty, unit, note) => { const key = upk(pn) + '|' + (pn ? '' : desc); const e = bom.get(key); if (e) { if (typeof e.qty === 'number' && typeof qty === 'number') e.qty += qty; else e.qty = 'TBC'; } else bom.set(key, { pn: pn || 'TBC', desc, qty, unit: unit || 'pcs', note: note || '' }); };
  const desc = (pn, d) => { const P = lib.get(upk(pn)); return P && P.desc ? P.desc : d; };
  for (const x of conns) {
    const { k, n } = x; const ref = n.label;
    if (n.joint) {
      const pn = !isTbc(k.pn) && !/\d/.test(k.pn) && !isTbc(k.contact) ? `${k.pn} ${k.contact}` : (isTbc(k.pn) ? '' : k.pn);
      const pos = new Set(x.cav.map(cv => cv.p.twin && Ix.pin.get(cv.p.twin) && Ix.pin.get(cv.p.twin).connId === k.id ? cv.p.twin : cv.p.id));
      if (!pn) missing.push(`${ref}: inline splice P/N`); add(pn, desc(pn, 'Inline splice (lever connector), one per position'), pos.size, 'pcs', ref); continue;
    }
    if (n.kind === 'splice') { if (isTbc(k.pn)) missing.push(`${ref}: splice P/N`); add(isTbc(k.pn) ? '' : k.pn, desc(k.pn, 'Splice'), 1, 'pcs', ref); if (!isTbc(k.accessory)) add(k.accessory, desc(k.accessory, 'Splice sleeve / heat-shrink'), 1, 'pcs', ref); continue; }
    if (/flying|see kit/i.test(k.pn)) continue;
    if (isTbc(k.pn)) missing.push(`${ref}: connector P/N`);
    add(isTbc(k.pn) ? '' : k.pn, desc(k.pn, `Connector for ${ref}`), (lib.get(upk(k.pn)) || {}).type === 'ring' ? Math.max(1, x.cav.length) : 1, 'pcs', isTbc(k.pn) ? `connector for ${ref}` : '');
    if (!noCrimp(k.pn)) {
      const seenPin = new Set();
      for (const cv of x.cav) { if (seenPin.has(cv.p.id)) continue; seenPin.add(cv.p.id); const ct = cv.contact; if (ct && ct.pn) add(ct.pn, desc(ct.pn, 'Contact'), 1, 'pcs'); else { add('', `Contact for ${k.pn || ref}`, 1, 'pcs', ''); missing.push(`${ref}-${cv.p.pin}: contact P/N (${ct ? ct.why : 'unknown'})`); } }
      const accs = String(k.accessory || '').split(/[,;]+/).map(s => s.trim()).filter(s => s && !isTbc(s));
      const H = x.H;
      if (accs.length) accs.forEach(a => add(a, desc(a, 'Accessory'), 1, 'pcs'));
      else if (H && H.wedge) add(H.wedge, desc(H.wedge, 'Wedgelock'), 1, 'pcs');
      if (H && H.seal) add(H.seal, desc(H.seal, 'Wire seal'), seenPin.size, 'pcs');
      const cavN = H && isFinite(+H.cavities) && +H.cavities > 0 ? +H.cavities : (Ix.pinsOf.get(k.id) || []).length;
      const unusedN = Math.max(0, cavN - seenPin.size);
      if (unusedN) { if (H && H.plug) add(H.plug, desc(H.plug, 'Cavity plug'), unusedN, 'pcs'); else if (/^(AT|ATM|ATP|DT|DTM|DTP)\d/i.test(k.pn)) missing.push(`${ref}: cavity plug P/N for ${unusedN} unused cavit${unusedN > 1 ? 'ies' : 'y'}`); }
    }
  }
  let ringN = 0;
  for (const r of rows) if (!r.b) { ringN++; const pn = r.w.ring || ''; let rp = pn; if (!rp) { const A = gaugeMm2(r.w); for (const P of lib.values()) if (P.type === 'ring' && A != null && A >= (parseFloat(P.gmin) || 0) * 0.95 && A <= (parseFloat(P.gmax) || 1e9) * 1.05) { rp = P.pn; break; } } if (!rp) missing.push(`${r.wid}: ring terminal P/N`); add(rp, desc(rp, `Ring terminal for ${fmtGauge(r.w) || 'gauge TBC'}`), 1, 'pcs'); }
  const wireGroups = new Map();
  for (const r of rows) {
    const key = [r.type || 'TBC', fmtGauge(r.w) || 'gauge TBC', r.w.colour || 'colour TBC'].join('|');
    const g = wireGroups.get(key) || { type: r.type || 'TBC', g: fmtGauge(r.w) || 'gauge TBC', col: r.w.colour || 'colour TBC', n: 0, len: 0, tbc: false }; g.n++; if (r.len == null) g.tbc = true; else g.len += r.len; wireGroups.set(key, g);
    if (!r.w.gauge) missing.push(`${r.wid}: wire gauge`); if (!r.w.colour) missing.push(`${r.wid}: wire colour`);
  }
  for (const g of [...wireGroups.values()].sort((a, b) => (a.g + a.col).localeCompare(b.g + b.col))) add('', `Wire ${g.type} ${g.g} ${g.col} (${g.n} cut${g.n > 1 ? 's' : ''})`, g.tbc ? 'TBC' : +(g.len / 1000).toFixed(2), 'm');
  const covers = new Map(); let lenTbc = 0;
  for (const n of topo.nodes.values()) { if (!n.parent) continue; if (n.len === '') lenTbc++; if (n.cover) { const c = covers.get(n.cover) || { len: 0, tbc: false }; if (n.len === '') c.tbc = true; else c.len += +n.len; covers.set(n.cover, c); } }
  for (const [pn, c] of covers) add(pn, desc(pn, 'Covering'), c.tbc ? 'TBC' : +(c.len / 1000).toFixed(2), 'm');
  if (!covers.size) missing.push('Covering (tube / tape) not set on any segment');
  if (lenTbc) missing.push(`${lenTbc} segment length${lenTbc > 1 ? 's' : ''} TBC`);
  add(h.labelPn || '', h.labelPn ? desc(h.labelPn, 'Wire markers') : 'Wire markers and harness label', rows.length * 2 + 1, 'pcs');
  return { h, ws, rows, topo, conns, bom: [...bom.values()], missing, ringN };
}
