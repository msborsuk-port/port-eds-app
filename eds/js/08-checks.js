'use strict';
/* ---------------- checks ---------------- */
function computeChecks() { fullModelRef = model; try { return withEff(computeChecks0); } finally { fullModelRef = null; } }
function computeChecks0() {
  const out = []; const m = model;
  const f = circuitFind(m, I);
  const groups = new Map(); for (const p of f.keys()) { const r = f(p); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(p); }
  for (const ps of groups.values()) {
    const pw = ps.filter(p => I.pin.get(p).type === 'POWER'), gn = ps.filter(p => I.pin.get(p).type === 'GROUND');
    if (pw.length && gn.length) out.push({ sev: 'error', comp: I.compOfPin(gn[0]).id, msg: `Short: ${I.pinLabel(gn[0])} (GROUND) is joined to ${I.pinLabel(pw[0])} (POWER).` });
  }
  for (const k of m.connectors) {
    const c = I.comp.get(k.compId); if (!c) continue; const ps = I.pinsOf.get(k.id) || [];
    const seen = new Map(); for (const p of ps) { const key = String(p.pin).trim().toLowerCase(); if (seen.has(key)) out.push({ sev: 'error', comp: c.id, msg: `${c.name} ${k.name}: pin ${p.pin} is used twice (${seen.get(key)} / ${p.signal}).` }); else seen.set(key, p.signal); if (/\?|^$/.test(String(p.pin))) out.push({ sev: 'warn', comp: c.id, msg: `${c.name} ${k.name}: a pin has no number ("${p.pin}") – ${p.signal}.` }); }
    if (!k.pn || /^tbc$/i.test(k.pn.trim())) out.push(c.kind === 'splice' ? { sev: 'info', comp: c.id, msg: `${c.name}: splice P/N missing.` } : { sev: 'warn', comp: c.id, msg: c.kind === 'inline' ? `${c.name} half ${k.name}: connector P/N missing.` : `${c.name} ${k.name}: connector P/N missing.` });
    if (!ps.length) out.push({ sev: 'warn', comp: c.id, msg: `${c.name} ${k.name}: connector has no pins.` });
  }
  for (const c of m.components) if (!(I.connsOf.get(c.id) || []).length) out.push({ sev: 'warn', comp: c.id, msg: `${c.name}: component has no connectors.` });
  for (const p of m.pins) {
    if ((p.type === 'POWER' || p.type === 'GROUND') && !(I.wiresOf.get(p.id) || []).length && p.signal.toUpperCase() !== 'NC' && !(I.compOfPin(p.id) || {}).kind) { const c = I.compOfPin(p.id); if (c) out.push({ sev: 'info', comp: c.id, msg: `${I.pinLabel(p.id)} (${p.signal || p.type}) is not connected.` }); }
  }
  for (const w of m.wires) if (!w.ground && w.b && !w.colour && I.pin.has(w.a) && ['POWER', 'GROUND'].includes(I.pin.get(w.a).type)) out.push({ sev: 'info', comp: I.compOfPin(w.a).id, msg: `${I.pinLabel(w.a)} → ${I.pinLabel(w.b)}: power wire has no colour.` });
  for (const c of m.components) {
    if (!c.kind) continue; const ks = I.connsOf.get(c.id) || [];
    if (c.kind === 'splice') { const n = ks.reduce((s, k) => s + (I.pinsOf.get(k.id) || []).reduce((t, p) => t + (I.wiresOf.get(p.id) || []).length, 0), 0); if (n < 2) out.push({ sev: 'warn', comp: c.id, msg: `${c.name}: splice joins ${n} wire${n === 1 ? '' : 's'}; it needs at least two.` }); continue; }
    if (ks.length < 2) continue;
    for (const p of I.pinsOf.get(ks[0].id) || []) { const q = I.pin.get(p.twin); const a = (I.wiresOf.get(p.id) || []).length, b = q ? (I.wiresOf.get(q.id) || []).length : 0; if (!!a !== !!b) out.push({ sev: 'warn', comp: c.id, msg: `${c.name} position ${p.pin}${p.signal ? ' (' + p.signal + ')' : ''}: wired on half ${a ? ks[0].name : ks[1].name} only, so the circuit ends at the connector.` }); }
  }
  for (const w of m.wires) if (w.gauge && gaugeMm2(w) == null && I.pin.has(w.a)) out.push({ sev: 'warn', comp: I.compOfPin(w.a).id, msg: `${I.pinLabel(w.a)} → ${w.ground ? 'chassis frame' : (I.pin.has(w.b) ? I.pinLabel(w.b) : '?')}: gauge "${w.gauge}" is not a recognised ${w.gaugeUnit === 'awg' ? 'AWG' : 'mm²'} size.` });
  try { harnessChecks(out); } catch (e) { console.error(e); }
  runPluginChecks(out);
  const rank = { error: 0, warn: 1, info: 2 }; out.sort((a, b) => rank[a.sev] - rank[b.sev]);
  return out;
}
