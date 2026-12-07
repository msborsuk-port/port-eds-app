'use strict';
/* ---------------- events ---------------- */
let fieldPushed = false, fieldPre = null;
function showPane(which) { $('#main').dataset.show = which; $('#showEd').setAttribute('aria-pressed', which === 'ed'); $('#showDg').setAttribute('aria-pressed', which === 'dg'); if (which === 'dg') { if (!ui.zoom) applyZoom(); } }
function bind() {
  const ed = $('#ed');
  ed.addEventListener('click', e => { const t = e.target.closest('[data-act]'); if (t && ed.contains(t)) act(t.dataset.act, t); });
  ed.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button][data-act]')) { e.preventDefault(); act(e.target.dataset.act, e.target); } });
  ed.addEventListener('focusin', e => { if (e.target.dataset && e.target.dataset.k) { fieldPre = JSON.stringify(model); fieldPushed = false; } });
  ed.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'compFilter') { ui.filter = t.value; const pos = t.selectionStart; renderEditor(); const n = $('#compFilter'); n.focus(); n.setSelectionRange(pos, pos); return; }
    if (t.id === 'tableFilter') { ui.tfilter = t.value; const pos = t.selectionStart; renderEditor(); const n = $('#tableFilter'); n.focus(); n.setSelectionRange(pos, pos); return; }
    if (t.id === 'partFilter') { ui.pfilter = t.value; const pos = t.selectionStart; renderEditor(); const n = $('#partFilter'); n.focus(); n.setSelectionRange(pos, pos); return; }
    if (t.id === 'bomScope') { ui.bomScope = t.value; renderEditor(); return; }
    if (t.id === 'bomParts') { ui.bomParts = t.checked; lsSet('pbw-bomparts', t.checked ? '' : '0'); renderEditor(); return; }
    if (!t.dataset.k || state.readOnly) return;
    if (!fieldPushed && fieldPre) { undoStack.push(fieldPre); if (undoStack.length > 80) undoStack.shift(); redoStack = []; fieldPushed = true; }
    if (t.dataset.k === 'opt' || t.dataset.k === 'optc') {
      const o = (model.options || []).find(x => x.id === t.dataset.id); if (!o) return;
      const tgt = t.dataset.k === 'opt' ? o : o.choices[+t.dataset.i]; if (!tgt) return;
      tgt[t.dataset.field] = t.value; I = index(model); scheduleSave(); updateUndo(); diagramChanged(); syncDgBar();
      if (t.dataset.rr) { renderEditor(); fieldPre = JSON.stringify(model); fieldPushed = false; }
      return;
    }
    if (t.dataset.k === 'att') {
      const o = attOwner(model, t.dataset.own, t.dataset.id); const a = o && (o.att || [])[+t.dataset.i]; if (!a) return;
      a[t.dataset.field] = t.dataset.field === 'url' ? t.value.trim() : t.value; attShare(model, t.dataset.own, o);
      I = index(model); scheduleSave(); updateUndo();
      if (t.dataset.field === 'url') { const td = t.closest('tr') && t.closest('tr').lastElementChild; if (td) td.innerHTML = attOpenCell(t.dataset.own, o.id, +t.dataset.i, safeUrl(a.url)); }
      if (t.tagName === 'SELECT') { renderEditor(); fieldPre = JSON.stringify(model); fieldPushed = false; }
      return;
    }
    if (t.dataset.k === 'kit') {
      const c = model.components.find(x => x.id === t.dataset.id); const x = c && (c.kit || [])[+t.dataset.i]; if (!x) return;
      x[t.dataset.field] = t.dataset.field === 'pn' ? t.value.trim() : t.value; I = index(model); scheduleSave(); updateUndo();
      if (t.tagName === 'SELECT') { renderEditor(); fieldPre = JSON.stringify(model); fieldPushed = false; }
      return;
    }
    if (t.dataset.k === 'hnode' || t.dataset.k === 'bo') {
      const H = model.harnesses.find(x => x.id === t.dataset.h); if (!H) return;
      if (t.dataset.k === 'bo') { const b = H.breakouts.find(x => x.id === t.dataset.id); if (b) b.name = t.value; }
      else { materializeTopo(H); const real = v => v === 'b:auto' && H.breakouts[0] ? 'b:' + H.breakouts[0].id : v; const nid = real(t.dataset.id); const n = H.nodes[nid] || (H.nodes[nid] = { parent: '', len: '', cover: '' }); n[t.dataset.field] = t.dataset.field === 'len' ? t.value.replace(',', '.').trim() : t.dataset.field === 'parent' ? real(t.value) : t.value; }
      I = index(model); scheduleSave(); diagramChanged(); updateUndo();
      if (t.dataset.rr) { renderEditor(); fieldPre = JSON.stringify(model); fieldPushed = false; }
      return;
    }
    const arr = { comp: model.components, conn: model.connectors, pin: model.pins, harness: model.harnesses, cable: model.cables, part: model.parts, wire: model.wires }[t.dataset.k];
    const obj = arr && arr.find(x => x.id === t.dataset.id); if (!obj) return;
    if (t.dataset.k === 'wire' && t.dataset.field === 'assign') { delete obj.harness; delete obj.cable; if (t.value.startsWith('h:')) obj.harness = t.value.slice(2); else if (t.value.startsWith('c:')) obj.cable = t.value.slice(2); }
    else if (t.dataset.k === 'harness' && t.dataset.field === 'root') { materializeTopo(obj); obj.root = t.value; const n = obj.nodes[t.value]; if (n) n.parent = ''; for (const [id, x] of Object.entries(obj.nodes)) if (id !== t.value && !x.parent) x.parent = t.value; }
    else if (t.dataset.field === 'align') { if (t.value === 'off') obj.align = false; else delete obj.align; }
    else obj[t.dataset.field] = t.dataset.field === 'col' ? +t.value : t.value;
    if (t.dataset.k !== 'comp') syncInline(model);
    I = index(model); scheduleSave(); diagramChanged(); refreshLight(); updateUndo();
    if (t.dataset.k === 'comp') { if (t.dataset.field === 'name') { $('#dTitle').textContent = t.value; } const it = ed.querySelector(`.citem[data-id="${obj.id}"]`); if (it) { it.querySelector('.nm').textContent = obj.name; it.querySelector('.lb').textContent = obj.label; } if (t.dataset.field === 'col') renderEditor(); }
    if (t.dataset.k === 'conn' && t.dataset.field === 'name') { const b = ed.querySelector(`[data-title="${obj.id}"]`); if (b) b.textContent = t.value; }
    if (t.dataset.rr || (t.dataset.k === 'part' && t.dataset.field === 'type')) renderEditor();
    if (t.tagName === 'SELECT') { fieldPre = JSON.stringify(model); fieldPushed = false; }
  });
  document.querySelectorAll('.tabs [data-tab]').forEach(b => b.addEventListener('click', () => { ui.tab = b.dataset.tab; renderEditor(); $('#edScroll').scrollTop = 0; }));
  $('#undo').onclick = undo; $('#redo').onclick = redo;
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
    if (e.target.closest && e.target.closest('.dlg')) return;
    if (e.target.matches && e.target.matches('input,select,textarea')) e.target.blur();
    e.preventDefault(); e.shiftKey ? redo() : undo();
  });
  $('#modeLive').onclick = () => setMode('live'); $('#modeManual').onclick = () => setMode('manual');
  $('#updateDg').onclick = () => renderDiagram(true);
  $('#dgView').onchange = e => { ui.view = e.target.value; lsSet('pbw-view', ui.view); renderDiagram(true); };
  $('#tgUnused').onclick = () => { ui.showUnused = !ui.showUnused; lsSet('pbw-unused', ui.showUnused ? '1' : ''); renderDiagram(true); };
  $('#tgCables').onclick = () => { ui.expand = !ui.expand; lsSet('pbw-cables', ui.expand ? '1' : ''); renderDiagram(true); };
  $('#arrangeBtn').onclick = arrangeDialog;
  $('#optBar').addEventListener('change', e => { const s = e.target.closest('select[data-optsel]'); if (!s) return; const id = s.dataset.optsel; mutate(m => { const o = (m.options || []).find(x => x.id === id); if (o) o.sel = s.value; }); syncDgBar(); renderDiagram(true); });
  $('#zIn').onclick = () => setZoom(Math.min(3, (ui.zoom || fitZoom()) * 1.25));
  $('#zOut').onclick = () => setZoom(Math.max(0.1, (ui.zoom || fitZoom()) / 1.25));
  $('#zFit').onclick = () => setZoom(0);
  const dw = $('#dgwrap');
  dw.addEventListener('wheel', e => {
    if (!lastDg) return;
    e.preventDefault();
    const z0 = ui.zoom || fitZoom();
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    const z1 = Math.max(0.1, Math.min(3, z0 * Math.exp(-dy * 0.0015)));
    if (z1 === z0) return;
    const r = dw.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top;
    const cx = (dw.scrollLeft + mx) / z0, cy = (dw.scrollTop + my) / z0;
    setZoom(z1);
    dw.scrollLeft = cx * z1 - mx; dw.scrollTop = cy * z1 - my;
  }, { passive: false });
  let pan = null;
  dw.addEventListener('mousedown', e => {
    if (e.button !== 1) return;
    e.preventDefault();
    pan = { x: e.clientX, y: e.clientY, sl: dw.scrollLeft, st: dw.scrollTop };
    dw.classList.add('panning');
  });
  window.addEventListener('mousemove', e => { if (!pan) return; dw.scrollLeft = pan.sl - (e.clientX - pan.x); dw.scrollTop = pan.st - (e.clientY - pan.y); });
  window.addEventListener('mouseup', e => { if (pan && e.button === 1) { pan = null; dw.classList.remove('panning'); } });
  dw.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
  // drag a part anywhere (wires re-route when it is dropped); drag a wire run sideways; drag a connector up or down; drag the bottom edge of a part
  let dd = null, suppressClick = false;
  const toDg = e => { const svg = dw.querySelector('svg'); const r = svg.getBoundingClientRect(); const sc = r.width / lastDg.W; return { x: (e.clientX - r.left) / sc, y: (e.clientY - r.top) / sc }; };
  const ghostEl = (tag, cls) => { const svg = dw.querySelector('svg'); let g = svg.querySelector('#dgGhost'); if (!g) { g = document.createElementNS('http://www.w3.org/2000/svg', tag); g.id = 'dgGhost'; g.setAttribute('class', cls); svg.appendChild(g); } return g; };
  const dropGhost = () => { const g = dw.querySelector('#dgGhost'); if (g) g.remove(); };
  dw.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !lastDg || !lastDg.geo) return;
    const t = e.target.closest && e.target.closest('[data-drag]'); if (!t) return;
    const kind = t.dataset.drag, Gm = lastDg.geo;
    if (kind === 'comp') {
      const box = Gm.comps.get(t.dataset.id); if (!box) return;
      dd = { kind, id: t.dataset.id, box, start: toDg(e), moved: false, g: dw.querySelector(`g.cbox[data-cid="${CSS.escape(t.dataset.id)}"]`) };
    } else if (kind === 'seg') {
      const pts = Gm.routes && Gm.routes.get(t.dataset.id); if (!pts) return;
      dd = { kind, id: t.dataset.id, seg: +t.dataset.seg, pts, start: toDg(e), moved: false };
    } else if (kind === 'kgap') {
      const kg = Gm.kgeo.get(t.dataset.id); if (!kg) return;
      dd = { kind, id: t.dataset.id, comp: t.dataset.comp, kg, start: toDg(e), moved: false };
    } else if (kind === 'hres') {
      const box = Gm.comps.get(t.dataset.id); if (!box) return;
      dd = { kind, id: t.dataset.id, box, start: toDg(e), moved: false };
    } else if (kind === 'rgn' || kind === 'rgv') {
      const pts = Gm.regions && Gm.regions.get(t.dataset.id); if (!pts) return;
      dd = { kind, id: t.dataset.id, i: +t.dataset.i || 0, pts, start: toDg(e), moved: false, g: dw.querySelector(`g.g-region[data-region="${CSS.escape(t.dataset.id)}"]`) };
    } else return;
    e.preventDefault(); try { dw.setPointerCapture(e.pointerId); } catch (err) { }
  });
  dw.addEventListener('pointermove', e => {
    if (!dd || state.readOnly) return; const p = toDg(e); const dx = p.x - dd.start.x, dy = p.y - dd.start.y;
    if (!dd.moved && Math.hypot(dx, dy) < 4) return; dd.moved = true;
    dd.dx = Math.round(dx / G) * G; dd.dy = Math.round(dy / G) * G;
    const Gm = lastDg.geo;
    if (dd.kind === 'comp') { if (dd.g) { dd.g.setAttribute('transform', `translate(${dd.dx} ${dd.dy})`); dd.g.classList.add('dragging'); if (dd.g.parentNode.lastChild !== dd.g) dd.g.parentNode.appendChild(dd.g); } }
    else if (dd.kind === 'seg') {
      const a = dd.pts[dd.seg], b = dd.pts[dd.seg + 1]; dd.d = a.y === b.y ? dd.dy : dd.dx;
      dd.np = dd.d ? shiftRun(dd.pts, dd.seg, dd.d) : dd.pts;
      ghostEl('path', 'ghostl').setAttribute('d', dd.np.map((q, i) => (i ? 'L' : 'M') + (q.x + Gm.OX) + ' ' + (q.y + Gm.OY)).join(''));
    } else if (dd.kind === 'kgap') {
      dd.d = Math.max(-dd.kg.gap, dd.dy); const r = ghostEl('rect', 'ghost');
      for (const [k, v] of Object.entries({ x: dd.kg.x, y: dd.kg.y + dd.d, width: dd.kg.w, height: dd.kg.h, rx: 3 })) r.setAttribute(k, v);
    } else if (dd.kind === 'hres') {
      const b = dd.box; const h = Math.max(b.nat || 0, b.y1 - b.y0 + dd.dy); dd.h = h; const r = ghostEl('rect', 'ghost');
      for (const [k, v] of Object.entries({ x: b.x0, y: b.y0, width: b.x1 - b.x0, height: h, rx: 6 })) r.setAttribute(k, v);
    } else if (dd.kind === 'rgn') { if (dd.g) dd.g.setAttribute('transform', `translate(${dd.dx} ${dd.dy})`); }
    else if (dd.kind === 'rgv' && dd.g) {
      const np = dd.pts.slice(); np[2 * dd.i] += dd.dx; np[2 * dd.i + 1] += dd.dy;
      const d = 'M' + np.reduce((a, v, j) => (j % 2 ? a.concat([[np[j - 1] + Gm.OX, v + Gm.OY]]) : a), []).map(q => q[0] + ' ' + q[1]).join('L') + 'Z';
      dd.g.querySelectorAll('path').forEach(p => p.setAttribute('d', d));
      const c = dd.g.querySelector(`circle[data-i="${dd.i}"]`); if (c) { c.setAttribute('cx', np[2 * dd.i] + Gm.OX); c.setAttribute('cy', np[2 * dd.i + 1] + Gm.OY); }
    }
  });
  const endDd = () => {
    if (!dd) return; const d = dd; dd = null; dropGhost();
    suppressClick = true; setTimeout(() => suppressClick = false, 0);
    const v = lastDg.view || ui.view;
    if (!d.moved) { if (d.kind === 'rgn' || d.kind === 'rgv') return; if (d.kind !== 'seg') { selectComp(d.kind === 'comp' || d.kind === 'hres' ? d.id : d.comp, true); highlightSel(); if (window.innerWidth <= 980) showPane('ed'); } return; }
    if (state.readOnly) { renderDiagram(true); return; }
    if (d.kind === 'comp') {
      const Gm = lastDg.geo, b = d.box;
      const x = snapG(b.x0 - Gm.OX + d.dx), y = snapG(b.y0 - Gm.OY + d.dy);
      mutate(m => { const c = m.components.find(o => o.id === d.id); if (!c) return; c.dgPos = { ...(c.dgPos || {}), [v]: { x, y } }; delete c.dgPin; });
    } else if (d.kind === 'seg') {
      if (!d.d) return;
      const flat = d.np.slice(1, -1).flatMap(q => [q.x, q.y]);
      mutate(m => { m.dgRoutes = m.dgRoutes || {}; m.dgRoutes[v] = { ...(m.dgRoutes[v] || {}), [d.id]: flat }; });
    } else if (d.kind === 'kgap') {
      if (!d.d) return; const gap = Math.max(0, d.kg.gap + d.d);
      mutate(m => { const k = m.connectors.find(o => o.id === d.id); if (!k) return; if (gap) k.dgGap = gap; else delete k.dgGap; });
    } else if (d.kind === 'hres') {
      const b = d.box; const h = snapG(d.h);
      mutate(m => { const c = m.components.find(o => o.id === d.id); if (!c) return; if (h > (b.nat || 0)) c.dgH = h; else delete c.dgH; });
    } else if (d.kind === 'rgn' || d.kind === 'rgv') {
      if (d.dx || d.dy) mutate(m => { const r = (m.regions || []).find(o => o.id === d.id); if (!r) return; if (d.kind === 'rgn') r.pts = r.pts.map((q, j) => q + (j % 2 ? d.dy : d.dx)); else { r.pts[2 * d.i] += d.dx; r.pts[2 * d.i + 1] += d.dy; } }, false);
    }
    renderDiagram(true);
  };
  dw.addEventListener('pointerup', endDd); dw.addEventListener('pointercancel', () => { if (dd) { if (dd.g) dd.g.removeAttribute('transform'); const k = dd.kind; dropGhost(); dd = null; if (k === 'rgv') renderDiagram(true); } });
  dw.addEventListener('dblclick', e => {
    const el = document.elementFromPoint(e.clientX, e.clientY); const t = el && el.closest && el.closest('.whit'); if (!t || state.readOnly || !lastDg) return;
    const v = lastDg.view || ui.view; const id = t.dataset.id;
    if (!(model.dgRoutes && model.dgRoutes[v] && model.dgRoutes[v][id])) { toast('This wire is already routed automatically'); return; }
    mutate(m => { delete m.dgRoutes[v][id]; if (!Object.keys(m.dgRoutes[v]).length) delete m.dgRoutes[v]; });
    renderDiagram(true); toast('Wire re-routed automatically');
  });
  // ---- regions: draw mode (click corners, double-click / first corner / Enter to finish, drag for a rectangle), context menu
  const rectPts = (a, b) => [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
  const snapPt = e => { const p = toDg(e), Gm = lastDg.geo; return { x: snapG(p.x - Gm.OX), y: snapG(p.y - Gm.OY) }; };
  const rgGhost = cur => {
    const svg = dw.querySelector('svg'); if (!svg || !lastDg || !lastDg.geo || !rgDraw) return; const Gm = lastDg.geo;
    let g = svg.querySelector('#rgGhost'); if (!g) { g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.id = 'rgGhost'; svg.appendChild(g); }
    const pts = rgDraw.rect ? rectPts(rgDraw.rect.a, cur || rgDraw.rect.a) : rgDraw.pts.concat(cur ? [cur] : []);
    const d = pts.length ? 'M' + pts.map(q => (q.x + Gm.OX) + ' ' + (q.y + Gm.OY)).join('L') + (rgDraw.rect || pts.length > 2 ? 'Z' : '') : 'M0 0';
    g.innerHTML = `<path d="${d}" class="rgghost"/>` + rgDraw.pts.map((q, i) => `<circle cx="${q.x + Gm.OX}" cy="${q.y + Gm.OY}" r="${i ? 3.5 : 6}" class="rgghost-pt"/>`).join('');
  };
  const rgStop = () => { rgDraw = null; dw.classList.remove('drawing'); $('#rgnBtn').setAttribute('aria-pressed', 'false'); $('#rgHint').hidden = true; const g = dw.querySelector('#rgGhost'); if (g) g.remove(); };
  const rgStart = () => {
    if (state.readOnly) { toast('View only'); return; } if (!lastDg || !lastDg.geo || /^H:/.test(lastDg.view || '')) return;
    rgDraw = { pts: [], down: null, rect: null, view: lastDg.view || ui.view }; closeCtx();
    dw.classList.add('drawing'); $('#rgnBtn').setAttribute('aria-pressed', 'true'); $('#rgHint').hidden = false;
  };
  const rgFinish = pts => {
    const P = []; for (const q of pts) { const l = P[P.length - 1]; if (!l || l.x !== q.x || l.y !== q.y) P.push(q); }
    if (P.length > 1 && P[0].x === P[P.length - 1].x && P[0].y === P[P.length - 1].y) P.pop();
    if (P.length < 3) { toast('A region needs at least 3 corners'); return; }
    const view = rgDraw.view; rgStop(); regionDialog(null, { view, pts: P.flatMap(q => [q.x, q.y]) });
  };
  $('#rgnBtn').onclick = () => (rgDraw ? rgStop() : rgStart());
  dw.addEventListener('pointerdown', e => {
    if (!rgDraw || e.button !== 0) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!lastDg || !lastDg.geo || (lastDg.view || ui.view) !== rgDraw.view) { rgStop(); return; }
    const p = snapPt(e), f = rgDraw.pts[0];
    if (f && rgDraw.pts.length >= 3 && Math.hypot(p.x - f.x, p.y - f.y) <= 14) { rgFinish(rgDraw.pts); return; }
    rgDraw.down = { p, cx: e.clientX, cy: e.clientY }; try { dw.setPointerCapture(e.pointerId); } catch (err) { }
  }, true);
  dw.addEventListener('pointermove', e => {
    if (!rgDraw) return; e.stopImmediatePropagation(); if (!lastDg || !lastDg.geo) return;
    const dn = rgDraw.down;
    if (dn && !rgDraw.pts.length && !rgDraw.rect && Math.hypot(e.clientX - dn.cx, e.clientY - dn.cy) > 8) rgDraw.rect = { a: dn.p };
    rgGhost(snapPt(e));
  }, true);
  dw.addEventListener('pointerup', e => {
    if (!rgDraw) return; e.stopImmediatePropagation();
    const dn = rgDraw.down; rgDraw.down = null; if (!dn || !lastDg || !lastDg.geo) return; const p = snapPt(e);
    if (rgDraw.rect) { const a = rgDraw.rect.a; rgDraw.rect = null; if (a.x === p.x || a.y === p.y) { rgGhost(p); return; } rgFinish(rectPts(a, p)); return; }
    const l = rgDraw.pts[rgDraw.pts.length - 1]; if (!l || l.x !== dn.p.x || l.y !== dn.p.y) rgDraw.pts.push(dn.p);
    rgGhost(p);
  }, true);
  dw.addEventListener('dblclick', e => { if (!rgDraw) return; e.preventDefault(); e.stopImmediatePropagation(); rgFinish(rgDraw.pts); }, true);
  dw.addEventListener('click', e => { if (rgDraw) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  document.addEventListener('keydown', e => {
    if (!rgDraw || (e.target.matches && e.target.matches('input,select,textarea'))) return;
    if (e.key === 'Escape') { e.preventDefault(); rgStop(); }
    else if (e.key === 'Enter') { e.preventDefault(); rgFinish(rgDraw.pts); }
    else if (e.key === 'Backspace') { e.preventDefault(); rgDraw.pts.pop(); rgGhost(null); }
  });
  const regionMenu = (e, hit) => {
    const id = hit.dataset.id, r = (model.regions || []).find(o => o.id === id); if (!r) return;
    const isV = hit.dataset.drag === 'rgv', vi = +hit.dataset.i, Gm = lastDg.geo;
    const at = toDg(e), px = snapG(at.x - Gm.OX), py = snapG(at.y - Gm.OY);
    const addCorner = () => {
      const p = r.pts, n = p.length / 2; let bi = 0, bd = Infinity;
      for (let i = 0; i < n; i++) { const ax = p[2 * i], ay = p[2 * i + 1], bx = p[(2 * i + 2) % p.length], by = p[(2 * i + 3) % p.length]; const L = (bx - ax) ** 2 + (by - ay) ** 2; const t = L ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / L)) : 0; const dd_ = Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay)); if (dd_ < bd) { bd = dd_; bi = i; } }
      mutate(m => { const x = m.regions.find(o => o.id === id); if (x) x.pts.splice(2 * bi + 2, 0, px, py); }, false); renderDiagram(true);
    };
    const items = [['Rename / colour…', () => regionDialog(id)], [r.fill === false ? 'Fill inside' : 'Outline only', () => { mutate(m => { const x = m.regions.find(o => o.id === id); if (!x) return; if (x.fill === false) delete x.fill; else x.fill = false; }, false); renderDiagram(true); }]]
      .concat(isV ? (r.pts.length > 6 ? [['Delete this corner', () => { mutate(m => { const x = m.regions.find(o => o.id === id); if (x) x.pts.splice(2 * vi, 2); }, false); renderDiagram(true); }]] : []) : [['Add a corner here', addCorner]])
      .concat([['Delete region', () => deleteRegion(id)]]);
    const mn = document.createElement('div'); mn.id = 'dgCtx'; mn.className = 'ctxmenu'; mn.setAttribute('role', 'menu');
    mn.innerHTML = `<div class="hd">Region · ${esc(r.name || 'Region')} (visual only)</div>` + items.map((it, i) => `<button type="button" role="menuitem" data-i="${i}">${esc(it[0])}</button>`).join('');
    document.body.appendChild(mn);
    mn.style.left = Math.max(4, Math.min(e.clientX, innerWidth - mn.offsetWidth - 8)) + 'px'; mn.style.top = Math.max(4, Math.min(e.clientY, innerHeight - mn.offsetHeight - 8)) + 'px';
    mn.addEventListener('click', ev => { const b = ev.target.closest('button'); if (!b) return; const it = items[+b.dataset.i]; closeCtx(); if (state.readOnly) { toast('View only'); return; } it[1](); });
    mn.addEventListener('keydown', ev => { const bs = [...mn.querySelectorAll('button')]; const i = bs.indexOf(document.activeElement); if (ev.key === 'ArrowDown') { ev.preventDefault(); bs[(i + 1) % bs.length].focus(); } if (ev.key === 'ArrowUp') { ev.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); } });
    mn.querySelector('button').focus();
  };
  // right-click a wire: show it as to / from labels (per view) or draw it again; click a label to jump to the other end
  const closeCtx = () => { const x = document.getElementById('dgCtx'); if (x) x.remove(); };
  const wireName = id => { if (String(id).startsWith('b~')) { const k = I.conn.get(String(id).slice(2)); const c = k && I.comp.get(k.compId); return `Cable at ${c ? c.name : '?'} ${k ? k.name : ''}`; } const w = model.wires.find(x => x.id === id); return w ? wireLabel(w) : id; };
  const gotoOther = (id, end) => {
    const other = dw.querySelector(`.offref[data-off="${CSS.escape(id)}"][data-end="${end === 'a' ? 'b' : 'a'}"]`); if (!other) return;
    const r = other.getBoundingClientRect(), wr = dw.getBoundingClientRect();
    dw.scrollLeft += r.left + r.width / 2 - (wr.left + wr.width / 2); dw.scrollTop += r.top + r.height / 2 - (wr.top + wr.height / 2);
    other.classList.add('flash'); setTimeout(() => other.classList.remove('flash'), 1400);
  };
  const setOff = (id, on) => {
    const v = lastDg.view || ui.view;
    mutate(m => { m.dgOff = m.dgOff || {}; const L = new Set(m.dgOff[v] || []); if (on) L.add(id); else L.delete(id); if (L.size) m.dgOff[v] = [...L]; else delete m.dgOff[v]; if (!Object.keys(m.dgOff).length) delete m.dgOff; if (on && m.dgRoutes && m.dgRoutes[v]) delete m.dgRoutes[v][id]; });
    renderDiagram(true);
  };
  dw.addEventListener('contextmenu', e => {
    if (!lastDg || /^H:/.test(lastDg.view || '')) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (rgDraw) { e.preventDefault(); return; }
    const rh = el && el.closest && el.closest('[data-drag="rgn"], [data-drag="rgv"]'); if (rh) { e.preventDefault(); closeCtx(); regionMenu(e, rh); return; }
    const hit = el && el.closest && el.closest('.whit, .offref'); if (!hit) return;
    e.preventDefault(); closeCtx();
    const isOff = hit.classList.contains('offref'); const id = isOff ? hit.dataset.off : hit.dataset.id; const v = lastDg.view || ui.view;
    const manual = !!(model.dgRoutes && model.dgRoutes[v] && model.dgRoutes[v][id]);
    const items = isOff ? [['Go to the other end', () => gotoOther(id, hit.dataset.end), 1], ['Draw as a wire again', () => setOff(id, false)]]
      : [['Show as to / from labels', () => setOff(id, true)]].concat(manual ? [['Re-route automatically', () => { mutate(m => { delete m.dgRoutes[v][id]; }); renderDiagram(true); }]] : []);
    const mn = document.createElement('div'); mn.id = 'dgCtx'; mn.className = 'ctxmenu'; mn.setAttribute('role', 'menu');
    mn.innerHTML = `<div class="hd">${esc(wireName(id))}</div>` + items.map((it, i) => `<button type="button" role="menuitem" data-i="${i}">${esc(it[0])}</button>`).join('');
    document.body.appendChild(mn);
    mn.style.left = Math.max(4, Math.min(e.clientX, innerWidth - mn.offsetWidth - 8)) + 'px'; mn.style.top = Math.max(4, Math.min(e.clientY, innerHeight - mn.offsetHeight - 8)) + 'px';
    mn.addEventListener('click', ev => { const b = ev.target.closest('button'); if (!b) return; const it = items[+b.dataset.i]; closeCtx(); if (state.readOnly && !it[2]) { toast('View only'); return; } it[1](); });
    mn.addEventListener('keydown', ev => { const bs = [...mn.querySelectorAll('button')]; const i = bs.indexOf(document.activeElement); if (ev.key === 'ArrowDown') { ev.preventDefault(); bs[(i + 1) % bs.length].focus(); } if (ev.key === 'ArrowUp') { ev.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); } });
    mn.querySelector('button').focus();
  });
  document.addEventListener('pointerdown', e => { if (!(e.target.closest && e.target.closest('#dgCtx'))) closeCtx(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCtx(); });
  dw.addEventListener('scroll', closeCtx);
  dw.addEventListener('click', e => { const t = e.target.closest && e.target.closest('.offref'); if (t) { e.stopPropagation(); gotoOther(t.dataset.off, t.dataset.end); } });
  dw.addEventListener('click', e => { if (suppressClick) { e.stopImmediatePropagation(); } }, true);
  $('#dgwrap').addEventListener('click', e => { const g = e.target.closest('[data-comp]'); if (!g) return; selectComp(g.dataset.comp, true); highlightSel(); if (window.innerWidth <= 980) showPane('ed'); });
  $('#showEd').onclick = () => showPane('ed'); $('#showDg').onclick = () => { showPane('dg'); if (!ui.zoom) applyZoom(); };
  $('#importBtn').onclick = () => { if (state.readOnly) { toast('View only'); return; } $('#importFile').click(); };
  $('#importFile').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (!window.XLSX) { toast('The Excel library didn’t load'); return; }
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      const ws = wb.Sheets['Architecture'] || wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
      importDialog(parseSheet(rows, model));
    } catch (err) { toast('Couldn’t read that file: ' + err.message); }
  };
  $('#projBtn').onclick = projectsDialog; $('#moreBtn').onclick = e => { if (document.getElementById('moreMenu')) closeMoreMenu(); else moreMenu(e.currentTarget); }; $('#exportXlsx').onclick = exportXlsx; $('#exportPng').onclick = exportPng;
  const root = document.documentElement;
  const setEdW = w => { const mw = $('#main').clientWidth; w = Math.max(300, Math.min(mw - 320, w)); root.style.setProperty('--edW', w + 'px'); lsSet('pbw-edw', String(Math.round(w))); if (!ui.zoom) applyZoom(); };
  const setListH = h => { const eh = $('#edScroll').clientHeight; h = Math.max(70, Math.min(eh - 140, h)); root.style.setProperty('--listH', h + 'px'); lsSet('pbw-listh', String(Math.round(h))); };
  { const w = parseFloat(lsGet('pbw-edw')); if (w) root.style.setProperty('--edW', w + 'px'); const h = parseFloat(lsGet('pbw-listh')); if (h) root.style.setProperty('--listH', h + 'px'); }
  let drag = null;
  document.addEventListener('pointerdown', e => {
    const t = e.target.closest && e.target.closest('#vsplit,#hsplit'); if (!t || e.button !== 0) return;
    e.preventDefault(); try { t.setPointerCapture(e.pointerId); } catch (err) { }
    drag = t.id === 'vsplit' ? { kind: 'v', x0: e.clientX, w0: $('.ed').getBoundingClientRect().width } : { kind: 'h', y0: e.clientY, h0: $('#clTop').getBoundingClientRect().height };
    document.body.classList.add(drag.kind === 'v' ? 'resizing-v' : 'resizing-h');
  });
  document.addEventListener('pointermove', e => { if (!drag) return; if (drag.kind === 'v') setEdW(drag.w0 + e.clientX - drag.x0); else setListH(drag.h0 + e.clientY - drag.y0); });
  const endDrag = () => { if (!drag) return; drag = null; document.body.classList.remove('resizing-v', 'resizing-h'); };
  document.addEventListener('pointerup', endDrag); document.addEventListener('pointercancel', endDrag);
  document.addEventListener('keydown', e => {
    const t = e.target; if (!t.matches || !t.matches('#vsplit,#hsplit')) return;
    const step = e.shiftKey ? 80 : 24;
    if (t.id === 'vsplit' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); setEdW($('.ed').getBoundingClientRect().width + (e.key === 'ArrowRight' ? step : -step)); }
    if (t.id === 'hsplit' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); setListH($('#clTop').getBoundingClientRect().height + (e.key === 'ArrowDown' ? step : -step)); }
  });
  document.addEventListener('dblclick', e => {
    const t = e.target.closest && e.target.closest('#vsplit,#hsplit'); if (!t) return;
    if (t.id === 'vsplit') { root.style.removeProperty('--edW'); lsSet('pbw-edw', ''); if (!ui.zoom) applyZoom(); }
    else { root.style.removeProperty('--listH'); lsSet('pbw-listh', ''); }
  });
  window.addEventListener('resize', () => { if (!ui.zoom) applyZoom(); });
}
