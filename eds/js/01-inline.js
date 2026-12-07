'use strict';
/* ---------------- inline connectors and splices ----------------
   Inline connector: component kind 'inline' with two connectors (halves). Pins are paired by `twin`;
   the first half is the master for pin number / signal / type, the second mirrors it.
   Splice: component kind 'splice' with one connector and one pin; every wire on that pin is joined. */
const newPinObj = (connId, pin) => ({ id: uid('p'), connId, pin: String(pin), signal: '', type: '', voltage: '', current: '', ps: '', comment: '' });
const newConnObj = (compId, name, extra) => ({ id: uid('k'), compId, name, pn: '', contact: '', accessory: '', side: 'auto', gender: '', ...extra });
function syncInline(m) {
  if (!m.components.some(c => c.kind)) return;
  const byId = new Map(m.pins.map(p => [p.id, p]));
  for (const c of m.components) {
    if (!c.kind) continue;
    const ks = m.connectors.filter(k => k.compId === c.id);
    if (c.kind === 'splice') {
      if (!ks.length) { const k = newConnObj(c.id, 'SP'); m.connectors.push(k); ks.push(k); }
      if (!m.pins.some(p => p.connId === ks[0].id)) { const np = newPinObj(ks[0].id, '1'); m.pins.push(np); byId.set(np.id, np); }
      continue;
    }
    while (ks.length < 2) { const k = newConnObj(c.id, ks.length ? 'B' : 'A', { gender: ks.length ? 'M' : 'F' }); m.connectors.push(k); ks.push(k); }
    const [A, B] = ks;
    const pa = m.pins.filter(p => p.connId === A.id), pb = m.pins.filter(p => p.connId === B.id);
    for (const p of pa) { const t = p.twin && byId.get(p.twin); if (!t || t.connId !== B.id || t.twin !== p.id) p.twin = null; }
    for (const p of pb) { const t = p.twin && byId.get(p.twin); if (!t || t.connId !== A.id || t.twin !== p.id) p.twin = null; }
    for (const p of pa) if (!p.twin) { const q = pb.find(x => !x.twin && String(x.pin).trim().toUpperCase() === String(p.pin).trim().toUpperCase()); if (q) { p.twin = q.id; q.twin = p.id; } }
    for (const p of pa) if (!p.twin) { const q = newPinObj(B.id, p.pin); q.twin = p.id; p.twin = q.id; m.pins.push(q); byId.set(q.id, q); }
    for (const p of pb) if (!p.twin) { const q = { ...newPinObj(A.id, p.pin), signal: p.signal, type: p.type, voltage: p.voltage, current: p.current, comment: p.comment }; q.twin = p.id; p.twin = q.id; m.pins.push(q); byId.set(q.id, q); }
    for (const p of m.pins) if (p.connId === A.id) { const q = byId.get(p.twin); if (q) for (const f of ['pin', 'signal', 'type', 'voltage', 'current', 'comment']) q[f] = p[f]; }
  }
}
function newInline(m) {
  const c = { id: uid('c'), kind: 'inline', name: uniqueName('J', new Set(m.components.map(x => x.name.toUpperCase()))), label: '', col: null };
  const A = newConnObj(c.id, 'A', { gender: 'F' }), B = newConnObj(c.id, 'B', { gender: 'M' });
  const pa = newPinObj(A.id, '1'), pb = newPinObj(B.id, '1'); pa.twin = pb.id; pb.twin = pa.id;
  m.components.push(c); m.connectors.push(A, B); m.pins.push(pa, pb); return c;
}
function newSplice(m) {
  const c = { id: uid('c'), kind: 'splice', name: uniqueName('S', new Set(m.components.map(x => x.name.toUpperCase()))), label: '', col: null };
  const k = newConnObj(c.id, 'SP'); m.components.push(c); m.connectors.push(k); m.pins.push(newPinObj(k.id, '1')); return c;
}
function addPosition(m, cid) {
  const [A, B] = m.connectors.filter(k => k.compId === cid); if (!A || !B) return null;
  const nums = m.pins.filter(p => p.connId === A.id).map(p => parseInt(p.pin, 10)).filter(n => !isNaN(n));
  const n = nums.length ? Math.max(...nums) + 1 : 1;
  const pa = newPinObj(A.id, n), pb = newPinObj(B.id, n); pa.twin = pb.id; pb.twin = pa.id; m.pins.push(pa, pb); return pa;
}
// electrical circuits: wires plus the straight-through link of each inline position
function circuitFind(m, Ix) {
  const parent = new Map(); const f = x => { if (!parent.has(x)) parent.set(x, x); while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  for (const w of m.wires) if (!w.ground && w.b && Ix.pin.has(w.a) && Ix.pin.has(w.b)) parent.set(f(w.a), f(w.b));
  for (const p of m.pins) if (p.twin && Ix.pin.has(p.twin) && (parent.has(p.id) || parent.has(p.twin))) parent.set(f(p.id), f(p.twin));
  f.has = x => parent.has(x); f.keys = () => [...parent.keys()]; return f;
}
// device-to-device neighbours, looking through inline connectors and splices
function deviceGraph(m) {
  const Ix = index(m); const f = circuitFind(m, Ix); const groups = new Map();
  for (const pid of f.keys()) { const c = Ix.compOfPin(pid); if (!c || c.kind) continue; const r = f(pid); if (!groups.has(r)) groups.set(r, new Set()); groups.get(r).add(c.id); }
  const nb = new Map(m.components.map(c => [c.id, new Map()]));
  for (const g of groups.values()) { const a = [...g]; for (const x of a) for (const y of a) if (x !== y) nb.get(x).set(y, (nb.get(x).get(y) || 0) + 1); }
  return nb;
}
