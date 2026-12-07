'use strict';
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const natCmp = (a, b) => coll.compare(String(a), String(b));
const uid = p => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const clone = o => JSON.parse(JSON.stringify(o));
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };

const TYPES = ['', 'POWER', 'GROUND', 'COMMS', 'SIGNAL', 'CAMERA', 'RF'];
const PS = ['', 'Pin', 'Socket'];
const COLOURS = { Red: '#d0342c', Black: '#1d1f22', Blue: '#1f5fd1', Green: '#1e9b45', Yellow: '#efc31a', White: '#fbfbf8', Orange: '#f07c12', Brown: '#7a4a24', Grey: '#8a929a', Violet: '#7b3fbf', Pink: '#e86fa6',
  'Orange/White': ['#fbfbf8', '#f07c12'], 'Blue/White': ['#fbfbf8', '#1f5fd1'], 'Green/White': ['#fbfbf8', '#1e9b45'], 'Brown/White': ['#fbfbf8', '#7a4a24'], 'Red/Black': ['#d0342c', '#1d1f22'] };
const ABBR = { Red: 'RD', Black: 'BK', Blue: 'BU', Green: 'GN', Yellow: 'YE', White: 'WH', Orange: 'OG', Brown: 'BN', Grey: 'GY', Violet: 'VT', Pink: 'PK', 'Orange/White': 'WH/OG', 'Blue/White': 'WH/BU', 'Green/White': 'WH/GN', 'Brown/White': 'WH/BN', 'Red/Black': 'RD/BK' };
const GREY = '#9aa3ad';
const XL_HEAD = ['Component', 'Connector', 'Pin', 'Signal', 'Type', 'Voltage (V)', 'Current (A)', 'To Component', 'To Connector', 'To Pin', 'Pin/Socket', 'Gauge', 'Colour', 'Connector P/N', 'Contact P/N', 'Accessory PNs', 'Comments', 'Kind'];

const blank = () => ({ schema: 1, version: 0, updatedAt: '', components: [], connectors: [], pins: [], wires: [] });
let model = blank();
let I = null;
const ui = { tab: 'comp', sel: null, filter: '', tfilter: '', mode: lsGet('pbw-mode') === 'manual' ? 'manual' : 'live', zoom: parseFloat(lsGet('pbw-zoom')) || 0, view: (['all', 'power', 'can', 'data', 'control'].includes(lsGet('pbw-view')) || /^H:/.test(lsGet('pbw-view') || '')) ? lsGet('pbw-view') : 'all', showUnused: lsGet('pbw-unused') === '1', expand: lsGet('pbw-cables') === '1' };
const state = { readOnly: false, stale: false };
let rgDraw = null; // region being drawn (visual-only boundaries)

/* ---------------- model index ---------------- */
function index(m) {
  const comp = new Map(m.components.map(c => [c.id, c]));
  const conn = new Map(m.connectors.map(k => [k.id, k]));
  const pin = new Map(m.pins.map(p => [p.id, p]));
  const connsOf = new Map(m.components.map(c => [c.id, []]));
  for (const k of m.connectors) if (connsOf.has(k.compId)) connsOf.get(k.compId).push(k);
  const pinsOf = new Map(m.connectors.map(k => [k.id, []]));
  for (const p of m.pins) if (pinsOf.has(p.connId)) pinsOf.get(p.connId).push(p);
  for (const arr of pinsOf.values()) arr.sort((a, b) => natCmp(a.pin, b.pin));
  const wiresOf = new Map();
  for (const w of m.wires) for (const e of [w.a, w.b]) if (e) { if (!wiresOf.has(e)) wiresOf.set(e, []); wiresOf.get(e).push(w); }
  const compOfPin = id => { const p = pin.get(id); const k = p && conn.get(p.connId); return k && comp.get(k.compId); };
  const pinLabel = id => { const p = pin.get(id); if (!p) return '?'; const k = conn.get(p.connId); const c = k && comp.get(k.compId); return `${c ? c.name : '?'} ${k ? k.name : '?'}-${p.pin}`; };
  return { comp, conn, pin, connsOf, pinsOf, wiresOf, compOfPin, pinLabel };
}
/* ---------------- wire gauge: mm² or AWG ---------------- */
const MM2_STD = ['0.14', '0.22', '0.35', '0.5', '0.75', '1', '1.5', '2.5', '4', '6', '10', '16', '25', '35', '50', '70', '95'];
const AWG_STD = ['28', '26', '24', '22', '20', '18', '16', '14', '12', '10', '8', '6', '4', '2', '1', '1/0', '2/0', '3/0', '4/0'];
const awgName = n => n <= 0 ? (1 - n) + '/0' : String(n);
function awgIndex(s) { s = String(s).trim(); if (/^[1-4]\/0$/.test(s)) return 1 - parseInt(s, 10); if (/^0{2,4}$/.test(s)) return 1 - s.length; return /^\d{1,2}$/.test(s) ? parseInt(s, 10) : NaN; }
function awgToMm2(s) { const n = awgIndex(s); if (isNaN(n) || n < -3 || n > 40) return null; const d = 0.127 * Math.pow(92, (36 - n) / 39); return Math.PI / 4 * d * d; }
function mm2ToAwg(a) { if (!(a > 0)) return null; let best = null, bd = Infinity; for (let n = -3; n <= 40; n++) { const d = Math.abs(Math.log(awgToMm2(awgName(n)) / a)); if (d < bd) { bd = d; best = n; } } return awgName(best); }
function nearestAwg(a) { let best = null, bd = Infinity; for (const v of AWG_STD) { const d = Math.abs(Math.log(awgToMm2(v) / a)); if (d < bd) { bd = d; best = v; } } return best; }
function nearestMm2(a) { let best = null, bd = Infinity; for (const v of MM2_STD) { const d = Math.abs(Math.log(+v / a)); if (d < bd) { bd = d; best = v; } } return best; }
// Reads "0.75", "0,75 mm2", "20 AWG", "AWG 20", "#20", "4/0"; a bare number takes defUnit.
function parseGauge(raw, defUnit) {
  const du = defUnit === 'awg' ? 'awg' : 'mm2';
  const s = String(raw ?? '').trim(); if (!s) return { gauge: '', unit: du };
  const low = s.toLowerCase().replace(/\s+/g, ' ');
  const A = '(\\d{1,2}|[1-4]\\/0|0{2,4})';
  let m = low.match(new RegExp('^(?:awg|#) ?' + A + '$')) || low.match(new RegExp('^' + A + ' ?(?:awg|ga)$'));
  if (m) return { gauge: m[1], unit: 'awg' };
  m = low.match(/^(\d*[.,]?\d+) ?(mm²|mm2|mm\^2|sq ?mm|mm)?$/);
  if (m) {
    if (!m[2] && du === 'awg' && awgToMm2(m[1]) != null) return { gauge: m[1], unit: 'awg' };
    return { gauge: String(parseFloat(m[1].replace(',', '.'))), unit: 'mm2' };
  }
  if (du === 'awg' && /^[1-4]\/0$/.test(low)) return { gauge: low, unit: 'awg' };
  return { gauge: s, unit: du };
}
const gaugeMm2 = w => !w || !w.gauge ? null : (w.gaugeUnit === 'awg' ? awgToMm2(w.gauge) : (isFinite(+w.gauge) && +w.gauge > 0 ? +w.gauge : null));
const fmtGauge = w => !w || !w.gauge ? '' : (w.gaugeUnit === 'awg' ? w.gauge + ' AWG' : w.gauge + ' mm²');
function gaugeAlt(w) { const a = gaugeMm2(w); if (a == null) return ''; return w.gaugeUnit === 'awg' ? '≈ ' + (a < 1 ? a.toFixed(2) : a.toFixed(1)) + ' mm²' : '≈ ' + mm2ToAwg(a) + ' AWG'; }
const gaugeCell = w => !w.gauge ? null : (w.gaugeUnit === 'awg' ? w.gauge + ' AWG' : num(w.gauge));

function normalize(m) {
  const b = blank();
  for (const k of Object.keys(b)) if (m[k] === undefined) m[k] = b[k];
  m.components.forEach(c => { c.kind = c.kind === 'inline' || c.kind === 'splice' ? c.kind : ''; c.col = c.kind ? null : (+c.col || 1); c.label = c.label || ''; });
  m.connectors.forEach(k => { k.side = k.side || 'auto'; ['pn', 'contact', 'accessory'].forEach(f => k[f] = k[f] || ''); k.gender = k.gender === 'M' || k.gender === 'F' ? k.gender : ''; });
  m.pins.forEach(p => ['signal', 'type', 'voltage', 'current', 'ps', 'comment'].forEach(f => p[f] = p[f] == null ? '' : String(p[f])));
  m.wires.forEach(w => { w.colour = w.colour || ''; w.gauge = w.gauge == null ? '' : String(w.gauge); { const g = parseGauge(w.gauge, w.gaugeUnit); w.gauge = g.gauge; w.gaugeUnit = g.unit; } w.note = w.note || ''; w.ground = !!w.ground; if (w.ground) w.b = null; });
  syncInline(m);
  normalizeHarness(m);
  return m;
}
