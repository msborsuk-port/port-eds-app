'use strict';
/* ---- drawing builder: the same primitives give an SVG (preview, PNG, PDF) and draw.io cells ---- */
const SH = { INK: '#1B2126', MUTED: '#5F6B76', LINE: '#37474F', ACC: '#0E6A8C', HEAD: '#546E7A', GRID: '#D5DCE0', ALT: '#F4F7F8', HFILL: '#E3EBEF' };
const xe = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
class Sheet {
  constructor(name, pid) { this.name = name; this.pid = pid; this.cells = []; this.prev = []; this.n = 0; }
  nid(p) { return `${this.pid}_${p}${++this.n}`; }
  rect(x, y, w, h, o = {}) {
    const { fill = '#FFFFFF', stroke = SH.LINE, sw = 1.2, rx = 0, dash = false } = o; const i = this.nid('r');
    this.cells.push(`<mxCell id="${i}" value="" style="rounded=${rx ? 1 : 0};arcSize=${rx};whiteSpace=wrap;html=1;fillColor=${fill};strokeColor=${stroke};strokeWidth=${sw};${dash ? 'dashed=1;dashPattern=6 4;' : ''}" vertex="1" parent="1"><mxGeometry x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" as="geometry"/></mxCell>`);
    this.prev.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx ? Math.min(w, h) * rx / 100 : 0}" fill="${fill}" stroke="${stroke}" stroke-width="${stroke === 'none' ? 0 : sw}"${dash ? ' stroke-dasharray="6 4"' : ''}/>`);
  }
  text(x, y, w, h, lines, o = {}) {
    const { align = 'left', valign = 'middle' } = o; const i = this.nid('t');
    const html = lines.map(([t, s, c, b]) => `<span style="font-size:${s}px;color:${c};${b ? 'font-weight:bold;' : ''}">${xe(t)}</span>`).join('<br>');
    this.cells.push(`<mxCell id="${i}" value="${xe(html)}" style="text;html=1;whiteSpace=wrap;align=${align};verticalAlign=${valign};fontFamily=Helvetica;spacing=0;overflow=hidden;" vertex="1" parent="1"><mxGeometry x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" as="geometry"/></mxCell>`);
    const tot = lines.reduce((t, l) => t + l[1] * 1.25, 0); let yy = valign === 'middle' ? y + (h - tot) / 2 : y;
    const ax = align === 'left' ? x : align === 'center' ? x + w / 2 : x + w, anc = align === 'left' ? 'start' : align === 'center' ? 'middle' : 'end';
    for (const [t, s, c, b] of lines) { yy += s * 1.25; this.prev.push(`<text x="${ax.toFixed(1)}" y="${(yy - s * 0.28).toFixed(1)}" font-size="${s}" fill="${c}" text-anchor="${anc}"${b ? ' font-weight="700"' : ''}>${xe(t)}</text>`); }
  }
  line(pts, col, o = {}) {
    const { sw = 2, dash = false, label = '', lpos = 0, loff = [0, -9], lcol = null, lsize = 10 } = o; const i = this.nid('e');
    const mid = pts.slice(1, -1).map(p => `<mxPoint x="${p[0].toFixed(1)}" y="${p[1].toFixed(1)}"/>`).join('');
    this.cells.push(`<mxCell id="${i}" value="${xe(label)}" style="edgeStyle=none;rounded=0;html=1;endArrow=none;endFill=0;strokeColor=${col};strokeWidth=${sw};fontFamily=Helvetica;fontSize=${lsize};fontStyle=1;fontColor=${lcol || col};labelBackgroundColor=#FFFFFF;${dash ? 'dashed=1;dashPattern=6 4;' : ''}" edge="1" parent="1"><mxGeometry x="${lpos}" y="0" relative="1" as="geometry"><mxPoint x="${pts[0][0].toFixed(1)}" y="${pts[0][1].toFixed(1)}" as="sourcePoint"/><mxPoint x="${pts[pts.length - 1][0].toFixed(1)}" y="${pts[pts.length - 1][1].toFixed(1)}" as="targetPoint"/>${mid ? `<Array as="points">${mid}</Array>` : ''}${label ? `<mxPoint x="${loff[0]}" y="${loff[1]}" as="offset"/>` : ''}</mxGeometry></mxCell>`);
    this.prev.push(`<path d="${pts.map((p, k) => (k ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('')}" fill="none" stroke="${col}" stroke-width="${sw}"${dash ? ' stroke-dasharray="6 4"' : ''}/>`);
    if (label) {
      const L = []; for (let k = 0; k + 1 < pts.length; k++) L.push(Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]));
      let t = (lpos + 1) / 2 * L.reduce((a, b) => a + b, 0), px = pts[0][0], py = pts[0][1];
      for (let k = 0; k < L.length; k++) { if (t <= L[k] || k === L.length - 1) { const f = L[k] ? t / L[k] : 0; px = pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f; py = pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f; break; } t -= L[k]; }
      px += loff[0]; py += loff[1]; const tw = label.length * lsize * 0.6 + 8;
      this.prev.push(`<rect x="${(px - tw / 2).toFixed(1)}" y="${(py - lsize * 0.8).toFixed(1)}" width="${tw.toFixed(1)}" height="${(lsize * 1.5).toFixed(1)}" fill="#FFFFFF"/><text x="${px.toFixed(1)}" y="${(py + lsize * 0.35).toFixed(1)}" text-anchor="middle" font-size="${lsize}" font-weight="700" fill="${lcol || col}">${xe(label)}</text>`);
    }
  }
  dot(cx, cy, r, fill) {
    const i = this.nid('o');
    this.cells.push(`<mxCell id="${i}" value="" style="ellipse;whiteSpace=wrap;html=1;fillColor=${fill};strokeColor=${fill};" vertex="1" parent="1"><mxGeometry x="${(cx - r).toFixed(1)}" y="${(cy - r).toFixed(1)}" width="${2 * r}" height="${2 * r}" as="geometry"/></mxCell>`);
    this.prev.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${fill}"/>`);
  }
  earth(x, y) { for (const [dx, dy] of [[12, 0], [7, 5], [2, 10]]) this.line([[x - dx, y + dy], [x + dx, y + dy]], SH.INK, { sw: 1.8 }); }
  table(x, y, cols, rows, o = {}) {
    const { title = '', sub = '', rh = 21, hh = 20, fs = 10 } = o; const w = cols.reduce((t, c) => t + c[1], 0); let yy = y;
    if (title) { this.rect(x, yy, w, 28, { fill: SH.HFILL, stroke: SH.GRID, sw: 1 }); this.text(x + 8, yy, w - 16, 28, [[title, 12, SH.INK, true]]); if (sub) this.text(x + 8, yy, w - 16, 28, [[sub, 9.5, SH.MUTED, false]], { align: 'right' }); yy += 28; }
    this.rect(x, yy, w, hh, { stroke: SH.GRID, sw: 1 }); let xx = x;
    for (const [n, cw] of cols) { this.text(xx + 6, yy, cw - 8, hh, [[n, 9, SH.HEAD, true]]); xx += cw; } yy += hh;
    rows.forEach((row, r) => {
      this.rect(x, yy, w, rh, { fill: r % 2 ? SH.ALT : '#FFFFFF', stroke: SH.GRID, sw: 0.8 }); xx = x;
      cols.forEach(([n, cw], ci) => {
        const v = row[ci];
        if (v && typeof v === 'object' && v.sw) { const hx = v.sw; const sw = 20 / Math.max(1, hx.length); hx.forEach((c, k) => this.rect(xx + 6 + k * sw, yy + rh / 2 - 4, sw, 8, { fill: c, stroke: 'none', sw: 0 })); if (hx.length) this.rect(xx + 6, yy + rh / 2 - 4, 20, 8, { fill: 'none', stroke: '#2A2F35', sw: 0.8 }); this.text(xx + 32, yy, cw - 36, rh, [[v.t, fs, SH.INK, false]]); }
        else { const b = v && typeof v === 'object' && 'b' in v; const t = b ? v.b : (v ?? ''); this.text(xx + 6, yy, cw - 8, rh, [[String(t), fs, (t === 'TBC' || t === '—') ? SH.MUTED : SH.INK, b]]); }
        xx += cw;
      });
      yy += rh;
    });
    this.rect(x, y, w, yy - y, { fill: 'none', stroke: SH.GRID, sw: 1.2 });
    return yy;
  }
  xml(W, H) { return `<diagram name="${xe(this.name)}" id="${this.pid}"><mxGraphModel dx="1600" dy="1000" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="${W}" pageHeight="${H}" background="#FFFFFF" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/>${this.cells.join('')}</root></mxGraphModel></diagram>`; }
  svg(W, H) { return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Helvetica, Arial, sans-serif"><rect width="${W}" height="${H}" fill="#FFFFFF"/>${this.prev.join('')}</svg>`; }
}
const swatchOf = col => { if (!col) return { sw: [], t: 'TBC' }; const c = COLOURS[col]; return { sw: c ? (Array.isArray(c) ? c : [c]) : ['#BDBDBD'], t: col }; };
const wireStroke = col => { const c = col ? COLOURS[col] : null; const v = Array.isArray(c) ? c[1] : c; return !v ? '#607D8B' : (/^#f[a-f0-9]{5}$/i.test(v) && v.toLowerCase() > '#f0') ? '#9E9E9E' : v; };
function titleBlock(S, x, y, rows) {
  const TW = 560; S.rect(x, y, TW, 26 * rows.length, { stroke: SH.LINE, sw: 1.5 });
  rows.forEach(([a, b], i) => { const yy = y + 26 * i; if (i) S.line([[x, yy], [x + TW, yy]], '#CFD8DC', { sw: 1 }); S.text(x + 10, yy, 110, 26, [[a.toUpperCase(), 10, SH.HEAD, true]]); S.text(x + 120, yy, TW - 130, 26, [[b, 12, SH.INK, false]]); });
  return y + 26 * rows.length;
}
const SHEET_W = 1720, SX = 40, SCW = 1640;
function harnessSheet(m, h, opts = {}) {
  const Ix = index(m); const lib = partsIndex(m); const D = harnessData(m, Ix, h, lib);
  const S = new Sheet(`${h.code} ${h.name}`, 'pg' + h.id.replace(/[^a-z0-9]/gi, ''));
  const date = opts.date || new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  S.text(SX, 20, 1300, 32, [[`${h.code} · ${h.name}`, 24, SH.INK, true]]);
  const nC = D.conns.filter(x => x.n.kind === 'conn').length, nS = D.conns.length - nC;
  S.text(SX, 54, 1500, 20, [[`${D.rows.length} wires · ${nC} connectors${nS ? ` · ${nS} splices` : ''}${D.ringN ? ` · ${D.ringN} ground ring${D.ringN > 1 ? 's' : ''}` : ''} · lengths in mm, cut length includes ${+h.allowance || 0} mm per end`, 12, SH.MUTED, false]]);
  // ---- layout tree
  const T = D.topo; const kids = new Map(); for (const n of T.nodes.values()) if (n.parent) { if (!kids.has(n.parent)) kids.set(n.parent, []); kids.get(n.parent).push(n.id); }
  for (const a of kids.values()) a.sort((p, q) => { const A = T.nodes.get(p), B = T.nodes.get(q); return (A.kind === 'bo') - (B.kind === 'bo') || natKey(A.label).localeCompare(natKey(B.label)); });
  const BW = 270, BH = 58, SLOT = 80, COLW = 360, SPGAP = 78; const posN = new Map(); let slot = 0; let maxD = 0;
  const pass = id => { const n = T.nodes.get(id); return n && n.kind === 'splice' && n.parent && (kids.get(id) || []).length === 1; };
  const chainIn = new Map(); // depth -> longest run of on-bundle splices arriving there
  const place = (id, d, run) => {
    if (pass(id)) { place(kids.get(id)[0], d, run + 1); posN.set(id, { pass: true }); return; }
    maxD = Math.max(maxD, d); chainIn.set(d, Math.max(chainIn.get(d) || 0, run));
    const ch = kids.get(id) || []; if (!ch.length) { posN.set(id, { d, y: slot++ * SLOT }); return; }
    ch.forEach(c => place(c, d + 1, 0)); const ys = ch.map(c => { let t = c; while (pass(t)) t = kids.get(t)[0]; return posN.get(t).y; }); posN.set(id, { d, y: (Math.min(...ys) + Math.max(...ys)) / 2 });
  };
  if (T.root) place(T.root, 0, 0);
  const LY = 100, layH = Math.max(170, slot * SLOT + 70);
  let colw = COLW, spg = SPGAP; const need = () => { let t = 0; for (let d = 1; d <= maxD; d++) t += colw + spg * (chainIn.get(d) || 0); return t; };
  while (need() > SCW - 60 - BW && colw > 150) colw -= 10; while (need() > SCW - 60 - BW && spg > 40) spg -= 4;
  const xAt = []; xAt[0] = SX + 20; for (let d = 1; d <= maxD; d++) xAt[d] = xAt[d - 1] + colw + spg * (chainIn.get(d) || 0);
  S.rect(SX - 20, LY, SCW + 40, layH, { fill: '#F7F9FA', stroke: '#CFD8DC', sw: 1, rx: 1, dash: true });
  S.text(SX - 4, LY + 6, 1100, 18, [['HARNESS LAYOUT · not to scale · segment lengths in mm to the connector backshell / ring centre / breakout', 10.5, SH.HEAD, true]]);
  const top = LY + 50; const geo = new Map();
  for (const [id, p] of posN) { if (p.pass) continue; const n = T.nodes.get(id); const x = xAt[p.d], y = top + p.y + BH / 2; geo.set(id, { x, y, n }); }
  // segments first
  for (const [id, g] of geo) {
    const n = g.n; if (!n.parent) continue;
    const chain = []; let pid = n.parent; while (pid && posN.get(pid) && posN.get(pid).pass) { chain.unshift(pid); pid = T.nodes.get(pid).parent; }
    const P = geo.get(pid); if (!P) continue;
    const pout = P.n.kind === 'conn' ? [P.x + BW, P.y] : P.n.kind === 'ring' ? [P.x + 200, P.y] : [P.x + 10, P.y];
    const cin = [g.x, g.y];
    const pts = Math.abs(pout[1] - cin[1]) < 1 ? [pout, cin] : [pout, [pout[0] + 40, cin[1]], cin];
    const lab = x => x.len === '' ? 'L = TBC' : 'L = ' + x.len;
    if (!chain.length) S.line(pts, '#37474F', { sw: 5, label: lab(n), lpos: pts.length > 2 ? 0.5 : 0, loff: [0, -13], lcol: SH.INK });
    else {
      // splices on the bundle: evenly along the last straight run, each sub-run labelled with its own length
      S.line(pts, '#37474F', { sw: 5 });
      const x1 = pts[pts.length - 2][0], x2 = cin[0], yy = cin[1], k = chain.length;
      const xs = chain.map((_, i) => x1 + (x2 - x1) * (i + 1) / (k + 1));
      const stops = [x1].concat(xs, [x2]); const segN = chain.map(id => T.nodes.get(id)).concat([n]);
      segN.forEach((sn, i) => { const mx = (stops[i] + stops[i + 1]) / 2; const t = lab(sn); const tw = t.length * 6 + 8; S.rect(mx - tw / 2, yy - 21, tw, 15, { fill: '#FFFFFF', stroke: 'none', sw: 0 }); S.text(mx - tw / 2, yy - 21, tw, 15, [[t, 9.5, SH.INK, true]], { align: 'center' }); if (sn.cover) S.text(mx - 60, yy + 6, 120, 13, [[sn.cover, 8.5, SH.MUTED, false]], { align: 'center' }); });
      chain.forEach((id, i) => { const sn = T.nodes.get(id); S.rect(xs[i] - 6, yy - 13, 12, 26, { fill: '#263238', stroke: '#263238', sw: 1, rx: 40 }); S.text(xs[i] - 30, yy + 14, 60, 14, [[sn.label, 10, SH.INK, true]], { align: 'center' }); });
    }
    if (n.cover && !chain.length) S.text(cin[0] - 200, cin[1] + 5, 180, 14, [[n.cover, 9, SH.MUTED, false]], { align: 'right' });
  }
  for (const [id, g] of geo) {
    const n = g.n;
    if (n.kind === 'conn') { S.rect(g.x, g.y - BH / 2, BW, BH, { stroke: SH.ACC, sw: 1.5 }); S.rect(id === T.root ? g.x : g.x + BW - 8, g.y - BH / 2, 8, BH, { fill: SH.ACC, stroke: 'none', sw: 0 }); const c = Ix.comp.get(n.k.compId); S.text(g.x + (id === T.root ? 18 : 10), g.y - BH / 2, BW - 30, BH, [[n.label, 13, SH.INK, true], [n.sub, 10.5, isTbc(n.k.pn) ? '#A85A07' : SH.INK, false], [c.kind === 'inline' ? `${c.label || 'inline'} · ${n.k.gender === 'M' ? 'pins' : 'sockets'}` : `mates with ${c.name}${c.label ? ' (' + c.label + ')' : ''}`, 9.5, SH.MUTED, false]]); }
    else if (n.kind === 'ring') { S.rect(g.x, g.y - 24, 200, 48, { stroke: SH.LINE, dash: true }); S.text(g.x + 10, g.y - 24, 150, 48, [[`${n.label} · ground ring`, 12, SH.INK, true], ['to chassis frame · stud TBC', 9.5, SH.MUTED, false]]); S.line([[g.x + 175, g.y - 14], [g.x + 175, g.y + 2]], SH.INK, { sw: 1.8 }); S.earth(g.x + 175, g.y + 2); }
    else if (n.kind === 'splice') { S.rect(g.x, g.y - 13, 12, 26, { fill: '#263238', stroke: '#263238', sw: 1, rx: 40 }); S.text(g.x - 40, g.y - 34, 92, 16, [[n.label, 10.5, SH.INK, true]], { align: 'center' }); }
    else { S.dot(g.x + 5, g.y, 7, SH.INK); S.text(g.x - 30, g.y + 9, 70, 16, [[n.label, 10.5, SH.INK, true]], { align: 'center' }); }
  }
  let y = LY + layH + 30;
  // ---- splice junctions: every wire joined at each splice, split by the side of the bundle it leaves on
  const spl0 = D.conns.filter(x => x.n.kind === 'splice');
  if (spl0.length) {
    const nodeOfPin = e => 'k:' + jointKey(Ix, Ix.pin.get(e).connId);
    const below = (nid, sid) => { let t = T.nodes.get(nid); while (t) { if (t.id === sid) return true; t = t.parent ? T.nodes.get(t.parent) : null; } return false; };
    const rootLab = T.nodes.get(T.root) ? T.nodes.get(T.root).label : 'start';
    const groups = [];
    for (const x of spl0) {
      const byPos = new Map(); for (const cv of x.cav) { const key = x.n.joint ? cv.p.pin : ''; if (!byPos.has(key)) byPos.set(key, []); byPos.get(key).push(cv); }
      for (const [pin, cvs] of [...byPos].sort((a, b) => natKey(a[0]).localeCompare(natKey(b[0])))) {
        const L = [], R = [];
        for (const cv of cvs) {
          const other = cv.w.a === cv.p.id ? (cv.w.ground ? null : cv.w.b) : cv.w.a;
          const on = other ? nodeOfPin(other) : 'g:' + cv.w.id;
          (on !== x.n.id && below(on, x.n.id) ? R : L).push(cv);
        }
        if (!R.length && L.length > 1) R.push(...L.splice(Math.ceil(L.length / 2)));
        if (!L.length && R.length > 1) L.push(...R.splice(0, Math.floor(R.length / 2)));
        const srt = a => a.sort((p, q) => natKey(p.to).localeCompare(natKey(q.to)));
        const cl = (Ix.comp.get(x.k.compId).label || '').replace(/\s*splice\s*$/i, '').trim();
        groups.push({ label: pin ? `${x.n.label}-${pin}` : x.n.label, sig: (!x.n.joint && cl) || (cvs.find(cv => cv.r.signal) || {}).r?.signal || cvs[0].p.signal || '', pn: isTbc(x.k.pn) ? 'sleeve TBC' : x.k.pn, L: srt(L), R: srt(R) });
      }
    }
    S.text(SX, y, 1500, 18, [[`SPLICE JUNCTIONS · wires joined at each splice · left: towards ${rootLab} · right: towards the branches`, 10.5, SH.HEAD, true]]); y += 26;
    const PG = 20, PC = 3, PW = (SCW - (PC - 1) * PG) / PC, RH = 30;
    for (let i = 0; i < groups.length; i += PC) {
      const row = groups.slice(i, i + PC); const ph = Math.max(...row.map(g => Math.max(g.L.length, g.R.length))) * RH + 64;
      row.forEach((g, j) => {
        const px = SX + j * (PW + PG), lw = Math.max(60, ...g.L.map(cv => (`${cv.r.wid} · ${cv.to}`).length * 6.3)), cx = Math.min(px + PW - 230, px + 14 + lw + 64), cy = y + 34 + (ph - 34) / 2;
        S.rect(px, y, PW, ph, { fill: '#FFFFFF', stroke: SH.GRID, sw: 1 });
        S.text(px + 10, y + 4, PW - 20, 22, [[`${g.label}${g.sig ? ' · ' + g.sig : ''}`, 12, SH.INK, true]]);
        S.text(px + 10, y + 4, PW - 20, 22, [[g.pn, 9.5, isTbc(g.pn.replace('sleeve ', '')) ? '#A85A07' : SH.MUTED, false]], { align: 'right' });
        const side = (arr, dir) => arr.forEach((cv, k) => {
          const ry = cy + (k - (arr.length - 1) / 2) * RH, ex = cx + dir * 64;
          S.line([[cx, cy], [cx + dir * 34, ry], [ex, ry]], wireStroke(cv.w.colour), { sw: 2.5 });
          const tx = dir < 0 ? px + 8 : ex + 6, tw = dir < 0 ? ex - 6 - (px + 8) : px + PW - 8 - (ex + 6);
          S.text(tx, ry - RH / 2, tw, RH, [[`${cv.r.wid} · ${cv.to}`, 10, SH.INK, true], [[cv.w.colour || 'colour TBC', fmtGauge(cv.w) || 'gauge TBC'].join(' · '), 9, SH.MUTED, false]], { align: dir < 0 ? 'right' : 'left' });
        });
        side(g.L, -1); side(g.R, 1);
        S.rect(cx - 7, cy - 15, 14, 30, { fill: '#263238', stroke: '#263238', sw: 1, rx: 40 });
      });
      y += ph + PG;
    }
    y += 10;
  }
  // ---- connectors and cavities
  S.text(SX, y, 700, 18, [['CONNECTORS AND CAVITY ASSIGNMENT', 10.5, SH.HEAD, true]]); y += 24;
  const gap = 20, colW = (SCW - 2 * gap) / 3, coly = [y, y, y];
  const tcols = [['CAV', 34], ['SIGNAL', 96], ['WIRE', 52], ['COLOUR', 90], ['GAUGE', 98]]; tcols.push(['TO', colW - tcols.reduce((t, c) => t + c[1], 0)]);
  for (const x of D.conns.filter(x => x.n.kind === 'conn')) {
    const ci = coly.indexOf(Math.min(...coly)); const tx = SX + ci * (colW + gap); const k = x.k;
    const rows = x.cav.slice().sort((a, b) => natKey(a.p.pin).localeCompare(natKey(b.p.pin))).map(cv => [{ b: cv.p.pin }, cv.p.signal || cv.r.signal, cv.r.wid, swatchOf(cv.w.colour), fmtGauge(cv.w) || 'TBC', cv.to]);
    S.rect(tx, coly[ci], colW, 28, { fill: SH.HFILL, stroke: SH.GRID, sw: 1 }); S.text(tx + 8, coly[ci], colW - 16, 28, [[x.n.label, 12, SH.INK, true]]);
    const contacts = [...new Set(x.cav.map(cv => cv.contact && cv.contact.pn).filter(Boolean))];
    const parts = [k.pn || 'P/N TBC']; if (contacts.length) parts.push('contacts ' + contacts.join(', ')); if (!isTbc(k.accessory)) parts.push(k.accessory); else if (x.H && x.H.wedge) parts.push(x.H.wedge);
    S.text(tx + 8, coly[ci] + 28, colW - 16, 30, [[parts.join(' · '), 10, SH.INK, false], [x.n.k && Ix.comp.get(k.compId).kind === 'inline' ? `${Ix.comp.get(k.compId).label || 'inline connector'} · half ${k.name}` : `mates with ${Ix.comp.get(k.compId).name}`, 9, SH.MUTED, false]]);
    let yb = S.table(tx, coly[ci] + 60, tcols, rows, { rh: 21, hh: 20, fs: 10 });
    if (x.unused.length) { S.rect(tx, yb, colW, 22, { stroke: SH.GRID, sw: 0.8 }); S.text(tx + 8, yb, colW - 16, 22, [[`Unused cavities: ${x.unused.map(p => p.pin).join(', ')}${noCrimp(k.pn) || Ix.comp.get(k.compId).kind === 'inline' ? '' : ' · plug' + (x.H && x.H.plug ? ' ' + x.H.plug : ' TBC')}`, 9.5, SH.MUTED, false]]); yb += 22; }
    S.rect(tx, coly[ci], colW, yb - coly[ci], { fill: 'none', stroke: SH.GRID, sw: 1.2 }); coly[ci] = yb + 18;
  }
  const spl = D.conns.filter(x => x.n.kind === 'splice');
  if (spl.length) { const ci = coly.indexOf(Math.min(...coly)); const tx = SX + ci * (colW + gap); coly[ci] = S.table(tx, coly[ci], [['SPLICE', 60], ['SIGNAL', 110], ['WIRES JOINED', colW - 280], ['SLEEVE P/N', 110]], spl.flatMap(x => { if (!x.n.joint) return [[{ b: x.n.label }, (x.cav.find(cv => cv.r.signal) || {}).r?.signal || '', x.cav.map(cv => cv.r.wid).join(', '), isTbc(x.k.pn) ? 'TBC' : x.k.pn]]; const byPos = new Map(); for (const cv of x.cav) { const key = cv.p.pin; if (!byPos.has(key)) byPos.set(key, []); byPos.get(key).push(cv); } return [...byPos].sort((a, b) => natKey(a[0]).localeCompare(natKey(b[0]))).map(([pin, cvs]) => [{ b: `${x.n.label}-${pin}` }, (cvs.find(cv => cv.r.signal) || {}).r?.signal || cvs[0].p.signal || '', cvs.map(cv => cv.r.wid).join(', '), [x.k.pn, /\d/.test(x.k.pn || '') ? '' : x.k.contact].filter(Boolean).join(' ') || 'TBC']); }), { title: 'Splices', sub: 'position on the layout', rh: 21, hh: 20, fs: 10 }) + 18; }
  const rings = D.rows.filter(r => !r.b);
  if (rings.length) { const ci = coly.indexOf(Math.min(...coly)); const tx = SX + ci * (colW + gap); coly[ci] = S.table(tx, coly[ci], [['RING', 50], ['WIRE', 64], ['FROM', 170], ['GAUGE', 120], ['RING P/N', colW - 404]], rings.map(r => [{ b: r.to.split(' ')[0] }, r.wid, r.from, fmtGauge(r.w) || 'TBC', r.w.ring || 'TBC']), { title: 'Ground terminations', sub: 'to chassis frame', rh: 21, hh: 20, fs: 10 }) + 18; }
  y = Math.max(...coly) + 10;
  // ---- wire list
  const wcols = [['WIRE', 70], ['FROM', 210], ['TO', 210], ['SIGNAL', 150], ['TYPE', 90], ['COLOUR', 130], ['GAUGE', 150], ['CUT LENGTH', 90]]; wcols.push(['NOTE', SCW - wcols.reduce((t, c) => t + c[1], 0)]);
  y = S.table(SX, y, wcols, D.rows.map(r => [{ b: r.wid }, r.from, r.to, r.signal || '—', r.type || 'TBC', swatchOf(r.w.colour), fmtGauge(r.w) ? fmtGauge(r.w) + (gaugeAlt(r.w) ? ' (' + gaugeAlt(r.w).replace('≈ ', '≈') + ')' : '') : 'TBC', r.len == null ? 'TBC' : String(r.len), r.w.note || '']), { title: 'Wire list', sub: 'cut length = route length + allowance at both ends', rh: 21, hh: 20, fs: 10 }) + 28;
  // ---- BoM + open points
  const BWd = 1020;
  const yb = S.table(SX, y, [['ITEM', 50], ['PART NUMBER', 220], ['DESCRIPTION', 560], ['QTY', 80], ['UNIT', 50], ['NOTE', BWd - 960]], D.bom.map((b, i) => [String(i + 1), b.pn, b.desc, String(b.qty), b.unit, b.note]), { title: 'Bill of materials', sub: 'per harness', rh: 21, hh: 20, fs: 10 });
  const OX = SX + BWd + 30, OW = SCW - BWd - 30; const items = D.missing.length ? D.missing.slice(0, 40) : ['Nothing missing for this harness.'];
  if (D.missing.length > 40) items.push(`… and ${D.missing.length - 40} more (see the BoM tab).`);
  const wrapL = (s, n) => { const out = []; let cur = ''; for (const w of s.split(' ')) { if ((cur + ' ' + w).trim().length > n) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); } out.push(cur); return out; };
  const blocks = items.map(t => wrapL(t, Math.floor((OW - 44) / 5.8))); const oh = 40 + blocks.reduce((t, b) => t + b.length * 14 + 6, 0);
  S.rect(OX, y, OW, oh, { fill: '#FFF8E1', stroke: '#E0B341', sw: 1.2 }); S.text(OX + 12, y + 6, OW - 24, 22, [['Missing before release', 12, SH.INK, true]]);
  let yy = y + 34; for (const b of blocks) { S.dot(OX + 17, yy + 7, 2.5, '#8D6E00'); S.text(OX + 28, yy, OW - 40, b.length * 14, b.map(l => [l, 10.5, SH.INK, false]), { valign: 'top' }); yy += b.length * 14 + 6; }
  y = Math.max(yb, y + oh) + 30;
  const notes = ['1. Lengths in mm. Segment lengths run to the connector backshell, ring centre or breakout. Cut length adds the termination allowance at both ends.', '2. Wire type and colours as listed. TBC where not yet defined.', '3. Crimp contacts to the manufacturer specification, fit wedgelocks, plug unused cavities.', '4. Mark each wire with its wire ID at both ends and label each connector with its reference.', '5. Generated by PORT EDS Designer. A change to the model supersedes this sheet.'].concat(h.notes ? h.notes.split(/\n+/).map((t, i) => `${6 + i}. ${t}`) : []);
  S.text(SX, y, 1060, notes.length * 16 + 6, notes.map(t => [t, 10, SH.MUTED, false]), { valign: 'top' });
  const by = titleBlock(S, SX + SCW - 560, y, [['Project', projName()], ['Drawing', `${h.code} · ${h.name}`], ['Drawing no.', h.drawingNo || 'TBC'], ['Revision', `${h.rev || '0.1'} · ${date}`], ['Wires', `${D.rows.length}`]]);
  const H = Math.ceil(Math.max(by, y + notes.length * 16) + 40);
  return { S, W: SHEET_W, H, D };
}
function cableSheet(m, opts = {}) {
  const Ix = index(m); const S = new Sheet('Index and bought cables', 'pgIDX');
  const date = opts.date || new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  S.text(SX, 20, 1300, 32, [[projName() + ' harness set · index and bought cables', 24, SH.INK, true]]);
  S.text(SX, 54, 1400, 20, [[`Generated by PORT EDS Designer · ${date}`, 12, SH.MUTED, false]]);
  let y = 96;
  y = S.table(SX, y, [['DRAWING', 140], ['HARNESS', 90], ['TITLE', 620], ['REV', 80], ['WIRES', 120], ['MISSING ITEMS', 590]], m.harnesses.map(h => { const D = harnessData(m, Ix, h); return [{ b: h.drawingNo || 'TBC' }, h.code, h.name, h.rev || '', String(D.rows.length), String(D.missing.length)]; }), { title: 'Harness index', sub: 'one sheet per harness', rh: 24, hh: 22, fs: 11 }) + 36;
  const ends = c => { const ks = [...new Set(m.wires.filter(w => w.cable === c.id).flatMap(w => [w.a, w.b]).filter(e => e && Ix.pin.has(e)).map(e => Ix.pin.get(e).connId))]; return ks.map(k => connRef(Ix, Ix.conn.get(k))); };
  y = S.table(SX, y, [['CABLE', 70], ['P/N', 260], ['MANUFACTURER', 160], ['DESCRIPTION', 430], ['ENDS', 470], ['WIRES', 80], ['LENGTH (mm)', 170]], m.cables.map(c => [{ b: c.code }, c.pn || 'TBC', c.mfr || '', c.desc, ends(c).join(' – '), String(m.wires.filter(w => w.cable === c.id).length), c.length || 'TBC']), { title: 'Bought cables and cordsets', sub: 'ordered by part number', rh: 24, hh: 22, fs: 10.5 }) + 40;
  const by = titleBlock(S, SX + SCW - 560, y, [['Project', projName()], ['Drawing', 'Harness index and cable schedule'], ['Drawing no.', projCode() + '-HAR-000'], ['Date', date]]);
  return { S, W: SHEET_W, H: by + 40 };
}
function drawingSet(m) { const out = [cableSheet(m)]; for (const h of m.harnesses) out.push(harnessSheet(m, h)); return out; }
const STARTER_PARTS = [
  ['ATP06-2S', 'housing', 'Amphenol Sine', 'ATP plug, 2-way, sockets', '', '', 'AT62-203-12141', 'AWP-2S', '', '', '2'],
  ['ATP04-2P', 'housing', 'Amphenol Sine', 'ATP receptacle, 2-way, pins', '', '', 'AT60-204-12141', 'AWP-2P', '', '', '2'],
  ['ATP06-6S', 'housing', 'Amphenol Sine', 'ATP plug, 6-way, sockets', '', '', 'AT62-203-12141', 'AWP-6S', '', '', '6'],
  ['ATP04-6P', 'housing', 'Amphenol Sine', 'ATP receptacle, 6-way, pins', '', '', 'AT60-204-12141', 'AWP-6P', '', '', '6'],
  ['AT06-3S', 'housing', 'Amphenol Sine', 'AT plug, 3-way, sockets', '', '', 'AT62-201-16141', 'AW3S', '', '', '3'],
  ['AT06-6S', 'housing', 'Amphenol Sine', 'AT plug, 6-way, sockets', '', '', 'AT62-201-16141', 'AW6S', '', '', '6'],
  ['AT04-6P', 'housing', 'Amphenol Sine', 'AT receptacle, 6-way, pins', '', '', 'AT60-202-16141', 'AW6P', '', '', '6'],
  ['ATM06-2S', 'housing', 'Amphenol Sine', 'ATM plug, 2-way, sockets', '', '', 'AT62-201-20141', 'AWM-2S', '', '', '2'],
  ['ATM06-3S', 'housing', 'Amphenol Sine', 'ATM plug, 3-way, sockets', '', '', 'AT62-201-20141', 'AWM-3S', '', '', '3'],
  ['ATM04-3P', 'housing', 'Amphenol Sine', 'ATM receptacle, 3-way, pins', '', '', 'AT60-202-20141', 'AWM-3P', '', '', '3'],
  ['ATM04-12P', 'housing', 'Amphenol Sine', 'ATM receptacle, 12-way, pins', '', '', 'AT60-202-20141', 'AWM-12P', '', '', '12'],
  ['AT62-203-12141', 'contact', 'Amphenol Sine', 'Socket contact, size 12, 12–14 AWG, nickel', '2.0', '3.3', '', '', '', '', ''],
  ['AT60-204-12141', 'contact', 'Amphenol Sine', 'Pin contact, size 12, 12–14 AWG, nickel', '2.0', '3.3', '', '', '', '', ''],
  ['AT62-201-16141', 'contact', 'Amphenol Sine', 'Socket contact, size 16, 16–20 AWG, nickel (check range)', '0.5', '1.3', '', '', '', '', ''],
  ['AT60-202-16141', 'contact', 'Amphenol Sine', 'Pin contact, size 16, 16–20 AWG, nickel (check range)', '0.5', '1.3', '', '', '', '', ''],
  ['AT62-201-20141', 'contact', 'Amphenol Sine', 'Socket contact, size 20, 20–24 AWG, nickel (check range)', '0.2', '0.52', '', '', '', '', ''],
  ['AT60-202-20141', 'contact', 'Amphenol Sine', 'Pin contact, size 20, 20–24 AWG, nickel (check range)', '0.2', '0.52', '', '', '', '', ''],
  ['AWP-2S', 'wedge', 'Amphenol Sine', 'ATP plug wedgelock, 2-way', '', '', '', '', '', '', ''],
  ['AWP-2P', 'wedge', 'Amphenol Sine', 'ATP receptacle wedgelock, 2-way', '', '', '', '', '', '', ''],
  ['AWM-3S', 'wedge', 'Amphenol Sine', 'ATM plug wedgelock, 3-way', '', '', '', '', '', '', ''],
  ['AWM-3P', 'wedge', 'Amphenol Sine', 'ATM receptacle wedgelock, 3-way', '', '', '', '', '', '', ''],
];
