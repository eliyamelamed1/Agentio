'use strict';
// The plan, build and result pages' "live" look (the interview's look, parts/interview-live.js, shared), the default since 18 Dec (owner):
// `"look": "live"` in plan.json, build.json or explain.json changes nothing. Every page carries the same top bar (stage marks,
// theme menu, language switch; on a phone the last two in the ⋯ menu), the same fixed footer (same box as the interview's, no page
// marks since the phone layout B) and the floating chat.
// The Hebrew switch changes the UI strings (rtl, Heebo); the data of a page (its titles, rules, tickets) stays in the language it was written in.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
// The browser test needs Playwright; where it is not installed (GitHub CI installs no packages) it is skipped, saying why.
const chromium = (() => { try { return require('playwright').chromium; } catch (e) { return null; } })();
const NO_BROWSER = chromium ? false : 'Playwright is not installed here: the real-browser check runs where it is';
const { planPage } = require('../parts/plan.js');
const { buildPage } = require('../parts/build.js');
const { resultPage } = require('../parts/result.js');
const { interviewPage } = require('../parts/interview.js');
const V = require('../parts/validate.js');

const FX = path.join(__dirname, 'fixtures', 'pages');
const read = (...p) => fs.readFileSync(path.join(__dirname, 'fixtures', ...p), 'utf8');
const live = (d) => Object.assign(d, { look: 'live' });
const planData = () => JSON.parse(read('pages', 'plan-real.json'));
const buildData = () => JSON.parse(read('pages', 'build-real.json'));
const explainData = () => JSON.parse(read('explain.json'));
const ctx = { dir: FX, markName: 'shop' };
const PAGES = {
  plan: () => planPage(live(planData()), ctx),
  build: () => buildPage(live(buildData())),
  result: () => resultPage(live(explainData()), ctx),
};
const interviewHtml = () => interviewPage(live(JSON.parse(read('pages', 'questions-groups.json'))));

// --- no look is the live look (owner, 18 Dec); a bad look is refused with its field named
test('no `look`: the plan and build pages are exactly their goldens, and every page of any kind carries the look', () => {
  assert.equal(planPage(planData()), read('pages', 'plan-real.html'));
  assert.equal(buildPage(buildData()), read('pages', 'build.html'));
  assert.equal(planPage(planData(), ctx), PAGES.plan(), 'no look is the same bytes as `look: "live"`');
  assert.equal(buildPage(buildData()), PAGES.build());
  assert.equal(resultPage(explainData(), ctx), PAGES.result());
  for (const html of [planPage(planData()), buildPage(buildData()), resultPage(explainData(), ctx)]) assert.match(html, /Heebo[\s\S]*id="ivthb"[\s\S]*id="ivsw"/);
});
test('validate: look is "live" or absent on plan, build and explain data; any other value is refused with the field named', () => {
  for (const [kind, data] of [['plan', planData()], ['build', buildData()], ['explain', explainData()]]) {
    assert.deepEqual(V.validate(kind, live(data)), [], kind);
    assert.ok(V.validate(kind, Object.assign(data, { look: 'fancy' })).some((e) => e.startsWith('look:') && e.includes('live')), kind);
    assert.ok(V.validate(kind, Object.assign(data, { look: 3 })).some((e) => e.startsWith('look:')), kind);
  }
  assert.throws(() => planPage(Object.assign(planData(), { look: 'fancy' })), /look/);
  assert.throws(() => buildPage(Object.assign(buildData(), { look: 'fancy' })), /look/);
  assert.throws(() => resultPage(Object.assign(explainData(), { look: 'fancy' }), ctx), /look/);
});
test('live look: the same data in any key order gives the same bytes, and the only addresses are the font host', () => {
  const rev = (o) => { const b = {}; Object.keys(o).reverse().forEach((k) => { b[k] = o[k]; }); return b; };
  assert.equal(planPage(live(rev(planData())), ctx), PAGES.plan());
  assert.equal(buildPage(live(rev(buildData()))), PAGES.build());
  for (const make of Object.values(PAGES)) {
    const urls = (make().match(/https?:\/\/[^"'\s)]+/g) || []).filter((u) => !/^https:\/\/fonts\.(googleapis|gstatic)\.com/.test(u));
    assert.deepEqual(urls, []);
  }
});

// --- the real browser
const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 390, height: 844 }];
const footBox = (page) => page.evaluate(() => { const r = document.querySelector('.foot').getBoundingClientRect(); return { top: r.top, height: r.height }; });
// the visible texts of the page that are still English words: the nav's stage names and the page's own labels
const texts = (page, sel) => page.evaluate((s) => Array.from(document.querySelectorAll(s)).map((e) => e.textContent.trim()), sel);

/** On a phone the theme menu and the language switch sit in the ⋯ menu (layout B, owner 18 Dec): open it when they are not in sight. */
async function menu(page) {
  if (!(await page.isVisible('#ivsw')) && await page.isVisible('#ivmore')) await page.click('#ivmore');
}
/** The language switch reloads the page: wait for the Hebrew page itself, not only the navigation (a flaky run under load, 18 Dec). */
async function toHebrew(page) {
  await menu(page);
  await Promise.all([page.waitForNavigation(), page.click('#ivsw')]);
  await page.waitForSelector('html[lang="he"]', { state: 'attached' });
  await page.waitForLoadState('load');
}
async function open(browser, file, viewport, hebrew) {
  const page = await (await browser.newContext({ viewport })).newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto('file://' + file);
  if (hebrew) await toHebrew(page);
  return page;
}

test('Pages look — when the plan, build and result pages are built — should carry the theme, language switch and the shared footer', { skip: NO_BROWSER }, async () => {
  const dir = require('../../../../../test/tmp.js').make('pages-look-'); // the one way a test makes a temp folder
  const files = {};
  Object.entries(Object.assign({ interview: interviewHtml }, PAGES)).forEach(([name, make]) => { files[name] = path.join(dir, name + '.html'); fs.writeFileSync(files[name], make()); });
  const browser = await chromium.launch();
  try {
    for (const vp of VIEWPORTS) {
      const at = vp.width + 'x' + vp.height;
      const ref = await open(browser, files.interview, vp, false);
      const want = await footBox(ref);
      const wantHe = await (async () => { const p = await open(browser, files.interview, vp, true); return footBox(p); })();
      for (const name of Object.keys(PAGES)) {
        const page = await open(browser, files[name], vp, false);
        const who = at + ' ' + name;
        await menu(page);
        assert.ok(await page.isVisible('#ivthb'), who + ': the theme menu');
        assert.ok(await page.isVisible('#ivsw'), who + ': the language switch');
        assert.deepEqual(await texts(page, '.steps-nav a'), ['Interview', 'Plan', 'Build', 'Result'], who + ': the stage marks');
        assert.deepEqual(await footBox(page), want, who + ': the footer is the interview\'s footer');
        assert.ok(await page.isVisible('.ivchatbtn'), who + ': the floating chat');
        // no page marks in the footer, on any page (phone layout B, owner 18 Dec: the marks are typed in the chat only)
        assert.equal(await page.locator('.foot .ivmkb, #marks').count(), 0, who + ': no page marks');
        // the theme menu keeps its choice
        await page.click('#ivthb'); await page.click('#ivthp [data-th="dark"]');
        assert.equal(await page.getAttribute('html', 'data-iv-theme'), 'dark', who);
        await page.reload();
        assert.equal(await page.getAttribute('html', 'data-iv-theme'), 'dark', who + ': kept across a reload');
        // Hebrew: rtl, the UI strings change, the footer does not move
        await toHebrew(page);
        assert.equal(await page.getAttribute('html', 'dir'), 'rtl', who);
        assert.equal(await page.getAttribute('html', 'lang'), 'he', who);
        assert.deepEqual(await texts(page, '.steps-nav a'), ['ראיון', 'תוכנית', 'בנייה', 'תוצאה'], who + ': the stage marks in Hebrew');
        assert.deepEqual(await footBox(page), wantHe, who + ': the footer in Hebrew is the interview\'s footer in Hebrew');
        // the plan's foot is Change plan, Implement and Auto (#ok); the result's is Not approved and Approve
        const words = { plan: [['#chg', 'שינוי התוכנית'], ['#impl', 'ביצוע'], ['#ok', 'מצב Auto']], result: [['#approve', 'אישור']] }[name] || [];
        for (const [sel, word] of words) assert.equal((await page.textContent(sel)).trim(), word, who + ': the footer button ' + sel);
        assert.match(await page.innerText('.cols2'), /[\u0590-\u05FF]/, who + ': Hebrew UI text in the body');
        await page.context().close();
      }
    }
  } finally { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
