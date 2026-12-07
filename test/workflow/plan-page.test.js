'use strict';
const TMP = require('../tmp.js');
// T2: the plan page in the short format the owner picked (4 Dec). Everything above the dashed line is enough to approve;
// the rest ("Depth") is folded. Checked on the built HTML, no browser: the page is static, so the markup is the contract.
const test = require('node:test'); const assert = require('node:assert');
const { B, plan, BREAK, fs, path, ROOT } = require('./plan-fixture');
const html = (d) => B.render('plan', d || plan());
const count = (s, re) => (s.match(re) || []).length;
const at = (s, needle) => { const i = s.indexOf(needle); assert.ok(i >= 0, 'missing in the page: ' + needle); return i; };
const between = (s, a, b) => { const i = at(s, a); const j = s.indexOf(b, i + 1); assert.ok(j >= 0, 'missing after ' + a + ': ' + b); return s.slice(i, j); };
const withTitle = () => plan((d) => { d.tasks[0].title = '<script>alert("t")</script> Store tries'; d.spec.canBreak[0] = 'A <b>bold</b> break → the "test" fails'; d.spec.why = 'x </script><script>alert(1)</script>'; });

test('The plan page is built in the short format: 3 In-short rows, then the spec open', () => {
  const s = html();
  const short = between(s, 'id="short"', 'id="spec"');
  assert.deepEqual([...short.matchAll(/data-short="(\w+)"/g)].map((m) => m[1]), ['problem', 'fix', 'first']);
  for (const label of ['Problem', 'Fix', 'First result']) assert.match(short, new RegExp('>' + label + '<'));
  assert.equal(count(short, /<li /g), 3, 'exactly three rows');
  const specBlock = between(s, 'id="spec"', 'id="breaks"');
  assert.deepEqual([...specBlock.matchAll(/data-spec="(\w+)"/g)].map((m) => m[1]), ['solve', 'today', 'suggest', 'after', 'done', 'not']);
  for (const label of ['What we solve', 'Today', 'What I suggest', 'After', 'Done when', 'Not doing']) assert.match(specBlock, new RegExp('>' + label + '<'));
  assert.doesNotMatch(specBlock, /<details/, 'the spec is shown openly, not folded');
});

test('The plan page is built in the short format: In short falls back to the spec text and takes spec.short when given', () => {
  const d = plan(); const s = html(d);
  assert.match(between(s, 'data-short="first"', '</li>'), /T1/, 'first result names the first ticket');
  d.spec.short = { problem: 'P short text', fix: 'F short text', first: 'First short text' };
  assert.deepEqual(B.validate('plan', d), []); const t = html(d);
  for (const x of ['P short text', 'F short text', 'First short text']) assert.ok(t.includes(x), x);
  d.spec.short.fix = 'x'.repeat(200); assert.match(B.validate('plan', d).join('|'), /spec: short.*fix.*too long/);
  delete d.spec.short.first; assert.match(B.validate('plan', d).join('|'), /spec: short.*first/);
});

test('The plan page is built in the short format: tickets are a plain list with id, title and model, one row each', () => {
  const d = plan(); const s = html(d);
  const tickets = between(s, 'id="tickets"', 'data-stop');
  const rows = [...tickets.matchAll(/<li data-ticket="([^"]+)">([\s\S]*?)<\/li>/g)];
  assert.deepEqual(rows.map((m) => m[1]), d.tasks.map((t) => t.id));
  rows.forEach((m, i) => { assert.ok(m[2].includes(d.tasks[i].id)); assert.ok(m[2].includes(d.tasks[i].title)); assert.match(m[2], new RegExp('class="chip[^"]*">' + d.tasks[i].model.split(' ')[0] + '<')); });
  assert.doesNotMatch(tickets, /<details|<p /, 'a plain list: no folds, no paragraphs');
  const noModel = plan((x) => { delete x.tasks[1].model; }); assert.deepEqual(B.validate('plan', noModel), [], 'model is optional'); assert.ok(html(noModel).includes('data-ticket="T2"'));
});

test('The plan page is built in the short format: what can break shows 3 rows above the line, all of them in Depth', () => {
  const d = plan((x) => { x.spec.canBreak = ['A → a1', 'B → b1', 'C → c1', 'D → d1', 'E → e1']; }); const s = html(d);
  const above = between(s, 'id="breaks"', 'id="tickets"');
  assert.equal(count(above, /data-break="\d"/g), 3, 'at most 3 rows above the line');
  assert.match(above, /2 more in Depth/);
  const depth = s.slice(at(s, 'id="depth"'));
  assert.equal(count(depth, /data-break-depth="\d"/g), 5, 'the full list is in Depth');
  const one = html(plan()); assert.equal(count(between(one, 'id="breaks"', 'id="tickets"'), /data-break="\d"/g), 3);
  assert.doesNotMatch(between(one, 'id="breaks"', 'id="tickets"'), /more in Depth/);
  const none = plan((x) => { x.spec.canBreak = ['nothing: only a new file']; }); assert.match(between(html(none), 'id="breaks"', 'id="tickets"'), /nothing: only a new file/i);
  const research = plan((x) => { x.type = 'research'; delete x.spec.canBreak; }); assert.doesNotMatch(html(research), /data-break=/, 'research without the field shows no empty section');
});

test('The plan page is built in the short format: a dashed stop line, then Depth folded with the per-ticket detail', () => {
  const d = plan(); const s = html(d);
  assert.ok(at(s, 'id="short"') < at(s, 'id="spec"') && at(s, 'id="spec"') < at(s, 'id="breaks"') && at(s, 'id="breaks"') < at(s, 'id="tickets"') && at(s, 'id="tickets"') < at(s, 'data-stop') && at(s, 'data-stop') < at(s, 'id="depth"') && at(s, 'id="depth"') < at(s, '<textarea'));
  assert.equal(count(s, /data-stop/g), 1);
  assert.doesNotMatch(s.slice(0, at(s, 'data-stop')), /<details/, 'nothing above the line is folded');
  const depth = between(s, 'id="depth"', '<textarea');
  const details = depth.match(/<details[^>]*>/g); assert.ok(details.length >= 4, 'tests, risks, verification and tickets are folded');
  for (const tag of details) assert.doesNotMatch(tag, /\bopen\b/, 'Depth starts closed');
  for (const t of d.tasks) {
    const from = at(depth, 'data-depth-ticket="' + t.id + '"'); const next = depth.indexOf('data-depth-ticket', from + 10);
    const row = depth.slice(from, next < 0 ? undefined : next);
    assert.match(row, /Does/); assert.match(row, /Done when/); assert.match(row, /Risk/);
  }
  assert.doesNotMatch(depth, /<summary>Tests/, 'no tests list on the plan page: the result page proves each agreed line'); assert.match(depth, /Risks/); assert.match(depth, /verified/i);
});

test('The plan page is built in the short format: one note box at the end, a reply line, no external file', () => {
  const s = html();
  assert.equal(count(s, /<textarea/g), 1, 'one note box');
  assert.ok(at(s, '<textarea') > at(s, 'id="depth"'));
  assert.match(s, /\/flow ok/);
  assert.doesNotMatch(s, /https?:\/\//); assert.doesNotMatch(s, /<(link|img|iframe)\b|src=|@import|url\(/i);
  assert.match(s, /<meta name="viewport" content="width=device-width/);
  assert.match(s, /prefers-color-scheme:\s*dark/); assert.match(s, /@media\s*\(max-width/);
  assert.equal(count(s, /<script/g), 1, 'one small script, for the reply line only');
  assert.doesNotMatch(s, /FLOW_DATA|FLOW_TITLE|\/\*PLAN_/);
});

test('The plan page is built in the short format: all user text is escaped', () => {
  const d = withTitle(); assert.deepEqual(B.validate('plan', d), []); const s = html(d);
  assert.equal(count(s, /<script/g), 1); assert.equal(count(s, /<\/script>/g), 1);
  assert.ok(s.includes('&lt;script&gt;alert(&quot;t&quot;)&lt;/script&gt; Store tries'));
  assert.ok(s.includes('A &lt;b&gt;bold&lt;/b&gt; break'));
  assert.doesNotMatch(s, /<b>bold<\/b>/);
  assert.match(s, /<title>[^<]*Lock an account/);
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
  const fx = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'workflow/skills/flow/test/fixtures', n + '.json'), 'utf8'));
  for (const k of ['questions', 'explain']) { assert.deepEqual(B.validate(k, fx(k)), []); assert.match(B.render(k, fx(k)), /<title>[^<]*Lock an account/); }
  const os = require('os'); const cp = require('child_process');
  const dir = TMP.make('t2page-'); fs.mkdirSync(dir + '/.flow'); fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify(plan()));
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'workflow/skills/flow/build-page.js'), 'plan', '--dir', dir], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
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
    const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'workflow', 'skills', 'flow', 'test', 'fixtures', kind + '.json'), 'utf8')); d.title = title;
    const h = B.render(kind, d);
    assert.equal(/<title>([^<]*)<\/title>/.exec(h)[1], (kind === 'questions' ? 'Questions: ' : 'Explain: ') + title.replace(/&/g, '&amp;'), kind + ' ' + title);
    assert.ok(h.includes('var FLOW='), kind + ': data block is present: ' + title);
  }
});

test('T14 item 3: the tickets show an estimate each and the whole job; a half-filled or bad estimate is refused; none stays valid', () => {
  const d = plan((x) => { x.tasks.forEach((t, i) => { t.estimate = 20 + i * 15; }); x.estimate = 95; });
  assert.deepEqual(B.validate('plan', d), []);
  const fmt = (n) => (n < 60 ? n + 'm' : Math.floor(n / 60) + 'h' + String(n % 60).padStart(2, '0'));
  const s = html(d); const tickets = between(s, 'id="tickets"', 'data-stop');
  d.tasks.forEach((t) => assert.match(between(tickets, 'data-ticket="' + t.id + '"', '</li>'), new RegExp('data-estimate="' + t.id + '">~' + fmt(t.estimate) + '<')));
  assert.match(between(s, 'data-estimate-total', '</div>'), /whole job.*1h35/i);
  const sum = plan((x) => { x.tasks.forEach((t) => { t.estimate = 30; }); }); assert.ok(between(html(sum), 'data-estimate-total', '</div>').includes(fmt(sum.tasks.length * 30)), 'no whole-job value: the tasks add up');
  const half = plan((x) => { x.tasks[0].estimate = 30; }); assert.match(B.validate('plan', half).join('|'), /estimate.*every task/i);
  for (const bad of [0, -5, 'soon', 5000]) assert.match(B.validate('plan', plan((x) => { x.tasks.forEach((t) => { t.estimate = bad; }); })).join('|'), /estimate must be a number of minutes from 1 to 600/);
  assert.match(B.validate('plan', plan((x) => { x.tasks.forEach((t) => { t.estimate = 10; }); x.estimate = 'a day'; })).join('|'), /plan: estimate must be a number of minutes/);
  const none = plan(); assert.deepEqual(B.validate('plan', none), []); assert.match(html(none), /data-estimate-total[^>]*>[^<]*no estimate/i, 'shown, never silent');
});
