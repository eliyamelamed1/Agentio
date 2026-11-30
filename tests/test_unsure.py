import sys,os,struct,tempfile
from playwright.sync_api import sync_playwright
URL=sys.argv[1]
R=[]
def ok(n,c):R.append((n,bool(c)))
def midi(path):
    ev=b''
    for n in (60,64,67,72): ev+=b'\x00'+bytes([0x90,n,90])+b'\x83\x60'+bytes([0x80,n,0])
    ev+=b'\x00\xff\x2f\x00'
    open(path,'wb').write(b'MThd'+struct.pack('>IHHH',6,0,1,480)+b'MTrk'+struct.pack('>I',len(ev))+ev)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'])
    tmp=tempfile.mkdtemp();mid=os.path.join(tmp,'t.mid');midi(mid)
    for w,h,mob in((1526,900,False),(390,844,True)):
        ctx=b.new_context(viewport={'width':w,'height':h},is_mobile=mob,has_touch=mob);pg=ctx.new_page();errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script("""window.__dash=0;const o=CanvasRenderingContext2D.prototype.setLineDash;CanvasRenderingContext2D.prototype.setLineDash=function(a){if(a&&a.length)window.__dash++;return o.call(this,a)}""")
        pg.goto(URL);pg.wait_for_timeout(3000);pg.evaluate("localStorage.clear()");pg.reload();pg.wait_for_timeout(3000)
        pg.set_input_files('#file',mid);pg.wait_for_timeout(2500)
        pg.evaluate("song.notes.forEach((n,i)=>n.unsure=i%2==0);rebuildView();ui();")
        def frame():
            pg.evaluate("window.__dash=0");pg.wait_for_timeout(400);return pg.evaluate("window.__dash")
        def cnt():return pg.evaluate("view&&view.notes?view.notes.length:null") 
        ok(f'[{w}] default label מסומנים',pg.evaluate("$('unsure').textContent")=='מסומנים')
        ok(f'[{w}] default draws dashed',frame()>0)
        n0=pg.evaluate("song.notes.length")
        pg.evaluate("$('unsure').click()")
        ok(f'[{w}] 2nd state רגילים',pg.evaluate("$('unsure').textContent")=='רגילים')
        ok(f'[{w}] plain: no dashed tiles',frame()==0)
        ok(f'[{w}] plain persisted',pg.evaluate("localStorage.getItem(Object.keys(localStorage).find(k=>k.includes('plainUnsure')))")=='true')
        pg.evaluate("$('unsure').click()")
        ok(f'[{w}] 3rd state מוסתרים',pg.evaluate("$('unsure').textContent")=='מוסתרים')
        ok(f'[{w}] hidden: no dashed',frame()==0)
        pg.evaluate("$('unsure').click()")
        ok(f'[{w}] cycles back to מסומנים',pg.evaluate("$('unsure').textContent")=='מסומנים' and frame()>0)
        pg.evaluate("$('unsure').click()");pg.reload();pg.wait_for_timeout(3000)
        ok(f'[{w}] plain survives reload',pg.evaluate("$('unsure').textContent")=='רגילים')
        ok(f'[{w}] no overflow',pg.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        ok(f'[{w}] no page errors',not errs)
        ctx.close()
for n,c in R:print('PASS' if c else 'FAIL',n)
print(sum(c for _,c in R),'/',len(R))
