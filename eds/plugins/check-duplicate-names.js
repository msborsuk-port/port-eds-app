'use strict';
// Example check plugin: two components with the same reference (e.g. two "J3") make pin labels,
// harness drawings and the Excel round trip ambiguous.
EDS.registerCheck({
  id: 'duplicate-component-names', label: 'Duplicate component names',
  run(ctx) {
    const seen = new Map(), out = [];
    for (const c of ctx.model.components) {
      const k = String(c.name || '').trim().toUpperCase(); if (!k) continue;
      if (seen.has(k)) out.push({ sev: 'error', comp: c.id, msg: `${c.name}: the same name is used by another component. Give each component its own reference.` });
      else seen.set(k, c.id);
    }
    return out;
  }
});
