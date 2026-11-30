"""Smoke test of the real player (index.html) with the new flow switched on by default.
Run: python3 tests/test_live.py http://127.0.0.1:8095 path/to/song.mp3"""
import sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1].rstrip('/'); MP3 = sys.argv[2]
R = []
def ok(n, c, i=''): R.append((n, bool(c), i))
DEV = {'iphone17': dict(viewport={'width': 402, 'height': 786}, device_scale_factor=3, is_mobile=True, has_touch=True,
        user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'),
       'desktop': dict(viewport={'width': 1400, 'height': 900})}
with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    for name, opt in DEV.items():
        ctx = b.new_context(**opt); pg = ctx.new_page(); err = []
        pg.on('pageerror', lambda e: err.append(e.stack))
        pg.goto(BASE + '/index.html'); pg.wait_for_timeout(2500)
        pg.evaluate("try{store.set('onb',true)}catch(e){};const o=$('onb');if(o)o.remove()")
        v = lambda q: pg.evaluate(f"(()=>{{const e=document.querySelector('{q}');if(!e)return false;const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&!e.closest('[hidden]')}})()")
        ok(f'[{name}] flow on', pg.evaluate("document.body.classList.contains('flow')"))
        ok(f'[{name}] tabs visible on home', v('#tabs'))
        ok(f'[{name}] no learning path', not v('#hpath') and not v('#hpractice'))
        pg.click('#tabs [data-t=chords]') if pg.query_selector('#tabs [data-t=chords]') else pg.evaluate("openChords()")
        pg.wait_for_timeout(800)
        ok(f'[{name}] chords tab opens', pg.evaluate("!$('chv').hidden"))
        ok(f'[{name}] chord row: type/hand/view', v('#chmodesel') and v('#chhand') and v('#chview'))
        pg.select_option('#chhand', 'both'); pg.wait_for_timeout(300)
        ok(f'[{name}] hand both shows LH bass hint', 'שמאל' in pg.inner_text('#chv'))
        pg.click('#chview button[data-v=fall]'); pg.wait_for_timeout(300); pg.click('#chfgo'); pg.wait_for_timeout(1500)
        ok(f'[{name}] falling opens player', pg.evaluate("!$('player').hidden && song && song.ex==='chfall'"))
        pg.click('#back'); pg.wait_for_timeout(800)
        ok(f'[{name}] back returns to chords', pg.evaluate("!$('chv').hidden"))
        ok(f'[{name}] chord wait setting does not leak', pg.evaluate("!waitOn"))
        pg.click('#chview button[data-v=static]'); pg.select_option('#chhand','both'); pg.select_option('#chmodesel','inv'); pg.wait_for_timeout(500)
        ok(f'[{name}] both hands: whole chord on screen keyboard', pg.evaluate("(()=>{const r=__kbRange(),v=__chS.target&&__chS.target.v||[];return v.length>0&&v.every(m=>m>=r.lo&&m<=r.hi)})()"))
        ok(f'[{name}] one close button in chord options', pg.evaluate("$('chgear').click(),new Promise(r=>setTimeout(()=>r(document.querySelectorAll('#chopts .oclose').length),200))")==1)
        pg.evaluate("$('chv').classList.remove('opts')")
        pg.select_option('#chmodesel','ear'); pg.wait_for_timeout(200)
        ok(f'[{name}] hand select hidden where it does nothing', pg.evaluate("$('chhand').hidden"))
        pg.select_option('#chmodesel','flash'); pg.wait_for_timeout(200)
        pg.evaluate("show('home')"); pg.wait_for_timeout(400)
        pg.set_input_files('#file', MP3) if pg.query_selector('#file') else None
        pg.wait_for_timeout(6000)
        # long file → part picker may appear; pick first part
        if pg.evaluate("!!document.querySelector('#partpick:not([hidden]) button, .partbtn')"):
            pg.click('#partpick button, .partbtn');
        for _ in range(90):
            if pg.evaluate("!$('player').hidden && !!song && song.name=='demo.mp3' && view.length>0"): break
            pg.wait_for_timeout(1000)
        ok(f'[{name}] song loads into player', pg.evaluate("!$('player').hidden && view.length>0 && !!song && song.name=='demo.mp3'"), pg.evaluate('[song&&song.name,view.length,$("player").hidden]'))
        ok(f'[{name}] top row: hands/lh/sections/wait', v('#handsel') and v('#lhsel') and v('#secsel') and v('#waitbtn'))
        ok(f'[{name}] loop menu present', v('#loopsel'))
        pg.evaluate("t=2;const s=$('loopsel');s.value='new';s.dispatchEvent(new Event('change'))"); pg.wait_for_timeout(300)
        ok(f'[{name}] new loop works', pg.evaluate("loopOn && B>A"))
        pg.evaluate("const s=$('loopsel');s.value='save';s.dispatchEvent(new Event('change'))"); pg.wait_for_timeout(300); pg.reload(); pg.wait_for_timeout(2500)
        ok(f'[{name}] saved loop survives instant reload', pg.evaluate("(()=>{try{const l=lib.items.find(x=>x.name=='demo.mp3');return !!(l&&l.pr&&l.pr.loops&&l.pr.loops.length)}catch(e){return 'err '+e}})()"))
        pg.evaluate("try{store.set('onb',true)}catch(e){};const o=$('onb');if(o)o.remove();libOpen(lib.items.find(x=>x.name=='demo.mp3').id)"); pg.wait_for_timeout(3000)
        ok(f'[{name}] section times LTR', pg.evaluate("(()=>{const o=[...$('secsel').options].find(o=>/^\\d+$/.test(o.value));return !o||o.textContent.includes('\u2066')||!/\\d:\\d/.test(o.textContent)})()"))
        pg.click('#gear'); pg.wait_for_timeout(400)
        ok(f'[{name}] ⚙ has version row', v('#rowver'))
        pg.evaluate("$('versel').value='chords';$('versel').dispatchEvent(new Event('change'))"); pg.wait_for_timeout(500)
        ok(f'[{name}] chords-only version builds', pg.evaluate("view.length>0"))
        pg.evaluate("$('sheet').hidden=true")
        ow = pg.evaluate("document.documentElement.scrollWidth>innerWidth+1")
        ok(f'[{name}] no horizontal overflow', not ow)
        pg.screenshot(path=f'/home/claude/live_{name}.png')
        ok(f'[{name}] no page errors', not err, err[:2])
        ctx.close()
    b.close()
for n, c, i in R: print('PASS' if c else 'FAIL', n, i if not c else '')
print(f'{sum(c for _, c, _ in R)}/{len(R)} passed')
