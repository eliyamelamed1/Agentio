'use strict';
// T6: the result page built from the parts (src/workflow/skills/flow/parts/result.js).
// API under test:
//   parts/result.js : resultPage(data, ctx) -> full HTML (through shell()); throws an Error that names the field when validate('explain', data)
//                     finds an error. data = explain.json, plus optional "screens" (the .flow/screens.json shape, paths of png files):
//                     { desktop, phone, before: { desktop, phone } }.
//                     ctx (all optional) = what build-page.js render() takes (reply, markName, flow, type, unlockChanges, supervisor, past, pastHeading)
//                     plus dir (where the screens paths are read from; a path outside it is left out), stamp (the flow-result meta, 64 hex),
//                     loosened (the records the page must show: a page that leaves one out is refused, as build-page.js does).
// Every part the system checks on the result page keeps its marker: the page marks (first), the data bridge `var NOTE=` / `var X=` (the very
//   lines build-page.js writes, so the hooks read the same items), the meta flow-result and flow-texts, the "past a rule" heading and every record,
//   "Review: still failing after", the extras, unlocks, parked, supervisor, acceptance, notVerified, review.left, improve and the Reporting panel.
// New: before -> after pictures (data: URIs of the png files) for desktop and phone, only when the task changed something visible.
// Golden: fixtures/pages/result.html (with pictures) and result-nopics.html; refresh ON PURPOSE with
//   UPDATE_GOLDEN=1 node run-tests.js --only src/workflow/skills/flow/test/parts-result.test.js   then read the git diff.
const test = require('node:test'); const assert = require('node:assert');
const { offline } = require('./offline.js');
const { withoutLook } = require('./live-page.js');
const fs = require('fs'); const path = require('path');
const FX = path.join(__dirname, 'fixtures', 'pages');
const HOOKS = path.join(__dirname, '..', '..', '..', 'hooks');
const { resultPage } = require('../parts/result.js');
const { validate } = require('../parts/validate.js');
const B = require('../build-page.js');
const LO = require(path.join(HOOKS, 'flow-loose.js'));
const SU = require(path.join(HOOKS, 'flow-supervisor.js'));
const base = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'explain.json'), 'utf8'));
const SCREENS = { desktop: 'result-after.png', phone: 'result-after.png', before: { desktop: 'result-before.png', phone: 'result-before.png' } };
const b64 = (f) => fs.readFileSync(path.join(FX, f)).toString('base64');
const TEST = 'src/auth/login.lock.test.js';
const HEX = (c) => c.repeat(64);

const RECORDS = [
  { kind: 'tests-red', what: 'the last full run', detail: 'red: 2 failing "lock" tests <b>', task: 'T2', phase: 'build', at: '2026-12-17T10:00:00.000Z' },
  { kind: 'test-changed', what: TEST, detail: 'the edge was wrong', task: 'T1', phase: 'build', at: '2026-12-17T10:05:00.000Z' },
  { kind: 'outside-task', what: 'src/auth/session.ts', detail: 'the lock had to clear the session', task: 'T2', phase: 'build', at: '2026-12-17T10:07:00.000Z' },
];
const LINES = ['- assert.equal(window(15), "inside")', '+ assert.equal(window(15), "outside")'];
const full = () => {
  const d = base();
  d.extras = [{ file: 'src/auth/session.ts', why: 'The lock had to clear the session too' }];
  d.unlocks = [{ test: TEST, why: 'The 15:00 edge was wrong in my own test' }];
  d.parked = [{ what: 'Email on lock?', why: 'Needs an email service we do not have' }];
  d.supervisor = [{ what: 'Email on lock?', verdict: 'settle', why: 'Not now: no service yet' }];
  return d;
};
const ctxFull = () => ({
  dir: FX, reply: '/flow ok', markName: 'shop', stamp: HEX('b'), loosened: RECORDS,
  past: LO.groups(RECORDS, (w) => (w === TEST ? LINES : [])), pastHeading: LO.HEADING,
  unlockChanges: { [TEST]: { removed: 1, added: 1, more: false, lines: LINES } },
  supervisor: [{ what: 'Email on lock?', verdict: 'settle', why: 'Not now: no service yet', kind: 'decision', seen: true }],
  flow: {
    state: { parked: [{ what: 'Email on lock?', why: 'Needs an email service we do not have', task: 'T2' }], unlocks: [{ test: TEST, why: 'The 15:00 edge was wrong in my own test' }], settled: [{ point: 'Email on lock?', verdict: 'settle', answer: 'no email for now' }] },
    receipts: [['2026-12-17 09:00', 'plan approved', '/flow ok']], decision: { file: 'docs/decisions/0042.md' },
    pace: { line: 'Pace: 3 tasks in 41 min', quality: 'Quality: 1 review round', changes: ['Run the slow tests in the background'], none: null },
    readable: ['loginTries.js: one function is 60 lines'],
    report: { state: 'will', mode: 'texts', line: 'Reporting is on: approving posts this copy to the repo.', note: 'The texts are exactly what is posted.', url: null, body: 'Task: lock an account\n5 of 5 proven', dropped: [], marks: ['Plan page: clear'], markNote: 'A mark you type now is added to this copy.', textsHash: HEX('c') },
  },
});
const reorder = (o) => Array.isArray(o) ? o.map(reorder) : (o && typeof o === 'object') ? Object.fromEntries(Object.keys(o).reverse().map((k) => [k, reorder(o[k])])) : o;
const withPics = (d) => Object.assign(d, { screens: JSON.parse(JSON.stringify(SCREENS)) });
const bridge = (h, name) => (new RegExp('^var ' + name + '=(.*);$', 'm').exec(h) || [])[0];
const gold = (name, html) => {
  const f = path.join(FX, name);
  if (process.env.UPDATE_GOLDEN === '1') { fs.writeFileSync(f, html); return; }
  assert.ok(fs.existsSync(f), 'golden ' + name + ' is missing: run UPDATE_GOLDEN=1 node run-tests.js --only <this file>, read the diff, commit it');
  assert.equal(html, fs.readFileSync(f, 'utf8'), 'the page differs from golden ' + name + '; refresh with UPDATE_GOLDEN=1 only for a change on purpose');
};

test('golden: the result page with before and after pictures matches its golden', () => gold('result.html', resultPage(withPics(full()), ctxFull())));
test('golden: the result page of a task with nothing to see matches its golden', () => gold('result-nopics.html', resultPage(full(), ctxFull())));

test('validate("explain"): the fixture is valid, screens are known, anything else under screens is an error that names its path', () => {
  assert.deepEqual(validate('explain', full()), []);
  assert.deepEqual(validate('explain', withPics(full())), []);
  const d = withPics(full()); d.screens.tablet = 'x.png'; d.screens.before.laptop = 'y.png'; d.screens.phone = 5;
  const e = validate('explain', d);
  assert.ok(e.some((m) => m.startsWith('screens.tablet:')) && e.some((m) => m.startsWith('screens.before.laptop:')) && e.some((m) => m.startsWith('screens.phone:')), e.join(' | '));
});
test('refused with the field named; same data in any key order gives the same bytes; no http(s):// in the output', () => {
  const d = full(); d.summary.colour = 'red'; assert.throws(() => resultPage(d, ctxFull()), /summary\.colour/);
  const e = full(); e.extras[0].size = 1; assert.throws(() => resultPage(e, ctxFull()), /extras\[0\]\.size/);
  assert.equal(resultPage(withPics(full()), ctxFull()), resultPage(reorder(withPics(full())), ctxFull()));
  assert.doesNotMatch(offline(resultPage(withPics(full()), ctxFull())), /https?:\/\//); // only the Heebo font's two hosts (the live look, 18 Dec)
});

test('pictures: Before and After for desktop and phone, as data: URIs of the png files, Before first', () => {
  const h = resultPage(withPics(full()), ctxFull());
  const sec = (h.match(/<section[^>]*id="shots"[\s\S]*?<\/section>/) || [''])[0]; assert.ok(sec, 'the pictures part is on the page');
  assert.equal((sec.match(/<img /g) || []).length, 4);
  for (const view of ['desktop', 'phone']) {
    const row = (sec.match(new RegExp('<div class="ba" data-view="' + view + '">[\\s\\S]*?</div>\\s*</div>|<div class="ba" data-view="' + view + '">[\\s\\S]*?(?=<div class="ba"|$)')) || [''])[0];
    assert.ok(row, view + ' has a row');
    const bi = row.indexOf('data:image/png;base64,' + b64('result-before.png')); const ai = row.indexOf('data:image/png;base64,' + b64('result-after.png'));
    assert.ok(bi > 0 && ai > bi, view + ': the before picture comes first, then the after one');
    assert.ok(row.indexOf('Before') < bi && row.indexOf('After') > bi && row.indexOf('After') < ai, view + ': each picture is labelled');
    assert.match(row, new RegExp('alt="Before \\u00b7 ' + view + '"')); assert.match(row, new RegExp('alt="After \\u00b7 ' + view + '"'));
  }
  assert.match(sec, /Before\s*(?:<[^>]*>\s*)*\u2192\s*(?:<[^>]*>\s*)*After|\u2192/);
});
test('no pictures unless the task changed something visible: no screens, or none that can be read, leaves no part and no empty box', () => {
  const none = resultPage(full(), ctxFull());
  const gone = withPics(full()); gone.screens = { desktop: 'missing-1.png', phone: 'missing-2.png', before: { desktop: 'missing-3.png' } };
  const out = withPics(full()); out.screens = { desktop: '../' + path.basename(__filename), phone: 'https://example.com/x.png' };
  for (const h of [none, resultPage(gone, ctxFull()), resultPage(out, ctxFull()), resultPage(withPics(full()), Object.assign(ctxFull(), { dir: path.join(FX, 'nowhere') }))]) {
    assert.doesNotMatch(withoutLook(h), /id="shots"|<img|data:image|class="ba"|Before \u2192 After/); // the live look's word list is not the page
  }
  assert.equal(resultPage(gone, ctxFull()), none, 'screens with no readable file: the same page as without screens');
});
test('a view with one picture shows just that one, labelled; the other view with both shows the pair', () => {
  const d = full(); d.screens = { desktop: 'result-after.png', phone: 'result-after.png', before: { phone: 'result-before.png' } };
  const h = resultPage(d, ctxFull());
  assert.equal((h.match(/<img /g) || []).length, 3);
  const desk = h.slice(h.indexOf('<div class="ba" data-view="desktop"'), h.indexOf('<div class="ba" data-view="phone"'));
  assert.match(desk, /After/); assert.doesNotMatch(desk, /Before/); assert.equal((desk.match(/<img /g) || []).length, 1);
});

test('the page marks lead the page, with the lines build-page.js gives; a home names the project', () => {
  const h = resultPage(full(), ctxFull()); const old = B.render('explain', full(), ctxFull());
  const lines = old.match(/<code>flow page [^<]*<\/code>/g); assert.equal(lines.length, 4);
  for (const l of lines) assert.ok(h.includes(l), 'the line to copy: ' + l);
  assert.match(h, /<div class="pmarks first" id="marks" data-page="result"/); assert.match(h, /Mark this page first/); assert.match(h, /closes the flow/);
  for (const k of ['clear', 'long', 'unclear', 'missing']) assert.ok(h.includes('data-page-mark="' + k + '"'), k);
  assert.ok(h.indexOf('id="marks"') < h.indexOf('class="cols2"') + h.slice(h.indexOf('class="cols2"')).indexOf('<section') && h.indexOf('id="marks"') < h.indexOf('class="fsec'), 'before every other part of the page');
  const plain = resultPage(full(), Object.assign(ctxFull(), { markName: null })); assert.ok(plain.includes('<code>flow page clear</code>'));
  const evil = resultPage(full(), Object.assign(ctxFull(), { markName: '<b>x</b>' })); assert.ok(!evil.includes('<b>x</b>'));
});
test('the data bridge: the very NOTE and X lines build-page.js writes for the same data, so the hooks read the same items', () => {
  const h = resultPage(full(), ctxFull()); const old = B.render('explain', full(), ctxFull());
  assert.ok(bridge(old, 'NOTE') && bridge(old, 'X'));
  assert.equal(bridge(h, 'NOTE'), bridge(old, 'NOTE')); assert.equal(bridge(h, 'X'), bridge(old, 'X'));
  const X = JSON.parse(/^var X=(.*);$/m.exec(h)[1]);
  assert.deepEqual(X.slice(0, 5).map((i) => i.id), ['past', 'sup', 'park', 'ext', 'unl'], 'past a rule, supervisor, needs you, extras, unlocks lead, in this order');
  assert.deepEqual(X[0].groups[0].slice(0, 2), ['Tests fail: the last full run was red', 1]);
  assert.match(JSON.parse(/^var NOTE=(.*);$/m.exec(h)[1]), /thing[s]? I did past a rule, written by the system: shown first/);
});
test('past a rule: the heading and every record are on the page, quotes and < included, or the page is refused', () => {
  const h = resultPage(full(), ctxFull());
  assert.deepEqual(LO.pageProblems(h, RECORDS), []);
  assert.ok(h.includes(LO.HEADING.replace('(', '(')), 'the heading');
  for (const r of RECORDS) { assert.ok(h.includes(String(r.what).replace(/&/g, '&amp;')), r.what); }
  assert.match(h, /red: 2 failing &quot;lock&quot; tests &lt;b&gt;/, 'shown escaped for the eye');
  const more = RECORDS.concat([{ kind: 'no-tests', what: 'never shown', detail: 'not in the groups', at: '2026-12-17T10:09:00.000Z' }]);
  assert.throws(() => resultPage(full(), Object.assign(ctxFull(), { loosened: more })), /past a rule/);
});
test('extras, unlocks with their changed lines, parked points and supervisor verdicts: each under its heading, with its words', () => {
  const h = resultPage(full(), ctxFull());
  for (const t of ['Extra files I changed (not in the plan you approved)', 'Tests I fixed after they were locked (a second agent approved each)', 'Needs you (I finished everything else first)', 'What the supervisor decided in your place (and what it refused)']) assert.ok(h.includes(t), t);
  for (const t of ['src/auth/session.ts', 'The lock had to clear the session too', TEST, 'The 15:00 edge was wrong in my own test', '1 line removed, 1 added', 'Email on lock?', 'Needs an email service we do not have', 'Task T2: not finished: waits for you', 'Not now: no service yet', 'Decision: Email on lock?', 'Supervisor run seen by the hooks.']) assert.ok(h.includes(t), t);
  assert.ok(h.includes(LINES[0].replace(/"/g, '&quot;')) && h.includes(LINES[1].replace(/"/g, '&quot;')), 'the old and new lines');
  assert.ok(h.indexOf('Extra files I changed') < h.indexOf('Tests I fixed after'), 'extras, then unlocks');
  const mine = full(); const c = ctxFull(); c.flow.state.unlocks = [{ test: TEST, why: 'x', loose: true }]; assert.match(resultPage(mine, c), /Tests I fixed after they were locked \(old and new lines\)/);
});
test('an open review leads: "Review: still failing after N rounds" is the first line, in the page and in NOTE', () => {
  const c = ctxFull(); c.flow.state.reviewOpen = true; c.flow.state.reviewRounds = 4; c.flow.state.reviewFindings = '.flow/REVIEW-4.md';
  const h = resultPage(full(), c);
  assert.ok(h.includes('Review: still failing after 4 rounds') && h.includes('.flow/REVIEW-4.md'));
  assert.match(bridge(h, 'NOTE'), /^var NOTE="(?:[^"]*\. )?Review: still failing after 4 rounds|^var NOTE="[A-Za-z: ]*\. Review: still failing after 4 rounds/);
  assert.match(bridge(h, 'X'), /^var X=\[(?:\{"id":"past"[^\n]*?\},)?\{"id":"(?:sup|park|ext|unl|rev)"/);
  assert.ok(h.includes('Review still failing: '), 'its own title');
});
test('the stamp and the texts hash are meta tags in the head, in the order build-page.js writes them; a bad stamp is refused', () => {
  const h = resultPage(full(), ctxFull());
  assert.ok(h.includes('<meta name="flow-result" content="' + HEX('b') + '">') && h.includes('<meta name="flow-texts" content="' + HEX('c') + '">'));
  assert.ok(h.indexOf('flow-texts') < h.indexOf('flow-result') && h.indexOf('flow-result') < h.indexOf('<style>'), 'both inside the head, before the style');
  // right after the live look's early script (saved theme and language, every page since 18 Dec), the first thing in the head
  assert.match(h, /^<!DOCTYPE html>\n<html lang="en"><head><script>\(function\(\)\{try\{var t=localStorage[^<]*<\/script>\n<meta name="flow-texts"/);
  const c = ctxFull(); delete c.stamp; c.flow.report.state = 'off'; const none = resultPage(full(), c); assert.doesNotMatch(none, /name="flow-result"|name="flow-texts"/);
  assert.throws(() => resultPage(full(), Object.assign(ctxFull(), { stamp: 'zz' })), /stamp/);
});
test('the record and the rest: acceptance, not verified, review left, improve, receipts, decision, pace, readable code, Reporting panel', () => {
  const d = full(); d.acceptance[2].proven = false; d.acceptance[2].how = 'only a fake clock ran'; const h = resultPage(d, ctxFull());
  for (const a of d.acceptance) assert.ok(h.includes(a.item.replace(/"/g, '&quot;')), a.item);
  assert.match(h, /only a fake clock ran/); assert.match(h, /e2e: not run \(no command\)/);
  assert.match(h, /An attacker can lock a real user out/); assert.match(h, /Needs a reset link by email; in LATER\.md/);
  assert.match(h, /Two logins at the same moment could both pass the 5th try/);
  assert.match(h, /Run the slow test file in the background at verify/);
  assert.match(h, /plan approved/); assert.match(h, /docs\/decisions\/0042\.md/); assert.match(h, /Pace: 3 tasks in 41 min/); assert.match(h, /Run the slow tests in the background/);
  assert.match(h, /loginTries\.js: one function is 60 lines/);
  assert.match(h, /id="reporting"/); assert.match(h, /Reporting is on: approving posts this copy to the repo\./); assert.match(h, /Plan page: clear/); assert.match(h, /id="marknote"/); assert.match(h, /5 of 5 proven/);
  const e = full(); e.notVerified = []; e.improve = { none: 'nothing slowed us' }; assert.match(resultPage(e, ctxFull()), /nothing slowed us/);
  const sent = ctxFull(); sent.flow.report = { state: 'sent', line: 'Reported: sent as one comment.', url: 'https://github.com/o/r/issues/1#c', note: '', body: null, dropped: [{ field: 'summary.why', line: 2, why: 'looks like a key', text: 'x' }], marks: [], markNote: '' };
  const hs = resultPage(full(), sent); assert.match(hs, /<a href="https:\/\/github\.com\/o\/r\/issues\/1#c" rel="noopener">/); assert.match(hs, /summary\.why line 2 \(looks like a key\): x/);
});
test('the summary, the hand check and each change are on the page; the lesson is behind its button', () => {
  const h = resultPage(full(), ctxFull()); const d = full();
  assert.ok(h.includes(d.summary.check.replace(/"/g, '&quot;')), 'Try it: the hand check');
  for (const c of d.changes) { assert.ok(h.includes(c.title), c.title); assert.ok(h.includes(c.where), c.where); }
  assert.ok(h.includes('SELECT'), 'the code of a change'); assert.ok(h.includes(d.lesson.card));
  for (const w of ['Try it', 'Problems found', 'Proven', 'Not checked', 'Promises']) assert.ok(h.includes(w), w);
  const nocheck = full(); nocheck.summary.check = ''; assert.match(resultPage(nocheck, ctxFull()), /No hand check/);
});
test('nav: stage Result is current; Interview, Plan and Build are done', () => {
  const h = resultPage(full(), ctxFull());
  for (const s of ['interview', 'plan', 'build']) assert.match(h, new RegExp('<li class="done"><span class="ic"><svg[\\s\\S]*?</svg></span><a href="#" data-stage="' + s + '">'));
  assert.match(h, /<li class="cur"><span class="ic"><\/span><a href="#" data-stage="result" aria-current="step">/);
  assert.match(h, /<title>Result: Lock an account after failed logins<\/title>/);
});
test('foot: Not approved, then Approve (the primary one); Approve copies the reply', () => {
  const h = resultPage(full(), ctxFull());
  const foot = (h.match(/<div class="foot">[\s\S]*?<\/div><\/div>/) || [''])[0];
  assert.match(foot, /<button class="btn btn-secondary" type="button" id="notok">Not approved<\/button><button class="btn btn-primary" type="button" id="approve">Approve<\/button>/);
  assert.ok(h.includes('"/flow ok"'), 'the reply the script copies'); assert.ok(resultPage(full(), Object.assign(ctxFull(), { reply: 'ok' })).includes('"ok"'));
  assert.doesNotMatch(withoutLook(h), /Copy my answer|Change plan/); // the live look's word list is not the page
});
test('text from the data is escaped', () => {
  const d = full(); d.title = 'A <b>x</b> & "q"'; d.summary.why = '<img src=x onerror=alert(1)>'; d.changes[0].title = '<script>1</script>';
  const h = resultPage(d, ctxFull());
  assert.ok(h.includes('A &lt;b&gt;x&lt;/b&gt; &amp; &quot;q&quot;')); assert.doesNotMatch(h, /<img src=x/); assert.doesNotMatch(h, /<script>1/);
});
test('a plain result (no flow behind it, nothing recorded) builds: no lead parts, no stamp, no panel', () => {
  const h = resultPage(base(), {});
  assert.doesNotMatch(h, /Extra files I changed|Needs you \(|What I did past a rule|id="reporting"|name="flow-result"|id="shots"/);
  assert.match(h, /id="marks"/); assert.ok(bridge(h, 'NOTE') && bridge(h, 'X'));
  assert.ok(SU.pageProblems !== undefined);
});

// ---- Problems found: Found, Fixed, Left figures (issue 63) ----
const figs = (h) => { const m = /class="stats">(.*?)<\/span><\/span><\/span>/.exec(h); return m ? [...m[1].matchAll(/class="fig">(\d+)<\/span><span class="cap">(\w+)/g)].map((x) => x[2] + ' ' + x[1]).join(' · ') : null; };
const probs = (h) => h.slice(h.indexOf('fb full problems'), h.indexOf('</div></div>', h.indexOf('fb full problems')));
test('Problems found opens with Found, Fixed, Left counted from the two lists; Left is the emphasised one; the lists are folded', () => {
  const d = full(); d.review = { fixed: [1, 2, 3, 4].map((i) => ({ finding: 'F' + i, fix: 'x' })), left: [{ finding: 'L1', why: 'y' }] };
  const h = resultPage(d, ctxFull()); const p = probs(h);
  assert.equal(figs(p), 'Found 5 · Fixed 4 · Left 1');
  assert.match(p, /class="stat lead"><span class="fig">1<\/span><span class="cap">Left/);
  assert.match(p, /<details class="pf"><summary>Left \(1\)<\/summary>/); assert.match(p, /<details class="pf"><summary>Fixed \(4\)<\/summary>/);
  assert.doesNotMatch(p, /<details class="pf" open/); assert.ok(p.includes('L1') && p.includes('F4'), 'every finding is still on the page');
});
test('nothing found: one line "No problems found", no figures and no zeros', () => {
  const d = full(); d.review = { fixed: [], left: [] }; const p = probs(resultPage(d, ctxFull()));
  assert.match(p, /No problems found/); assert.doesNotMatch(p, /class="stat|class="fig|<details/);
});
test('a review still failing: the figures, then its open findings unfolded and first', () => {
  const d = full(); d.review = { fixed: [{ finding: 'F1', fix: 'x' }], left: [{ finding: 'L1', why: 'y' }, { finding: 'L2', why: 'z' }] };
  const c = ctxFull(); c.flow = Object.assign({}, c.flow, { state: Object.assign({}, (c.flow || {}).state, { reviewOpen: true, reviewRounds: 2 }) });
  const p = probs(resultPage(d, c));
  assert.equal(figs(p), 'Found 3 · Fixed 1 · Left 2'); assert.match(p, /Review still failing/);
  assert.match(p, /<details class="pf" open><summary>Still open \(2\)<\/summary>/); assert.ok(p.indexOf('Still open') < p.indexOf('Fixed (1)'));
});
