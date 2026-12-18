'use strict';
// Phone layout "B" (owner, 18 Dec; the mockup .flow/mock/b.html), a rule of the live look every stage page wears
// (parts/interview-live.js): at phone width the top bar is one line (the stage and its step, one ⋯ menu that holds the theme and
// the language switch), the questions page shows no list of questions above the question, the footer is one row of the page's own
// buttons. On every page and at every width: no page marks (the typed `flow page ...` verbs still work; only the page UI went).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
// The browser test needs Playwright; where it is not installed (GitHub CI installs no packages) it is skipped, saying why.
const chromium = (() => { try { return require('playwright').chromium; } catch (e) { return null; } })();
const NO_BROWSER = chromium ? false : 'Playwright is not installed here: the real-browser check runs where it is';
const { planPage } = require('../parts/plan.js');
const { buildPage } = require('../parts/build.js');
const { resultPage } = require('../parts/result.js');
const { interviewPage } = require('../parts/interview.js');

const FX = path.join(__dirname, 'fixtures', 'pages');
const read = (...p) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', ...p), 'utf8'));
const ctx = { dir: FX, markName: 'shop' };
const PAGES = {
  questions: () => interviewPage(read('pages', 'questions-groups.json'), { markName: 'shop' }),
  plan: () => planPage(read('pages', 'plan-real.json'), ctx),
  build: () => buildPage(read('pages', 'build-real.json')),
  result: () => resultPage(read('explain.json'), ctx),
};
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };
// the old marks' words, English and Hebrew ("How was the page?", "How did this page read?")
const MARK_WORDS = /How was this page|How did this page read|Mark this page|\u05d0\u05d9\u05da \u05d4\u05d9\u05d4/;

async function open(browser, file, viewport, hebrew) {
  const context = await browser.newContext({ viewport });
  if (hebrew) await context.addInitScript(() => { try { localStorage.setItem('iv-lang', 'he'); } catch (e) { /* no storage */ } });
  const page = await context.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto('file://' + file);
  if (hebrew) await page.waitForSelector('html[lang="he"]', { state: 'attached' });
  // the questions page opens on its Understand screen: go on to the first question
  if (await page.isVisible('.ivnext')) await page.click('.ivnext');
  return page;
}

// the visible boxes of the top bar's direct parts, and of the bar itself
const barBoxes = (page) => page.evaluate(() => {
  const box = (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height }; };
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const nav = document.querySelector('.topnav');
  const cur = document.querySelector('.steps-nav li.cur a');
  const parts = Array.from(nav.querySelectorAll('h1, .steps-nav, .ivtop > *, .ivtop > * > *')).filter(shown).filter((e) => !e.closest('[role=menu]'));
  return { bar: box(nav), cur: box(cur), steps: box(nav.querySelector('.steps-nav')), parts: parts.map((e) => Object.assign(box(e), { what: e.className || e.tagName })) };
});
// the footer's visible buttons and the footer's visible parts that are not its buttons' row
const footParts = (page) => page.evaluate(() => {
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const foot = document.querySelector('.foot');
  const buttons = Array.from(foot.querySelectorAll('.actions button')).filter(shown).map((b) => ({ top: Math.round(b.getBoundingClientRect().top), height: b.getBoundingClientRect().height, text: b.textContent.trim() }));
  const others = Array.from(foot.children).filter((c) => !c.classList.contains('actions') && !c.classList.contains('status-line')).filter(shown).map((c) => c.className);
  return { height: foot.getBoundingClientRect().height, buttons, others };
});
const noMarks = async (page, who) => {
  assert.equal(await page.locator('.pmarks, [data-page-mark], #marks, .ivmk, .ivmkb, .ivinfoot').count(), 0, who + ': no page marks');
  assert.doesNotMatch(await page.evaluate(() => document.body.textContent), MARK_WORDS, who + ': no words about marking the page');
};

async function phoneChecks(page, name, who) {
  const b = await barBoxes(page);
  assert.ok(b.steps.height < 2 * b.cur.height, who + ': the stage and its step on one line (' + b.steps.height + ' vs ' + b.cur.height + ')');
  for (const p of b.parts) assert.ok(p.top < b.cur.bottom && p.bottom > b.cur.top, who + ': ' + p.what + ' sits on the stage\'s line');
  const more = page.locator('#ivmore');
  assert.ok(await more.isVisible(), who + ': the one ⋯ menu button');
  assert.ok(b.bar.height < 2 * (await more.boundingBox()).height, who + ': the bar is one line high (' + b.bar.height + ')');
  assert.ok(!(await page.isVisible('#ivthb')) && !(await page.isVisible('#ivsw')), who + ': the theme and language wait in the menu');
  await more.click();
  assert.ok(await page.isVisible('#ivthb') && await page.isVisible('#ivsw'), who + ': the menu opens on the theme and the language');
  assert.doesNotMatch(await page.textContent('#ivmorep'), MARK_WORDS, who + ': no "How was the page?" in the menu');
  await more.click();
  if (name === 'questions') assert.ok(!(await page.isVisible('#steps')), who + ': no list of questions above the question');
  const f = await footParts(page);
  assert.deepEqual(f.others, [], who + ': the footer holds only the page\'s buttons');
  assert.ok(f.buttons.every((x) => Math.abs(x.top - (f.buttons[0] || x).top) <= 1), who + ': the footer\'s buttons in one row ' + JSON.stringify(f.buttons));
  const tallest = Math.max(38, ...f.buttons.map((x) => x.height));
  assert.ok(f.height < 2 * tallest, who + ': the footer is one row high (' + f.height + ')');
}

async function desktopChecks(page, name, who) {
  assert.ok(!(await page.isVisible('#ivmore')), who + ': no ⋯ menu on a wide screen');
  assert.ok(await page.isVisible('#ivthb') && await page.isVisible('#ivsw'), who + ': the theme and language in the bar, as before');
  assert.equal(await page.locator('.steps-nav a:visible').count(), 4, who + ': the four stages in the bar, as before');
  if (name === 'questions') assert.ok(await page.isVisible('#steps'), who + ': the list of questions, as before');
  const f = await footParts(page);
  assert.deepEqual(f.others, [], who + ': the footer holds only the page\'s buttons');
}

test('Phone layout — when a page is opened at phone width — should keep the top bar to one line and the footer to one row, with no marks', { skip: NO_BROWSER }, async () => {
  const dir = require('../../../../../test/tmp.js').make('phone-layout-'); // the one way a test makes a temp folder
  const files = {};
  for (const [name, make] of Object.entries(PAGES)) { files[name] = path.join(dir, name + '.html'); fs.writeFileSync(files[name], make()); }
  for (const [name, make] of Object.entries(PAGES)) assert.doesNotMatch(make(), /class="pmarks|data-page-mark|id="marks"/, name + ': no marks in the built page');
  const browser = await chromium.launch();
  try {
    for (const hebrew of [false, true]) {
      for (const name of Object.keys(PAGES)) {
        for (const [vp, checks] of [[PHONE, phoneChecks], [DESKTOP, desktopChecks]]) {
          const who = name + ' ' + vp.width + (hebrew ? ' he' : ' en');
          const page = await open(browser, files[name], vp, hebrew);
          await noMarks(page, who);
          await checks(page, name, who);
          await page.context().close();
        }
      }
    }
  } finally { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
