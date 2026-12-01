"""PDF sheet music → falling tiles. Claude is mocked with the known answer for the test score;
checks: pages are cut into systems, images reach Claude, repeats expand, hands follow the staves, song saved.
Run: python3 tests/test_pdf.py http://127.0.0.1:8095"""
import sys, json, os
from playwright.sync_api import sync_playwright
BASE=sys.argv[1].rstrip('/');HERE=os.path.dirname(__file__)
truth=json.load(open(os.path.join(HERE,'score_truth.json')))
ms=[{"n":[]} for _ in range(8)]
for h,p,m,b,d in truth: ms[m-1]["n"].append([h,p,b,d])
ms[4]["rs"]=True;ms[5]["re"]=True
ANSWER={"key":"G","time":"4/4","bpm":90,"measures":ms}
R=[]
def ok(n,c,i=''):R.append((n,bool(c),i))
MOCK="""window.__calls=[];window.claude={use:async n=>n==='sample'?Object.assign(async()=>({text:''}),{
 limits:async()=>({maxPromptBytes:262144,images:{maxCount:5,maxInputBytes:2e7,mediaTypes:['image/png']}}),
 json:async(input,o)=>{window.__calls.push({input,imgs:o.images.length,sizes:await Promise.all(o.images.map(b=>createImageBitmap(b).then(x=>[x.width,x.height]))),tier:o.modelTier});
   o.onText&&o.onText({text:'{"n":',delta:''});return window.__ANS;}}):null};"""
DEV={'iphone17':dict(viewport={'width':402,'height':786},device_scale_factor=3,is_mobile=True,has_touch=True),'desktop':dict(viewport={'width':1400,'height':900})}
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'])
    for name,opt in DEV.items():
        c=b.new_context(**opt);c.add_init_script(MOCK+"window.__ANS="+json.dumps(ANSWER)+";");pg=c.new_page();err=[]
        pg.on('pageerror',lambda e:err.append(e.stack))
        pg.goto(BASE+'/index.html');pg.wait_for_timeout(2000);pg.evaluate("try{store.set('onb',true)}catch(e){};$('onb')&&$('onb').remove()")
        ok(f'[{name}] file picker takes PDF','.pdf' in pg.get_attribute('#file','accept'))
        pg.set_input_files('#file',os.path.join(HERE,'score_test.pdf'))
        for _ in range(60):
            if pg.evaluate("!!song&&song.notes&&song.notes.length>0&&!$('result').hidden"):break
            pg.wait_for_timeout(500)
        calls=pg.evaluate("window.__calls")
        ok(f'[{name}] page cut into lines, long line in 2 halves (3 images)',calls and calls[0]['imgs']==3,calls and [x['imgs'] for x in calls])
        ok(f'[{name}] prompt tells Claude about halves','RIGHT half of the same system' in calls[0]['input'])
        ok(f'[{name}] images large + sharp',calls and all(w>=1000 and 300<h<900 and w*h<=1.6e6 for w,h in calls[0]['sizes']),calls and calls[0]['sizes'])
        ok(f'[{name}] uses strongest model',calls and calls[0]['tier']=='complex')
        ok(f'[{name}] prompt says top=R bottom=L',calls and 'TOP staff is the RIGHT hand' in calls[0]['input'])
        n=pg.evaluate("song?song.notes.length:0");ok(f'[{name}] repeat played twice (38+11=49 notes)',n==49,n)
        hands=pg.evaluate("[song.notes.filter(n=>n.hand==='R').length,song.notes.filter(n=>n.hand==='L').length]")
        ok(f'[{name}] hands follow staves (R 31, L 18)',hands==[31,18],hands)
        st=pg.evaluate("song.notes.slice(0,2).map(n=>[n.midi,+n.start.toFixed(3),n.hand])")
        ok(f'[{name}] timing: bar 1 beat 0 at 0s, 90bpm',st[0][1]==0 and any(abs(x[1]-0)<1e-6 for x in st),st)
        b2=pg.evaluate("song.notes.filter(n=>n.hand==='R')[4].start");ok(f'[{name}] bar 2 starts at 2.667s',abs(b2-8/3)<0.01,b2)
        ok(f'[{name}] player open with result',pg.evaluate("!$('player').hidden && !$('result').hidden && /תיבות/.test($('rtitle').textContent)"))
        ok(f'[{name}] saved to library',pg.evaluate("lib.items.some(x=>x.name==='score_test')"))
        pg.screenshot(path=f'/home/claude/pdf_{name}.png')
        # no Claude (GitHub Pages copy) → clear message
        c2=b.new_context(**opt);pg2=c2.new_page();pg2.goto(BASE+'/index.html');pg2.wait_for_timeout(1500);pg2.evaluate("try{store.set('onb',true)}catch(e){};$('onb')&&$('onb').remove()")
        pg2.set_input_files('#file',os.path.join(HERE,'score_test.pdf'));pg2.wait_for_timeout(1500)
        ok(f'[{name}] outside Claude: clear message','Claude' in pg2.inner_text('#herr'),pg2.inner_text('#herr'))
        c2.close()
        ok(f'[{name}] no page errors',not err,err[:2]);c.close()
    # unit: repeats with 1st/2nd endings, pickup bar, pitch parsing
    c=b.new_context();pg=c.new_page();pg.goto(BASE+'/index.html');pg.wait_for_timeout(1500)
    o=pg.evaluate("""(()=>{const M=k=>({n:[['R','C4',0,4]],...k});
      const s=__pdfToSong([M({}),M({rs:true}),M({e:1,re:true}),M({e:2}),M({})],60,'4/4');return s.notes.map(n=>n.start)})()""")
    ok('endings: 1,2,3,2,4,5 order',o==[0,4,8,12,16,20],o)
    o=pg.evaluate("__pdfToSong([{n:[['R','F#4',0,1],['L','Bb2',1,1],['R','C4',2,1],['R','junk',3,1]]}],60).notes.map(n=>n.midi)")
    ok('pitch names → midi, junk dropped',o==[66,46,60] or sorted(o)==[46,60,66],o)
    U=lambda js:pg.evaluate(js)
    o=U("(()=>{const M=(k,l)=>({n:[['R','C4',0,4]],...k});return __pdfToSong([M({rs:true,re:true}),M({re:true}),M({})],60,'4/4').notes.map(n=>n.start/4)})()")
    ok('|:A:| B :| → A A B B C (no replay of A)',o==[0,1,2,3,4],o)
    o=U("(()=>{const M=k=>({n:[['R','C4',0,4]],...k});return __pdfToSong([M({rs:true}),M({e:[1],re:true}),M({e:[2],re:true}),M({e:[3]}),M({})],60,'4/4').notes.map(n=>n.start/4)})()")
    ok('3 endings: A e1 A e2 A e3 then on',o==[0,1,2,3,4,5,6],o)
    o=U("(()=>{const M=k=>({n:[['R','C4',0,4]],...k});return __pdfToSong([M({}),M({fine:true}),M({dc:true})],60,'4/4').notes.length})()")
    ok('D.C. al Fine: 1 2 3 1 2',o==5,o)
    o=U("(()=>{const M=k=>({n:[['R','C4',0,4]],...k});return __pdfToSong([M({}),M({segno:true}),M({tocoda:true}),M({ds:true}),M({coda:true})],60,'4/4').notes.length})()")
    ok('D.S. al Coda: 1 2 3 4 2 3 5',o==7,o)
    o=U("__pdfToSong([{pk:true,n:[['R','G4',3,1]]},{n:[['R','C5',0,4]]}],60,'4/4').notes.map(n=>n.start)")
    ok('flagged pickup: 1 beat',o==[0,1],o)
    o=U("__pdfToSong([{n:[['R','G4',0,2]]},{n:[['R','C5',0,4]]}],60,'4/4').notes.map(n=>n.start)")
    ok('half note + rest bar is NOT a pickup',o==[0,4],o)
    o=U("(()=>{const M=k=>({n:[['R','C4',0,4]],...k});return __pdfToSong([M({rs:true}),M({bpm:120,re:true}),M({})],60,'4/4').notes.map(n=>+n.start.toFixed(2))})()")
    ok('tempo by written bar inside repeat',o==[0,4,6,10,12],o)
    o=U("__pdfToSong([{n:[['LH','C3',0,4],['l','E3',0,4],['R','B-4',0,4],['R','F# 4',0,4]]}],60).notes.map(n=>[n.midi,n.track])")
    ok('hand codes LH/l, B-4, "F# 4"',sorted(o)==[[48,1],[52,1],[66,0],[70,0]],o)
    b.close()
for n,c,i in R:print('PASS' if c else 'FAIL',n,'' if c else i)
print(f'{sum(c for _,c,_ in R)}/{len(R)} passed')
