'use strict';
// T3: the interview page built from the parts (src/workflow/skills/flow/parts/interview.js).
// API under test:
//   parts/interview.js : interviewPage(questionsData) -> full HTML (through shell()); throws an Error that names the field when
//                        validate('questions', data) finds an error.
//                        followUpState({sure, count}) -> {line, enough, canAdd}   (pure; the page's script runs the same function)
//                        followUpPrompt({task, asked, on, said}) -> the {sure, q} prompt the page sends to Claude
//                        GROUPS (the 4 groups in order), GOAL (90), MAX_FOLLOW_UPS (12)
//   parts/index.js     : shell() also takes {script} (a second script) and embeds Geist from parts/fonts/ as a data: URI.
// Data (questions.json): question.group is one of GROUPS (missing: the first group); option.img is inline SVG; top level
//   `sure` (0-100) and `followUps` (questions added live; they join the END of their group; at most 12 are shown).
// Goldens: fixtures/pages/interview-old.html (fixtures/questions.json, no group) and interview-groups.html
//   (fixtures/pages/questions-groups.json). To change them ON PURPOSE (a look or markup change approved in the same PR):
//   UPDATE_GOLDEN=1 node run-tests.js --only src/workflow/skills/flow/test/parts-interview.test.js   then read the git diff.
const test = require('node:test'); const assert = require('node:assert');
const { offline } = require('./offline.js');
const { pageScript, englishData } = require('./live-page.js');
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const FX = path.join(__dirname, 'fixtures');
const I = require('../parts/interview.js');
const V = require('../parts/validate.js');
const P = require('../parts/index.js');
const read = (...p) => fs.readFileSync(path.join(FX, ...p), 'utf8');
const oldData = () => JSON.parse(read('questions.json'));
const newData = () => JSON.parse(read('pages', 'questions-groups.json'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const reorder = (o) => Array.isArray(o) ? o.map(reorder) : (o && typeof o === 'object') ? Object.fromEntries(Object.keys(o).reverse().map((k) => [k, reorder(o[k])])) : o;

// --- the pure certainty rule
test('followUpState: "Enough to plan" only from 90, never a line above the goal', () => {
  assert.deepEqual(I.followUpState({ sure: 0, count: 0 }), { line: 'Claude is 0% sure', enough: false, canAdd: true });
  assert.deepEqual(I.followUpState({ sure: 72, count: 3 }), { line: 'Claude is 72% sure', enough: false, canAdd: true });
  assert.deepEqual(I.followUpState({ sure: 89, count: 1 }), { line: 'Claude is 89% sure', enough: false, canAdd: true });
  assert.deepEqual(I.followUpState({ sure: 90, count: 1 }), { line: 'Enough to plan', enough: true, canAdd: false });
  assert.deepEqual(I.followUpState({ sure: 100, count: 0 }), { line: 'Enough to plan', enough: true, canAdd: false });
  assert.equal(I.GOAL, 90); assert.equal(I.MAX_FOLLOW_UPS, 12);
});
test('followUpState: 89.6 is shown as 89 (rounded down), not as a 90 that is not enough', () => {
  const s = I.followUpState({ sure: 89.6, count: 0 });
  assert.equal(s.line, 'Claude is 89% sure'); assert.equal(s.enough, false);
});
test('followUpState: at most 12 follow-ups, even when Claude is unsure', () => {
  assert.equal(I.followUpState({ sure: 10, count: 11 }).canAdd, true);
  assert.equal(I.followUpState({ sure: 10, count: 12 }).canAdd, false);
  assert.equal(I.followUpState({ sure: 10, count: 13 }).canAdd, false);
});
test('followUpState: no number yet gives no line, and still follows the cap', () => {
  for (const sure of [undefined, null, NaN, 'x']) {
    const s = I.followUpState({ sure, count: 0 }); assert.equal(s.line, ''); assert.equal(s.enough, false); assert.equal(s.canAdd, true);
  }
  assert.equal(I.followUpState({ count: 12 }).canAdd, false);
});

// --- the {sure, q} prompt
test('followUpPrompt: asks for {sure, q} with the goal, the groups and the questions already asked', () => {
  const p = I.followUpPrompt({ task: 'Redesign the settings page', asked: ['Which pages?', 'Layout?'], on: 'Layout?', said: 'Left menu' });
  assert.match(p, /\{"sure": n, "q": null\}/); assert.match(p, /"q": \{/);
  assert.match(p, /90/); assert.match(p, /Redesign the settings page/); assert.match(p, /- Which pages\?\n- Layout\?/);
  assert.match(p, /Left menu/);
  for (const g of I.GROUPS) assert.ok(p.includes(g), g);
});

// --- goldens (write them from a reviewed render; see the header to refresh on purpose)
function golden(name, html) {
  const f = path.join(FX, 'pages', name);
  if (process.env.UPDATE_GOLDEN === '1') { fs.writeFileSync(f, html); return; }
  assert.ok(fs.existsSync(f), 'golden ' + name + ' is missing: run UPDATE_GOLDEN=1 node run-tests.js --only <this file>, read the diff, commit it');
  assert.equal(html, fs.readFileSync(f, 'utf8'), 'the page differs from golden ' + name + '. If the change is on purpose, refresh with UPDATE_GOLDEN=1 node run-tests.js --only <this file> and commit the new golden in the same PR');
}
test('golden: the old questions.json (no group) builds and matches its golden', () => golden('interview-old.html', I.interviewPage(oldData())));
test('golden: the new fixture (groups, a follow-up, option pictures) matches its golden', () => golden('interview-groups.html', I.interviewPage(newData())));

test('the fixtures validate, and the same data in any key order gives the same bytes', () => {
  assert.deepEqual(V.validate('questions', oldData()), []); assert.deepEqual(V.validate('questions', newData()), []);
  assert.equal(I.interviewPage(newData()), I.interviewPage(reorder(newData())));
  assert.equal(I.interviewPage(oldData()), I.interviewPage(reorder(oldData())));
  assert.equal(I.interviewPage(newData()), I.interviewPage(newData()));
});

// helpers to read the static page
const steps = (h) => (h.match(/<ol class="stepper" id="steps">([\s\S]*?)<\/ol>/) || [, ''])[1];
const heads = (h) => [...steps(h).matchAll(/<li class="sechead"[^>]*>([^<]*)<\/li>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
const labels = (h) => [...steps(h).matchAll(/<span class="lbl">(\d+) · ([^<]*)<\/span>/g)].map((m) => [Number(m[1]), m[2]]);
const cert = (h) => (h.match(/<span class="cert" id="cert">([^<]*)<\/span>/) || [, null])[1];

test('old data without group: builds into one default group, no error', () => {
  const h = I.interviewPage(oldData());
  assert.deepEqual(heads(h), ['Behavior']);
  assert.deepEqual(labels(h).map((l) => l[1]), ['Limit', 'Message', 'Scope']);
  assert.match(h, /Question 1 of 3 · Behavior/);
});
test('the 4 groups come in the fixed order, whatever the order of the data; numbers run 1..M down the stepper', () => {
  const h = I.interviewPage(newData());
  assert.deepEqual(I.GROUPS, ['Behavior', 'Scope', 'Verification', 'Cost & limits']);
  assert.deepEqual(heads(h), ['Behavior', 'Scope', 'Verification', 'Cost & limits']);
  const l = labels(h);
  assert.deepEqual(l.map((x) => x[0]), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(l.map((x) => x[1]), ['Layout', 'Dark mode', 'Old address', 'Pages', 'Check', 'Time']);
});
test('a follow-up joins the END of its group (after the questions already there), never a new group', () => {
  const d = newData(); const h = I.interviewPage(d);
  const l = labels(h).map((x) => x[1]);
  assert.ok(l.indexOf('Old address') > l.indexOf('Dark mode') && l.indexOf('Old address') > l.indexOf('Layout'));
  assert.equal(l.indexOf('Old address') + 1, l.indexOf('Pages'), 'the next label is the first of the next group');
  assert.equal(heads(h).length, 4);
  const k = clone(d); k.followUps[0].group = 'Cost & limits'; // a follow-up of the last group: last of the page
  assert.equal(labels(I.interviewPage(k)).map((x) => x[1]).pop(), 'Old address');
  const noGroup = clone(d); delete noGroup.followUps[0].group; // no group: the first group, at its end
  assert.equal(labels(I.interviewPage(noGroup)).map((x) => x[1]).indexOf('Old address'), 2);
});
test('an empty group is not shown', () => {
  const d = newData(); d.questions = d.questions.filter((q) => q.group !== 'Verification');
  assert.deepEqual(heads(I.interviewPage(d)), ['Behavior', 'Scope', 'Cost & limits']);
});
test('the certainty line: "Claude is N% sure" below 90, "Enough to plan" from 90 only', () => {
  const at = (sure) => { const d = newData(); d.sure = sure; return cert(I.interviewPage(d)); };
  assert.equal(at(72), 'Claude is 72% sure'); assert.equal(at(89), 'Claude is 89% sure');
  assert.equal(at(90), 'Enough to plan'); assert.equal(at(100), 'Enough to plan');
  assert.equal(cert(I.interviewPage(oldData())), '', 'no number: the slot is there, empty');
});
test('no 13th follow-up: at most 12 are shown, the rest are left out', () => {
  const d = newData(); d.sure = 10;
  d.followUps = Array.from({ length: 13 }, (_, i) => ({ key: 'f' + i, group: 'Scope', label: 'Extra ' + i, question: 'Extra question ' + i + '?', options: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }] }));
  const l = labels(I.interviewPage(d)).map((x) => x[1]).filter((x) => /^Extra /.test(x));
  assert.equal(l.length, 12); assert.ok(!l.includes('Extra 12')); assert.ok(l.includes('Extra 11'));
  assert.match(I.interviewPage(d), /Question 1 of 17/); // 5 questions + 12 follow-ups
});

test('the current question card: "Question N of M · Group", flat options, Recommended on the pick only, pros and cons', () => {
  const h = I.interviewPage(newData());
  assert.match(h, /<p class="qnum" id="qnum">[^<]*Question 1 of 6 · Behavior/);
  assert.match(h, /id="qtitle">How should the settings be laid out\?</);
  assert.match(h, /Today the page is one long list of 40 options\./); // the example
  const card = h.match(/<div class="opts" id="opts"[^>]*>([\s\S]*?)<div class="opt own/)[1];
  assert.equal((card.match(/class="opt[ "]/g) || []).length, 3);
  assert.equal((card.match(/class="rec"/g) || []).length, 1);
  assert.match(card, /Left menu with sections<span class="rec">Recommended<\/span>/);
  assert.match(card, /\+ Quick to find a setting; Familiar\. − Less room on a phone\./);
  assert.match(card, /\+ Everything in one place\. − Long to scroll\./); // old gives/costs still shown
  assert.match(h, /id="own"/); assert.match(h, /placeholder="Write my own answer"/);
});
test('an option picture: inline svg in a 216x144 frame; an option with none has no frame', () => {
  const h = I.interviewPage(newData());
  const card = h.match(/<div class="opts" id="opts"[^>]*>([\s\S]*?)<div class="opt own/)[1];
  assert.equal((card.match(/<span class="im" aria-hidden="true"><svg /g) || []).length, 2);
  assert.equal((card.match(/class="im"/g) || []).length, 2);
  assert.match(P.CSS, /\.opt \.im\{[^}]*width:216px;height:144px/);
});
test('the chat dock is the approved one: thread, #wtext, #wsend, #wwait, placeholder; no chat heading text', () => {
  const h = I.interviewPage(newData());
  assert.match(h, /<div class="thread" id="thread"><\/div>/);
  assert.match(h, /<textarea id="wtext" rows="1" placeholder="Write to Claude — ask or add anything" aria-label="Write to Claude"><\/textarea>/);
  assert.match(h, /<button class="sendbtn" type="button" id="wsend" aria-label="Send" title="Send">/);
  assert.match(h, /<p class="wait" id="wwait" hidden>Claude is answering…<\/p>/);
  // the dock has no heading; the one "Chat with Claude" is the live look's floating chat (every page, 18 Dec), its own panel built by its script
  assert.doesNotMatch(h.replace(/<script>[\s\S]*?<\/script>/g, ''), /Ask anything|Chat with Claude/);
  assert.equal(h.split('Chat with Claude').length - 1, 1);
  assert.ok(h.indexOf('id="opts"') < h.indexOf('id="thread"') && h.indexOf('id="thread"') < h.indexOf('id="wtext"'));
});
test('the foot: Back · Use recommended · Plan · Auto mode (T9 replaced Start), bottom right, hidden until the check', () => {
  const h = I.interviewPage(newData());
  assert.match(h, /<div class="foot"><div class="actions"><button class="btn btn-secondary" type="button" id="back">Back<\/button><button class="btn btn-secondary" type="button" id="unsure">Use recommended<\/button><button class="btn btn-secondary" type="button" id="plan" hidden>Plan<\/button><button class="btn btn-primary" type="button" id="auto" hidden>Auto mode<\/button><\/div><\/div>/);
  assert.equal((h.match(/class="foot"/g) || []).length, 1);
  assert.match(h, /<li class="cur"><span class="ic"><\/span><a href="#" data-stage="interview" aria-current="step">Interview<\/a>/);
});
test('the left column: the stepper of every question, the first one current', () => {
  const h = I.interviewPage(newData());
  assert.equal((steps(h).match(/<li class="(cur|todo|done)"/g) || []).length, 6);
  assert.match(steps(h), /<li class="cur" aria-current="step">[\s\S]*?Layout/);
  assert.match(h, /People who change their account settings/);
});

test('Enter sends from the chat box (Shift+Enter is a new line); the script is in the page', () => {
  const h = I.interviewPage(newData());
  assert.ok(h.includes(P.SCRIPT)); // the one script has the Enter rule
  assert.match(P.SCRIPT, /e\.key === 'Enter' && !e\.shiftKey && !e\.isComposing && t && t\.id === 'wtext'/);
});
test('the page script: parses, saves answers and threads in the page database, asks Claude for follow-ups', () => {
  const h = I.interviewPage(newData());
  const scripts = [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length >= 2);
  for (const s of scripts) assert.doesNotThrow(() => new vm.Script(s));
  const run = pageScript(h); // the page's own script; the live look's scripts follow it
  for (const needle of ['window.claude', 'use("db")', 'use("sample")', 'answers/main', 'submitted', 'threads/q', 'collection("extra")', 'followUpState', 'followUpPrompt'])
    assert.ok(run.includes(needle), needle);
  assert.ok(run.includes(I.followUpState.toString()) && run.includes(I.followUpPrompt.toString()), 'the page runs the same functions the test pins');
});
test('the page script has the right data: groups in order, the pick marked, the cap and the goal', () => {
  const h = I.interviewPage(newData());
  const run = pageScript(h); // the page's own script; the live look's scripts follow it
  assert.match(run, /const CERT_GOAL = 90, MAX_EXTRA = 12;/);
  assert.match(run, /^const D = \{/m, 'const D = {...} line (as the plain page has it: flow-mode.js reads it)');
  assert.match(run, /^const D_HE = document\.documentElement\.lang === "he" \? \{/m, 'the Hebrew data, used only in Hebrew');
  assert.match(run, /^if \(D_HE\) Object\.assign\(D, D_HE\);$/m);
  const D = englishData(run);
  assert.equal(D.sure, 72); assert.equal(D.title, 'Redesign the settings page');
  assert.deepEqual(D.q.map((q) => q.short), ['Pages', 'Layout', 'Check', 'Dark mode', 'Time', 'Old address']); // base questions, then follow-ups
  assert.equal(D.q.filter((q) => q.extra).length, 1);
  assert.equal(D.q[1].opts.filter((o) => o.rec).length, 1); assert.equal(D.q[1].opts[0].rec, true);
});

test('no network: no http(s):// anywhere in the output, with or without pictures', () => {
  assert.doesNotMatch(offline(I.interviewPage(oldData())), /https?:\/\//); // only the Heebo font's two hosts (the live look, 18 Dec)
  assert.doesNotMatch(offline(I.interviewPage(newData())), /https?:\/\//);
});
test('Geist is embedded as a data: URI (no web font link) and its licence travels with it', () => {
  const h = I.interviewPage(newData());
  assert.match(h, /@font-face\{font-family:"Geist";[^}]*src:url\(data:font\/woff2;base64,[A-Za-z0-9+\/=]{1000,}\) format\("woff2"\)/);
  assert.equal((h.match(/@font-face/g) || []).length, 1);
  const dir = path.join(__dirname, '..', 'parts', 'fonts');
  assert.ok(fs.statSync(path.join(dir, 'Geist-Variable.woff2')).size > 10000);
  assert.match(fs.readFileSync(path.join(dir, 'OFL.txt'), 'utf8'), /SIL OPEN FONT LICENSE Version 1\.1/);
  assert.equal(Buffer.from(h.match(/base64,([A-Za-z0-9+\/=]+)\)/)[1], 'base64').compare(fs.readFileSync(path.join(dir, 'Geist-Variable.woff2'))), 0);
});

test('all text is escaped, in the markup and in the data the script carries', () => {
  const d = newData(); d.title = '</script><b>x</b>'; d.questions[0].question = 'Q <i>"1"</i> & more?'; d.questions[0].options[0].title = '<img src=x onerror=alert(1)>';
  const h = I.interviewPage(d);
  assert.doesNotMatch(h, /<img src=x/); assert.doesNotMatch(h, /<b>x<\/b>/); assert.doesNotMatch(h, /<i>"1"<\/i>/);
  assert.equal((h.match(/<\/script>/g) || []).length, (I.interviewPage(newData()).match(/<\/script>/g) || []).length, 'no </script> from the data');
  assert.match(h, /&lt;\/script&gt;&lt;b&gt;x&lt;\/b&gt;/);
});

test('refusals: an unknown field, a group the page does not know, a bad picture, a bad number; each names its field', () => {
  const bad = (mut) => { const d = newData(); mut(d); try { I.interviewPage(d); } catch (e) { return String(e.message); } return ''; };
  assert.match(bad((d) => { d.questions[1].colour = 'red'; }), /questions\[1\]\.colour/);
  assert.match(bad((d) => { d.questions[0].group = 'Nonsense'; }), /questions\[0\]\.group/);
  assert.match(bad((d) => { d.followUps[0].group = 'Nonsense'; }), /followUps\[0\]\.group/);
  assert.match(bad((d) => { d.questions[0].options[0].img = '<svg><script>alert(1)</script></svg>'; }), /questions\[0\]\.options\[0\]\.img/);
  assert.match(bad((d) => { d.questions[0].options[0].img = '<svg xmlns="http://www.w3.org/2000/svg"></svg>'; }), /options\[0\]\.img/);
  assert.match(bad((d) => { d.questions[0].options[0].img = 'not a picture'; }), /options\[0\]\.img/);
  assert.match(bad((d) => { d.sure = 'high'; }), /sure/);
  assert.match(bad((d) => { d.followUps[0].extra = 1; }), /followUps\[0\]\.extra/);
  assert.match(bad((d) => { d.surprise = true; }), /surprise/);
  assert.equal(bad(() => {}), '');
});
test('validate: group, img, sure and followUps are known fields', () => {
  const d = newData(); assert.deepEqual(V.validate('questions', d), []);
  d.questions[0].group = 'Other'; assert.ok(V.validate('questions', d).some((e) => e.includes('questions[0].group')));
});
