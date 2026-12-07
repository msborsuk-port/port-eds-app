'use strict';
/* ---------------- documents & CAD links for devices and bought cables ----------------
   c.att / cable.att = [{ kind: 'spec' | 'image' | 'cad' | 'folder' | 'other', url, name }]
   Links only (shared drive, manufacturer site). Items with the same part number share one list. */
const ATT_KINDS = [['spec', 'Spec / datasheet'], ['image', 'Image'], ['cad', 'CAD'], ['buy', 'Where to buy'], ['folder', 'Folder'], ['other', 'Other']];
const ATT_SHORT = { spec: 'Spec', image: 'Img', cad: 'CAD', buy: 'Buy', folder: 'Folder', other: 'Doc' };
const safeUrl = u => { const s = String(u || '').trim(); return /^https?:\/\/[^\s"'<>]+$/i.test(s) ? s : ''; };
function attOwner(m, own, id) { return (own === 'cable' ? m.cables : own === 'part' ? m.parts : m.components).find(x => x.id === id); }
const attLinks = obj => (obj && obj.att || []).filter(a => safeUrl(a.url)).map(a => `<a href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener noreferrer" title="${esc(a.name || a.url)}">${esc(ATT_SHORT[a.kind] || 'Doc')}</a>`).join(' ');
const attOwnOfBom = b => b.cat === 'Device' ? model.components.find(c => c.name === b.ref && !c.kind) : b.cat === 'Bought cable' ? model.cables.find(c => c.code === b.ref) : (b.cat === 'Harness part' || b.cat === 'Device part') ? (model.parts || []).find(p => p.pn && upk(p.pn) === upk(b.pn)) : null;
function attPeers(m, own, obj) {
  if (own === 'part') return [];
  const pn = String(obj.pn || '').trim(); if (!pn || isTbc(pn)) return [];
  const list = own === 'cable' ? m.cables : m.components.filter(c => !c.kind);
  return list.filter(x => x !== obj && upk(x.pn || '') === upk(pn));
}
function attShare(m, own, obj) { for (const p of attPeers(m, own, obj)) p.att = JSON.parse(JSON.stringify(obj.att || [])); }
function attBadges(obj) {
  const ks = ATT_KINDS.map(k => k[0]).filter(k => (obj.att || []).some(a => a.kind === k && safeUrl(a.url)));
  return ks.length ? `<span class="atb" title="Linked: ${esc(ks.map(k => ATT_SHORT[k]).join(', '))}">${ks.map(k => ATT_SHORT[k]).join(' · ')}</span>` : '';
}
function attOpenCell(own, id, i, u) { return `${u ? `<a class="btn sm" style="text-decoration:none" href="${esc(u)}" target="_blank" rel="noopener noreferrer">Open</a>` : ''}<button class="btn sm danger" data-act="delatt" data-own="${own}" data-id="${id}" data-i="${i}" type="button" title="Remove this link">×</button>`; }
function attBlock(own, obj) {
  const L = obj.att || []; const peers = attPeers(model, own, obj);
  let h = `<div class="toolrow" style="margin:16px 0 6px"><b style="flex:1;font:600 12px var(--f-cond);letter-spacing:.1em">DOCUMENTS & CAD</b><button class="btn sm" data-act="addatt" data-own="${own}" data-id="${obj.id}" type="button">+ Link</button></div>`;
  if (peers.length) h += `<p class="hint" style="margin:0 0 6px">Shared with ${esc(peers.map(x => own === 'cable' ? x.code : x.name).join(', '))}, same part number.</p>`;
  if (!L.length) return h + `<p class="hint" style="margin:0">No links yet. Add links to the datasheet, an image and the CAD file on the shared drive.</p>`;
  h += `<table class="pins" style="table-layout:fixed;width:100%"><thead><tr><th style="width:118px">Type</th><th>Link</th><th style="width:96px">Label</th><th style="width:84px"></th></tr></thead><tbody>`;
  L.forEach((a, i) => {
    const u = safeUrl(a.url); const base = `data-k="att" data-own="${own}" data-id="${obj.id}" data-i="${i}"`;
    h += `<tr><td><select ${base} data-field="kind" aria-label="Link type">${ATT_KINDS.map(([v, t]) => opt(v, a.kind, t)).join('')}</select></td><td><input ${base} data-field="url" value="${esc(a.url || '')}" placeholder="https://drive.google.com/…" aria-label="Link"></td><td><input ${base} data-field="name" value="${esc(a.name || '')}" placeholder="optional" aria-label="Label"></td><td style="white-space:nowrap">${attOpenCell(own, obj.id, i, u)}</td></tr>`;
  });
  return h + `</tbody></table>`;
}
const attUrls = (obj, kind) => (obj && obj.att || []).filter(a => a.kind === kind && safeUrl(a.url)).map(a => safeUrl(a.url));
function attBomCell(b) {
  const o = attOwnOfBom(b);
  if (!o) return '';
  return (o.att || []).filter(a => safeUrl(a.url)).map(a => `<a href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener noreferrer" title="${esc(a.name || a.url)}">${esc(ATT_SHORT[a.kind] || 'Doc')}</a>`).join(' ');
}

/* ---------------- build options: a part slot that can be fitted, left out, or replaced by an alternative ----------------
   m.options = [{ id, name, slot: compId, sel: choiceId, choices: [{ id, name, kind: 'fitted' | 'none' | 'alt',
     label, code, pn, mfr, links: 'IN-1>OUT-1, IN-2>OUT-2', gauge, parts: 'one line per part' }] }]
   The harness is the same in every build: it still ends in the plugs that mate the slot part.
   An alternative ('alt') takes the slot part's place: its through-connections become wires of a built item. */
const OPT_KINDS = [['fitted', 'Fitted'], ['none', 'Not fitted'], ['alt', 'Alternative part']];
function optSel(o) { return (o.choices || []).find(c => c.id === o.sel) || (o.choices || [])[0]; }
function effModel(m) {
  const opts = (m.options || []).filter(o => o.slot && (o.choices || []).length);
  if (!opts.length) return m;
  const e = { ...m, components: m.components.slice(), wires: m.wires.slice(), cables: (m.cables || []).slice() };
  for (const o of opts) {
    const ch = optSel(o); if (!ch || ch.kind === 'fitted') continue;
    const i = e.components.findIndex(c => c.id === o.slot); if (i < 0) continue;
    const c0 = e.components[i];
    if (ch.kind === 'none') { e.components[i] = { ...c0, label: `${c0.label || ''} · NOT FITTED (${ch.name})`, optOut: true, optAlt: ch.name }; continue; }
    e.components[i] = { ...c0, label: ch.label || ch.name, mfr: ch.mfr || '', pn: ch.pn || '', optOut: true, optAlt: ch.name };
    const cid = 'opt~' + o.id;
    e.cables.push({ id: cid, code: ch.code || 'OPT', pn: ch.pn || 'TBC', mfr: ch.mfr || '', length: '', desc: `${ch.label || ch.name} (option "${o.name}": ${ch.name})${ch.parts ? ' · ' + String(ch.parts).split(/\n+/).filter(Boolean).join('; ') : ''}` });
    const ks = m.connectors.filter(k => k.compId === c0.id);
    const pinOf = ref => { const mm = /^\s*(.+?)-([^-\s]+)\s*$/.exec(ref || ''); if (!mm) return null; const k = ks.find(q => upk(q.name) === upk(mm[1])); return k && m.pins.find(p => p.connId === k.id && String(p.pin) === mm[2]); };
    String(ch.links || '').split(/[,;\n]+/).forEach((ln, j) => {
      const [x, y] = ln.split(/>|→|->/); const a = pinOf(x), b = pinOf(y); if (!a || !b) return;
      const gnd = /GND|GROUND|0 ?V/i.test(a.signal + ' ' + a.type);
      e.wires.push({ id: `${cid}~${j}`, a: a.id, b: b.id, colour: gnd ? 'Black' : 'Red', gauge: String(ch.gauge || ''), gaugeUnit: 'awg', ground: false, cable: cid, note: `${ch.name}: through-link` });
    });
  }
  return e;
}
// run a read-only view (checks, BoM, exports) on the selected build
function withEff(fn) { const m0 = model, i0 = I; const e = effModel(model); if (e === model) return fn(); model = e; I = index(e); try { return fn(); } finally { model = m0; I = i0; } }
const optOf = cid => (model.options || []).find(o => o.slot === cid);
function optBlock(c) {
  const o = optOf(c.id);
  let h = `<div class="toolrow" style="margin:16px 0 6px"><b style="flex:1;font:600 12px var(--f-cond);letter-spacing:.1em">BUILD OPTION</b>${o ? `<button class="btn sm" data-act="addchoice" data-id="${o.id}" type="button">+ Choice</button><button class="btn sm danger" data-act="delopt" data-id="${o.id}" type="button">Remove option</button>` : `<button class="btn sm" data-act="addopt" data-id="${c.id}" type="button" title="Let this part be left out or replaced by an alternative in some builds">+ Build option</button>`}</div>`;
  if (!o) return h + `<p class="hint" style="margin:0">Always fitted. Add a build option to let this part be left out or swapped for an alternative (the harness stays the same).</p>`;
  const B = f => `data-k="opt" data-id="${o.id}" data-field="${f}"`;
  h += `<div class="fields"><label class="f">Option name<input ${B('name')} value="${esc(o.name || '')}"></label><label class="f">Build shown<select data-k="opt" data-id="${o.id}" data-field="sel" data-rr="1">${o.choices.map(ch => opt(ch.id, o.sel, ch.name)).join('')}</select></label></div>`;
  o.choices.forEach((ch, i) => {
    const C = f => `data-k="optc" data-id="${o.id}" data-i="${i}" data-field="${f}"`;
    h += `<div class="conn" style="margin-top:8px"><div class="ch"><b>${esc(ch.name || 'Choice ' + (i + 1))}</b>${o.sel === ch.id ? '<span class="kindtag">shown</span>' : ''}<span style="flex:1"></span>${o.choices.length > 1 ? `<button class="btn sm danger" data-act="delchoice" data-id="${o.id}" data-i="${i}" type="button">Delete</button>` : ''}</div>
      <div class="cf"><label class="f">Choice name<input ${C('name')} value="${esc(ch.name || '')}"></label><label class="f">In this build<select ${C('kind')} data-rr="1">${OPT_KINDS.map(([v, t]) => opt(v, ch.kind, t)).join('')}</select></label>`;
    if (ch.kind === 'alt') h += `<label class="f">Shown as<input ${C('label')} value="${esc(ch.label || '')}" placeholder="e.g. Bypass link, 12 V direct"></label><label class="f">BoM code<input ${C('code')} value="${esc(ch.code || '')}" placeholder="e.g. BYP1"></label><label class="f">Part number<input ${C('pn')} value="${esc(ch.pn || '')}"></label><label class="f">Manufacturer<input ${C('mfr')} value="${esc(ch.mfr || '')}"></label><label class="f" title="Pins the alternative joins, e.g. IN-1>OUT-1, IN-2>OUT-2">Through-links<input ${C('links')} value="${esc(ch.links || '')}" placeholder="IN-1>OUT-1, IN-2>OUT-2"></label><label class="f">Link gauge (AWG)<input ${C('gauge')} value="${esc(ch.gauge || '')}"></label><label class="f" style="grid-column:1/-1">Parts (one per line)<textarea ${C('parts')} rows="4" style="width:100%;font:12px var(--f-mono)">${esc(ch.parts || '')}</textarea></label>`;
    h += `</div></div>`;
  });
  return h;
}
function optToolbar() {
  const os = (model.options || []).filter(o => (o.choices || []).length > 1);
  return os.map(o => `<label class="optsel" title="Build option: ${esc(o.name)}"><span>${esc(o.name)}</span><select data-optsel="${o.id}">${o.choices.map(ch => opt(ch.id, o.sel, ch.name)).join('')}</select></label>`).join('');
}

/* ---------------- fitted parts (kit) of a device: fuses, relays, terminals, seals… bought separately and fitted into it ----------------
   c.kit = [{ cat, pn, mfr, desc, qty, note }]; qty is a number or 'TBC' (wire in metres). Links come from the Parts tab entry with the same P/N. */
const KIT_CATS = ['Fuse', 'Relay', 'Contact', 'Seal', 'Cavity plug', 'Ring terminal', 'Splice', 'Wire', 'Hardware', 'Other'];
const kitQty = x => { const s = String(x.qty ?? '').trim().replace(',', '.'); return s !== '' && isFinite(+s) ? +s : 'TBC'; };
const kitUnit = x => x.cat === 'Wire' ? 'm' : 'pcs';
const kitPart = x => x.pn && !isTbc(x.pn) ? (model.parts || []).find(p => p.pn && upk(p.pn) === upk(x.pn)) : null;
function kitBlock(c) {
  const L = c.kit || [];
  let h = `<div class="toolrow" style="margin:16px 0 6px"><b style="flex:1;font:600 12px var(--f-cond);letter-spacing:.1em">FITTED PARTS (KIT)</b><button class="btn sm" data-act="addkit" data-id="${c.id}" type="button" title="Parts bought separately and fitted into this device: fuses, relays, terminals…">+ Part</button></div>`;
  if (!L.length) return h + `<p class="hint" style="margin:0">None. Add the fuses, relays, terminals and other loose parts this device needs. They are listed under the device in the System BoM and summed in the Purchase BoM.</p>`;
  h += `<table class="pins" style="table-layout:fixed;width:100%"><thead><tr><th style="width:104px">Category</th><th>Part number / description</th><th style="width:54px">Qty${L.some(x => x.cat === 'Wire') ? ' (m)' : ''}</th><th style="width:30px"></th></tr></thead><tbody>`;
  L.forEach((x, i) => {
    const b = `data-k="kit" data-id="${c.id}" data-i="${i}"`; const P = kitPart(x); const lk = P ? attLinks(P) : '';
    h += `<tr><td rowspan="2" style="border-bottom:1px solid var(--line)"><select ${b} data-field="cat" aria-label="Category">${KIT_CATS.map(v => opt(v, x.cat || 'Other', v)).join('')}</select></td><td style="border-bottom:0"><div style="display:flex;gap:6px;align-items:center"><input ${b} data-field="pn" value="${esc(x.pn || '')}" placeholder="P/N TBC" aria-label="Part number" style="font-family:var(--f-mono);flex:1">${lk ? `<span style="white-space:nowrap;font-size:11.5px">${lk}</span>` : ''}</div></td><td style="border-bottom:0"><input ${b} data-field="qty" value="${esc(x.qty ?? '')}" placeholder="TBC" aria-label="Quantity${x.cat === 'Wire' ? ' (m)' : ''}"></td><td rowspan="2" style="border-bottom:1px solid var(--line)"><button class="btn sm danger" data-act="delkit" data-id="${c.id}" data-i="${i}" type="button" aria-label="Remove this part">✕</button></td></tr>`;
    h += `<tr><td colspan="2" style="border-bottom:1px solid var(--line)"><input ${b} data-field="desc" value="${esc(x.desc || '')}" title="${esc([x.desc, x.note].filter(Boolean).join(' · '))}" placeholder="Description" aria-label="Description" style="color:var(--muted)"></td></tr>`;
  });
  const notes = L.filter(x => x.note).map(x => `<li><b>${esc(x.pn || x.desc)}</b>: ${esc(x.note)}</li>`).join('');
  return h + `</tbody></table><p class="hint" style="margin:6px 0 0">Wire quantity is in metres. Links come from the Parts tab entry with the same part number.</p>${notes ? `<ul class="hint" style="margin:4px 0 0;padding-left:18px">${notes}</ul>` : ''}`;
}
