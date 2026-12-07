import json
from playwright.sync_api import sync_playwright
root='/home/claude/eds'
st=dict(json.loads(open(root+'/tests/out_state.json').read()))
cfg={'canEdit':True,'uid':'u-me'}
html=open(root+'/index.html',encoding='utf8').read().replace('<head>','<head>'+f'<script>window.__seed={json.dumps(st)};window.__mockCfg={json.dumps(cfg)};</script><script src="tests/mock-db.js"></script>',1)
open(root+'/_test_shot.html','w').write(html)
with sync_playwright() as pw:
    b=pw.chromium.launch(); pg=b.new_page(viewport={'width':1300,'height':820})
    pg.goto(f'file://{root}/_test_shot.html#portbot'); pg.wait_for_timeout(4000)
    pg.click('#moreBtn'); pg.wait_for_timeout(300); pg.screenshot(path=root+'/tests/out_more.png')
    pg.keyboard.press('Escape'); pg.evaluate("revisionsDialog('portbot')"); pg.wait_for_timeout(800); pg.screenshot(path=root+'/tests/out_revs.png')
    b.close()
