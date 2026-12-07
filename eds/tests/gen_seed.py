# A synthetic legacy model shaped like the PortBot one: devices with links, inline + splice, layout, harnesses, parts.
import json, random
random.seed(1)
comps, conns, pins, wires, parts = [], [], [], [], []
for i in range(40):
    cid=f'c{i}'; comps.append({'id':cid,'name':f'DEV{i}','label':f'Device {i} → test Ω','kind':'' if i%7 else 'inline','mfr':'Acme','pn':f'PN-{i}',
        'att':[{'kind':'spec','name':'Datasheet','url':f'https://example.com/{i}.pdf'}],'dgPos':{'all':{'x':i*90,'y':i*18},'power':{'x':9,'y':i}}, 'col':2})
    if i%5==0: comps[-1]['dgH']=300
    for j in range(3):
        kid=f'k{i}_{j}'; conns.append({'id':kid,'compId':cid,'name':f'X{j}','pn':'AT06-6S','contact':'','accessory':'','gender':'','side':'auto', **({'dgGap':36} if j==1 else {})})
        for n in range(26):
            pins.append({'id':f'p{i}_{j}_{n}','connId':kid,'pin':str(n+1),'signal':f'SIG {i}.{j}.{n} '+'x'*20,'type':random.choice(['POWER','GROUND','COMMS','SIGNAL','']),
                         'voltage':'13.8','current':'','fuse':'','ps':'','comment':'Long comment about routing and the harness side of things '*2})
for i in range(900):
    a=random.choice(pins)['id']; b=random.choice(pins)['id']
    wires.append({'id':f'w{i}','a':a,'b':b,'colour':'Red','gauge':'20','gaugeUnit':'awg','ground':False,'note':'','harness':'h1' if i%3 else ''})
for i in range(60): parts.append({'id':f'pt{i}','pn':f'AT60-{i}','type':'contact','mfr':'Amphenol','desc':'Pin contact','gmin':'0.5','gmax':'1.3','contacts':'','wedge':'','seal':'','plug':'','cavities':'','unit':'','att':[]})
parts.append({'id':'ptnopn','pn':'','type':'other','mfr':'','desc':'no pn','gmin':'','gmax':'','contacts':'','wedge':'','seal':'','plug':'','cavities':'','unit':''})
m={'schema':1,'version':2832,'updatedAt':'2026-12-07T14:20:58.828Z','components':comps,'connectors':conns,'pins':pins,'wires':wires,
   'harnesses':[{'id':'h1','code':'H1','name':'Main','drawingNo':'PB-HAR-001','rev':'0.1','wireType':'TXL','allowance':50,'labelPn':'','notes':'','root':'k:k0_0','nodes':{},'breakouts':[]}],
   'cables':[{'id':'cb1','code':'C01','desc':'cable','pn':'X','mfr':'','length':''}], 'parts':parts,
   'options':[], 'regions':[{'id':'r1','view':'all','name':'Box','color':'#2F6FB0','pts':[0,0,10,10,10,0]}],
   'dgOff':{'all':['w1','w2']}, 'dgRoutes':{'all':{'w3':[1,2,3,4]}}}
seed={'projects/portbot':{'name':'PortBot AV','code':'PB','desc':'AV system','model':'arch/model','createdAt':'2026-11-11T15:00:00.000Z','updatedAt':'2026-12-07T14:20:58.828Z'},
      'arch/model':m}
s=json.dumps(seed); print('model bytes', len(json.dumps(m).encode()), 'pins bytes', len(json.dumps(pins).encode()))
open('seed.json','w').write(s)
