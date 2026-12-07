'use strict';
/* ---------------- export ---------------- */
async function saveFile(filename, data) {
  if (!downloads) { toast('Downloads aren’t available in this view'); return; }
  try { const r = await downloads.save({ filename, data }); if (r && r.status === 'saved') toast('Saved ' + filename); }
  catch (e) { const c = e && e.code; if (c === 'declined') return; if (c === 'rate_limited') toast('A save prompt is already open'); else toast('Couldn’t save: ' + ((e && e.message) || c)); }
}
function exportXlsx() {
  if (!window.XLSX) { toast('The Excel library didn’t load'); return; }
  const rows = exportRows().map(r => r.r);
  const ws = XLSX.utils.aoa_to_sheet([XL_HEAD, ...rows]);
  ws['!cols'] = [12, 10, 6, 14, 9, 10, 10, 13, 12, 7, 10, 7, 12, 22, 18, 16, 30, 8].map(w => ({ wch: w }));
  ws['!freeze'] = { xSplit: 0, ySplit: 1 };
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Architecture');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  saveFile(fileBase() + '-Architecture.xlsx', new Blob([out]));
}
async function exportPng() {
  let d; try { d = /^H:/.test(ui.view) ? harnessDiagram(ui.view) : await autoDiagram(effModel(model), null, dgOpts({ noUi: true })); if (!d) throw new Error('nothing to export'); } catch (e) { toast('Couldn’t draw the diagram: ' + (e && e.message || e)); return; }
  let scale = 2; if (d.W * d.H * 4 > 1.2e8) scale = 1;
  const img = new Image(); const url = URL.createObjectURL(new Blob([d.svg], { type: 'image/svg+xml' }));
  img.onload = () => {
    const cv = document.createElement('canvas'); cv.width = Math.round(d.W * scale); cv.height = Math.round(d.H * scale);
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fbfcfb'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(img, 0, 0, cv.width, cv.height);
    URL.revokeObjectURL(url);
    cv.toBlob(b => { if (b) saveFile(/^H:/.test(ui.view) ? `Harness-${((model.harnesses.find(x => 'H:' + x.id === ui.view) || {}).code || 'H')}.png` : fileBase() + '-Wiring' + (ui.view === 'all' ? '' : '-' + ui.view) + '.png', b); else toast('Couldn’t render the PNG'); }, 'image/png');
  };
  img.onerror = () => { URL.revokeObjectURL(url); toast('Couldn’t render the PNG'); };
  img.src = url;
}
