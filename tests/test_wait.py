"""'Wait for me' mode: tiles stop until the right key is played. Fakes a MIDI keyboard and a microphone.
Run: python3 tests/test_wait.py [path/to/index.html]"""
import sys, os, struct, tempfile
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
PAGE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'index.html'))
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')

def midi(path, notes):
    ev = b''
    for n in notes:  # each note a quarter (480 ticks), then a quarter rest
        ev += b'\x00' + bytes([0x90, n, 90]) + b'\x83\x60' + bytes([0x80, n, 0])
    ev += b'\x00\xff\x2f\x00'
    open(path, 'wb').write(b'MThd' + struct.pack('>IHHH', 6, 0, 1, 480) + b'MTrk' + struct.pack('>I', len(ev)) + ev)

FAKE_MIDI = """(()=>{const inp={name:'Test Keys',onmidimessage:null};const acc={inputs:new Map([['k',inp]]),outputs:new Map(),onstatechange:null};
navigator.requestMIDIAccess=()=>Promise.resolve(acc);window.__press=m=>{inp.onmidimessage&&inp.onmidimessage({data:new Uint8Array([0x90,m,90])});setTimeout(()=>inp.onmidimessage&&inp.onmidimessage({data:new Uint8Array([0x80,m,0])}),80);};})()"""
FAKE_MIC = """(()=>{navigator.mediaDevices.getUserMedia=async()=>{const a=window.__fakeAc||(window.__fakeAc=new AudioContext());const d=a.createMediaStreamDestination();window.__tone=hz=>{const o=a.createOscillator(),g=a.createGain();o.frequency.value=hz;g.gain.value=0.5;o.connect(g).connect(d);o.start();o.stop(a.currentTime+0.6);};return d.stream;};
const AC=window.AudioContext;window.AudioContext=function(){return window.__fakeAc||(window.__fakeAc=new AC());};window.webkitAudioContext=window.AudioContext;})()"""

R = []
def ok(name, cond, info=''): R.append((name, bool(cond), info))
hz = lambda m: 440 * 2 ** ((m - 69) / 12)

with sync_playwright() as p:
    kw = {'executable_path': CHROME} if os.path.exists(CHROME) else {}
    b = p.chromium.launch(args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], **kw)
    tmp = tempfile.mkdtemp(); mid = os.path.join(tmp, 'wait-song.mid'); midi(mid, [60, 64, 67])
    for w, h, mob in ((1526, 900, False), (390, 844, True)):
        # --- MIDI keyboard ---
        ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob); pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.add_init_script(FAKE_MIDI)
        pg.goto('file://' + PAGE); pg.wait_for_timeout(3500); pg.set_input_files('#file', mid); pg.wait_for_timeout(2000)
        ok(f'[{w}] "חכה לי" button is in the controls', pg.is_visible('#waitbtn'))
        pg.click('#waitbtn'); pg.wait_for_timeout(300)
        ok(f'[{w}] wait mode turns on', pg.evaluate('wt.on') and 'on' in pg.get_attribute('#waitbtn', 'class'))
        ok(f'[{w}] MIDI keyboard shows as connected in settings', 'Test Keys' in pg.evaluate("document.getElementById('wmidi').textContent"))
        pg.evaluate("t=-0.3;toggle()"); pg.wait_for_timeout(1500)
        t1 = pg.evaluate('t'); pg.wait_for_timeout(800); t2 = pg.evaluate('t')
        ok(f'[{w}] tiles stop at the first note and wait', abs(t1 - t2) < 0.01 and pg.evaluate('wt.hold'), f't {t1:.2f}->{t2:.2f}')
        ok(f'[{w}] shows which note it is waiting for', pg.is_visible('#waitchip') and 'C4' in pg.inner_text('#waitchip'), pg.inner_text('#waitchip') if pg.is_visible('#waitchip') else '')
        pg.evaluate('__press(62)'); pg.wait_for_timeout(300)
        ok(f'[{w}] a wrong key does not move on', pg.evaluate('wt.hold') and pg.evaluate('wt.gi') == 0)
        pg.evaluate('__press(60)'); pg.wait_for_timeout(300)
        ok(f'[{w}] the right key moves on to the next note', pg.evaluate('wt.gi') == 1)
        ok(f'[{w}] no sound is played while waiting (so the mic does not hear it)', not pg.evaluate('hearOrig()') and pg.evaluate('window.__beeps||0') == 0)
        pg.evaluate('seekTo(0)'); pg.wait_for_timeout(200)
        ok(f'[{w}] seeking back resets to the first note', pg.evaluate('wt.gi') == 0)
        pg.click('#waitbtn'); pg.wait_for_timeout(200)
        ok(f'[{w}] wait mode turns off', not pg.evaluate('wt.on'))
        ok(f'[{w}] no horizontal overflow', pg.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        ok(f'[{w}] no JavaScript errors (MIDI)', not errs, '; '.join(errs[:3]))
        ctx.close()
        # --- microphone ---
        ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob); pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.add_init_script(FAKE_MIC)
        pg.add_init_script("navigator.requestMIDIAccess=undefined")
        pg.goto('file://' + PAGE); pg.wait_for_timeout(3500); pg.set_input_files('#file', mid); pg.wait_for_timeout(2000)
        pg.click('#waitbtn'); pg.wait_for_timeout(1200)
        ok(f'[{w}] microphone starts', pg.evaluate('!!wt.micAn'), pg.evaluate("document.getElementById('wmic').textContent"))
        pg.evaluate("t=-0.3;toggle()"); pg.wait_for_timeout(1500)
        ok(f'[{w}] mic: waits at the first note', pg.evaluate('wt.hold') and pg.evaluate('wt.gi') == 0)
        pg.evaluate(f'__tone({hz(66)})'); pg.wait_for_timeout(500)
        ok(f'[{w}] mic: a wrong pitch (F#4) does not move on', pg.evaluate('wt.gi') == 0)
        pg.wait_for_timeout(400); pg.evaluate(f'__tone({hz(60)})'); pg.wait_for_timeout(500)
        ok(f'[{w}] mic: playing C4 moves on', pg.evaluate('wt.gi') >= 1, str(pg.evaluate('window.__heard||[]')))
        ok(f'[{w}] no JavaScript errors (mic)', not errs, '; '.join(errs[:3]))
        ctx.close()
    b.close()
bad = [r for r in R if not r[1]]
for n, c, i in R: print(('PASS ' if c else 'FAIL ') + n + (('  -- ' + i) if (i and not c) else ''))
print(f'\n{len(R)-len(bad)}/{len(R)} passed'); sys.exit(1 if bad else 0)
