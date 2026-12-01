"""'🔧 Fix by the recording': synthetic performance of the test score where 2 written notes are not played
(G4 bar 4, D5 in the last chord) and the left hand re-strikes 3 held G2s. After the fix: those 2 tiles are gone,
3 G2 tiles are added in the left hand at the right times, nothing else changes much; undo brings the tiles back.
Run: python3 tests/test_fix.py http://127.0.0.1:8095"""
import sys,json,os
from playwright.sync_api import sync_playwright
BASE=sys.argv[1].rstrip('/');HERE=os.path.dirname(__file__)
truth=json.load(open(os.path.join(HERE,'score_truth.json')));gt=json.load(open(os.path.join(HERE,'perf_fix_truth.json')))
ms=[{"n":[]} for _ in range(8)]
for h,p,m,b,d in truth: ms[m-1]["n"].append([h,p,b,d])
ms[4]["rs"]=True;ms[5]["re"]=True
MOCK="""window.claude={use:async n=>n==='sample'?Object.assign(async()=>({text:''}),{limits:async()=>({images:{maxCount:5}}),json:async()=>window.__ANS}):null};window.__ANS="""+json.dumps({"key":"G","time":"4/4","bpm":90,"measures":ms})+";"
R=[]
def ok(n,c,i=''):R.append((n,bool(c),i))
def wait(pg,js,s=180):
    for _ in range(s*2):
        if pg.evaluate(js):return True
        pg.wait_for_timeout(500)
    return False
DEV={'iphone17':dict(viewport={'width':402,'height':786},device_scale_factor=3,is_mobile=True,has_touch=True),'desktop':dict(viewport={'width':1400,'height':900})}
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'])
    for name,opt in DEV.items():
        c=b.new_context(**opt);c.add_init_script(MOCK);pg=c.new_page();err=[];pg.on('pageerror',lambda e:err.append(e.stack))
        pg.goto(BASE+'/index.html');pg.wait_for_timeout(2000);pg.evaluate("try{store.set('onb',true)}catch(e){};$('onb')&&$('onb').remove()")
        pg.set_input_files('#file',os.path.join(HERE,'score_test.pdf'));wait(pg,"!!song&&song.notes.length>0&&!$('result').hidden",30)
        ok(f'[{name}] no fix button before a recording',pg.evaluate("$('rfix').hidden"))
        pg.set_input_files('#recfile',os.path.join(HERE,'perf_fix.wav'));wait(pg,"!!song.url&&/מסונכרנים/.test($('rtitle').textContent)&&!$('result').hidden")
        ok(f'[{name}] after sync: "🔧 תקן לפי ההקלטה" on the card',pg.evaluate("!$('rfix').hidden"))
        before=pg.evaluate("song.notes.map(n=>[n.midi,n.start,n.dur,n.hand])")
        pg.click('#rfix');ok(f'[{name}] fix finished',wait(pg,"/תוקן/.test($('rtitle').textContent)&&!$('result').hidden&&$('busy').hidden"),pg.evaluate("$('rtitle').textContent+' '+$('rtxt').textContent"))
        after=pg.evaluate("song.notes.map(n=>[n.midi,n.start,n.dur,n.hand])")
        def has(L,m,t,tol=0.15):return [x for x in L if x[0]==m and abs(x[1]-t)<tol]
        gone=[d for d in gt['dropped'] if has(before,*d) and not has(after,*d)]
        ok(f'[{name}] both unplayed tiles removed (G4 bar 4, D5 last chord)',len(gone)==2,[gt['dropped'],gone])
        lost=[x for x in before if not has(after,x[0],x[1],0.02) and not any(x[0]==d[0] and abs(x[1]-d[1])<0.15 for d in gt['dropped'])]
        ok(f'[{name}] no played tile removed',not lost,lost)
        add=[x for x in after if not has(before,x[0],x[1],0.05)]
        hit=[r for r in gt['restrikes'] if [x for x in add if x[0]==r[0] and abs(x[1]-r[1])<0.12]]
        ok(f'[{name}] re-struck G2s added (3)',len(hit)==3,[gt['restrikes'],add])
        ok(f'[{name}] added G2s in the left hand',all(x[3]=='L' for x in add if x[0]==43),add)
        ok(f'[{name}] few other additions (≤2)',len([x for x in add if x[0]!=43])<=2,add)
        held=[x for x in after if x[0]==43 and abs(x[1]-(gt['restrikes'][1][1]-1.4))<0.3]
        ok(f'[{name}] held G2 cut where it is struck again',held and held[0][1]+held[0][2]<=gt['restrikes'][1][1]+0.05,held)
        ok(f'[{name}] text says what changed',('הוסרו 2' in pg.inner_text('#rtxt')) and ('נוספו' in pg.inner_text('#rtxt')),pg.inner_text('#rtxt'))
        pg.click('#gear');pg.wait_for_timeout(300)
        ok(f'[{name}] ⚙ offers undo',pg.evaluate("/בטל תיקון/.test($('fixbtn').textContent)"))
        pg.reload();pg.wait_for_timeout(2500);pg.evaluate("try{store.set('onb',true)}catch(e){};$('onb')&&$('onb').remove();libOpen(lib.items.find(x=>x.name==='score_test').id)");pg.wait_for_timeout(2500)
        ok(f'[{name}] fix kept after reload',pg.evaluate("song.notes.length")==len(after),[pg.evaluate("song.notes.length"),len(after)])
        pg.click('#gear');pg.wait_for_timeout(300);pg.click('#fixbtn');wait(pg,"song.notes.length==%d"%len(before),20)
        ok(f'[{name}] undo → tiles as before',pg.evaluate("song.notes.length")==len(before))
        pg.click('#gear');pg.wait_for_timeout(300)
        ok(f'[{name}] after undo: fix offered again',pg.evaluate("/תקן/.test($('fixbtn').textContent)&&!/בטל/.test($('fixbtn').textContent)"))
        pg.evaluate("$('sheet').hidden=true");pg.screenshot(path=f'/home/claude/fix_{name}.png')
        ok(f'[{name}] no page errors',not err,err[:2]);c.close()
    # unit: fixNotes
    c=b.new_context();pg=c.new_page();pg.goto(BASE+'/index.html');pg.wait_for_timeout(1500)
    r=pg.evaluate("""(()=>{const W=[{midi:60,start:1,dur:2,hand:'R'},{midi:48,start:1,dur:2,hand:'L'},{midi:64,start:1,dur:1,hand:'R'}];
      const H=[{midi:60,start:1.03,dur:1},{midi:48,start:1.01,dur:1},{midi:48,start:2,dur:1},{midi:72,start:1.02,dur:1,unsure:true}];
      const r=__fixNotes(W,H);return [r.removed.map(n=>n.midi),r.added.map(n=>[n.midi,n.hand]),r.notes.find(n=>n.midi===48&&n.start===1).dur]})()""")
    ok('unit: unheard removed, re-strike added in LH, held cut, unsure not added',r==[[64],[[48,'L']],0.98],r)
    o=pg.evaluate("__fixNotes([{midi:60,start:1,dur:1,hand:'R'},{midi:48,start:1,dur:1,hand:'L'}],[{midi:60,start:1,dur:1},{midi:48,start:1,dur:1},{midi:64,start:40,dur:1},{midi:67,start:1.02,dur:1}]).added.map(n=>[n.midi,n.start])")
    ok('unit: nothing added after the song ends; overtone (+19) of a sounding note not added',o==[],o)
    o=pg.evaluate("(()=>{const r=__fixNotes([{midi:48,start:1,dur:1,hand:'L'}],[{midi:60,start:1,dur:1}]);return [r.removed.length,r.octOnly.length]})()")
    ok('unit: heard only an octave away → kept and marked',o==[0,1],o)
    o=pg.evaluate("__fixNotes([{midi:60,start:0,dur:1,hand:'R'},{midi:62,start:1,dur:1,hand:'R'}],[{midi:60,start:0,dur:1},{midi:62,start:1,dur:1},{midi:62,start:1.5,dur:2}]).notes.filter(n=>n.midi===62).map(n=>[n.start,+n.dur.toFixed(2)])")
    ok('unit: same key never overlaps',o==[[1,0.48],[1.5,2]],o)
    ok('unit: nothing heard → no change',pg.evaluate("__fixNotes([{midi:60,start:0,dur:1,hand:'R'}],[])===null"))
    b.close()
for n,c,i in R:print('PASS' if c else 'FAIL',n,'' if c else i)
print(f'{sum(c for _,c,_ in R)}/{len(R)} passed')
