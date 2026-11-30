"""Chords-only version of a song + home list. Run: python3 tests/test_version.py BASE_URL  (serves app.html with the demo song)"""
import sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1].rstrip('/')
R = []
SETV = "v=>{const s=$('versel');s.value=v;s.dispatchEvent(new Event('change'))}"
def ok(n, c, i=''): R.append((n, bool(c), i))
vis = lambda pg, s: pg.evaluate(f"(()=>{{const e=document.querySelector('{s}');return !!e&&!e.hidden&&e.offsetParent!==null}})()")
with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox'])
    for w, h, mob in ((1526, 900, False), (390, 844, True)):
        pg = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob).new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        pg.goto(BASE + '/app.html'); pg.wait_for_timeout(3500)
        pg.evaluate("$('gear').click()"); pg.wait_for_timeout(300); ok(f'[{w}] version in ⚙ for a song with chords', vis(pg, '#versel')); pg.evaluate("$('sheet').hidden=true")
        n0 = pg.evaluate('view.length'); notes0 = pg.evaluate("view.filter(n=>!n.chordOnly).length")
        pg.evaluate(SETV, 'chords'); pg.wait_for_timeout(300)
        v = pg.evaluate("({n:view.length,all:view.every(n=>n.chordOnly),R:view.filter(n=>n.hand==='R').length,L:view.filter(n=>n.hand==='L').length,chs:__songChs().length})")
        ok(f'[{w}] chords only: every tile is a chord tile', v['all'] and v['n'] > 0, v)
        groups = pg.evaluate("(()=>{const g={};for(const n of view.filter(n=>n.hand==='R')){(g[n.start]=g[n.start]||[]).push(n.midi)}return Object.values(g).map(a=>a.length)})()")
        ok(f'[{w}] right hand = 3-note chords', groups and all(x == 3 for x in groups), groups[:8])
        ok(f'[{w}] left hand plays bass under each chord', v['L'] > 0 and v['L'] <= len(groups) + 2, v)
        sp = pg.evaluate("(()=>{const s=[...new Set(view.filter(n=>n.hand==='R').map(n=>n.start))];let m=0;for(let i=1;i<s.length;i++)m=Math.max(m,s[i]-s[i-1]);return m})()")
        ok(f'[{w}] chords follow the song timing', 0 < sp < 10, sp)
        rng = pg.evaluate("(()=>{const r=view.filter(n=>n.hand==='R').map(n=>n.midi);return [Math.min(...r),Math.max(...r)]})()")
        ok(f'[{w}] chords in a close, playable range', rng[0] >= 55 and rng[1] <= 79, rng)
        pg.select_option('#handsel', 'R'); pg.wait_for_timeout(200)
        ok(f'[{w}] hands still work in chords version', pg.evaluate("hand") == 'R' and pg.evaluate("view.every(n=>n.chordOnly)"))
        pg.select_option('#handsel', 'both')
        if vis(pg, '#lhsel'):
            pg.select_option('#lhsel', 'arp'); pg.wait_for_timeout(300)
            ok(f'[{w}] left-hand style applies to chords version', pg.evaluate("view.filter(n=>n.hand==='L').length") > v['L'])
            pg.select_option('#lhsel', 'orig'); pg.wait_for_timeout(200)
        pg.evaluate("$('play').click()"); pg.wait_for_timeout(1500); pg.evaluate("$('play').click()")
        ok(f'[{w}] plays in chords version', pg.evaluate("window.__beeps||0") > 0 or pg.evaluate("t") > 0)
        pg.evaluate("savePractice()")
        ok(f'[{w}] choice saved per song', pg.evaluate("song.pr.ver") == 'chords')
        pg.evaluate(SETV, 'notes'); pg.wait_for_timeout(300)
        ok(f'[{w}] back to notes restores the song', pg.evaluate("view.length") == n0 and pg.evaluate("view.some(n=>!n.chordOnly)"))
        pg.evaluate("load(Object.assign(JSON.parse(JSON.stringify(DEMO_SONG)),{url:'demo.mp3',pr:{ver:'chords'}}),'x',null)"); pg.wait_for_timeout(400)
        ok(f'[{w}] song saved on chords opens on chords', pg.evaluate("__ver()") == 'chords' and pg.evaluate("$('versel').value") == 'chords')
        ok(f'[{w}] no overflow', pg.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        pg.screenshot(path=f'/home/claude/ver_{w}.png')
        # home list
        pg.evaluate("lib.items=[{id:'a',name:'Ishay Levi',duration:62,fromAudio:true,pr:{best:0.7}},{id:'b',name:'Für Elise',duration:150,pr:{}},{id:'c',name:'Let It Be',duration:190,fromAudio:true,pr:{best:1}}];show('home');renderHome()"); pg.wait_for_timeout(300)
        rows = pg.evaluate("[...document.querySelectorAll('#cards .card')].map(c=>{const r=c.getBoundingClientRect();return [Math.round(r.x),Math.round(r.y),Math.round(r.height)]})")
        ok(f'[{w}] home: songs one under another (list)', len(rows) == 3 and len({r[0] for r in rows}) == 1 and rows[1][1] > rows[0][1], rows)
        ok(f'[{w}] home: rows compact', all(r[2] <= 72 for r in rows), rows)
        pg.screenshot(path=f'/home/claude/list_{w}.png')
        ok(f'[{w}] no page errors', not errs, errs[:2])
    b.close()
for n, c, i in R: print('PASS' if c else 'FAIL', n, '' if c else i)
print(f'{sum(c for _,c,_ in R)}/{len(R)} passed'); sys.exit(0 if all(c for _,c,_ in R) else 1)
