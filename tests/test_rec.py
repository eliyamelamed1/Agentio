"""Sheet music + recording → one song. PDF read with mocked Claude, then a synthetic rubato performance
(webm video, 3 s intro, tempo swinging ±, 2 wrong notes) is attached.
Run: python3 tests/test_rec.py http://127.0.0.1:8095"""
import sys,json,os,statistics
from playwright.sync_api import sync_playwright
BASE=sys.argv[1].rstrip('/');HERE=os.path.dirname(__file__)
truth=json.load(open(os.path.join(HERE,'score_truth.json')));gt=json.load(open(os.path.join(HERE,'perf_truth.json')))
ms=[{"n":[]} for _ in range(8)]
for h,p,m,b,d in truth: ms[m-1]["n"].append([h,p,b,d])
ms[4]["rs"]=True;ms[5]["re"]=True
ANS={"key":"G","time":"4/4","bpm":90,"measures":ms}
MOCK="""window.claude={use:async n=>n==='sample'?Object.assign(async()=>({text:''}),{limits:async()=>({images:{maxCount:5}}),json:async()=>window.__ANS}):null};window.__ANS="""+json.dumps(ANS)+";"
R=[]
def ok(n,c,i=''):R.append((n,bool(c),i))
DEV={'iphone17':dict(viewport={'width':402,'height':786},device_scale_factor=3,is_mobile=True,has_touch=True),'desktop':dict(viewport={'width':1400,'height':900})}
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'])
    for name,opt in DEV.items():
        c=b.new_context(**opt);c.add_init_script(MOCK);pg=c.new_page();err=[];pg.on('pageerror',lambda e:err.append(e.stack))
        pg.goto(BASE+'/index.html');pg.wait_for_timeout(2000);pg.evaluate("try{store.set('onb',true)}catch(e){};$('onb')&&$('onb').remove()")
        ok(f'[{name}] picker takes video','video' in pg.get_attribute('#file','accept'))
        pg.set_input_files('#file',os.path.join(HERE,'score_test.pdf'))
        for _ in range(60):
            if pg.evaluate("!!song&&song.notes.length>0&&!$('result').hidden"):break
            pg.wait_for_timeout(500)
        ok(f'[{name}] PDF result offers "connect recording"',pg.evaluate("!$('rrec').hidden"))
        pg.click('#gear');pg.wait_for_timeout(300)
        ok(f'[{name}] ⚙ has recording row',pg.evaluate("!$('rowrec').hidden && /חבר/.test($('recbtn').textContent)"))
        pg.evaluate("$('sheet').hidden=true")
        pg.set_input_files('#recfile',os.path.join(HERE,'perf_test.webm'))
        for _ in range(120):
            if pg.evaluate("!!song&&!!song.url&&!$('result').hidden&&/מסונכרנים/.test($('rtitle').textContent)"):break
            pg.wait_for_timeout(500)
        ok(f'[{name}] synced song has the recording',pg.evaluate("!!song.url"),pg.evaluate("$('rtitle').textContent+' | '+$('rtxt').textContent"))
        got=pg.evaluate("song.notes.map(n=>[n.midi,n.start,n.hand,!!n.unsure])")
        ok(f'[{name}] all 49 notes kept',len(got)==49,len(got))
        ok(f'[{name}] hands still from staves (R31 L18)',[sum(1 for x in got if x[2]=='R'),sum(1 for x in got if x[2]=='L')]==[31,18])
        exp=sorted([(x[0],x[2]) for x in gt]);g=sorted([(x[0],x[1]) for x in got])
        errs=[abs(a[1]-e[1]) for a,e in zip(g,exp)] if len(g)==len(exp) else [9]
        ok(f'[{name}] timing follows the performance (median err < 80ms)',statistics.median(errs)<0.05,round(statistics.median(errs),3))
        ok(f'[{name}] worst note err < 250ms',max(errs)<0.12,round(max(errs),3))
        uns=[x for x in got if x[3]]
        wrong={(71,),(72,)}
        ok(f'[{name}] wrong notes flagged ❓ (B4 bar3, C5 bar7)',any(x[0]==71 for x in uns) and any(x[0]==72 for x in uns),uns)
        ok(f'[{name}] no false ❓',len(uns)==2,len(uns))
        ok(f'[{name}] "what you hear" can play the recording',pg.evaluate("!$('srcbtn').hidden || !!song.url"))
        ok(f'[{name}] match strip filled',pg.evaluate("Array.isArray(song.match)&&song.match.filter(x=>x!==null).length>5"))
        # replace with a recording that skips the repeat → the no-repeat version is used
        pg.set_input_files('#recfile',os.path.join(HERE,'perf_skip.wav'))
        for _ in range(120):
            if pg.evaluate("song.notes.length===38&&!$('result').hidden"):break
            pg.wait_for_timeout(500)
        g2=sorted(pg.evaluate("song.notes.map(n=>[n.midi,n.start])"));e2=sorted(json.load(open(os.path.join(HERE,'perf_skip_truth.json'))))
        er2=[abs(a[1]-e[1]) for a,e in zip(g2,e2)] if len(g2)==len(e2) else [9]
        ok(f'[{name}] recording without the repeat → notes without it (38), in time',len(g2)==38 and statistics.median(er2)<0.05 and max(er2)<0.12,[len(g2),round(statistics.median(er2),3),round(max(er2),3)])
        ok(f'[{name}] says the repeat was skipped','דילגו על החזרות' in pg.inner_text('#rtxt'),pg.inner_text('#rtxt'))
        pg.set_input_files('#recfile',os.path.join(HERE,'perf_test.webm'))
        for _ in range(120):
            if pg.evaluate("song.notes.length===49&&!$('result').hidden"):break
            pg.wait_for_timeout(500)
        ok(f'[{name}] back to the full recording → 49 notes again',pg.evaluate("song.notes.length===49"))
        # persists
        pg.reload();pg.wait_for_timeout(2500);pg.evaluate("try{store.set('onb',true)}catch(e){};$('onb')&&$('onb').remove();libOpen(lib.items.find(x=>x.name==='score_test').id)");pg.wait_for_timeout(2500)
        ok(f'[{name}] after reload: recording + ❓ kept',pg.evaluate("!!song.url && song.notes.filter(n=>n.unsure).length>=1 && song.notes.length===49"))
        ok(f'[{name}] can replace recording later',pg.evaluate("$('gear').click(),!$('rowrec').hidden && /החלף/.test($('recbtn').textContent)"))
        pg.evaluate("$('sheet').hidden=true")
        # a recording that does not match the notes is refused
        bad=os.path.join(HERE,'..','demo.mp3')
        pg.set_input_files('#recfile',bad);pg.wait_for_timeout(500)
        for _ in range(80):
            if pg.evaluate("$('busy').hidden"):break
            pg.wait_for_timeout(500)
        ok(f'[{name}] unrelated recording → refused, song unchanged',pg.evaluate("song.notes.length===49 && song.notes.filter(n=>n.unsure).length>=1 && /לא תואמת/.test(document.body.innerText+(window.__lastToast||''))"))
        pg.screenshot(path=f'/home/claude/rec_{name}.png')
        ok(f'[{name}] no page errors',not err,err[:2]);c.close()
    b.close()
for n,c,i in R:print('PASS' if c else 'FAIL',n,'' if c else i)
print(f'{sum(c for _,c,_ in R)}/{len(R)} passed')
