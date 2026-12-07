'use strict';
/* ---------------- diagram: free placement + automatic wire routing ----------------
   Each component has a position per view (c.dgPos[view] = {x, y}, top-left, on a 9 px grid).
   Parts without a position are placed where the automatic (ELK) layout would put them.
   Wires are routed orthogonally around the boxes on the same grid (A* with bend, overlap and crossing costs).
   Arrange: Global = ELK layered layout of the whole view; Local = line parts up in columns and rows. */
const G = 9;
const ROW = 18, CHDR = 36, CGAP = 18, KHDR = 36, KPAD = 9, CW = 261, IKH = 18, IHD = 36, SPW = 27, PAD = 360, TOPBAND = 46;
const snapG = v => Math.round(v / G) * G;
const SVG_CSS = `.paper{fill:#fbfcfb}.gridl{stroke:#e9edeb;stroke-width:1}
text{font-family:'IBM Plex Mono',ui-monospace,Menlo,Consolas,'DejaVu Sans Mono',monospace}
.colcap{font-family:'IBM Plex Sans Condensed','Arial Narrow',Arial,sans-serif;font-weight:600;font-size:12px;letter-spacing:.14em;fill:#66717c}
.comp{fill:#fff;stroke:#1b2126;stroke-width:1.4}.comp.opt{fill:#fffaf0;stroke:#a85a07;stroke-dasharray:7 4}.g-comp.sel .comp{stroke:#0e6a8c;stroke-width:3}
.ctitle{font-family:'IBM Plex Sans Condensed','Arial Narrow',Arial,sans-serif;font-weight:600;font-size:14px;letter-spacing:.06em;fill:#1b2126}
.csub{font-family:'IBM Plex Sans',Arial,sans-serif;font-size:11px;fill:#66717c}
.conn{fill:#fff;stroke:#0e6a8c;stroke-width:1.2}.chdr{fill:#e3ebef}
.cname{font-weight:600;font-size:12.5px;fill:#0e6a8c}.cpn{font-weight:500;font-size:11px;fill:#1b2126}.cpn.tbc{fill:#a85a07}
.cacc{font-size:9.5px;fill:#66717c}.zebra{fill:#f2f5f6}
.pnum{font-weight:600;font-size:11px;fill:#1b2126}.psig{font-size:11px;fill:#1b2126}.psig.off{fill:#66717c}.psig.cab{fill:#0e6a8c;font-weight:600}
.ptag{font-family:'IBM Plex Sans',Arial,sans-serif;font-style:italic;font-size:9.5px;fill:#66717c}
.term{fill:#fbfcfb;stroke:#66717c;stroke-width:1}.term.on{fill:#1b2126;stroke:#1b2126}
.case{stroke:#2a2f35;stroke-width:4.6;stroke-linecap:square;stroke-linejoin:miter;fill:none}.core{stroke-width:2.6;fill:none;stroke-linecap:square;stroke-linejoin:miter}
.bcase{stroke:#2a2f35;stroke-width:9;fill:none;stroke-linejoin:round}.bcore{stroke:#c3cbd2;stroke-width:6;fill:none;stroke-linejoin:round}
.blab{font-weight:600;font-size:10px;fill:#0e6a8c}
.dot{fill:#1b2126}.wlab{font-weight:500;font-size:9.5px;fill:#66717c}.earth line{stroke:#1b2126;stroke-width:2}
.emptyt{font-family:'IBM Plex Sans',Arial,sans-serif;font-size:14px;fill:#66717c}
.ghandle{fill:transparent;cursor:move}.cbox.dragging{opacity:.85}
.comp.inl{fill:transparent;stroke:none}.g-comp.sel .comp.inl{stroke:#0e6a8c;stroke-width:2;stroke-dasharray:4 3}
.ititle{font-family:'IBM Plex Sans Condensed','Arial Narrow',Arial,sans-serif;font-weight:600;font-size:12.5px;letter-spacing:.04em;fill:#1b2126}
.mate{stroke:#0e6a8c;stroke-width:2.4}.mtri{fill:#0e6a8c}.spbar{stroke:#1b2126;stroke-width:2.6}.spdot{fill:#1b2126}
.whit{stroke:transparent;stroke-width:11;fill:none}.whit.wv{cursor:ew-resize}.whit.wh{cursor:ns-resize}.whit:hover{stroke:rgba(14,106,140,.22)}
.khandle{fill:transparent;cursor:ns-resize}.hresize{fill:transparent;cursor:ns-resize}.grip{stroke:#8a939c;stroke-width:1.4;fill:none}
.offtag{fill:#fff;stroke-width:1.8}.offt{font-weight:600;font-size:10px;fill:#1b2126}.offref{cursor:pointer}.offref:hover .offtag,.offref.flash .offtag{fill:#e1eef3}.offref.flash .offtag{stroke-width:3.5}
.ghostl{stroke:#0e6a8c;stroke-width:3;stroke-dasharray:6 4;fill:none}.ghost{fill:rgba(14,106,140,.08);stroke:#0e6a8c;stroke-width:2;stroke-dasharray:6 4}
.rgn{fill-opacity:.06;stroke-width:2.5;stroke-dasharray:14 7;stroke-linejoin:round;pointer-events:none}.rgn.nofill{fill-opacity:0}.rghit{fill:none;stroke:transparent;stroke-width:14;pointer-events:stroke;cursor:move}.rgtab{cursor:move}.rglab{font-family:'IBM Plex Sans Condensed','Arial Narrow',Arial,sans-serif;font-weight:600;font-size:12px;letter-spacing:.1em;fill:#fff;pointer-events:none}.rgh{fill:#fff;stroke-width:2;opacity:0;cursor:grab}.g-region:hover .rgh{opacity:1}.rgghost{fill:rgba(47,111,176,.07);stroke:#2F6FB0;stroke-width:2;stroke-dasharray:6 4;pointer-events:none}.rgghost-pt{fill:#2F6FB0;pointer-events:none}`;
const RG_COLS = [['#2F6FB0', 'Blue'], ['#D9822B', 'Orange'], ['#3C8D40', 'Green'], ['#7B5EA7', 'Purple'], ['#C0392B', 'Red'], ['#6B7280', 'Grey']];
const rgCol = r => /^#[0-9a-f]{6}$/i.test((r && r.color) || '') ? r.color : RG_COLS[0][0];
const rgOf = (m, view) => (m.regions || []).filter(r => r && r.view === view && Array.isArray(r.pts) && r.pts.length >= 6 && r.pts.every(Number.isFinite));
// label tab sits above the topmost corner (leftmost of ties)
const rgAnchor = pts => { let bi = 0; for (let i = 2; i < pts.length; i += 2) if (pts[i + 1] < pts[bi + 1] || (pts[i + 1] === pts[bi + 1] && pts[i] < pts[bi])) bi = i; return { x: pts[bi], y: pts[bi + 1] }; };
const DG_VIEWS = [['all', 'All systems'], ['power', 'Power & ground'], ['can', 'CAN'], ['data', 'Data & RF'], ['control', 'Control & IO']];
let elkInst = null;
function getElk() {
  if (!elkInst) { if (!window.ELK) throw new Error('The layout library didn’t load. Check the connection and reload the page.'); elkInst = new window.ELK(); }
  return elkInst;
}

// system category of every pin, decided per electrical circuit (looking through inline connectors and splices)
function pinCategories(m, Ix) {
  const f = circuitFind(m, Ix);
  const own = p => {
    const s = (p.signal || '').toUpperCase(), t = p.type;
    if (/CAN/.test(s)) return 'can';
    if (t === 'COMMS' || t === 'CAMERA' || t === 'RF' || /ETH|USB|SIO|GMSL|LVDS|HDMI|\bRF\b|^SIG\b/.test(s)) return 'data';
    if (t === 'POWER' || t === 'GROUND' || /GND|GROUND|SUPPLY|POWER|EARTH|\bV(BAT|CC|IN|S)?\b|\d ?V\b/.test(s)) return 'power';
    return 'control';
  };
  const rank = { can: 4, data: 3, power: 2, control: 1 };
  const groups = new Map();
  for (const p of f.keys()) { const r = f(p); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(p); }
  const cat = new Map();
  const isGnd = p => p.type === 'GROUND' || /^(GND|GROUND|0 ?V)\b/i.test((p.signal || '').trim());
  const gndOnly = new Set();
  for (const [r, ps] of groups) {
    let best = 'control'; for (const id of ps) { const c = own(Ix.pin.get(id)); if (rank[c] > rank[best]) best = c; }
    for (const id of ps) cat.set(id, best);
    if (best === 'power' && ps.every(id => isGnd(Ix.pin.get(id)))) gndOnly.add(r);
  }
  for (const p of m.pins) if (!cat.has(p.id)) cat.set(p.id, own(p));
  // ground-only circuits that live on data/CAN connectors (coax shells, CAN ground) follow that connector's system
  for (const r of gndOnly) {
    const ps = groups.get(r); const seen = new Set();
    for (const id of ps) { const k = Ix.pin.get(id).connId; for (const q of Ix.pinsOf.get(k) || []) if (q.id !== id && !ps.includes(q.id) && ((Ix.wiresOf.get(q.id) || []).length)) seen.add(cat.get(q.id)); }
    if (seen.size && !seen.has('power')) { const c = seen.has('can') ? 'can' : seen.has('data') ? 'data' : 'control'; for (const id of ps) cat.set(id, c); }
  }
  return cat;
}

const pinRange = ps => {
  const n = ps.map(p => String(p.pin)); const ints = n.map(x => /^\d+$/.test(x) ? +x : null);
  if (ints.every(v => v != null) && ints.length > 2) { const s = [...ints].sort((a, b) => a - b); if (s[s.length - 1] - s[0] === s.length - 1) return s[0] + '–' + s[s.length - 1]; }
  return n.join(',');
};

// what the current view draws: visible components, connectors, pins and wires (with cable bundles)
function viewModel(m, Ix, opts) {
  const view = opts.view || 'all';
  const cat = view === 'all' ? null : pinCategories(m, Ix);
  const devConn = k => { const c = Ix.comp.get(k.compId); return c && !c.kind; };
  let ws = m.wires.filter(w => Ix.pin.has(w.a) && (w.ground || (w.b && Ix.pin.has(w.b))) && (!cat || cat.get(w.a) === view));
  // cable bundles: a device connector whose (visible) wires all go to one other device connector and back
  const bundles = [];
  if (!opts.expand) {
    const byConn = new Map();
    for (const w of ws) for (const e of [w.a, w.b]) if (e) { const k = Ix.pin.get(e).connId; if (!byConn.has(k)) byConn.set(k, []); byConn.get(k).push(w); }
    const done = new Set();
    for (const [k, list] of byConn) {
      if (done.has(k) || list.length < 2 || !devConn(Ix.conn.get(k))) continue;
      const other = new Set(list.map(w => w.ground || !w.b ? null : (Ix.pin.get(w.a).connId === k ? Ix.pin.get(w.b).connId : Ix.pin.get(w.a).connId)));
      if (other.size !== 1) continue; const q = [...other][0];
      if (!q || q === k || done.has(q) || !devConn(Ix.conn.get(q))) continue;
      if ((byConn.get(q) || []).length !== list.length) continue;
      if (list.some(w => Ix.pin.get(w.a).connId === Ix.pin.get(w.b).connId)) continue;
      done.add(k); done.add(q);
      bundles.push({ id: 'b~' + k, ka: k, kb: q, wires: list });
    }
  }
  const inBundle = new Set(bundles.flatMap(b => b.wires.map(w => w.id)));
  const bundleOf = new Map(); for (const b of bundles) { bundleOf.set(b.ka, b); bundleOf.set(b.kb, b); }
  const wires = ws.filter(w => !inBundle.has(w.id)).map(w => ({ id: w.id, a: w.a, b: w.ground ? null : w.b, ground: !!w.ground, colour: w.colour, gauge: w.gauge, gaugeUnit: w.gaugeUnit, real: w }));
  const used = new Set(); for (const w of wires) { used.add(w.a); if (w.b) used.add(w.b); }
  for (const b of bundles) for (const w of b.wires) { used.add(w.a); used.add(w.b); }
  // connectors that take part in this view
  const conns = new Set();
  for (const id of used) conns.add(Ix.pin.get(id).connId);
  if (view === 'all' && opts.showUnused) for (const k of m.connectors) conns.add(k.id);
  for (const k of [...conns]) { const c = Ix.comp.get(Ix.conn.get(k).compId); if (c && c.kind === 'inline') for (const k2 of Ix.connsOf.get(c.id) || []) conns.add(k2.id); }
  const pinsOf = new Map();
  for (const kid of conns) {
    const k = Ix.conn.get(kid); const c = Ix.comp.get(k.compId); if (!c) continue;
    const all = Ix.pinsOf.get(kid) || [];
    let shown;
    if (c.kind === 'inline') shown = all.filter(p => opts.showUnused || used.has(p.id) || (p.twin && used.has(p.twin)));
    else if (c.kind === 'splice') shown = all;
    else shown = all.filter(p => opts.showUnused || used.has(p.id));
    const b = bundleOf.get(kid);
    if (b) {
      const mine = new Set(b.wires.map(w => Ix.pin.get(w.a).connId === kid ? w.a : w.b));
      const bp = all.filter(p => mine.has(p.id));
      shown = [{ id: b.id + '@' + kid, connId: kid, pin: pinRange(bp), signal: `cable · ${b.wires.length} wires`, cable: b }].concat(shown.filter(p => !mine.has(p.id)));
    }
    if (shown.length) pinsOf.set(kid, shown);
  }
  for (const b of bundles) wires.push({ id: b.id, a: b.id + '@' + b.ka, b: b.id + '@' + b.kb, ground: false, colour: '', bundle: b });
  const comps = m.components.filter(c => (Ix.connsOf.get(c.id) || []).some(k => pinsOf.has(k.id)) || (view === 'all' && opts.showUnused && !c.kind));
  return { comps, pinsOf, wires, bundles, view };
}

// geometry of one component box (local coordinates) and where each visible pin sits on it
function compShape(c, Ix, vm) {
  const ks = (Ix.connsOf.get(c.id) || []).filter(k => vm.pinsOf.has(k.id));
  if (c.kind === 'inline') {
    const [A, B] = Ix.connsOf.get(c.id) || [];
    let hw = Math.min(153, Math.max(54, ...[A, B].filter(Boolean).map(k => Math.max((k.pn || 'P/N TBC').length * 6.7 + 14, [k.name, k.contact].filter(Boolean).join(' · ').length * 5.8 + 14))));
    hw = Math.ceil(hw / G) * G;
    const rows = vm.pinsOf.get(A && A.id) || [];
    return { kind: 'inline', w: 2 * hw, h: IKH + IHD + ROW * Math.max(1, rows.length), hw, A, B, rows };
  }
  if (c.kind === 'splice') return { kind: 'splice', w: SPW, h: 36 };
  const W = CW + 2 * KPAD; let y = KHDR; const conns = [];
  for (const k of ks) { const gap = Math.max(0, snapG(+k.dgGap || 0)); y += gap; const ps = vm.pinsOf.get(k.id) || []; conns.push({ k, y, ps, gap }); y += CHDR + ROW * ps.length + CGAP; }
  const nat = ks.length ? y - CGAP + KPAD : KHDR + 27;
  return { kind: 'dev', w: W, h: Math.max(nat, snapG(+c.dgH || 0)), nat, conns };
}
const makeCompOf = Ix => id => { const p = Ix.pin.get(id); if (p) return Ix.comp.get(Ix.conn.get(p.connId).compId); const k = id && String(id).split('@')[1]; return k && Ix.conn.get(k) ? Ix.comp.get(Ix.conn.get(k).compId) : null; };

// where every visible pin sits for the given positions; pins face the parts they are wired to
function placePorts(vm, Ix, shapes, pos) {
  const compOf = makeCompOf(Ix);
  const cxOf = id => { const p = pos.get(id), s = shapes.get(id); return p ? p.x + s.w / 2 : 0; };
  const cyOf = id => { const p = pos.get(id), s = shapes.get(id); return p ? p.y + s.h / 2 : 0; };
  const partners = new Map();
  for (const w of vm.wires) { if (!w.b) continue; for (const [p, q] of [[w.a, w.b], [w.b, w.a]]) { if (!partners.has(p)) partners.set(p, []); partners.get(p).push(compOf(q).id); } }
  const sideFor = (pid, cid) => { const os = partners.get(pid) || []; if (!os.length) return null; const d = os.reduce((s, o) => s + Math.sign(cxOf(o) - cxOf(cid)), 0); return d >= 0 ? 'E' : 'W'; };
  const ports = new Map();
  for (const c of vm.comps) {
    const s = shapes.get(c.id), p0 = pos.get(c.id); if (!p0) continue;
    if (s.kind === 'splice') {
      const L = [], R = [];
      for (const w of vm.wires) for (const e of ['a', 'b']) {
        const pid = w[e]; if (!pid || compOf(pid).id !== c.id) continue; const o = e === 'a' ? w.b : w.a;
        const right = !o || cxOf(compOf(o).id) >= cxOf(c.id);
        (right ? R : L).push({ id: `${w.id}:${e}`, oy: o ? cyOf(compOf(o).id) : 1e9 });
      }
      L.sort((a, b) => a.oy - b.oy); R.sort((a, b) => a.oy - b.oy);
      const n = Math.max(L.length, R.length, 1); s.h = ROW * n + 18;
      for (const [list, dir] of [[L, -1], [R, 1]]) { const top = (s.h - ROW * (list.length - 1)) / 2; list.forEach((q, j) => ports.set(q.id, { x: p0.x + (dir > 0 ? s.w : 0), y: p0.y + top + ROW * j, dir, cid: c.id })); }
      continue;
    }
    if (s.kind === 'inline') {
      let vote = 0;
      for (const p of s.rows) { const sa = sideFor(p.id, c.id); if (sa) vote += sa === 'W' ? 1 : -1; const sb = p.twin && sideFor(p.twin, c.id); if (sb) vote += sb === 'E' ? 1 : -1; }
      s.aLeft = vote >= 0;
      s.rows.forEach((p, j) => { const y = p0.y + IKH + IHD + ROW * j + ROW / 2; for (const [id, left] of [[p.id, s.aLeft], [p.twin, !s.aLeft]]) if (id) ports.set(id, { x: p0.x + (left ? 0 : s.w), y, dir: left ? -1 : 1, cid: c.id }); });
      continue;
    }
    s.side = new Map();
    for (const cn of s.conns) {
      const k = cn.k; let ksd;
      if (k.side === 'L') ksd = 'W'; else if (k.side === 'R') ksd = 'E';
      else { let d = 0; for (const p of cn.ps) for (const o of partners.get(p.id) || []) d += Math.sign(cxOf(o) - cxOf(c.id)); ksd = d >= 0 ? 'E' : 'W'; }
      const split = !(k.side === 'L' || k.side === 'R') && cn.ps.length >= 6 && new Set(cn.ps.map(p => sideFor(p.id, c.id)).filter(Boolean)).size > 1;
      cn.ps.forEach((p, j) => { const sd = split ? (sideFor(p.id, c.id) || ksd) : ksd; s.side.set(p.id, sd); ports.set(p.id, { x: p0.x + (sd === 'E' ? s.w : 0), y: p0.y + cn.y + CHDR + ROW * j + ROW / 2, dir: sd === 'E' ? 1 : -1, cid: c.id }); });
    }
  }
  const portOf = (w, e) => { const pid = w[e]; const c = compOf(pid); return c && c.kind === 'splice' ? `${w.id}:${e}` : pid; };
  return { ports, portOf, compOf };
}

// automatic layout of a whole view (ELK): stress for rough left/right placement, then layered with fixed pin positions
async function globalLayout(vm, Ix, shapes, prevPos) {
  const elk = getElk(); const compOf = makeCompOf(Ix);
  const agg = new Map();
  for (const w of vm.wires) { if (!w.b) continue; const a = compOf(w.a), b = compOf(w.b); if (!a || !b || a.id === b.id) continue; const key = a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id; agg.set(key, (agg.get(key) || 0) + 1); }
  const hasPrev = prevPos && vm.comps.some(c => prevPos.has(c.id));
  let cx = new Map();
  if (vm.comps.length > 1 && agg.size) {
    const g1 = { id: 'root', layoutOptions: { 'elk.algorithm': 'stress', 'elk.stress.desiredEdgeLength': '320', ...(hasPrev ? { 'elk.interactive': 'true' } : {}) },
      children: vm.comps.map(c => { const s = shapes.get(c.id); const n = { id: c.id, width: s.w, height: s.h }; const p = hasPrev && prevPos.get(c.id); if (p) { n.x = p.x; n.y = p.y; } return n; }),
      edges: [...agg.keys()].map((k, i) => { const [a, b] = k.split('|'); return { id: 's' + i, sources: [a], targets: [b] }; }) };
    const r1 = await elk.layout(g1);
    for (const n of r1.children) cx.set(n.id, n.x + n.width / 2);
    if (hasPrev) {
      const ids = vm.comps.map(c => c.id).filter(id => prevPos.has(id)); let s = 0;
      const mA = ids.reduce((t, id) => t + cx.get(id), 0) / ids.length, mB = ids.reduce((t, id) => t + prevPos.get(id).x, 0) / ids.length;
      for (const id of ids) s += (cx.get(id) - mA) * (prevPos.get(id).x - mB);
      if (s < 0) for (const [id, v] of cx) cx.set(id, -v);
    }
  } else vm.comps.forEach((c, i) => cx.set(c.id, i * 500));
  const toPos = cxm => new Map(vm.comps.map(c => [c.id, { x: (cxm.get(c.id) || 0) - shapes.get(c.id).w / 2, y: 0 }]));
  async function run(cxm) {
    const pos = toPos(cxm); const P = placePorts(vm, Ix, shapes, pos);
    const children = vm.comps.map(c => {
      const s = shapes.get(c.id), p0 = pos.get(c.id); const ports = [];
      for (const [id, q] of P.ports) if (q.cid === c.id) ports.push({ id, width: 1, height: 1, x: q.x - p0.x, y: q.y - p0.y, layoutOptions: { 'elk.port.side': q.dir > 0 ? 'EAST' : 'WEST' } });
      return { id: c.id, width: s.w, height: s.h, ports, layoutOptions: { 'elk.portConstraints': 'FIXED_POS' } };
    });
    const edges = [];
    for (const w of vm.wires) {
      if (!w.b) continue; const pa = P.portOf(w, 'a'), pb = P.portOf(w, 'b'); const A = P.ports.get(pa), B = P.ports.get(pb); if (!A || !B) continue;
      let s = pa, t = pb;
      if (A.dir < 0 && B.dir > 0) { s = pb; t = pa; } else if (A.dir === B.dir && (cxm.get(A.cid) || 0) > (cxm.get(B.cid) || 0)) { s = pb; t = pa; }
      edges.push({ id: w.id, sources: [s], targets: [t] });
    }
    const g = { id: 'root', layoutOptions: {
      'elk.algorithm': 'layered', 'elk.direction': 'RIGHT', 'elk.edgeRouting': 'ORTHOGONAL',
      'elk.spacing.nodeNode': '72', 'elk.layered.spacing.nodeNodeBetweenLayers': '200',
      'elk.spacing.edgeEdge': '9', 'elk.layered.spacing.edgeEdgeBetweenLayers': '9', 'elk.spacing.edgeNode': '18', 'elk.layered.spacing.edgeNodeBetweenLayers': '18',
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP', 'elk.layered.thoroughness': '12',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX', 'elk.layered.mergeEdges': 'false',
      'elk.separateConnectedComponents': 'true', 'elk.spacing.componentComponent': '140',
    }, children, edges };
    return elk.layout(g);
  }
  let r = await run(cx);
  const cx2 = new Map(r.children.map(n => [n.id, n.x + n.width / 2]));
  // redo once if pins would face the other way at the final positions
  const sig = cxm => { const P = placePorts(vm, Ix, shapes, toPos(cxm)); return [...P.ports].map(([id, q]) => id + q.dir).join(); };
  if (sig(cx) !== sig(cx2)) r = await run(cx2);
  return new Map(r.children.map(n => [n.id, { x: snapG(n.x), y: snapG(n.y) }]));
}

// parts with no position yet go where the automatic layout puts them, relative to the parts already placed
function placeNew(vm, Ix, shapes, pos, gl) {
  const compOf = makeCompOf(Ix); const out = new Map();
  const placed = vm.comps.filter(c => pos.has(c.id));
  if (!placed.length) { for (const c of vm.comps) out.set(c.id, gl.get(c.id)); return out; }
  const nb = new Map(vm.comps.map(c => [c.id, new Set()]));
  for (const w of vm.wires) { if (!w.b) continue; const a = compOf(w.a), b = compOf(w.b); if (a && b && a.id !== b.id) { nb.get(a.id).add(b.id); nb.get(b.id).add(a.id); } }
  const allOff = (() => { let dx = 0, dy = 0; for (const c of placed) { dx += pos.get(c.id).x - gl.get(c.id).x; dy += pos.get(c.id).y - gl.get(c.id).y; } return { x: dx / placed.length, y: dy / placed.length }; })();
  const boxes = placed.map(c => { const p = pos.get(c.id), s = shapes.get(c.id); return [p.x, p.y, p.x + s.w, p.y + s.h]; });
  const free = (x, y, w, h) => boxes.every(b => x + w + 54 <= b[0] || x - 54 >= b[2] || y + h + 45 <= b[1] || y - 45 >= b[3]);
  const todo = vm.comps.filter(c => !pos.has(c.id));
  for (const c of todo) {
    const ref = [...nb.get(c.id)].filter(id => pos.has(id) || out.has(id));
    let off = allOff;
    if (ref.length) { let dx = 0, dy = 0; for (const id of ref) { const p = pos.get(id) || out.get(id); dx += p.x - gl.get(id).x; dy += p.y - gl.get(id).y; } off = { x: dx / ref.length, y: dy / ref.length }; }
    const s = shapes.get(c.id); const g0 = gl.get(c.id) || { x: 0, y: 0 };
    let bx = snapG(g0.x + off.x), by = snapG(g0.y + off.y), best = null;
    for (let r = 0; r <= 40 && !best; r++) {
      const cands = [];
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) cands.push([bx + i * 36, by + j * 36]);
      cands.sort((a, b) => Math.hypot(a[0] - bx, a[1] - by) - Math.hypot(b[0] - bx, b[1] - by));
      for (const [x, y] of cands) if (free(x, y, s.w, s.h)) { best = { x: snapG(x), y: snapG(y) }; break; }
    }
    best = best || { x: bx, y: by }; out.set(c.id, best); boxes.push([best.x, best.y, best.x + s.w, best.y + s.h]);
  }
  return out;
}

// Local arrange: keep the arrangement, line parts up in columns, straighten short links, open up the spacing
function tidyLayout(vm, Ix, shapes, pos) {
  const GAPX = 162, GAPY = 54;
  const it = vm.comps.filter(c => pos.has(c.id)).map(c => ({ id: c.id, w: shapes.get(c.id).w, h: shapes.get(c.id).h, x: pos.get(c.id).x, y: pos.get(c.id).y }));
  it.sort((a, b) => (a.x + a.w / 2) - (b.x + b.w / 2));
  const cols = [];
  for (const o of it) {
    const cx = o.x + o.w / 2, L = cols[cols.length - 1];
    if (L && Math.abs(cx - L.cx) < Math.max(63, 0.45 * Math.max(L.wmax, o.w))) { L.m.push(o); L.cx = L.m.reduce((t, q) => t + q.x + q.w / 2, 0) / L.m.length; L.wmax = Math.max(L.wmax, o.w); }
    else cols.push({ m: [o], cx, wmax: o.w });
  }
  let prevRight = -Infinity;
  for (const L of cols) {
    let cx = L.cx; const half = L.wmax / 2;
    if (cx - half < prevRight + GAPX) cx = prevRight + GAPX + half;
    for (const o of L.m) o.x = snapG(cx - o.w / 2);
    prevRight = cx + half;
  }
  const byId = new Map(it.map(o => [o.id, o])); const colOf = new Map(); cols.forEach((L, i) => L.m.forEach(o => colOf.set(o.id, i)));
  // straighten: move a part so wires to the column on its left run level, when that is a small move
  const P0 = placePorts(vm, Ix, shapes, new Map(it.map(o => [o.id, { x: o.x, y: o.y }])));
  const rel = new Map(); for (const [id, q] of P0.ports) { const o = byId.get(q.cid); if (o) rel.set(id, q.y - o.y); }
  for (let ci = 1; ci < cols.length; ci++) {
    for (const o of cols[ci].m) {
      const ds = [];
      for (const w of vm.wires) {
        if (!w.b) continue;
        for (const [e, f] of [['a', 'b'], ['b', 'a']]) {
          const mine = P0.portOf(w, e), other = P0.portOf(w, f); const qm = P0.ports.get(mine), qo = P0.ports.get(other);
          if (!qm || !qo || qm.cid !== o.id || qo.cid === o.id) continue; const oc = colOf.get(qo.cid); if (oc == null || oc >= ci) continue;
          ds.push((byId.get(qo.cid).y + rel.get(other)) - (o.y + rel.get(mine)));
        }
      }
      if (!ds.length) continue; ds.sort((a, b) => a - b); const d = ds[Math.floor(ds.length / 2)];
      if (Math.abs(d) <= 90) o.y += d;
    }
  }
  // no overlaps inside a column
  for (const L of cols) {
    L.m.sort((a, b) => a.y - b.y);
    for (let i = 1; i < L.m.length; i++) { const p = L.m[i - 1], o = L.m[i]; if (o.y < p.y + p.h + GAPY) o.y = p.y + p.h + GAPY; }
  }
  return new Map(it.map(o => [o.id, { x: snapG(o.x), y: snapG(o.y) }]));
}

// orthogonal wire routing on the 9 px grid around the component boxes
function routeWires(boxes, ports, list, grounds, fixed) {
  fixed = fixed || new Map();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const b of boxes) { minX = Math.min(minX, b[0]); minY = Math.min(minY, b[1]); maxX = Math.max(maxX, b[2]); maxY = Math.max(maxY, b[3]); }
  for (const q of [...ports.values(), ...[...fixed.values()].flat()]) { minX = Math.min(minX, q.x); minY = Math.min(minY, q.y); maxX = Math.max(maxX, q.x); maxY = Math.max(maxY, q.y); }
  const M = 24; const gx0 = Math.floor(minX / G) - M, gy0 = Math.floor(minY / G) - M;
  const NX = Math.ceil(maxX / G) + M - gx0 + 1, NY = Math.ceil(maxY / G) + M - gy0 + 1, N = NX * NY;
  const ci = (x, y) => (Math.round(y / G) - gy0) * NX + (Math.round(x / G) - gx0);
  const blocked = new Uint8Array(N), reserved = new Int32Array(N), occH = new Int32Array(N), occV = new Int32Array(N);
  for (const b of boxes) {
    const i0 = Math.round(b[0] / G) - gx0 - 1, i1 = Math.round(b[2] / G) - gx0 + 1, j0 = Math.round(b[1] / G) - gy0 - 1, j1 = Math.round(b[3] / G) - gy0 + 1;
    for (let j = Math.max(0, j0); j <= Math.min(NY - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(NX - 1, i1); i++) blocked[j * NX + i] = 1;
  }
  const start = new Map();
  for (const [id, q] of ports) { const sx = q.x + q.dir * 2 * G; start.set(id, { x: sx, y: q.y, c: ci(sx, q.y) }); }
  const netOfPort = new Map(); for (const r of list) { netOfPort.set(r.pa, r.net); netOfPort.set(r.pb, r.net); } for (const g of grounds) netOfPort.set(g.pa, g.net);
  for (const [id, s] of start) { const n = netOfPort.has(id) ? netOfPort.get(id) + 1 : -1; if (s.c >= 0 && s.c < N) { blocked[s.c] = 0; reserved[s.c] = n; } }
  for (const g of grounds) { const s = start.get(g.pa); if (!s) continue; for (let k = 1; k <= 3; k++) { const c = s.c + k * NX; if (c < N) reserved[c] = g.net + 1; } }
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  const S = N * 4; const gS = new Float32Array(S), stamp = new Int32Array(S), came = new Int32Array(S); let cur = 0;
  let hf = new Float32Array(1024), hs = new Int32Array(1024), hn = 0;
  const push = (f, s) => { if (hn >= hf.length) { const nf = new Float32Array(hf.length * 2); nf.set(hf); hf = nf; const ns = new Int32Array(hs.length * 2); ns.set(hs); hs = ns; } let i = hn++; while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; hf[i] = hf[p]; hs[i] = hs[p]; i = p; } hf[i] = f; hs[i] = s; };
  const pop = () => { const s = hs[0]; const lf = hf[--hn], ls = hs[hn]; let i = 0; while (true) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hf[c + 1] < hf[c]) c++; if (hf[c] >= lf) break; hf[i] = hf[c]; hs[i] = hs[c]; i = c; } hf[i] = lf; hs[i] = ls; return s; };
  const BEND = 5, OVER = 40, CROSS = 3;
  function astar(a, b, net, win) {
    cur++; hn = 0; const tag = net + 1;
    const sd = a.dir > 0 ? 0 : 2, gd = b.dir > 0 ? 2 : 0; // leave outward, arrive moving into the port
    const s0 = a.c * 4 + sd, gc = b.c; const gi = gc % NX, gj = (gc / NX) | 0;
    gS[s0] = 0; stamp[s0] = cur; came[s0] = -1; push(Math.abs(a.c % NX - gi) + Math.abs(((a.c / NX) | 0) - gj), s0);
    let it = 0;
    while (hn) {
      const s = pop(); const c = s >> 2, d = s & 3; const g = gS[s];
      if (c === gc && d === gd) return s;
      if (++it > 400000) return -1;
      const i = c % NX, j = (c / NX) | 0;
      for (const nd of [d, (d + 1) & 3, (d + 3) & 3]) {
        const ni = i + DX[nd], nj = j + DY[nd]; if (ni < win[0] || nj < win[1] || ni > win[2] || nj > win[3]) continue;
        const nc = nj * NX + ni; if (blocked[nc]) continue; const rv = reserved[nc]; if (rv && rv !== tag) continue;
        let cost = 1 + (nd !== d ? BEND : 0);
        const same = nd & 1 ? occV[nc] : occH[nc], cross = nd & 1 ? occH[nc] : occV[nc];
        if (same && same !== tag) cost += OVER; if (cross && cross !== tag) cost += CROSS;
        const ns = nc * 4 + nd, ng = g + cost;
        if (stamp[ns] === cur && gS[ns] <= ng) continue;
        stamp[ns] = cur; gS[ns] = ng; came[ns] = s;
        push(ng + Math.abs(ni - gi) + Math.abs(nj - gj), ns);
      }
    }
    return -1;
  }
  const out = new Map();
  // manual runs are drawn as the user left them and claim their tracks before anything is routed
  for (const r of list) {
    const pts = fixed.get(r.id); if (!pts) continue; out.set(r.id, pts); const tag = r.net + 1;
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k], b = pts[k + 1]; const hz = a.y === b.y; if (!hz && a.x !== b.x) continue;
      const n = Math.round((Math.abs(b.x - a.x) + Math.abs(b.y - a.y)) / G), dx = Math.sign(b.x - a.x) * G, dy = Math.sign(b.y - a.y) * G;
      for (let t = 0; t <= n; t++) { const i = Math.round((a.x + dx * t) / G) - gx0, j = Math.round((a.y + dy * t) / G) - gy0; if (i < 0 || j < 0 || i >= NX || j >= NY) continue; const c = j * NX + i; const arr = hz ? occH : occV; if (!arr[c]) arr[c] = tag; }
    }
  }
  const order = list.filter(r => !out.has(r.id)).map(r => { const a = start.get(r.pa), b = start.get(r.pb); return { r, a, b, d: a && b ? Math.abs(a.x - b.x) + Math.abs(a.y - b.y) : 0 }; }).filter(o => o.a && o.b).sort((p, q) => p.d - q.d);
  for (const { r, a, b } of order) {
    const A = { c: a.c, dir: ports.get(r.pa).dir }, B = { c: b.c, dir: ports.get(r.pb).dir };
    const ai = a.c % NX, aj = (a.c / NX) | 0, bi = b.c % NX, bj = (b.c / NX) | 0; const m = 40;
    let s = astar(A, B, r.net, [Math.max(0, Math.min(ai, bi) - m), Math.max(0, Math.min(aj, bj) - m), Math.min(NX - 1, Math.max(ai, bi) + m), Math.min(NY - 1, Math.max(aj, bj) + m)]);
    if (s < 0) s = astar(A, B, r.net, [0, 0, NX - 1, NY - 1]);
    const pa = ports.get(r.pa), pb = ports.get(r.pb);
    if (s < 0) { out.set(r.id, [{ x: pa.x, y: pa.y }, { x: a.x, y: a.y }, { x: a.x, y: b.y }, { x: b.x, y: b.y }, { x: pb.x, y: pb.y }]); continue; }
    const cells = []; for (let t = s; t >= 0; t = came[t]) cells.push(t);
    cells.reverse();
    const tag = r.net + 1;
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k] >> 2, d = cells[k] & 3; const mark = (arr, cc) => { arr[cc] = arr[cc] && arr[cc] !== tag ? arr[cc] : tag; };
      (d & 1 ? mark(occV, c) : mark(occH, c));
      if (k + 1 < cells.length) { const d2 = cells[k + 1] & 3; (d2 & 1 ? mark(occV, c) : mark(occH, c)); }
      if (r.bundle) { const pi = d & 1 ? 1 : NX; for (const cc of [c - pi, c + pi]) if (cc >= 0 && cc < N) (d & 1 ? mark(occV, cc) : mark(occH, cc)); }
    }
    const pts = [{ x: pa.x, y: pa.y }];
    for (const t of cells) { const c = t >> 2; pts.push({ x: (c % NX + gx0) * G, y: (((c / NX) | 0) + gy0) * G }); }
    pts.push({ x: pb.x, y: pb.y });
    const simp = [pts[0]];
    for (let k = 1; k < pts.length - 1; k++) { const p = simp[simp.length - 1], q = pts[k], n = pts[k + 1]; if ((p.x === q.x && q.x === n.x) || (p.y === q.y && q.y === n.y)) continue; simp.push(q); }
    simp.push(pts[pts.length - 1]); out.set(r.id, simp);
  }
  return out;
}

// manual wire runs: stored per view as the inner corner points; re-attached to the pins wherever the parts are now
function simplifyRoute(pts) {
  const a = []; for (const p of pts) { const q = a[a.length - 1]; if (q && q.x === p.x && q.y === p.y) continue; a.push({ x: p.x, y: p.y }); }
  const out = [a[0]]; for (let k = 1; k < a.length - 1; k++) { const p = out[out.length - 1], q = a[k], n = a[k + 1]; if ((p.x === q.x && q.x === n.x) || (p.y === q.y && q.y === n.y)) continue; out.push(q); }
  if (a.length > 1) out.push(a[a.length - 1]); return out;
}
function attachRoute(pa, flat, pb) {
  const inner = []; for (let i = 0; i + 1 < flat.length; i += 2) inner.push({ x: +flat[i], y: +flat[i + 1] });
  const seq = [{ x: pa.x, y: pa.y }, ...inner, { x: pb.x, y: pb.y }]; const out = [seq[0]];
  for (let i = 1; i < seq.length; i++) {
    const p = out[out.length - 1], q = seq[i];
    if (p.x !== q.x && p.y !== q.y) {
      const prev = out[out.length - 2]; const prevH = !prev || prev.y === p.y;
      const e = i === 1 ? { x: q.x, y: p.y } : i === seq.length - 1 ? { x: p.x, y: q.y } : prevH ? { x: p.x, y: q.y } : { x: q.x, y: p.y };
      out.push(e);
    }
    out.push(q);
  }
  return simplifyRoute(out);
}
// move run i of a route sideways by d; runs touching a pin get a short stub so the wire still leaves the pin straight
function shiftRun(pts, i, d) {
  const P = pts.map(p => ({ x: p.x, y: p.y })), n = P.length, a = P[i], b = P[i + 1], hz = a.y === b.y;
  const sh = p => hz ? { x: p.x, y: p.y + d } : { x: p.x + d, y: p.y };
  const sg = hz ? Math.sign(b.x - a.x) || 1 : Math.sign(b.y - a.y) || 1, st = 2 * G * sg;
  const mid = [];
  if (i === 0) { const s = hz ? { x: a.x + st, y: a.y } : { x: a.x, y: a.y + st }; mid.push(a, s, sh(s)); } else mid.push(sh(a));
  if (i + 1 === n - 1) { const t = hz ? { x: b.x - st, y: b.y } : { x: b.x, y: b.y - st }; mid.push(sh(t), t, b); } else mid.push(sh(b));
  return simplifyRoute(P.slice(0, i).concat(mid, P.slice(i + 2)));
}

// SVG for the placed parts and routed wires
function renderPlaced(m, Ix, vm, shapes, pos, P, routes, selId, noUi, offs) {
  offs = offs || new Map();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const c of vm.comps) { const p = pos.get(c.id), s = shapes.get(c.id); minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x + s.w); maxY = Math.max(maxY, p.y + s.h); }
  for (const pts of routes.values()) for (const q of pts) { minX = Math.min(minX, q.x); minY = Math.min(minY, q.y); maxX = Math.max(maxX, q.x); maxY = Math.max(maxY, q.y); }
  for (const ends of offs.values()) for (const o of Object.values(ends)) { minX = Math.min(minX, o.x0, o.x1); maxX = Math.max(maxX, o.x0, o.x1); }
  const regs = rgOf(m, vm.view);
  for (const r of regs) for (let i = 0; i + 1 < r.pts.length; i += 2) { minX = Math.min(minX, r.pts[i]); maxX = Math.max(maxX, r.pts[i]); minY = Math.min(minY, r.pts[i + 1] - 27); maxY = Math.max(maxY, r.pts[i + 1]); }
  const pad = noUi ? 60 : PAD;
  const OX = snapG(pad - minX), OY = snapG(pad + TOPBAND - minY);
  const W = Math.ceil(maxX - minX + 2 * pad), H = Math.ceil(maxY - minY + 2 * pad + TOPBAND);
  const X = v => v + OX, Y = v => v + OY;
  const used = new Set(); for (const w of vm.wires) { used.add(w.a); if (w.b) used.add(w.b); }
  const o = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Pin-to-pin wiring diagram"><style>${SVG_CSS}</style>`);
  o.push(`<defs><pattern id="grid" width="18" height="18" patternUnits="userSpaceOnUse" x="${OX % 18}" y="${OY % 18}"><path d="M18 0H0V18" fill="none" class="gridl"/></pattern></defs><rect width="${W}" height="${H}" class="paper"/><rect width="${W}" height="${H}" fill="url(#grid)"/>`);
  // regions: visual-only boundaries (enclosures, vehicle zones), drawn under wires and parts
  for (const r of regs) {
    const col = rgCol(r), P2 = []; for (let i = 0; i + 1 < r.pts.length; i += 2) P2.push([X(r.pts[i]), Y(r.pts[i + 1])]);
    const d = 'M' + P2.map(q => q[0] + ' ' + q[1]).join('L') + 'Z', rid = esc(r.id);
    const nm = String(r.name || 'Region').toUpperCase(), tw = Math.ceil(nm.length * 8.6 + 18), an = rgAnchor(r.pts), tx = X(an.x), ty = Y(an.y);
    const ui_ = noUi ? '' : ` data-drag="rgn" data-id="${rid}"`;
    o.push(`<g class="g-region" data-region="${rid}"><path d="${d}" class="rgn${r.fill === false ? ' nofill' : ''}" fill="${col}" stroke="${col}"/>${noUi ? '' : `<path d="${d}" class="rghit"${ui_}><title>${esc(r.name || 'Region')}: drag the edge to move, a corner to reshape, right-click for options</title></path>`}<g class="rgtab"${ui_}><rect x="${tx}" y="${ty - 23}" width="${tw}" height="20" rx="3" fill="${col}"/><text x="${tx + 9}" y="${ty - 9}" class="rglab">${esc(nm)}</text></g>${noUi ? '' : P2.map((q, i) => `<circle cx="${q[0]}" cy="${q[1]}" r="6" class="rgh" stroke="${col}" data-drag="rgv" data-id="${rid}" data-i="${i}"/>`).join('')}</g>`);
  }
  const nW = vm.wires.reduce((t, w) => t + (w.bundle ? w.bundle.wires.length : 1), 0);
  o.push(`<text x="${noUi ? 40 : 24}" y="${noUi ? 40 : 30}" class="colcap">${esc((DG_VIEWS.find(v => v[0] === vm.view) || DG_VIEWS[0])[1].toUpperCase())} · ${vm.comps.filter(c => !c.kind).length} PARTS · ${nW} WIRES</text>`);
  const geo = { comps: new Map(), OX, OY, routes, kgeo: new Map(), regions: new Map(regs.map(r => [r.id, r.pts.slice()])) };
  // ---- wires first, parts on top
  const wireBy = new Map(vm.wires.map(w => [w.id, w]));
  const lineSeg = (pts, col) => {
    const d = pts.map((p, i) => (i ? 'L' : 'M') + X(p.x).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join('');
    const c = col ? (COLOURS[col] || GREY) : GREY;
    return Array.isArray(c) ? [`<path d="${d}" class="case"/>`, `<path d="${d}" stroke="${c[0]}" class="core"/><path d="${d}" stroke="${c[1]}" class="core" stroke-dasharray="7 5"/>`] : [`<path d="${d}" class="case"/>`, `<path d="${d}" stroke="${c}" class="core"/>`];
  };
  const cases = [], cores = [], labels = [], bund = [];
  for (const [id, pts] of routes) {
    const w = wireBy.get(id); if (!w) continue;
    if (w.bundle) {
      const d = pts.map((p, i) => (i ? 'L' : 'M') + X(p.x).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join('');
      bund.push(`<path d="${d}" class="bcase"/><path d="${d}" class="bcore"/>`);
      let best = 0, bi = 0; for (let i = 0; i + 1 < pts.length; i++) { const l = Math.abs(pts[i + 1].x - pts[i].x); if (pts[i].y === pts[i + 1].y && l > best) { best = l; bi = i; } }
      if (best > 90) { const a = pts[bi], b = pts[bi + 1]; const k = Ix.conn.get(w.bundle.ka), q = Ix.conn.get(w.bundle.kb); const cab = [k, q].map(x => x && x.pn).find(x => x && /^(CAB|CPN)\//i.test(x)); labels.push(`<text x="${X((a.x + b.x) / 2)}" y="${Y(a.y) - 9}" class="blab" text-anchor="middle">${esc(w.bundle.wires.length + ' wires' + (cab ? ' · ' + cab : ''))}</text>`); }
      continue;
    }
    const [a, b] = lineSeg(pts, w.colour); cases.push(a); cores.push(b);
    // gauge / colour label on the first long horizontal run leaving a device pin
    if (w.gauge || w.colour) {
      for (const [pid, ps] of [[P.portOf(w, 'a'), pts], [w.b ? P.portOf(w, 'b') : null, [...pts].reverse()]]) {
        if (!pid) continue; const c = P.compOf(w[pid === P.portOf(w, 'a') ? 'a' : 'b']); if (!c || c.kind) continue;
        const p0 = ps[0], p1 = ps[1]; if (!p1 || p0.y !== p1.y) continue;
        const run = Math.abs(p1.x - p0.x); if (run < 70) continue;
        const dir = Math.sign(p1.x - p0.x); const t = [fmtGauge(w), w.colour ? (ABBR[w.colour] || w.colour) : ''].filter(Boolean).join(' ');
        labels.push(`<text x="${X(p0.x) + dir * 14}" y="${Y(p0.y) - 5}" class="wlab" text-anchor="${dir > 0 ? 'start' : 'end'}">${esc(t)}</text>`); break;
      }
    }
  }
  // grounds: stub and earth symbol at the pin
  for (const w of vm.wires) {
    if (w.b) continue; const pid = P.portOf(w, 'a'); const q = P.ports.get(pid); if (!q) continue;
    const x = q.x + q.dir * 2 * G, y = q.y + 2 * G;
    const [a, b] = lineSeg([{ x: q.x, y: q.y }, { x, y: q.y }, { x, y }], w.colour); cases.push(a); cores.push(b);
    cores.push(`<g class="earth"><title>Chassis frame</title><line x1="${X(x) - 10}" y1="${Y(y)}" x2="${X(x) + 10}" y2="${Y(y)}"/><line x1="${X(x) - 6}" y1="${Y(y) + 5}" x2="${X(x) + 6}" y2="${Y(y) + 5}"/><line x1="${X(x) - 2}" y1="${Y(y) + 10}" x2="${X(x) + 2}" y2="${Y(y) + 10}"/></g>`);
  }
  // junction dots: grid points where three or more runs of one net meet
  const netOf = new Map(); { const par = new Map(); const f = x => { if (!par.has(x)) par.set(x, x); while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; }; for (const w of vm.wires) if (w.b && !w.bundle) par.set(f(w.a), f(w.b)); for (const w of vm.wires) if (!w.bundle) netOf.set(w.id, f(w.a)); }
  const deg = new Map();
  for (const [id, pts] of routes) {
    const w = wireBy.get(id); if (!w || w.bundle) continue; const n = netOf.get(id); const seen = new Set();
    for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1]; const dx = Math.sign(b.x - a.x) * G, dy = Math.sign(b.y - a.y) * G; let x = a.x, y = a.y; const L = Math.round((Math.abs(b.x - a.x) + Math.abs(b.y - a.y)) / G);
      for (let k = 0; k < L; k++) { const e1 = `${n}|${x},${y}|${dx},${dy}`, e2 = `${n}|${x + dx},${y + dy}|${-dx},${-dy}`; if (!seen.has(e1)) { seen.add(e1); deg.set(`${n}|${x},${y}`, (deg.get(`${n}|${x},${y}`) || new Set()).add(`${dx},${dy}`)); deg.set(`${n}|${x + dx},${y + dy}`, (deg.get(`${n}|${x + dx},${y + dy}`) || new Set()).add(`${-dx},${-dy}`)); } x += dx; y += dy; } }
  }
  const dots = []; for (const [k, s] of deg) if (s.size >= 3) { const [x, y] = k.split('|')[1].split(',').map(Number); dots.push(`<circle cx="${X(x)}" cy="${Y(y)}" r="4" class="dot"/>`); }
  const hits = [];
  if (!noUi) for (const [id, pts] of routes) for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1]; if ((a.x === b.x) === (a.y === b.y)) continue; const hz = a.y === b.y;
    hits.push(`<path d="M${X(a.x)} ${Y(a.y)}L${X(b.x)} ${Y(b.y)}" class="whit ${hz ? 'wh' : 'wv'}" data-drag="seg" data-id="${esc(id)}" data-seg="${i}"><title>Drag to move this run · double-click to re-route the wire automatically</title></path>`);
  }
  // to / from labels: the wire is drawn as a short stub at each end with a tag naming the other end
  const tags = [];
  for (const [id, ends] of offs) {
    const w = wireBy.get(id); if (!w) continue;
    const cc = w.bundle ? '#607D8B' : (() => { const c = w.colour ? COLOURS[w.colour] : null; const v = Array.isArray(c) ? c[0] : c; return !v ? '#607D8B' : /^#f[a-f0-9]{5}$/i.test(v) ? '#9E9E9E' : v; })();
    for (const e of ['a', 'b']) {
      const o = ends[e]; if (!o) continue; const d = o.q.dir;
      const stub = [{ x: o.q.x, y: o.y }, { x: o.x0, y: o.y }];
      if (w.bundle) { const dd = stub.map((p, i) => (i ? 'L' : 'M') + X(p.x) + ' ' + Y(p.y)).join(''); bund.push(`<path d="${dd}" class="bcase"/><path d="${dd}" class="bcore"/>`); }
      else { const [a, b] = lineSeg(stub, w.colour); cases.push(a); cores.push(b); }
      const xa = X(o.x0), xb = X(o.x1), y = Y(o.y), tip = d * 7;
      const ptsT = [[xa, y - 8], [xb - tip, y - 8], [xb, y], [xb - tip, y + 8], [xa, y + 8]].map(p => p.join(',')).join(' ');
      tags.push(`<g class="offref" data-off="${esc(id)}" data-end="${e}"><title>${esc(o.tip)}</title><polygon points="${ptsT}" class="offtag" stroke="${cc}"/><text x="${((xa + xb - tip) / 2).toFixed(1)}" y="${y + 3.5}" class="offt" text-anchor="middle">${esc(o.t)}</text></g>`);
    }
  }
  o.push(bund.join(''), cases.join(''), cores.join(''), dots.join(''), labels.join(''), hits.join(''), tags.join(''));
  // ---- parts
  for (const c of vm.comps) {
    const s = shapes.get(c.id), p = pos.get(c.id);
    const x0 = X(p.x), y0 = Y(p.y), x1 = x0 + s.w, y1 = y0 + s.h;
    geo.comps.set(c.id, { x0, y0, x1, y1, link: !!c.kind, nat: s.nat });
    const g = [];
    const sel = c.id === selId ? ' sel' : '';
    if (s.kind === 'splice') {
      const mine = [...P.ports.values()].filter(q => q.cid === c.id); const cxp = x0 + s.w / 2;
      const ys = mine.map(q => Y(q.y)); const ya = ys.length ? Math.min(...ys) : y0 + 9, yb = ys.length ? Math.max(...ys) : y1 - 9;
      g.push(`<g class="g-comp${sel}" data-comp="${esc(c.id)}"><title>${esc(c.name + (c.label ? ' – ' + c.label : ''))}</title><rect x="${x0 - 6}" y="${y0 - 20}" width="${s.w + 12}" height="${s.h + 26}" rx="4" class="comp inl"/><text x="${cxp}" y="${ya - 13}" class="ititle" text-anchor="middle">${esc(c.name)}</text></g>`);
      for (const q of mine) g.push(`<line x1="${X(q.x)}" y1="${Y(q.y)}" x2="${cxp}" y2="${Y(q.y)}" class="spbar"/>`);
      g.push(`<rect x="${cxp - 4.5}" y="${ya - 7}" width="9" height="${yb - ya + 14}" rx="4.5" class="spdot"/>`);
      const k = (Ix.connsOf.get(c.id) || [])[0]; if (k && k.pn) g.push(`<text x="${cxp}" y="${yb + 22}" class="cacc" text-anchor="middle">${esc(k.pn)}</text>`);
      if (!noUi) g.push(`<rect x="${x0 - 6}" y="${y0 - 20}" width="${s.w + 12}" height="${s.h + 26}" class="ghandle" data-drag="comp" data-id="${esc(c.id)}" data-comp="${esc(c.id)}"><title>Drag to move ${esc(c.name)}</title></rect>`);
    } else if (s.kind === 'inline') {
      g.push(`<g class="g-comp${sel}" data-comp="${esc(c.id)}"><title>${esc(c.name + (c.label ? ' – ' + c.label : ''))}</title><rect x="${x0 - 5}" y="${y0 - 3}" width="${s.w + 10}" height="${s.h + 6}" rx="4" class="comp inl"/><text x="${x0 + s.w / 2}" y="${y0 + 13}" class="ititle" text-anchor="middle">${esc(c.name)}</text></g>`);
      const halves = s.aLeft ? [s.A, s.B] : [s.B, s.A]; const ty = y0 + IKH, h = IHD + ROW * Math.max(1, s.rows.length), hw = s.hw;
      halves.forEach((k, hi) => {
        if (!k) return; const hx = x0 + hi * hw; const tbc = !k.pn || /^tbc$/i.test(k.pn.trim());
        g.push(`<rect x="${hx}" y="${ty}" width="${hw}" height="${h}" rx="2" class="conn"/><rect x="${hx}" y="${ty}" width="${hw}" height="${IHD - 4}" rx="2" class="chdr"/>`);
        g.push(`<text x="${hx + hw / 2}" y="${ty + 14}" class="cpn${tbc ? ' tbc' : ''}" text-anchor="middle">${esc(tbc ? 'P/N TBC' : k.pn)}</text><text x="${hx + hw / 2}" y="${ty + 27}" class="cacc" text-anchor="middle">${esc([k.name, k.contact].filter(Boolean).join(' · '))}</text>`);
        s.rows.forEach((pa, i) => {
          const pp = k === s.A ? pa : Ix.pin.get(pa.twin); const py = ty + IHD + ROW * i;
          if (i % 2) g.push(`<rect x="${hx + 1}" y="${py}" width="${hw - 2}" height="${ROW}" class="zebra"/>`);
          g.push(`<text x="${hx + hw / 2}" y="${py + 12.5}" class="pnum" text-anchor="middle">${pa.signal ? `<title>${esc(pa.signal)}</title>` : ''}${esc(pa.pin)}</text>`);
          const ex = hi === 1 ? hx + hw : hx; const on = pp && used.has(pp.id);
          g.push(`<rect x="${ex - 3.5}" y="${py + ROW / 2 - 3.5}" width="7" height="7" class="term${on ? ' on' : ''}"/>`);
        });
      });
      const jx = x0 + hw; g.push(`<line x1="${jx}" y1="${ty}" x2="${jx}" y2="${ty + h}" class="mate"/>`);
      const gm = halves[0] && halves[0].gender === 'M' ? 1 : (halves[1] && halves[1].gender === 'M') ? -1 : 0;
      if (gm) s.rows.forEach((pp, i) => { const cy = ty + IHD + ROW * i + ROW / 2; g.push(`<path d="M${jx - 6 * gm} ${cy - 4}L${jx + 3 * gm} ${cy}L${jx - 6 * gm} ${cy + 4}Z" class="mtri"/>`); });
      if (!noUi) g.push(`<rect x="${x0 - 5}" y="${y0 - 3}" width="${s.w + 10}" height="${IKH + 2}" class="ghandle" data-drag="comp" data-id="${esc(c.id)}" data-comp="${esc(c.id)}"><title>Drag to move ${esc(c.name)}</title></rect>`);
    } else {
      const lab = (() => { if (!c.label) return ''; const room = Math.floor((s.w - 40 - c.name.length * 9.2) / 6.3); if (room < 4) return ''; const t = c.label.length > room ? c.label.slice(0, room - 1) + '…' : c.label; return `<text x="${x1 - 12}" y="${y0 + 22}" class="csub" text-anchor="end">${esc(t)}<title>${esc(c.label)}</title></text>`; })();
      g.push(`<g class="g-comp${sel}" data-comp="${esc(c.id)}"><rect x="${x0}" y="${y0}" width="${s.w}" height="${s.h}" rx="6" class="comp${c.optOut ? ' opt' : ''}"/><text x="${x0 + 12}" y="${y0 + 22}" class="ctitle">${esc(c.name)}</text>${lab}</g>`);
      const kw = s.w - 2 * KPAD;
      for (const cn of s.conns || []) {
        const k = cn.k, kx = x0 + KPAD, ky = y0 + cn.y, h = CHDR + ROW * cn.ps.length; const tbc = !k.pn || /^tbc$/i.test(k.pn.trim());
        geo.kgeo.set(k.id, { x: kx, y: ky, w: s.w - 2 * KPAD, h, gap: cn.gap, cid: c.id });
        g.push(`<rect x="${kx}" y="${ky}" width="${kw}" height="${h}" rx="3" class="conn"/><rect x="${kx}" y="${ky}" width="${kw}" height="${CHDR - 2}" rx="3" class="chdr"/>`);
        g.push(`<text x="${kx + 8}" y="${ky + 14}" class="cname">${esc(k.name)}</text><text x="${kx + kw - 8}" y="${ky + 14}" class="cpn${tbc ? ' tbc' : ''}" text-anchor="end">${esc(tbc ? 'P/N TBC' : k.pn)}</text>`);
        const acc = [k.contact && 'contact ' + k.contact, k.accessory && 'acc ' + k.accessory].filter(Boolean).join('   ');
        if (acc) g.push(`<text x="${kx + 8}" y="${ky + 28}" class="cacc">${esc(acc)}</text>`);
        cn.ps.forEach((pp, i) => {
          const py = ky + CHDR + ROW * i, sd = s.side.get(pp.id) === 'E' ? 'R' : 'L', on = used.has(pp.id);
          if (i % 2) g.push(`<rect x="${kx + 1}" y="${py}" width="${kw - 2}" height="${ROW}" class="zebra"/>`);
          if (pp.cable) g.push(`<text x="${sd === 'R' ? kx + kw - 13 : kx + 13}" y="${py + 12.5}" class="pnum" text-anchor="${sd === 'R' ? 'end' : 'start'}">${esc(pp.pin)}</text><text x="${sd === 'R' ? kx + 10 : kx + kw - 10}" y="${py + 12.5}" class="psig cab" text-anchor="${sd === 'R' ? 'start' : 'end'}">${esc(pp.signal)}</text>`);
          else {
            g.push(`<text x="${sd === 'R' ? kx + kw - 13 : kx + 13}" y="${py + 12.5}" class="pnum" text-anchor="middle">${esc(pp.pin)}</text><text x="${sd === 'R' ? kx + 10 : kx + 30}" y="${py + 12.5}" class="psig${on ? '' : ' off'}">${esc(pp.signal)}</text>`);
            if (!on && pp.signal && pp.signal.toUpperCase() !== 'NC') g.push(`<text x="${sd === 'R' ? kx + kw - 30 : kx + kw - 10}" y="${py + 12.5}" class="ptag" text-anchor="end">open</text>`);
          }
          const ex = sd === 'R' ? x1 : x0;
          if (on) g.push(`<line x1="${sd === 'R' ? kx + kw : kx}" y1="${py + ROW / 2}" x2="${ex}" y2="${py + ROW / 2}" stroke="#1b2126" stroke-width="1.4"/>`);
          g.push(`<rect x="${ex - 3.5}" y="${py + ROW / 2 - 3.5}" width="7" height="7" class="term${on ? ' on' : ''}"/>`);
        });
      }
      if (!noUi) {
        g.push(`<rect x="${x0}" y="${y0}" width="${s.w}" height="${KHDR - 4}" class="ghandle" data-drag="comp" data-id="${esc(c.id)}" data-comp="${esc(c.id)}"><title>Drag to move ${esc(c.name)}</title></rect>`);
        for (const cn of s.conns || []) g.push(`<rect x="${x0 + KPAD}" y="${y0 + cn.y}" width="${s.w - 2 * KPAD}" height="${CHDR - 2}" class="khandle" data-drag="kgap" data-id="${esc(cn.k.id)}" data-comp="${esc(c.id)}"><title>Drag up or down to move connector ${esc(cn.k.name)}</title></rect>`);
        g.push(`<path d="M${x0 + s.w / 2 - 14} ${y1 - 4}H${x0 + s.w / 2 + 14}M${x0 + s.w / 2 - 8} ${y1 - 7.5}H${x0 + s.w / 2 + 8}" class="grip"/><rect x="${x0}" y="${y1 - 6}" width="${s.w}" height="12" class="hresize" data-drag="hres" data-id="${esc(c.id)}" data-comp="${esc(c.id)}"><title>Drag to change the height of ${esc(c.name)}</title></rect>`);
      }
    }
    o.push(`<g class="cbox" data-cid="${esc(c.id)}">${g.join('')}</g>`);
  }
  o.push('</svg>');
  return { W, H, svg: o.join(''), geo };
}

const dgCache = { key: null, routes: null, prev: new Map() };
// positions of the parts in this view: stored ones plus automatic places for parts that have none
function storedPos(vm) { const pos = new Map(); for (const c of vm.comps) { const p = c.dgPos && c.dgPos[vm.view]; if (p && isFinite(+p.x) && isFinite(+p.y)) pos.set(c.id, { x: +p.x, y: +p.y }); } return pos; }
async function viewState(m, opts) {
  const Ix = index(m); const vm = viewModel(m, Ix, opts);
  const shapes = new Map(vm.comps.map(c => [c.id, compShape(c, Ix, vm)]));
  return { Ix, vm, shapes, pos: storedPos(vm) };
}
async function autoDiagram(m, selId, opts) {
  const empty = t => { const W = 760, H = 260; return { W, H, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><style>${SVG_CSS}</style><rect width="${W}" height="${H}" class="paper"/><text x="40" y="120" class="emptyt">${t}</text></svg>`, geo: { comps: new Map(), OX: 0, OY: 0 } }; };
  if (!m.components.length) return empty('No components yet. Import your Excel sheet or add a component to start the diagram.');
  const { Ix, vm, shapes, pos } = await viewState(m, opts);
  if (!vm.comps.length) return empty('Nothing in this view yet.');
  let placed = null;
  if (vm.comps.some(c => !pos.has(c.id))) {
    const gl = await globalLayout(vm, Ix, shapes, pos.size ? pos : null);
    placed = placeNew(vm, Ix, shapes, pos, gl); for (const [id, p] of placed) pos.set(id, p);
  }
  const P = placePorts(vm, Ix, shapes, pos);
  const boxes = vm.comps.map(c => { const p = pos.get(c.id), s = shapes.get(c.id); return c.kind === 'splice' ? [p.x + 9, p.y, p.x + s.w - 9, p.y + s.h] : [p.x, p.y, p.x + s.w, p.y + s.h]; });
  const netPar = new Map(); const f = x => { if (!netPar.has(x)) netPar.set(x, x); while (netPar.get(x) !== x) { netPar.set(x, netPar.get(netPar.get(x))); x = netPar.get(x); } return x; };
  for (const w of vm.wires) if (w.b && !w.bundle) netPar.set(f(w.a), f(w.b));
  const netId = new Map(); const nid = k => { if (!netId.has(k)) netId.set(k, netId.size + 1); return netId.get(k); };
  const list = vm.wires.filter(w => w.b).map(w => ({ id: w.id, pa: P.portOf(w, 'a'), pb: P.portOf(w, 'b'), net: nid(w.bundle ? w.id : f(w.a)), bundle: !!w.bundle })).filter(r => P.ports.has(r.pa) && P.ports.has(r.pb));
  const grounds = vm.wires.filter(w => !w.b).map(w => ({ id: w.id, pa: P.portOf(w, 'a'), net: nid(f(w.a)) })).filter(r => P.ports.has(r.pa));
  // wires shown as to / from labels in this view are not routed; their tags are kept clear by the router
  const OFF = new Set(((m.dgOff || {})[vm.view]) || []); const offs = new Map(), offBoxes = [];
  const wById = new Map(vm.wires.map(w => [w.id, w]));
  const endTxt = pid => { const s = String(pid); if (s.includes('@')) { const k = Ix.conn.get(s.split('@')[1]); const c = k && Ix.comp.get(k.compId); return `${c ? c.name : '?'} ${k ? k.name : ''}`; } const p = Ix.pin.get(s); if (!p) return '?'; const k = Ix.conn.get(p.connId), c = Ix.comp.get(k.compId); return c && c.kind === 'splice' ? c.name : Ix.pinLabel(s); };
  for (const r of list) {
    if (!OFF.has(r.id)) continue; const w = wById.get(r.id); const ends = {};
    const info = w.bundle ? `cable · ${w.bundle.wires.length} wires` : [w.colour, w.gauge ? fmtGauge(w) : ''].filter(Boolean).join(' · ');
    for (const [e, port, mine, other] of [['a', r.pa, w.a, w.b], ['b', r.pb, w.b, w.a]]) {
      const q = P.ports.get(port); const t = (e === 'a' ? '→ ' : '← ') + endTxt(other); const tw = Math.ceil((t.length * 6.1 + 22) / G) * G;
      const x0 = q.x + q.dir * 2 * G, x1 = x0 + q.dir * tw;
      ends[e] = { q, t, x0, x1, y: q.y, tip: `${endTxt(mine)} ${e === 'a' ? 'to' : 'from'} ${endTxt(other)}${info ? ' · ' + info : ''}\nClick: go to the other end · right-click: options` };
      offBoxes.push([Math.min(x0, x1), q.y - 4, Math.max(x0, x1), q.y + 4]);
    }
    offs.set(r.id, ends);
  }
  const listR = list.filter(r => !offs.has(r.id));
  const VR = (m.dgRoutes && m.dgRoutes[vm.view]) || {}; const fixed = new Map();
  for (const r of listR) { const f = VR[r.id]; if (Array.isArray(f) && f.length >= 2) fixed.set(r.id, attachRoute(P.ports.get(r.pa), f, P.ports.get(r.pb))); }
  const key = JSON.stringify([boxes, [...P.ports].map(([id, q]) => [id, q.x, q.y, q.dir]), list.map(r => [r.id, r.pa, r.pb, r.net]), grounds.map(r => r.pa), [...fixed], [...offs.keys()], offBoxes]);
  let routes;
  if (dgCache.key === key) routes = dgCache.routes;
  else { routes = routeWires(boxes.concat(offBoxes), P.ports, listR, grounds, fixed); dgCache.key = key; dgCache.routes = routes; }
  const out = renderPlaced(m, Ix, vm, shapes, pos, P, routes, selId, opts.noUi, offs);
  out.placed = placed; out.view = vm.view;
  return out;
}
// Arrange: 'global' = automatic layout of the whole view, 'local' = tidy the current arrangement
async function arrangePositions(m, opts, kind) {
  const { Ix, vm, shapes, pos } = await viewState(m, opts);
  if (!vm.comps.length) return new Map();
  if (kind === 'global') return globalLayout(vm, Ix, shapes, pos.size ? pos : null);
  if (vm.comps.some(c => !pos.has(c.id))) { const gl = await globalLayout(vm, Ix, shapes, pos.size ? pos : null); for (const [id, p] of placeNew(vm, Ix, shapes, pos, gl)) pos.set(id, p); }
  placePorts(vm, Ix, shapes, pos); // splice heights depend on their wires
  return tidyLayout(vm, Ix, shapes, pos);
}
