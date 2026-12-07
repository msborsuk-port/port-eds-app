import json, sys, time
from playwright.sync_api import sync_playwright
root='/home/claude/eds'
seed=open(root+'/tests/seed.json').read()

def page_html(cfg):
    html=open(root+'/index.html',encoding='utf8').read()
    inj=f'<script>window.__seed={seed};window.__mockCfg={json.dumps(cfg)};</script><script src="tests/mock-db.js"></script>'
    return html.replace('<head>','<head>'+inj,1)
errs=[]
def mk(pw, cfg, name):
    open(f'{root}/_test_{name}.html','w').write(page_html(cfg))
    b=pw.chromium.launch(); pg=b.new_page(viewport={'width':1400,'height':900})
    pg.on('pageerror', lambda e: errs.append(name+' PAGEERR '+str(e)))
    pg.on('console', lambda m: errs.append(name+' '+m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None)
    pg.goto(f'file://{root}/_test_{name}.html'); return b,pg
st=lambda pg: pg.text_content('#statusText')
ok=lambda c,msg: print(('PASS ' if c else 'FAIL ')+msg)
with sync_playwright() as pw:
    # 1. Contributor first: upgrade pending
    b,pg=mk(pw,{'canEdit':False,'uid':'u-bob'},'contrib0'); pg.wait_for_timeout(2500)
    ok('Upgrade pending' in st(pg) and 'Editor needs to open it' in pg.inner_text('#banners'), 'contributor sees upgrade pending: '+st(pg)); b.close()
    # 2. Editor: migration
    b,pg=mk(pw,{'canEdit':True,'uid':'u-me','readOnlyPrefixes':['projects','arch']},'ed'); pg.wait_for_timeout(6000)
    rec=pg.evaluate("__store.get('edsMeta/migration')")
    ok(rec and rec['ok'] and rec['done'], 'migration record ok: '+json.dumps({k:rec[k] for k in ('ok','libraryParts')}) + ' ' + json.dumps(rec['projects'][0]['mismatched']))
    ok(pg.text_content('#projName')=='PortBot AV', 'opens PortBot AV, status: '+st(pg))
    keys=sorted(pg.evaluate("[...__store.keys()]")); print('  shards:', [k for k in keys if 'shards' in k])
    legacy_same=pg.evaluate("JSON.stringify(__store.get('arch/model'))===JSON.stringify(window.__seed['arch/model']) && JSON.stringify(__store.get('projects/portbot'))===JSON.stringify(window.__seed['projects/portbot'])")
    ok(legacy_same, 'legacy arch/model untouched')
    ok(pg.evaluate("model.components.length")==40 and pg.evaluate("model.pins.length")==3120 and pg.evaluate("model.parts.length")==61, 'model assembled: comps/pins/parts')
    ok(pg.evaluate("model.components[0].dgPos && model.components[0].dgPos.all.x===0 && model.components[5].dgH===300 && model.connectors[1].dgGap===36"), 'layout fields restored on components/connectors')
    # 3. edit one pin → only pins shards written
    pg.evaluate("__writes.length=0"); pg.wait_for_timeout(300)
    pg.evaluate("mutate(m=>{m.pins[5].signal='CHANGED'})"); pg.wait_for_timeout(2000)
    w=pg.evaluate("__writes"); print('  writes after pin edit:', w)
    ok(all('/shards/pins-' in x[1] or x[1].startswith('edsProjects/portbot') and 'shards' not in x[1] for x in w) and any('pins-0' in x[1] for x in w), 'pin edit writes only pins shards (+card)')
    pg.evaluate("__writes.length=0"); pg.evaluate("mutate(m=>{m.pins[2000].signal='CHANGED AGAIN'})"); pg.wait_for_timeout(2000)
    w2=[x for x in pg.evaluate("__writes") if 'pins-' in x[1]]
    ok(len(w2)<=2, 'second edit rewrites only its page + head: '+str(w2))
    # 4. remote layout change by someone else while local pins dirty → applied, no conflict
    pg.evaluate("__writes.length=0")
    pg.evaluate("""(()=>{const h=__store.get('edsProjects/portbot/shards/layout-0'); h.v=h.v+1; h.w='other'; h.by='u-alice'; h.d.c.c1={dgPos:{all:{x:999,y:9}}}; h.h=null; __store.set('edsProjects/portbot/shards/layout-0',h);})()""")
    pg.evaluate("mutate(m=>{m.pins[6].signal='LOCAL'})")
    pg.evaluate("claude.use('db').then(d=>d.doc('edsMeta/ping').set({x:1}))"); pg.wait_for_timeout(2500)
    ok(pg.evaluate("model.components[1].dgPos.all.x")==999 and pg.evaluate("model.pins[6].signal")=='LOCAL', 'remote layout applied while local pin edit kept; status: '+st(pg))
    ok('Alice' in st(pg) or 'Saved' in st(pg), 'status names who: '+st(pg))
    # 5. conflict: remote pins change while local pins dirty
    pg.evaluate("""(()=>{ clearTimeout(saveTimer); })()""")
    pg.evaluate("model.pins[7].signal='MINE'; scheduleSave(); clearTimeout(saveTimer);")
    pg.evaluate("""(()=>{const h=__store.get('edsProjects/portbot/shards/pins-0'); h.v=h.v+1; h.w='other2'; h.by='u-alice'; h.d.pins[0].signal='THEIRS'; h.h[0]=hash(canon(h.d)); __store.set('edsProjects/portbot/shards/pins-0',h); claude.use('db').then(d=>d.doc('edsMeta/ping').set({x:2}));})()""")
    pg.wait_for_timeout(1500)
    ok('Someone else changed the pins' in pg.inner_text('#banners'), 'conflict banner shown for pins')
    pg.click('#bn-conflict-project [data-bn="1"]'); pg.wait_for_timeout(2000)
    ok(pg.evaluate("__store.get('edsProjects/portbot/shards/pins-0').w")==pg.evaluate("SESSION"), 'keep mine rewrote pins')
    # 6. library: editor edits parts → edsLibrary written
    pg.evaluate("__writes.length=0"); pg.evaluate("mutate(m=>{m.parts[0].desc='Edited by editor'})"); pg.wait_for_timeout(1500)
    ok(any('edsLibrary/parts/shards/parts-0'==x[1] for x in pg.evaluate("__writes")), 'editor library edit saved to edsLibrary')
    # 7. release revision, view, compare, back
    pg.evaluate("revisionsDialog('portbot')"); pg.wait_for_timeout(500)
    pg.click('#rvNew'); pg.fill('#rvName','Rev E'); pg.fill('#rvNote','test'); pg.click('#rvOk'); pg.wait_for_timeout(2500)
    revs=[k for k in pg.evaluate("[...__store.keys()]") if k.startswith('edsRevs/')]; print('  rev docs:', len(revs))
    ok(any(k.count('/')==1 for k in revs) and any('parts-0' in k for k in revs), 'revision stored with library')
    pg.evaluate("mutate(m=>{m.components[2].name='DEV2-RENAMED'})"); pg.wait_for_timeout(1500)
    pg.click('#rvList [data-ra="cmp"]'); pg.wait_for_timeout(1000)
    txt=pg.inner_text('.dlg'); ok('DEV2-RENAMED' in txt and 'Changed' in txt, 'compare shows changed component')
    pg.click('#cmBack'); pg.wait_for_timeout(600); pg.click('#rvList [data-ra="view"]'); pg.wait_for_timeout(1500)
    ok(pg.text_content('#projName')=='PortBot AV · Rev E' and pg.evaluate("state.readOnly") and pg.evaluate("model.components[2].name")=='DEV2', 'revision opens read-only with its name: '+pg.text_content('#projName'))
    pg.evaluate("__writes.length=0"); pg.evaluate("mutate(m=>{m.components[3].name='NOPE'})"); pg.wait_for_timeout(1200)
    ok(not [x for x in pg.evaluate("__writes") if 'shards' in x[1]], 'no writes while viewing revision')
    pg.click('#bn-rev [data-bn="0"]'); pg.wait_for_timeout(2000)
    ok(pg.evaluate("model.components[2].name")=='DEV2-RENAMED' and not pg.evaluate("state.readOnly"), 'back to working copy, editable')
    # 8. plugin export + check
    pg.click('#moreBtn'); pg.wait_for_timeout(200); items=pg.eval_on_selector_all('#moreMenu button','e=>e.map(x=>x.textContent)'); print('  more menu:', items)
    pg.click('#moreMenu button:has-text("Export project file")'); pg.wait_for_timeout(800)
    sv=pg.evaluate("__saves.map(s=>[s[0], JSON.parse(s[1]).format, JSON.parse(s[1]).model.pins.length])"); ok(sv and sv[-1][1]=='port-eds-project' and sv[-1][2]==3120, 'project file exported: '+str(sv))
    pg.evaluate("mutate(m=>{m.components[4].name=m.components[3].name})"); pg.wait_for_timeout(500)
    ok(any('same name is used' in c['msg'] for c in pg.evaluate("computeChecks()")), 'plugin check reports duplicate names')
    # 9. new / duplicate / delete / restore / purge
    pg.evaluate("projectsDialog()"); pg.wait_for_timeout(300); pg.click('#pjNew'); pg.fill('#pfName','Gen 6 dock'); pg.fill('#pfCode','g6'); pg.click('#pfOk'); pg.wait_for_timeout(2500)
    ok(pg.text_content('#projName')=='Gen 6 dock' and pg.evaluate("model.components.length")==0 and pg.evaluate("model.parts.length")==61, 'new project blank with shared library')
    pg.evaluate("projectsDialog()"); pg.wait_for_timeout(300); pg.click('.pjrow:has-text("PortBot AV") [data-pa=dup]'); pg.click('#pfOk'); pg.wait_for_timeout(3000)
    ok(pg.text_content('#projName')=='PortBot AV copy' and pg.evaluate("model.pins.length")==3120, 'duplicate copies the model')
    pg.evaluate("projectsDialog()"); pg.wait_for_timeout(300); pg.click('.pjrow:has-text("PortBot AV copy") [data-pa=del]'); pg.click('#mYes'); pg.wait_for_timeout(2000)
    pg.evaluate("document.querySelector('.pjgone').open=true"); pg.click('.pjgone [data-pa=purge]'); pg.click('#mYes'); pg.wait_for_timeout(2500)
    left=[k for k in pg.evaluate("[...__store.keys()]") if k.startswith('edsProjects/') and 'portbot' not in k]
    print('  remaining non-portbot eds docs:', left)
    ok(all('PortBot AV copy' not in json.dumps(pg.evaluate(f"__store.get('{k}')")) for k in left if k.count('/')==1), 'purged copy removed')
    # legacy snapshot download
    pg.evaluate("projectsDialog()"); pg.wait_for_timeout(300); pg.click('#pjLegacy'); pg.wait_for_timeout(1000)
    sv=pg.evaluate("__saves.map(s=>s[0])"); ok('PORT-EDS-snapshot-2026-12-07.json' in sv, 'legacy snapshot downloaded')
    state=pg.evaluate("JSON.stringify([...__store.entries()])"); b.close()
    # 10. Contributor after migration: parts edit reverted, pin edit saved
    open(root+'/tests/out_state.json','w').write(state)
    st_seed=dict(json.loads(state))
    cfg={'canEdit':False,'uid':'u-bob','readOnlyPrefixes':['projects','arch','edsLibrary','edsRevs','edsMeta']}
    html=open(root+'/index.html',encoding='utf8').read().replace('<head>','<head>'+f'<script>window.__seed={json.dumps(st_seed)};window.__mockCfg={json.dumps(cfg)};</script><script src="tests/mock-db.js"></script>',1)
    open(f'{root}/_test_c2.html','w').write(html)
    b=pw.chromium.launch(); pg=b.new_page(viewport={'width':1400,'height':900}); pg.on('pageerror', lambda e: errs.append('c2 PAGEERR '+str(e)))
    pg.goto(f'file://{root}/_test_c2.html'); pg.wait_for_timeout(4000)
    pg.evaluate("openProject('portbot')"); pg.wait_for_timeout(3000)
    print('  contributor opens:', pg.text_content('#projName'), '|', st(pg))
    pg.evaluate("__writes.length=0"); pg.evaluate("mutate(m=>{m.parts[0].desc='contrib edit'; m.pins[1].signal='CONTRIB'})"); pg.wait_for_timeout(2000)
    w=pg.evaluate("__writes"); ok(pg.evaluate("model.parts[0].desc")!='contrib edit' and any('pins-' in x[1] for x in w) and not any('edsLibrary' in x[1] for x in w), 'contributor: library change reverted, pin saved '+str(w))
    toast=pg.evaluate("(document.querySelector('.toast')||{}).textContent"); print('  toast:', toast)
    b.close()
print('ERRORS:', errs[:15])
