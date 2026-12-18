'use strict';
// The interview page's "live" look (parts/interview-live.js), the default on every page since 18 Dec (owner): questions.json may carry
// `"look": "live"` (changes nothing) and an optional `he` object (the Hebrew text of the fields it overrides, same shape).
// The real-browser test builds the page, opens it in Hebrew and checks the three things that broke before: it starts on Understand,
// the footer is one box on every screen, and no English shows except the command words.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
// The browser tests need Playwright; where it is not installed (GitHub CI installs no packages) they are skipped, saying why.
const chromium = (() => { try { return require('playwright').chromium; } catch (e) { return null; } })();
const NO_BROWSER = chromium ? false : 'Playwright is not installed here: the real-browser check runs where it is';
const I = require('../parts/interview.js');
const V = require('../parts/validate.js');

const FX = path.join(__dirname, 'fixtures', 'pages');
const clone = (o) => JSON.parse(JSON.stringify(o));
const plainData = () => JSON.parse(fs.readFileSync(path.join(FX, 'questions-groups.json'), 'utf8'));
const HE = {
  title: 'עיצוב מחדש של דף ההגדרות',
  readBack: {
    who: 'אנשים ששומרים את הגדרות החשבון',
    examples: ['כשמשתמש פותח הגדרות → הוא רואה פריסה חדשה עם תפריט בצד', 'כשמשתמש משנה ערך → הוא נשמר מיד, עם ביטול'],
    notDoing: ['דפים אחרים', 'אפשרויות חדשות'],
  },
  decided: ['הבדיקה רצה על המחשב של המפתח'],
  questions: [
    { label: 'דפים', question: 'אילו דפים מקבלים את המראה החדש?', pickWhy: 'קטן ובטוח לבדיקה.',
      options: [{ title: 'רק דף ההגדרות', pros: ['שינוי קטן'], cons: ['דפים אחרים נשארים ישנים'] }, { title: 'כל הדפים', pros: ['מראה אחד בכל מקום'], cons: ['שינוי גדול', 'בדיקה איטית יותר'] }] },
    { label: 'פריסה', question: 'איך לסדר את ההגדרות?', example: 'היום הדף הוא רשימה ארוכה של 40 אפשרויות.', pickWhy: 'מוצאים הגדרה בלחיצה אחת.',
      options: [{ title: 'תפריט בצד עם חלקים', pros: ['מהיר למצוא', 'מוכר'], cons: ['פחות מקום בטלפון'] }, { title: 'לשוניות למעלה', pros: ['עובד בטלפון'], cons: ['הרבה לשוניות לא נכנסות'] },
        { title: 'דף ארוך אחד עם חיפוש', gives: 'הכול במקום אחד.', costs: 'ארוך לגלילה.' }] },
    { label: 'בדיקה', question: 'איך בודקים את הדף החדש?', pickWhy: 'רואים אותו לפני שהוא יוצא.',
      options: [{ title: 'צילומי מסך במחשב ובטלפון', pros: ['רואים את התוצאה'], cons: ['כמה דקות יותר'] }, { title: 'בדיקות קוד בלבד', pros: ['מהיר'], cons: ['מחמיץ את המראה'] }] },
    { label: 'מצב כהה', question: 'האם הדף עוקב אחרי המצב הכהה של המכשיר?', pickWhy: 'בלי הפתעות למשתמשים.',
      options: [{ title: 'עוקב אחרי המכשיר', pros: ['מתאים לשאר המערכת'], cons: ['שני מראות לבדוק'] }, { title: 'בהיר בלבד', pros: ['מראה אחד'], cons: ['קשה לקרוא בלילה'] }] },
    { label: 'זמן', question: 'כמה זמן מותר לזה לקחת?', pickWhy: 'יום מספיק לדף אחד.',
      options: [{ title: 'בערך יום', pros: ['משוב מהיר'], cons: ['בלי ליטוש'] }, { title: 'עד שבוע', pros: ['מלוטש'], cons: ['איטי יותר'] }] },
  ],
  followUps: [
    { label: 'כתובת ישנה', question: 'האם הכתובת הישנה של ההגדרות ממשיכה לעבוד?', pickWhy: 'קישורים שמורים ממשיכים לעבוד.',
      options: [{ title: 'כן, מפנים לחדשה', pros: ['אין קישורים שבורים'], cons: ['עוד כלל אחד לשמור'] }, { title: 'לא, מסירים אותה', pros: ['פשוט יותר'], cons: ['קישורים ישנים נשברים'] }] },
  ],
};
const liveData = () => Object.assign(plainData(), { look: 'live', he: clone(HE), decided: ['The check runs on the developer machine'] });

// --- no look is the live look; a bad look or a bad `he` is refused with its field
// the live look is the default (owner, 18 Dec): no `look` gives the live page, the same bytes as `look: "live"`, with or without `he`
test('no `look`: the page is the live page (exactly the golden), with or without an `he` object riding along', () => {
  const golden = fs.readFileSync(path.join(FX, 'interview-groups.html'), 'utf8');
  assert.equal(I.interviewPage(plainData()), golden);
  assert.equal(I.interviewPage(Object.assign(plainData(), { look: 'live' })), golden);
  assert.match(golden, /id="ivsw"/, 'the golden wears the live look: the language switch');
  const withHe = I.interviewPage(Object.assign(plainData(), { he: clone(HE) }));
  assert.equal(withHe, I.interviewPage(Object.assign(plainData(), { look: 'live', he: clone(HE) })));
  assert.ok(withHe.includes(HE.title), 'the `he` text rides into the page');
});
test('validate: look is "live" or absent; any other value is refused with the field named', () => {
  assert.deepEqual(V.validate('questions', liveData()), []);
  const bad = Object.assign(plainData(), { look: 'fancy' });
  assert.ok(V.validate('questions', bad).some((e) => e.startsWith('look:') && e.includes('live')));
  assert.throws(() => I.interviewPage(bad), /look/);
  assert.ok(V.validate('questions', Object.assign(plainData(), { look: 3 })).some((e) => e.startsWith('look:')));
});
test('validate: `he` has the shape of the fields it overrides; an unknown field or too many questions is refused by path', () => {
  const d = liveData(); d.he.questions[1].colour = 'red';
  assert.ok(V.validate('questions', d).some((e) => e.startsWith('he.questions[1].colour')));
  const e2 = liveData(); e2.he.questions[0].options[0].pros = 'one';
  assert.ok(V.validate('questions', e2).some((e) => e.startsWith('he.questions[0].options[0].pros')));
  const e3 = liveData(); e3.he.questions.push({ label: 'x' });
  assert.ok(V.validate('questions', e3).some((e) => e.startsWith('he.questions') && /more than/.test(e)));
  const e4 = liveData(); e4.he.questions[0].options.push({ title: 'x' });
  assert.ok(V.validate('questions', e4).some((e) => e.startsWith('he.questions[0].options') && /more than/.test(e)));
});
test('live look: the Heebo font link is only here, and the only addresses are the font host', () => {
  const h = I.interviewPage(liveData());
  assert.match(h, /fonts\.googleapis\.com\/css2\?family=Heebo/);
  const urls = (h.match(/https?:\/\/[^"'\s)]+/g) || []).filter((u) => !/^https:\/\/fonts\.(googleapis|gstatic)\.com/.test(u));
  assert.deepEqual(urls, []);
  assert.match(I.interviewPage(plainData()), /family=Heebo/, 'no `look` is the live look too (18 Dec)');
});
test('live look: every English UI string has a Hebrew one, and the other way round', () => {
  const live = require('../parts/interview-live.js');
  assert.deepEqual(Object.keys(live.UI_EN).sort(), Object.keys(require('../parts/interview-he.json').ui).sort());
});
test('live look: the same data in any key order gives the same bytes', () => {
  const a = liveData(); const b = {}; Object.keys(a).reverse().forEach((k) => { b[k] = a[k]; });
  assert.equal(I.interviewPage(a), I.interviewPage(b));
});

// --- the real browser
const ALLOWED = ['Auto', 'Plan', 'Mode', 'Claude', 'EN']; // command words and the language switch's own label
const VIEWPORTS = [{ width: 1280, height: 800 }, { width: 390, height: 844 }];

// every visible text node that still has a Latin letter once the allowed words are taken out
const latinText = (page) => page.evaluate((allowed) => {
  const bad = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const shown = (el) => { for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden') return false; } return el.getClientRects().length > 0; };
  const re = new RegExp('\\b(' + allowed.join('|') + ')\\b', 'g');
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const el = n.parentElement;
    if (!el || el.closest('script,style') || !n.nodeValue.trim() || !shown(el)) continue;
    if (/[A-Za-z]/.test(n.nodeValue.replace(re, ''))) bad.push(n.nodeValue.trim());
  }
  return bad;
}, ALLOWED);
const footBox = (page) => page.evaluate(() => { const r = document.querySelector('.foot').getBoundingClientRect(); return { top: r.top, height: r.height }; });

async function openHebrew(browser, file, viewport) {
  const page = await (await browser.newContext({ viewport })).newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort()); // the font link is the one thing that would leave the machine
  await page.addInitScript(() => {
    window.__sent = [];
    window.claude = { use: async (n) => (n === 'comments' ? { canSendToClaude: async () => 'available', anchorFor: async () => ({}), sendToClaude: async (m) => { window.__sent.push(m.text); } } : null) };
  });
  await page.goto('file://' + file);
  // on a phone the switch sits in the ⋯ menu (layout B, owner 18 Dec)
  if (!(await page.isVisible('#ivsw')) && await page.isVisible('#ivmore')) await page.click('#ivmore');
  await Promise.all([page.waitForNavigation(), page.click('#ivsw')]);
  await page.waitForSelector('html[lang="he"]', { state: 'attached' }); // the reload can still be loading under load (a flaky run, 18 Dec)
  await page.waitForLoadState('load');
  return page;
}
async function chooseRecommendedUntilCheck(page) {
  for (let n = 0; n < 12 && !(await page.isVisible('#check-view')); n++) {
    await page.click('.ivq .ivsb:nth-child(2)');
    await page.waitForTimeout(260);
  }
}

const TMP = require('../../../../../test/tmp.js'); // the one way a test makes a temp folder (test/tmp-leak.test.js)
test('Interview look — when built and opened in Hebrew — should start on Understand, keep one footer, show no English but commands', { skip: NO_BROWSER }, async () => {
  const dir = TMP.make('iv-look-');
  const file = path.join(dir, 'interview.html');
  fs.writeFileSync(file, I.interviewPage(liveData()));
  const browser = await chromium.launch();
  try {
    for (const vp of VIEWPORTS) {
      const at = vp.width + 'x' + vp.height;
      const page = await openHebrew(browser, file, vp);
      assert.equal(await page.getAttribute('html', 'lang'), 'he', at);
      assert.equal(await page.getAttribute('html', 'dir'), 'rtl', at);

      // Understand comes first, with the task name inside it and no questions behind it
      assert.ok(await page.isVisible('.ivu'), at + ': Understand is on screen first');
      assert.match(await page.innerText('.ivu'), /עיצוב מחדש של דף ההגדרות/, at + ': the task name is in "About the task"');
      assert.ok(await page.isVisible('.ivnext'), at + ': a Next button');
      assert.equal(await page.isVisible('.topnav h1'), false, at + ': no task name in the top bar');
      const understand = await footBox(page);
      assert.deepEqual(await latinText(page), [], at + ': Understand');

      // Next reaches question 1 (the first of the first group)
      await page.click('.ivnext');
      assert.equal(await page.isVisible('.ivu'), false, at);
      assert.match(await page.innerText('#qtitle'), /איך לסדר את ההגדרות/, at + ': question 1');
      const question = await footBox(page);
      assert.deepEqual(await latinText(page), [], at + ': a question');

      await chooseRecommendedUntilCheck(page);
      assert.ok(await page.isVisible('#check-view'), at + ': the Check screen');
      const check = await footBox(page);
      assert.deepEqual(await latinText(page), [], at + ': Check');

      assert.deepEqual(question, understand, at + ': the footer on a question is the footer on Understand');
      assert.deepEqual(check, understand, at + ': the footer on Check is the footer on Understand');

      // Auto still sends through the comments channel, the Mode line last
      if (vp.width === 1280) {
        await page.click('#auto');
        await page.waitForFunction(() => window.__sent.length > 0);
        const sent = await page.evaluate(() => window.__sent[0]);
        assert.equal(sent.split('\n').pop(), 'Mode: auto');
        await page.click('#plan');
        await page.waitForFunction(() => window.__sent.length > 1);
        assert.equal((await page.evaluate(() => window.__sent[1])).split('\n').pop(), 'Mode: plan');
      }
      await page.context().close();
    }
  } finally { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Interview look — in English with no `he` object — opens on Understand and Next reaches the questions', { skip: NO_BROWSER }, async () => {
  const dir = TMP.make('iv-look-');
  const file = path.join(dir, 'interview.html');
  const d = liveData(); delete d.he; fs.writeFileSync(file, I.interviewPage(d));
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ viewport: VIEWPORTS[0] })).newPage();
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await page.goto('file://' + file);
    assert.equal(await page.getAttribute('html', 'lang'), 'en');
    assert.ok(await page.isVisible('.ivu'));
    await page.click('.ivnext');
    assert.match(await page.innerText('#qtitle'), /How should the settings be laid out/);
    // the task details open as a popup, from the top bar, and close again
    await page.click('#ivdet');
    assert.ok(await page.evaluate(() => document.getElementById('ivdlg').open));
    await page.click('#ivdlg [data-close]');
    assert.equal(await page.evaluate(() => document.getElementById('ivdlg').open), false);
    // the theme choice is remembered across a reload
    await page.click('#ivthb'); await page.click('#ivthp [data-th="dark"]');
    assert.equal(await page.getAttribute('html', 'data-iv-theme'), 'dark');
    await page.reload();
    assert.equal(await page.getAttribute('html', 'data-iv-theme'), 'dark');
  } finally { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
