'use strict';
const TMP = require('../../../../../test/tmp.js');
// The plan page in the approved look (T4, built from the parts since T7): left Understand (Task, Today, After, How it works, Example), Check and
// Cost & limits; right Work breakdown (Spec table, Tickets table, the "What we change" picture), the page marks; Change plan and Approve in the foot.
// Checked on the built HTML, no browser: the page reads without its script, so the markup is the contract. (Before T7 this file held the short
// layout of 7 Dec: Today, Problem, Fix, "?" marks, a folded More. The new look has none of those; what each old test checked is checked below
// in the new markup, and the pieces the new look does not have are listed at the end of the file.)
const test = require('node:test'); const assert = require('node:assert');
const { B, plan, BREAK, fs, path, ROOT } = require('./plan-fixture');
const html = (d, opts) => B.render('plan', d || plan(), opts);
const { offline } = require('./offline.js');
const { withoutLook, ownScripts } = require('./live-page.js');
const count = (s, re) => (s.match(re) || []).length;
const at = (s, needle) => { const i = s.indexOf(needle); assert.ok(i >= 0, 'missing in the page: ' + needle); return i; };
const between = (s, a, b) => { const i = at(s, a); const j = s.indexOf(b, i + 1); assert.ok(j >= 0, 'missing after ' + a + ': ' + b); return s.slice(i, j); };
/** The content of one row of the left column ("Task", "Today", ...). */
const row = (s, label) => { const i = at(s, '</svg>' + label + '</div><div class="fbc">'); const from = s.indexOf('<div class="fbc">', i); return s.slice(from, s.indexOf('</div></div>', from)); };
/** What a reader sees: no style and no script. */
const visible = (s) => s.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<script>[\s\S]*?<\/script>/g, '');
/** One popover (a ticket's detail, the exact rules, what can break ...). */
const pop = (s, id) => { const i = at(s, 'id="' + id + '" popover'); return s.slice(i, s.indexOf('</div>', i)); };
const withTitle = () => plan((d) => { d.tasks[0].title = '<script>alert("t")</script> Store tries'; d.spec.canBreak[0] = 'A <b>bold</b> break → the "test" fails'; d.spec.why = 'x </script><script>alert(1)</script>'; });
/** The page words of the approved layout (pages.md, spec.page); the pictures and the area list are kept in the data (validated), the page draws today and fix. */
const PAGE = {
  today: 'A wrong password says try again, as often as anyone likes.',
  todayPic: { box: 'Login', rows: [['Form', '→', 'Check password']], outs: [['→', 'Session']] },
  problem: 'A script can guess a weak password in minutes, and nothing shows it.',
  fix: 'Count failed tries; after 5 in 15 minutes, refuse logins for 15 minutes and log it.',
  fixPics: [{ box: 'Login', rows: [['Form', '→', { t: 'Try counter', k: '+' }, '→', { t: 'Check password', k: '~' }]] }],
  change: [{ area: 'Auth', items: [{ name: 'Try counter', kind: '+', what: 'counts failed tries per account' }, { name: 'Login', kind: '~', what: 'refuses while locked' }] }, { area: 'Web', items: [{ name: 'Login page', kind: '~', what: 'shows the minutes left' }] }],
  spec: 'Five wrong passwords lock the account for 15 minutes.',
};
const withPage = () => plan((d) => { d.spec.page = JSON.parse(JSON.stringify(PAGE)); });

test('The plan page reads top to bottom: Understand, Check, Cost & limits, then the Spec and the tickets, and the answer buttons', () => {
  const s = html(withPage());
  assert.ok(!s.includes('id="marks"'), 'no page marks (phone layout B, owner 18 Dec)');
  const marks = ['>Understand<', '>Check<', '>Cost &amp; limits<', 'id="spec"', 'data-ticket="T1"', 'id="chg"', 'id="ok"'];
  marks.reduce((prev, m) => { const i = at(s, m); assert.ok(i > prev, m + ' is in order'); return i; }, -1);
  assert.equal(count(s, /<details/g), 0, 'nothing is folded: the details sit in popovers a click opens');
  assert.equal(count(s, /<div class="pop" id="[^"]+" popover>/g), count(s, /class="pop"/g), 'every popover starts closed (the popover attribute)');
  assert.ok(at(s, 'id="ok"') > at(s, 'id="spec"'), 'the answer is below everything it asks about');
});

test('The plan page takes spec.page words, and falls back to the spec without them', () => {
  const s = html(withPage());
  assert.ok(row(s, 'Task').includes(PAGE.fix), 'Task: page.fix'); assert.ok(row(s, 'Today').includes(PAGE.today), 'Today: page.today');
  const d = plan(); const t = html(d);
  assert.ok(row(t, 'Today').includes(d.spec.todayEnd), 'Today: the spec\'s today lines and their end');
  assert.ok(row(t, 'Task').includes(d.spec.why.slice(0, 40)), 'Task: the spec\'s why');
  assert.ok(row(t, 'How it works').includes(d.spec.how.slice(0, 40)), 'How it works: the spec\'s how');
  assert.ok(row(t, 'After').includes(d.spec.after[0].slice(0, 20)), 'After: the spec\'s after lines');
  d.spec.short = { problem: 'P short text', fix: 'F short text', first: 'First short text' }; assert.deepEqual(B.validate('plan', d), []);
  assert.ok(row(html(d), 'Task').includes('F short text'), 'spec.short still serves the Task row');
});

test('The Spec is a table with one row per agreed line (When ... → ...), and the exact lines are in the rules popover', () => {
  const d = plan(); const s = html(d);
  const rows = [...between(s, 'id="spec"', '</table>').matchAll(/<tr><td class="n">(\d+)<\/td><td>([\s\S]*?)<\/td>/g)];
  assert.equal(rows.length, d.spec.agreed.length);
  rows.forEach((m, i) => { const [when, then] = d.spec.agreed[i].replace(/^When /, '').split(' → '); assert.ok(m[2].includes(when.replace(/"/g, '&quot;').slice(1)) && m[2].includes(then.replace(/"/g, '&quot;')), m[2]); assert.ok(m[2].includes('<span class="to">&rarr;</span>')); });
});

test('spec.page is still validated: bad words, pictures and lists are refused, naming the field', () => {
  const bad = (f) => B.validate('plan', plan((d) => { d.spec.page = JSON.parse(JSON.stringify(PAGE)); f(d.spec.page); })).join('|');
  assert.deepEqual(B.validate('plan', withPage()), []);
  assert.match(bad((p) => { p.change[0].items[0].kind = '*'; }), /page\.change 1: item 1 needs/);
  assert.match(bad((p) => { p.change = []; }), /page\.change must be 1 to/);
  assert.match(bad((p) => { p.fix = 'x'.repeat(500); }), /page\.fix must be a paragraph of up to 420/);
  assert.match(bad((p) => { p.todayPic.rows = []; }), /page\.todayPic rows/);
  assert.match(bad((p) => { p.fixPics[0].rows[0].push({ t: 'X', k: 'new' }); }), /page\.fixPics 1 rows/);
  assert.match(bad((p) => { p.spec = 'x'.repeat(200); }), /page\.spec must be one line/);
  assert.doesNotMatch(html(plan()), /id="wchange"/, 'no modules.json: no "What we change" section');
});

test('Tickets: one row per ticket with its part, the minutes of agent work and the model; the whole job is always said', () => {
  const d = plan((x) => { x.tasks.forEach((t, i) => { t.estimate = 20 + i * 25; }); }); const s = html(d);
  const rows = [...between(s, 'data-ticket="' + d.tasks[0].id + '"', '</table>').matchAll(/<tr data-ticket="([^"]+)">([\s\S]*?)<\/tr>/g)];
  const all = [...s.matchAll(/<tr data-ticket="([^"]+)">([\s\S]*?)<\/tr>/g)];
  assert.deepEqual(all.map((m) => m[1]), d.tasks.map((t) => t.id)); assert.ok(rows.length >= 1);
  all.forEach((m, i) => { const t = d.tasks[i]; assert.ok(m[2].includes('>' + t.id + '<') && m[2].includes(t.title)); assert.ok(m[2].includes('~' + t.estimate + ' min'), m[2]); assert.ok(m[2].includes('<span class="chip">' + t.model + '</span>'), m[2]); });
  assert.match(between(s, 'class="total"', '</p>'), /<b>Total<\/b> ~2\.3 h/);
  assert.match(between(html(plan((x) => { x.tasks.forEach((t) => { t.estimate = 10; }); })), 'class="total"', '</p>'), /~30 min/);
  const none = html(plan()); assert.match(between(none, 'class="total"', '</p>'), /<b>Total<\/b> no estimate yet/, 'shown, never silent');
  assert.match(between(none, 'data-ticket="T1"', '</tr>'), /<span class="chip">Sonnet · high<\/span>/, 'no estimate: the model alone');
  const noModel = plan((x) => { delete x.tasks[1].model; }); assert.deepEqual(B.validate('plan', noModel), [], 'model is optional'); assert.ok(html(noModel).includes('data-ticket="T2"'));
});

test('No "done when" and no stop line on the plan page; the agreed lines, what could break and each ticket sit in popovers', () => {
  const d = plan((x) => { x.spec.canBreak = ['A → a1', 'B → b1', 'C → c1', 'D → d1', 'E → e1']; }); const s = html(d);
  assert.doesNotMatch(visible(s), /Done when|Passed when|data-stop|Stop here/i);
  assert.equal(count(pop(s, 'p-rules'), /<li>/g), d.spec.agreed.length, 'the exact agreed lines');
  const brk = between(pop(s, 'p-risk'), 'What can break', '</ul>'); assert.equal(count(brk, /<li>/g), 5, 'what could break: every line');
  for (const t of d.tasks) { const p = pop(s, 'p-' + t.id); assert.ok(p.includes('<h3>' + t.id) && p.includes(t.does), 'the ticket\'s detail: ' + t.id); }
  const research = plan((x) => { x.type = 'research'; delete x.spec.canBreak; delete x.spec.agreed; }); const r = html(research);
  assert.doesNotMatch(withoutLook(r), /What can break/); assert.equal(count(pop(r, 'p-rules'), /<li>/g), 0, 'no agreed lines: an empty list');
});

test('The answer: /flow ok by default, a chat says its own word; Implement copies it where the page cannot send; two scripts at most, nothing from the web', () => {
  const s = html();
  assert.match(s, /<button class="btn btn-primary" type="button" id="ok">Auto<\/button>/); assert.match(s, /<button class="btn btn-secondary" type="button" id="chg">Change plan<\/button>/);
  assert.match(s, /<button class="btn btn-secondary" type="button" id="impl">Implement<\/button>/);
  assert.match(s, /var reply="\/flow ok",/); assert.match(B.render('plan', plan(), { reply: 'kit ok' }), /var reply="kit ok",/);
  assert.match(s, /navigator\.clipboard\.writeText\(w\)/);
  // the live look (every page, 18 Dec) adds its own four scripts (early theme and language, translate, live, chat) and the Heebo font links
  assert.equal(ownScripts(s).length, 2, 'the shared script and the page\'s own');
  assert.equal(count(s, /<script>/g), 6, 'the page\'s two and the live look\'s four');
  assert.doesNotMatch(offline(s), /https?:\/\//); assert.doesNotMatch(offline(s), /<(link|img|iframe)\b|src=|@import|url\((?!data:)/i);
  assert.match(s, /<meta name="viewport" content="width=device-width/);
  assert.match(s, /@media\s*\(max-width/);
  assert.doesNotMatch(s, /FLOW_DATA|FLOW_TITLE|\/\*PLAN_/);
  assert.doesNotMatch(s, /role="tab"/, 'no tabs');
});

test('The plan page: all user text is escaped', () => {
  const d = withTitle(); assert.deepEqual(B.validate('plan', d), []); const s = html(d); const base = html();
  assert.equal(count(s, /<script>/g), count(base, /<script>/g)); assert.equal(count(s, /<\/script>/g), count(base, /<\/script>/g), 'the text opens no script');
  assert.ok(s.includes('&lt;script&gt;alert(&quot;t&quot;)&lt;/script&gt; Store tries'));
  assert.ok(s.includes('A &lt;b&gt;bold&lt;/b&gt; break'));
  assert.doesNotMatch(s, /<b>bold<\/b>/);
  assert.match(s, /<title>[^<]*Lock an account/);
  const p = plan((x) => { x.spec.page = { change: [{ area: '<i>A</i>', items: [{ name: '<img src=x>', kind: '+', what: '"q"' }] }], todayPic: { box: '<b>B</b>', rows: [['<u>n</u>']] } }; });
  assert.deepEqual(B.validate('plan', p), []); const t = html(p); assert.doesNotMatch(t, /<img|<u>|<i>A|<b>B/);
});

test('The plan page keeps its limits, id checks and the delivers/covers coverage check', () => {
  let d = plan(); d.tasks[1].why = 'x'.repeat(400); assert.match(B.validate('plan', d).join('|'), /T2: why is too long/);
  d = plan(); d.tasks[1].id = 'T1'; assert.match(B.validate('plan', d).join('|'), /used twice/);
  d = plan(); d.spec.delivers.push('admin unlock'); assert.match(B.validate('plan', d).join('|'), /promises "admin unlock" but no task covers it/);
  d = plan(); d.tasks[0].files = []; assert.match(B.validate('plan', d).join('|'), /T1: files/);
  d = plan(); const many = (n) => Array.from({ length: n }, (_, i) => Object.assign(JSON.parse(JSON.stringify(d.tasks[0])), { id: 'M' + i, covers: ['failed-try count'] }));
  d.spec.delivers = ['failed-try count']; d.tasks = many(12); assert.deepEqual(B.validate('plan', d), [], 'twelve tickets fit as plain rows'); d.tasks = many(13); assert.match(B.validate('plan', d).join('|'), /13 tasks, limit 12/);
  d = plan(); d.tasks[0].model = 'x'.repeat(80); assert.match(B.validate('plan', d).join('|'), /T1: model is too long/);
});

test('Questions and explain pages still build, and the plan page carries the hash the approval is checked against', () => {
  const fx = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src/workflow/skills/flow/test/fixtures', n + '.json'), 'utf8'));
  for (const k of ['questions', 'explain']) { assert.deepEqual(B.validate(k, fx(k)), []); assert.match(B.render(k, fx(k)), /<title>[^<]*Lock an account/); }
  const os = require('os'); const cp = require('child_process');
  const dir = TMP.make('t2page-'); fs.mkdirSync(dir + '/.flow'); fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify(plan()));
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'src/workflow/skills/flow/build-page.js'), 'plan', '--dir', dir], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
  assert.match(fs.readFileSync(dir + '/.flow/plan.html', 'utf8'), /<meta name="flow-plan" content="[0-9a-f]{40}">/);
});

test('A title that looks like a placeholder, or holds $& and $1, is shown as plain text and the body stays in the page', () => {
  for (const title of ['x /*PLAN_BODY*/ y', 'x /*PLAN_TITLE*/ y', 'cost $& and $1 and $$ and $`', '/*FLOW_DATA*/']) {
    const h = html(plan((d) => { d.title = title; d.tasks[0].title = title; }));
    const t = /<title>([^<]*)<\/title>/.exec(h)[1];
    assert.equal(t, 'Plan: ' + title.replace(/&/g, '&amp;'), 'title text: ' + title);
    assert.equal(count(h, /<h1>/g), 1, title); assert.ok(h.indexOf('<h1>') > h.indexOf('<body'), 'body is after <body>: ' + title);
    assert.equal(count(h, /id="spec"/g), 1, title); assert.ok(h.includes('data-ticket="T1"'), title);
    assert.ok(h.split(title.replace(/&/g, '&amp;')).length >= 3, 'the title text is kept as typed in the body too: ' + title);
  }
});
test('The questions and explain pages keep a placeholder-looking or $&-style title as text', () => {
  for (const kind of ['questions', 'explain']) for (const title of ['a /*FLOW_DATA*/ b', 'a /*FLOW_TITLE*/ b', 'a $& b $1']) {
    const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'test', 'fixtures', kind + '.json'), 'utf8')); d.title = title;
    const h = B.render(kind, d);
    assert.equal(/<title>([^<]*)<\/title>/.exec(h)[1], (kind === 'questions' ? '' : 'Result: ') + title.replace(/&/g, '&amp;'), kind + ' ' + title);
    assert.ok(h.includes(kind === 'questions' ? 'const D = ' : 'var X='), kind + ': data block is present: ' + title);
  }
});

test('T14 item 3: a half-filled or bad estimate is refused; none stays valid', () => {
  assert.deepEqual(B.validate('plan', plan((x) => { x.tasks.forEach((t, i) => { t.estimate = 20 + i * 15; }); x.estimate = 55; })), []);
  const half = plan((x) => { x.tasks[0].estimate = 30; }); assert.match(B.validate('plan', half).join('|'), /estimate.*every task/i);
  for (const bad of [0, -5, 'soon', 5000]) assert.match(B.validate('plan', plan((x) => { x.tasks.forEach((t) => { t.estimate = bad; }); })).join('|'), /estimate must be a number of minutes from 1 to 600/);
  assert.match(B.validate('plan', plan((x) => { x.tasks.forEach((t) => { t.estimate = 10; }); x.estimate = 'a day'; })).join('|'), /plan: estimate must be a number of minutes/);
  assert.deepEqual(B.validate('plan', plan()), []);
});

test('A plan that goes against a decision says which and why on the page, never hidden; a bad list is refused', () => {
  const d = plan(); d.spec.against = ['0026 local runs are the own tests: this task runs the full suite once, to measure it'];
  assert.deepEqual(B.validate('plan', d), []);
  const h = html(d); assert.match(between(pop(h, 'p-risk'), 'Decisions this changes', '</ul>'), /<li>0026 local runs/);
  assert.match(visible(h), /1 decision this goes against\./, 'the Risk row in Cost & limits says it without a click');
  assert.doesNotMatch(withoutLook(html(plan())), /Decisions this changes|this goes against/, 'none: nothing said'); // the live look's word list is not the page
  const bad = plan(); bad.spec.against = 'x'; assert.match(B.validate('plan', bad).join(' '), /against must be a list/);
  const many = plan(); many.spec.against = ['a', 'b', 'c', 'd']; assert.match(B.validate('plan', many).join(' '), /against has 4 items/);
});

// ---- what the 7 Dec layout had and the approved look does not (each assertion removed from this file, T7) ----
// - the "?" beside each section and "Not clear to me: ..." in the copied answer (class="q", data-s): the look has Change plan, and the page marks
// - the folded "More" (agreed lines, can-break rows, each ticket's detail): they are popovers now (checked above); "Risk:" per ticket and the "Tests" absence:
//   the Verify row has its own Tests popover on purpose
// - Today / Problem / Fix pictures (dotted frame, + and ~ chips) and the area list "What we change": the page draws the module picture (modules.json) only;
//   spec.page keeps its validation (above) so older plans still build
// - the Repo overview tab: the overview is still written to .flow/overview.html (build-page.js), the plan page has no tab for it
// - the dark colour scheme (prefers-color-scheme): parts/look.css is the approved light look
