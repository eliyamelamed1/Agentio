"""Long audio: section picker + transcription in 30 s parts (+ GPU failure mid-way falls back to the processor).
Run: python3 tests/test_long.py URL path/to/long.mp3   (a song longer than 90 s)"""
import sys
from playwright.sync_api import sync_playwright
URL, F = sys.argv[1], sys.argv[2]
BREAK = """(()=>{for(const C of [window.WebGL2RenderingContext,window.WebGLRenderingContext]){if(!C)continue;const g=C.prototype.getShaderParameter;
C.prototype.getShaderParameter=function(s,p){if(p===0x8B81&&window.__breakGL){return false;}return g.call(this,s,p);};C.prototype.getShaderInfoLog=function(){return 'forced failure';};}})()"""
R = []
def ok(n, c, i=''): R.append((n, bool(c), i))
def wait_done(pg, seen, limit=900):
    for _ in range(limit):
        pg.wait_for_timeout(1000)
        st = pg.evaluate("[!$('busy').hidden,$('busytxt').textContent]")
        t = st[1] or ''
        if 'חלק 2' in t: seen.add('part2')
        if 'במעבד' in t: seen.add('cpu')
        if 'חלק 2' in t and not pg.evaluate("window.__breakGL||false"): pg.evaluate("window.__breakGL=true")
        if not st[0]: return
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for w, h, mob, rng in ((1526, 900, False, (30, 72)), (390, 844, True, (0, 12))):
        pg = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob).new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200])); pg.add_init_script(BREAK)
        pg.goto(URL); pg.wait_for_timeout(3500); pg.evaluate("store.set('onb',true);document.getElementById('onb')&&document.getElementById('onb').remove()"); pg.set_input_files('#file', F)
        pg.wait_for_selector('#secpick:not([hidden])', timeout=60000)
        ok(f'[{w}] long song asks for a part', pg.is_visible('#secpick'))
        ok(f'[{w}] shows song length', ':' in pg.evaluate("$('spdur').textContent"))
        ok(f'[{w}] default part 0:00–1:00', pg.evaluate("$('spav').textContent+'-'+$('spbv').textContent") == '0:00-1:00')
        ok(f'[{w}] picker fits screen', pg.evaluate("(()=>{const r=document.querySelector('#secpick .rbox').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})()") and pg.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        pg.evaluate(f"$('spb').value={rng[1]};$('spb').dispatchEvent(new Event('input'));$('spa').value={rng[0]};$('spa').dispatchEvent(new Event('input'))")
        pg.evaluate("$('spa').value=$('spb').value;$('spa').dispatchEvent(new Event('input'))")
        ok(f'[{w}] start can\'t pass end (min 5 s)', pg.evaluate("+$('spb').value-+$('spa').value") >= 5)
        pg.evaluate(f"$('spa').value={rng[0]};$('spa').dispatchEvent(new Event('input'))")
        pg.click('#spgo'); seen = set(); wait_done(pg, seen)
        n = pg.evaluate("song?song.notes.length:0"); d = pg.evaluate("song?song.duration:0")
        ok(f'[{w}] part turned into tiles', n > 10, n)
        ok(f'[{w}] song length = part length', abs(d - (rng[1]-rng[0])) < 1.5, d)
        ok(f'[{w}] title shows the part', f"{rng[0]//60}:{rng[0]%60:02d}" in pg.evaluate("$('ptitle').textContent"), pg.evaluate("$('ptitle').textContent"))
        ok(f'[{w}] recording of the part plays', pg.evaluate("!!(song&&song.url)"))
        if rng[1]-rng[0] > 30:
            ok(f'[{w}] ran in 2 parts', 'part2' in seen, seen)
            ok(f'[{w}] GPU failure on part 2 → processor', not pg.evaluate("gpuOk") and pg.evaluate("audioToNotesBackend()")=='cpu', pg.evaluate("[gpuOk,audioToNotesBackend()]"))
            ok(f'[{w}] notes after the 30 s cut exist', pg.evaluate("song.notes.some(n=>n.start>31)"))
            ok(f'[{w}] no double note at the cut', pg.evaluate("(()=>{const a=song.notes.filter(n=>n.start>29.85&&n.start<30.15);return a.length===new Set(a.map(n=>n.midi)).size})()"))
        ok(f'[{w}] no error shown', not pg.evaluate("(document.getElementById('herr')||{}).textContent"))
        ok(f'[{w}] no page errors', not errs, errs[:2])
    b.close()
for n, c, i in R: print('PASS' if c else 'FAIL', n, '' if c else i)
print(f'{sum(c for _,c,_ in R)}/{len(R)} passed'); sys.exit(0 if all(c for _,c,_ in R) else 1)
