"""Wait mode ("⏸ המתנה"): the song stops on the next note until you play it on a (fake) MIDI piano.
Run: python3 tests/test_wait.py [URL]   (default: http://127.0.0.1:8099/index.html, serve the repo root)"""
import sys, os, struct, tempfile
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8099/index.html'
FAKE = """
window.__in={name:'Test Piano',onmidimessage:null};
navigator.requestMIDIAccess=()=>Promise.resolve({inputs:new Map([['a',window.__in]]),onstatechange:null});
window.__key=(m,on=true)=>window.__in.onmidimessage&&window.__in.onmidimessage({data:new Uint8Array([on?0x90:0x80,m,on?90:0])});
"""
def midi(path):  # C4 E4 G4 C5, one after another, 0.5 s each at 120 bpm
    ev = b''
    for n in (60, 64, 67, 72): ev += b'\x00' + bytes([0x90, n, 90]) + b'\x83\x60' + bytes([0x80, n, 0])
    ev += b'\x00\xff\x2f\x00'
    open(path, 'wb').write(b'MThd' + struct.pack('>IHHH', 6, 0, 1, 480) + b'MTrk' + struct.pack('>I', len(ev)) + ev)
R = []
def ok(n, c, info=''): R.append((n, bool(c), info))
with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    tmp = tempfile.mkdtemp(); mid = os.path.join(tmp, 't.mid'); midi(mid)
    for w, h, mob in ((1526, 900, False), (390, 844, True)):
        ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob)
        pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:150]))
        pg.add_init_script(FAKE)
        pg.goto(URL); pg.wait_for_timeout(3000)
        pg.set_input_files('#file', mid); pg.wait_for_timeout(2500)
        ok(f'[{w}] wait button visible', pg.is_visible('#waitbtn'))
        pg.evaluate("$('waitbtn').click()")
        ok(f'[{w}] wait without input asks to connect', 'חבר' in pg.evaluate("$('conntxt').textContent"))
        ok(f'[{w}] mic + piano buttons exist', pg.evaluate("!!$('cmic')&&!!$('cmidi')"))
        pg.evaluate("$('cmidi').click()"); pg.wait_for_timeout(500)
        ok(f'[{w}] fake piano connects', 'Test Piano' in pg.evaluate("$('conntxt').textContent"), pg.evaluate("$('conntxt').textContent"))
        pg.evaluate("document.querySelectorAll('#sheet').forEach(s=>s.hidden=true)")
        ok(f'[{w}] connecting turns wait mode on', pg.evaluate("waitOn"))
        pg.evaluate("$('waitbtn').click()"); ok(f'[{w}] button turns it off', not pg.evaluate("waitOn"))
        pg.evaluate("$('waitbtn').click()"); ok(f'[{w}] and on again', pg.evaluate("waitOn"))
        first = pg.evaluate("wnotes.length?wnotes[0].start:null")
        ok(f'[{w}] notes to wait for', first is not None)
        pg.evaluate("$('play').click()"); pg.wait_for_timeout(5000)
        t1 = pg.evaluate("t")
        ok(f'[{w}] song stops on 1st note', pg.evaluate("wWaiting") and abs(t1 - first) < 0.05, f't={t1} first={first}')
        pg.evaluate("__key(62)"); pg.wait_for_timeout(300); pg.evaluate("__key(62,false)")
        ok(f'[{w}] wrong key counted, still waiting', pg.evaluate("__wait.wrong")>=1 and abs(pg.evaluate("t") - first) < 0.05)
        pg.evaluate("__key(60)"); pg.wait_for_timeout(150); pg.evaluate("__key(60,false)"); pg.wait_for_timeout(1200)
        t2 = pg.evaluate("t")
        ok(f'[{w}] right key moves on', t2 > first + 0.2 and pg.evaluate("__wait.cleared")>=1, f't={t2}')
        ok(f'[{w}] waits again on next note', pg.evaluate("wWaiting"))
        ok(f'[{w}] no horizontal overflow', pg.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        ok(f'[{w}] no page errors', not errs, errs[:2])
        ctx.close()
    b.close()
for n, c, i in R: print('PASS' if c else 'FAIL', n, '' if c else i)
print(f'{sum(c for _,c,_ in R)}/{len(R)} passed'); sys.exit(0 if all(c for _,c,_ in R) else 1)
