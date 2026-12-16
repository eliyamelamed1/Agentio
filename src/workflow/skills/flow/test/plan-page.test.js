'use strict';
const TMP = require('../../../../../test/tmp.js');
// The plan page in the short layout the owner approved (7 Dec): Today, Problem, Fix, What we change, Spec and tickets, each with a "?";
// the answer line and "Copy my answer"; the agreed lines, what else could break and each ticket's detail folded under "More".
// Checked on the built HTML, no browser: the page reads without its script, so the markup is the contract.
const test = require('node:test'); const assert = require('node:assert');
const { B, plan, BREAK, fs, path, ROOT } = require('./plan-fixture');
const html = (d, opts) => B.render('plan', d || plan(), opts);
const count = (s, re) => (s.match(re) || []).length;
const at = (s, needle) => { const i = s.indexOf(needle); assert.ok(i >= 0, 'missing in the page: ' + needle); return i; };
const between = (s, a, b) => { const i = at(s, a); const j = s.indexOf(b, i + 1); assert.ok(j >= 0, 'missing after ' + a + ': ' + b); return s.slice(i, j); };
const withTitle = () => plan((d) => { d.tasks[0].title = '<script>alert("t")</script> Store tries'; d.spec.canBreak[0] = 'A <b>bold</b> break → the "test" fails'; d.spec.why = 'x </script><script>alert(1)</script>'; });
/** The page words and pictures of the approved layout (pages.md, spec.page). */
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

test('The plan page reads top to bottom: Today, Problem, Fix, What we change, Spec and tickets, then the answer and a folded More', () => {
  const s = html(withPage());
  const ids = ['id="today"', 'id="problem"', 'id="fix"', 'id="change"', 'id="tickets"', 'id="reply"', 'id="more"'];
  ids.reduce((prev, id) => { const i = at(s, id); assert.ok(i > prev, id + ' is in order'); return i; }, -1);
  for (const [id, label] of [['today', 'Today'], ['problem', 'Problem'], ['fix', 'Fix'], ['change', 'What we change'], ['tickets', 'Spec and tickets']]) {
    const sec = between(s, 'id="' + id + '"', '</section>');
    assert.match(sec, new RegExp('<h2>' + label + '</h2>'), label);
    assert.equal(count(sec, /class="q"/g), 1, 'one ? beside ' + label); assert.match(sec, new RegExp('data-s="' + label + '"'));
  }
  assert.equal(count(s, /<details/g), 1, 'one fold, More'); assert.ok(at(s, '<details') > at(s, 'id="reply"'), 'nothing above the answer is folded');
  assert.doesNotMatch(between(s, '<details', '>'), /\bopen\b/, 'More starts closed');
});

test('The plan page takes spec.page words and pictures, and falls back to the spec without them', () => {
  const s = html(withPage());
  for (const k of ['today', 'problem', 'fix', 'spec']) assert.ok(s.includes(PAGE[k]), k);
  const d = plan(); const t = html(d);
  assert.ok(between(t, 'id="today"', '</section>').includes(d.spec.todayEnd), 'Today: the spec\'s today lines and their end');
  assert.ok(between(t, 'id="problem"', '</section>').includes(d.spec.why), 'Problem: the spec\'s why');
  assert.ok(between(t, 'id="fix"', '</section>').includes(d.spec.how), 'Fix: the spec\'s how');
  assert.ok(between(t, 'id="tickets"', '</ol>').includes(d.spec.title), 'Spec: the spec\'s title');
  d.spec.short = { problem: 'P short text', fix: 'F short text', first: 'First short text' }; assert.deepEqual(B.validate('plan', d), []);
  const u = html(d); assert.ok(u.includes('P short text') && u.includes('F short text'), 'spec.short still serves Problem and Fix');
});

test('The pictures: a dotted frame with its name, parts and arrows, parts outside it, + added and ~ changed filled dark', () => {
  const s = html(withPage());
  const today = between(s, 'id="today"', '</section>');
  assert.match(today, /<div class="box"><em>Login<\/em><div class="row"><span class="n">Form<\/span><i>→<\/i><span class="n">Check password<\/span><\/div><\/div>/);
  assert.match(today, /<div class="outs"><div class="row"><i>→<\/i><span class="n">Session<\/span>/);
  const fix = between(s, 'id="fix"', '</section>');
  assert.match(fix, /<span class="n new" data-mark="\+">\+ Try counter<\/span>/); assert.match(fix, /<span class="n ch" data-mark="~">~ Check password<\/span>/);
  assert.doesNotMatch(today, /data-mark/, 'today has no marks');
  const old = html(plan()); assert.match(between(old, 'id="fix"', '</section>'), /class="n hot">locked 15 min/, 'the older flat chips still draw, warn as hot');
});

test('What we change lists each part by area, + added or ~ changed, one line each; bad lists are refused', () => {
  const s = html(withPage()); const w = between(s, 'id="change"', '</section>');
  assert.deepEqual([...w.matchAll(/<b class="lb">([^<]+)<\/b>/g)].map((m) => m[1]), ['Auth', 'Web']);
  assert.match(w, /<li data-part="\+"><mark>\+ Try counter<\/mark>added: counts failed tries per account<\/li>/);
  assert.match(w, /<li data-part="~"><mark>~ Login<\/mark>changed: refuses while locked<\/li>/);
  assert.doesNotMatch(html(plan()), /id="change"/, 'no list and no modules.json: no section');
  const bad = (f) => B.validate('plan', plan((d) => { d.spec.page = JSON.parse(JSON.stringify(PAGE)); f(d.spec.page); })).join('|');
  assert.match(bad((p) => { p.change[0].items[0].kind = '*'; }), /page\.change 1: item 1 needs/);
  assert.match(bad((p) => { p.change = []; }), /page\.change must be 1 to/);
  assert.match(bad((p) => { p.fix = 'x'.repeat(500); }), /page\.fix must be a paragraph of up to 420/);
  assert.match(bad((p) => { p.todayPic.rows = []; }), /page\.todayPic rows/);
  assert.match(bad((p) => { p.fixPics[0].rows[0].push({ t: 'X', k: 'new' }); }), /page\.fixPics 1 rows/);
  assert.match(bad((p) => { p.spec = 'x'.repeat(200); }), /page\.spec must be one line/);
});

test('Spec and tickets: one line, then one row per ticket with model, effort and minutes of agent work, and the whole job', () => {
  const d = plan((x) => { x.tasks.forEach((t, i) => { t.estimate = 20 + i * 25; }); }); const s = html(d);
  const rows = [...between(s, 'id="tickets"', '</section>').matchAll(/<li data-ticket="([^"]+)">([\s\S]*?)<\/li>/g)];
  assert.deepEqual(rows.map((m) => m[1]), d.tasks.map((t) => t.id));
  rows.forEach((m, i) => { const t = d.tasks[i]; assert.ok(m[2].includes('<b>' + t.id + '</b>') && m[2].includes(t.title)); assert.ok(m[2].includes('>' + t.model + ' · ~' + t.estimate + ' min of agent work</em>'), m[2]); });
  assert.match(between(s, 'data-estimate-total', '</p>'), /Whole job: ~2h15 of agent work/);
  assert.match(between(html(plan((x) => { x.tasks.forEach((t) => { t.estimate = 10; }); })), 'data-estimate-total', '</p>'), /~30 min of agent work/);
  const none = html(plan()); assert.match(none, /data-estimate-total>Whole job: no estimate yet/, 'shown, never silent');
  assert.match(between(none, 'data-ticket="T1"', '</li>'), /<em>Sonnet · high<\/em>/, 'no estimate: the model alone');
  const noModel = plan((x) => { delete x.tasks[1].model; }); assert.deepEqual(B.validate('plan', noModel), [], 'model is optional'); assert.ok(html(noModel).includes('data-ticket="T2"'));
});

test('No tests, no "done when" and no stop line on the plan page; the agreed lines, what could break and each ticket sit in More', () => {
  const d = plan((x) => { x.spec.canBreak = ['A → a1', 'B → b1', 'C → c1', 'D → d1', 'E → e1']; }); const s = html(d);
  const top = s.slice(0, at(s, 'id="more"'));
  assert.doesNotMatch(top, /Done when|Passed when|data-stop|Stop here|<h[23][^>]*>Tests/i);
  assert.doesNotMatch(top, /data-agreed|data-break/, 'nothing of it above More');
  const more = s.slice(at(s, 'id="more"'));
  assert.equal(count(more, /data-agreed="\d"/g), d.spec.agreed.length); assert.equal(count(more, /data-break="\d"/g), 5);
  for (const t of d.tasks) assert.match(between(more, 'data-depth-ticket="' + t.id + '"', '</p>'), /Risk:/);
  assert.doesNotMatch(more, /Done when|Passed when|Tests/);
  const research = plan((x) => { x.type = 'research'; delete x.spec.canBreak; delete x.spec.agreed; }); const r = html(research);
  assert.doesNotMatch(r, /data-break=|data-agreed=/); assert.match(r, /<summary>More: each ticket<\/summary>/);
});

test('The answer: /flow ok by default, "?" turns it into "Not clear to me: ...", Copy my answer; one script, nothing from the web', () => {
  const s = html();
  assert.match(s, /<code id="reply">\/flow ok<\/code><button type="button" id="copy">Copy my answer<\/button>/);
  assert.match(B.render('plan', plan(), { reply: 'kit ok' }), /<code id="reply">kit ok<\/code>/);
  assert.match(s, /"Not clear to me: "\+u\.join\(", "\)/); assert.match(s, /navigator\.clipboard\.writeText/);
  assert.equal(count(s, /<script/g), 1, 'one small script');
  assert.doesNotMatch(s, /https?:\/\//); assert.doesNotMatch(s, /<(link|img|iframe)\b|src=|@import|url\(/i);
  assert.match(s, /<meta name="viewport" content="width=device-width/);
  assert.match(s, /prefers-color-scheme:\s*dark/); assert.match(s, /@media\s*\(max-width/);
  assert.doesNotMatch(s, /FLOW_DATA|FLOW_TITLE|\/\*PLAN_/);
  assert.doesNotMatch(s, /role="tab"/, 'no modules.json: no Repo overview tab');
});

test('The plan page is built in the short format: all user text is escaped', () => {
  const d = withTitle(); assert.deepEqual(B.validate('plan', d), []); const s = html(d);
  assert.equal(count(s, /<script/g), 1); assert.equal(count(s, /<\/script>/g), 1);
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

test('A title that looks like a placeholder, or holds $& and $1, is shown as plain text and the body stays in <main>/the page', () => {
  for (const title of ['x /*PLAN_BODY*/ y', 'x /*PLAN_TITLE*/ y', 'cost $& and $1 and $$ and $`', '/*FLOW_DATA*/']) {
    const h = html(plan((d) => { d.title = title; d.tasks[0].title = title; }));
    const t = /<title>([^<]*)<\/title>/.exec(h)[1];
    assert.equal(t, 'Plan: ' + title.replace(/&/g, '&amp;'), 'title text: ' + title);
    assert.equal(count(h, /<h1>/g), 1, title); assert.ok(h.indexOf('<h1>') > h.indexOf('<body'), 'body is after <body>: ' + title);
    assert.equal(count(h, /id="tickets"/g), 1, title); assert.ok(h.includes('data-ticket="T1"'), title);
    assert.ok(h.split(title.replace(/&/g, '&amp;')).length >= 3, 'the title text is kept as typed in the body too: ' + title);
  }
});
test('The questions and explain pages keep a placeholder-looking or $&-style title as text', () => {
  for (const kind of ['questions', 'explain']) for (const title of ['a /*FLOW_DATA*/ b', 'a /*FLOW_TITLE*/ b', 'a $& b $1']) {
    const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'test', 'fixtures', kind + '.json'), 'utf8')); d.title = title;
    const h = B.render(kind, d);
    assert.equal(/<title>([^<]*)<\/title>/.exec(h)[1], (kind === 'questions' ? 'Interview: ' : 'Explain: ') + title.replace(/&/g, '&amp;'), kind + ' ' + title);
    assert.ok(h.includes('var FLOW='), kind + ': data block is present: ' + title);
  }
});

test('T14 item 3: a half-filled or bad estimate is refused; none stays valid', () => {
  assert.deepEqual(B.validate('plan', plan((x) => { x.tasks.forEach((t, i) => { t.estimate = 20 + i * 15; }); x.estimate = 55; })), []);
  const half = plan((x) => { x.tasks[0].estimate = 30; }); assert.match(B.validate('plan', half).join('|'), /estimate.*every task/i);
  for (const bad of [0, -5, 'soon', 5000]) assert.match(B.validate('plan', plan((x) => { x.tasks.forEach((t) => { t.estimate = bad; }); })).join('|'), /estimate must be a number of minutes from 1 to 600/);
  assert.match(B.validate('plan', plan((x) => { x.tasks.forEach((t) => { t.estimate = 10; }); x.estimate = 'a day'; })).join('|'), /plan: estimate must be a number of minutes/);
  assert.deepEqual(B.validate('plan', plan()), []);
});

test('A plan that goes against a decision says which and why at the top, never folded; a bad list is refused', () => {
  const d = plan(); d.spec.against = ['0026 local runs are the own tests: this task runs the full suite once, to measure it'];
  assert.deepEqual(B.validate('plan', d), []);
  const h = html(d); assert.match(h, /<section id="against">[\s\S]*data-against="1">0026 local runs/);
  assert.ok(h.indexOf('id="against"') < h.indexOf('id="more"'), 'shown before the folded part');
  assert.doesNotMatch(html(plan()), /id="against"/, 'none: no section');
  const bad = plan(); bad.spec.against = 'x'; assert.match(B.validate('plan', bad).join(' '), /against must be a list/);
  const many = plan(); many.spec.against = ['a', 'b', 'c', 'd']; assert.match(B.validate('plan', many).join(' '), /against has 4 items/);
});
