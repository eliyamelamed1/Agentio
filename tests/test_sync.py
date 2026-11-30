"""Sound vs tile: with a device output delay, the tile must reach the keyboard when the sound comes out of the speaker,
at every speed. Run: python3 tests/test_sync.py URL"""
import sys, struct, tempfile, os
from playwright.sync_api import sync_playwright
URL = sys.argv[1]
def midi(path):
    ev = b''
    for n in (60, 62, 64, 65, 67, 69, 71, 72): ev += b'\x00' + bytes([0x90, n, 90]) + b'\x83\x60' + bytes([0x80, n, 0])
    ev += b'\x00\xff\x2f\x00'
    open(path, 'wb').write(b'MThd' + struct.pack('>IHHH', 6, 0, 1, 480) + b'MTrk' + struct.pack('>I', len(ev)) + ev)
mid = os.path.join(tempfile.mkdtemp(), 's.mid'); midi(mid)
HOOK = """window.__ev=[];const _v=voice;voice=function(m){__ev.push({k:'snd',m,at:performance.now()});return _v.apply(this,arguments);};
const _d=draw;window.__seen=new Set();draw=function(){const r=_d.apply(this,arguments);if(song&&playing){const tv=(waitOn&&input)?t:t-(typeof visLag==='function'?visLag():syncOffset());
 for(const n of view){if(n.start>tv)break;const k=n.midi+'@'+n.start;if(!__seen.has(k)){__seen.add(k);__ev.push({k:'hit',m:n.midi,s:n.start,at:performance.now()});}}}return r;};"""
R = []
def ok(n, c, i=''): R.append((n, bool(c), i))
with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    for w, h, mob in ((1526, 900, False), (390, 844, True)):
        for spd in (1, 0.5):
            pg = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob).new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
            pg.goto(URL); pg.wait_for_timeout(3000); pg.evaluate("store.set('onb',true);document.getElementById('onb')&&document.getElementById('onb').remove()")
            pg.set_input_files('#file', mid); pg.wait_for_timeout(2500)
            pg.evaluate("ensureAc()")
            pg.evaluate("$('play').click();$('play').click()"); pg.wait_for_timeout(300)
            pg.evaluate("Object.defineProperty(ac,'outputLatency',{get:()=>0.12,configurable:true});Object.defineProperty(ac,'baseLatency',{get:()=>0,configurable:true});manualSync=0")
            pg.evaluate(HOOK); pg.evaluate(f"speed={spd};t=-1;__seen.clear();__ev.length=0;if(!playing)$('play').click()")
            pg.wait_for_timeout(int(6500 / spd))
            ev = pg.evaluate("__ev"); lat = pg.evaluate("syncOffset()")
            snd = {}; hit = {}
            for e in ev:
                if e['k'] == 'snd': snd.setdefault(e['m'], e['at'])
                else: hit.setdefault(e['m'], e['at'])
            d = [hit[m] - (snd[m] + lat * 1000) for m in snd if m in hit]
            avg = sum(d) / len(d) if d else 999
            ok(f'[{w} · {int(spd*100)}%] tile reaches keys when sound is heard (±25 ms)', d and max(abs(x) for x in d) < 25, f'diff ms {[round(x) for x in d]} lat {lat}')
            ok(f'[{w} · {int(spd*100)}%] every note sounded and hit', len(d) >= 6, len(d))
            ok(f'[{w} · {int(spd*100)}%] no page errors', not errs, errs[:1])
            pg.close()
for n, c, i in R: print('PASS' if c else 'FAIL', n, '' if c else i)
print(f'{sum(c for _,c,_ in R)}/{len(R)} passed'); sys.exit(0 if all(c for _,c,_ in R) else 1)
