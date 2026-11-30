"""Smoke tests for the falling-tiles player. Run: python3 tests/test_player.py [path/to/index.html]
Needs: pip install playwright && playwright install chromium"""
import sys, os, struct, tempfile
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
PAGE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'index.html'))
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')

def midi(path):
    # one track, 4 notes (C4 E4 G4 C5), 480 ticks per quarter
    ev = b''
    for n in (60, 64, 67, 72):
        ev += b'\x00' + bytes([0x90, n, 90]) + b'\x83\x60' + bytes([0x80, n, 0])
    ev += b'\x00\xff\x2f\x00'
    data = b'MThd' + struct.pack('>IHHH', 6, 0, 1, 480) + b'MTrk' + struct.pack('>I', len(ev)) + ev
    open(path, 'wb').write(data)

R = []
def ok(name, cond, info=''): R.append((name, bool(cond), info))

with sync_playwright() as p:
    kw = {'executable_path': CHROME} if os.path.exists(CHROME) else {}
    b = p.chromium.launch(args=['--no-sandbox'], **kw)
    tmp = tempfile.mkdtemp(); mid = os.path.join(tmp, 'test-song.mid'); midi(mid)
    for w, h, mob in ((1526, 900, False), (390, 844, True)):
        ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob)
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        pg.goto(os.environ.get('URL') or 'file://' + PAGE); pg.wait_for_timeout(4000); pg.evaluate("store.set('onb',true);document.getElementById('onb')&&document.getElementById('onb').remove()")
        ok(f'[{w}] home list shows', pg.is_visible('#home'))
        ok(f'[{w}] no horizontal overflow on home', pg.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        pg.set_input_files('#file', mid); pg.wait_for_timeout(2500)
        ok(f'[{w}] loading a MIDI opens the player', pg.is_visible('#player'))
        ok(f'[{w}] piano + tiles canvas drawn', pg.evaluate("[...document.querySelectorAll('canvas')].some(c=>c.width>0&&c.height>0)"))
        ok(f'[{w}] no horizontal overflow in player', pg.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        # audio: a short MP3 must turn into tiles (needs transcribe.js next to index.html)
        mp3 = os.path.join(HERE, 'fixtures', 'three-notes.mp3')
        if os.path.exists(mp3):
            pg.click('#back') if pg.locator('#back').count() and pg.is_visible('#back') else None
            pg.evaluate("show('home')"); pg.set_input_files('#file', mp3)
            for _ in range(60):
                pg.wait_for_timeout(1000)
                if pg.evaluate("document.getElementById('busy').hidden"): break
            ok(f'[{w}] loading an MP3 makes tiles', pg.evaluate("!!(song&&song.notes.length)"), pg.evaluate("(document.getElementById('herr')||{}).textContent"))
        # some graphics cards fail to compile the engine's shaders mid-run: it must switch to the processor and still work
        if os.path.exists(mp3) and w == 1526:
            pg2 = ctx.new_page(); e2 = []; pg2.on('pageerror', lambda e: e2.append(str(e)[:200]))
            pg2.add_init_script("""(()=>{for(const C of [window.WebGL2RenderingContext,window.WebGLRenderingContext]){if(!C)continue;const g=C.prototype.getShaderParameter;C.prototype.getShaderParameter=function(s,p){if(p===0x8B81){window.__sc=(window.__sc||0)+1;if(window.__sc>4)return false;}return g.call(this,s,p);};}})()""")
            pg2.goto(os.environ.get('URL') or 'file://' + PAGE); pg2.wait_for_timeout(3000); pg2.evaluate("store.set('onb',true);document.getElementById('onb')&&document.getElementById('onb').remove()"); pg2.set_input_files('#file', mp3)
            for _ in range(90):
                pg2.wait_for_timeout(1000)
                if pg2.evaluate("document.getElementById('busy').hidden"): break
            ok(f'[{w}] graphics card fails mid-run → falls back to processor and still makes tiles', pg2.evaluate("!!(song&&song.notes.length)") and pg2.evaluate("audioToNotesBackend()") == 'cpu', pg2.evaluate("(document.getElementById('herr')||{}).textContent"))
            pg2.close()
        pg.reload(); pg.wait_for_timeout(4000)
        ok(f'[{w}] song stays in the list after reload (works without Claude)', 'test-song' in pg.inner_text('#home'), pg.inner_text('#home')[:120].replace('\n', ' | '))
        ok(f'[{w}] no JavaScript errors', not errs, '; '.join(errs[:3]))
        ctx.close()
    b.close()
bad = [r for r in R if not r[1]]
for n, c, i in R: print(('PASS ' if c else 'FAIL ') + n + (('  -- ' + i) if (i and not c) else ''))
print(f'\n{len(R)-len(bad)}/{len(R)} passed'); sys.exit(1 if bad else 0)
