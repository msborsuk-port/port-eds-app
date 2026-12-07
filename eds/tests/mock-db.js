// In-memory stand-in for the artifact runtime (db with nested collections, queries, leases; user; downloads), for tests only.
(() => {
  const cfg = window.__mockCfg || {};
  const store = window.__store = new Map(); const listeners = new Set(); window.__writes = []; window.__saves = [];
  const freeze = o => JSON.parse(JSON.stringify(o));
  const segs = p => p.split('/');
  const snapDoc = path => { const d = store.get(path); const f = d ? freeze(d) : undefined; return { id: segs(path).pop(), exists: !!d, data: () => f, metadata: { fromCache: false, hasPendingWrites: false } }; };
  const notify = () => setTimeout(() => listeners.forEach(l => l()), 5);
  const ro = p => (cfg.readOnlyPrefixes || []).some(x => p === x || p.startsWith(x + '/'));
  const deny = p => { const e = { code: 'invalid_argument', message: 'not allowed: ' + p }; return Promise.reject(e); };
  const docRef = path => ({
    id: segs(path).pop(), path,
    get: async () => snapDoc(path),
    set: async d => { if (ro(path)) return deny(path); window.__writes.push(['set', path]); store.set(path, freeze(d)); notify(); },
    update: async d => { if (ro(path)) return deny(path); if (!store.has(path)) throw { code: 'invalid_argument', message: 'missing' }; window.__writes.push(['update', path]); store.set(path, Object.assign(store.get(path), freeze(d))); notify(); },
    delete: async () => { if (ro(path)) return deny(path); window.__writes.push(['delete', path]); store.delete(path); notify(); },
    acquire: async () => ({ acquired: true, version: 1 }),
    onSnapshot: (next) => { let on = true; const l = () => on && next(snapDoc(path)); listeners.add(l); setTimeout(l, 20); return () => { on = false; listeners.delete(l); }; },
    collection: p => coll(path + '/' + p)
  });
  const query = (path, filters) => {
    const run = () => { const n = segs(path).length + 1; const docs = [...store.keys()].filter(k => k.startsWith(path + '/') && segs(k).length === n).sort()
        .filter(k => filters.every(([f, op, v]) => op === '==' ? store.get(k)[f] === v : true)).map(snapDoc);
      return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false, hasPendingWrites: false }, docChanges: () => [] }; };
    return {
      where: (f, op, v) => query(path, filters.concat([[f, op, v]])), orderBy: () => query(path, filters), limit: () => query(path, filters),
      get: async () => run(),
      onSnapshot: next => { let on = true; const l = () => on && next(run()); listeners.add(l); setTimeout(l, 30); return () => { on = false; listeners.delete(l); }; }
    };
  };
  const coll = path => Object.assign(query(path, []), { path, doc: id => docRef(path + '/' + (id || Math.random().toString(36).slice(2))) });
  const db = { doc: docRef, collection: coll };
  const user = { id: async () => cfg.uid || 'u-me', can: () => cfg.canWrite !== false, canEdit: () => !!cfg.canEdit, isOwner: () => !!cfg.canEdit,
    profiles: async ids => Object.fromEntries(ids.map(i => [i, { name: { 'u-alice': 'Alice Smith', 'u-me': 'Mark', 'u-bob': 'Bob' }[i] || '' }])) };
  const downloads = { save: async ({ filename, data }) => { window.__saves.push([filename, await data.text()]); return { status: 'saved' }; } };
  window.claude = { use: async n => (await new Promise(r => setTimeout(r, 20)), n === 'db' ? db : n === 'user' ? user : n === 'downloads' ? downloads : null) };
  // seed from window.__seed (path → data)
  for (const [k, v] of Object.entries(window.__seed || {})) store.set(k, freeze(v));
})();
