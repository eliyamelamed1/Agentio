'use strict';
const TMP = require('../../../../test/tmp.js');
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const B = require('../build-page.js');
const fx = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', n + '.json'), 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));

for (const kind of ['questions', 'plan', 'explain']) {
  test(kind + ': the real example is valid and builds one offline page', () => {
    assert.deepEqual(B.validate(kind, fx(kind)), []);
    const html = B.render(kind, fx(kind));
    assert.match(html, /<title>[^<]*Lock an account after failed logins/); assert.doesNotMatch(html, /https?:\/\//); assert.doesNotMatch(html, /FLOW_DATA|FLOW_TITLE/);
  });
}
test('too long: one item is longer than one screen → fail the build and name the item', () => {
  const d = fx('plan'); d.tasks[1].why = 'x'.repeat(400);
  const p = B.validate('plan', d); assert.equal(p.length, 1); assert.match(p[0], /T2/); assert.match(p[0], /why/);
});
test('too many steps or lines is refused', () => {
  const d = fx('plan'); d.spec.today = ['a', 'b', 'c', 'd']; d.spec.watch = ['1', '2', '3', '4', '5'];
  assert.equal(B.validate('plan', d).length, 2);
});
test('a plan item must start with what we solve, and say today, suggest, after, proof', () => {
  for (const k of ['why', 'today', 'how', 'after', 'afterEnd', 'todayEnd']) { const d = fx('plan'); delete d.tasks[0][k]; assert.match(B.validate('plan', d).join('|'), new RegExp('T1.*' + k), k); }
  const d = fx('plan'); d.tasks[2].proof = []; delete d.tasks[2].test; d.tasks[2].check = ''; assert.match(B.validate('plan', d).join('|'), /T3.*proof/);
});
test('a plan task must list its files (the guard hook needs them)', () => { const d = fx('plan'); d.tasks[0].files = []; assert.match(B.validate('plan', d).join('|'), /T1.*files/); });
test('missing part: the explain data has no "check by hand" step → fail the build of the page', () => {
  const d = fx('explain'); d.summary.check = ''; assert.match(B.validate('explain', d).join('|'), /summary.*check/i);
});
test('explain needs proof that ran, a review and a lesson with a quiz', () => {
  let d = fx('explain'); d.summary.proof = []; assert.match(B.validate('explain', d).join('|'), /proof/);
  d = fx('explain'); delete d.review; assert.match(B.validate('explain', d).join('|'), /review/);
  d = fx('explain'); d.lesson.quiz = []; assert.match(B.validate('explain', d).join('|'), /quiz/);
  d = fx('explain'); d.lesson.quiz[0].answer = 7; assert.match(B.validate('explain', d).join('|'), /answer/);
  d = fx('explain'); d.changes = []; assert.match(B.validate('explain', d).join('|'), /change/);
});
test('questions: 2 to 4 options, exactly one default, 5 questions at most', () => {
  let d = fx('questions'); d.questions[0].options.pop(); assert.match(B.validate('questions', d).join('|'), /options/);
  d = fx('questions'); d.questions[1].options[1].default = true; assert.match(B.validate('questions', d).join('|'), /default/);
  d = fx('questions'); d.questions = Array(6).fill(d.questions[0]).map((q, i) => Object.assign(clone(q), { key: 'k' + i })); assert.match(B.validate('questions', d).join('|'), /5/);
});
test('text cannot break out of the page', () => {
  const d = fx('plan'); d.spec.why = 'a </script><script>alert(1)</script> <b>b</b>'; d.spec.afterPic = [{ t: '<img src=x onerror=alert(1)>' }];
  const html = B.render('plan', d);
  assert.equal((html.match(/<\/script>/g) || []).length, 1); assert.doesNotMatch(html, /<img/);
});
test('command line: writes .flow/plan.html, or exits 1 and lists every problem', () => {
  const dir = TMP.make('flowp-'); fs.mkdirSync(dir + '/.flow');
  fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify(fx('plan')));
  const run = () => cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'build-page.js'), 'plan', '--dir', dir], { encoding: 'utf8' });
  assert.equal(run().status, 0);
  // Content, not size: the template alone is about 6 KB, so a size floor passes even with an empty body.
  const page = fs.readFileSync(dir + '/.flow/plan.html', 'utf8'); const tpl = fs.readFileSync(path.join(__dirname, '..', 'plan-template.html'), 'utf8');
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const d = fx('plan'); const main = page.slice(page.indexOf('<h1>'));
  for (const t of d.tasks) { assert.ok(main.includes('data-ticket="' + t.id + '"'), 'ticket id ' + t.id); assert.ok(main.includes(esc(t.title)), 'ticket title ' + t.id); }
  assert.ok(main.includes('data-stop') && main.includes('Stop here: you can approve now'), 'the stop line');
  assert.ok(main.includes(esc(d.spec.title)) && main.includes(esc(d.spec.why)), 'the spec');
  assert.ok(page.length - tpl.length > 3000, 'the body adds real content beyond the template: ' + (page.length - tpl.length));
  const bad = fx('plan'); bad.spec.how = ''; bad.tasks[0].title = ''; fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify(bad)); fs.rmSync(dir + '/.flow/plan.html');
  const r = run(); assert.equal(r.status, 1); assert.match(r.stderr, /spec.*how/); assert.match(r.stderr, /T1.*title/); assert.equal(fs.existsSync(dir + '/.flow/plan.html'), false);
});
test('ids cannot break out of an attribute, and must be unique', () => {
  let d = fx('questions'); d.questions[0].key = 'a" autofocus onfocus="alert(1)'; assert.match(B.validate('questions', d).join('|'), /key/);
  d = fx('plan'); d.tasks[1].id = 'T1'; assert.match(B.validate('plan', d).join('|'), /used twice/);
  d = fx('plan'); d.tasks[0].id = 'spec'; assert.match(B.validate('plan', d).join('|'), /reserved/);
  d = fx('explain'); delete d.changes[0].id; assert.match(B.validate('explain', d).join('|'), /change 1: id/);
  d = fx('plan'); d.tasks[1].needs = 'T1'; assert.match(B.validate('plan', d).join('|'), /needs must be a list/);
  d = fx('questions'); d.questions[1] = null; assert.doesNotThrow(() => B.validate('questions', d)); assert.ok(B.validate('questions', d).length);
});
test('the page escapes quotes in everything it writes', () => {
  const tpl = fs.readFileSync(path.join(__dirname, '..', 'page-template.html'), 'utf8');
  assert.match(tpl, /replace\(\/"\/g,'&quot;'\)/);
  const raw = [...tpl.matchAll(/data-[a-z]+="'\+(?!h\()([^+]*)\+'"/g)].map((m) => m[1]);
  const SAFE = ['qi', 'oi', 'id', 'S.st', 'b.dataset.q', 'b.dataset.a', 'b.dataset.qz', 'b.dataset.o']; // numbers, or ids already limited to [A-Za-z0-9_-]
  assert.deepEqual(raw.filter((x) => !SAFE.includes(x)), []);
});
test('coverage: a promised part with no task fails the build and is named', () => {
  let d = fx('plan'); d.spec.delivers.push('admin unlock'); assert.match(B.validate('plan', d).join('|'), /promises "admin unlock" but no task covers it/);
  d = fx('plan'); d.tasks[1].covers = ['rate limit per address']; const p = B.validate('plan', d).join('|');
  assert.match(p, /promises "lock rule" but no task covers it/); assert.match(p, /T2: covers "rate limit per address", which the spec does not promise/);
  d = fx('plan'); delete d.tasks[0].covers; assert.match(B.validate('plan', d).join('|'), /T1: covers is missing/);
  d = fx('plan'); delete d.spec.delivers; assert.match(B.validate('plan', d).join('|'), /delivers is missing/);
});
