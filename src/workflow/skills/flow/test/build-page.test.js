'use strict';
const TMP = require('../../../../../test/tmp.js');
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
test('questions: 2 to 4 options, no default, 1 to 5 questions', () => {
  let d = fx('questions'); d.questions[0].options.pop(); assert.match(B.validate('questions', d).join('|'), /options/);
  assert.deepEqual(B.validate('questions', fx('questions')), []);
  d = fx('questions'); d.questions[1].options[0].default = true; assert.match(B.validate('questions', d).join('|'), /no option is a default/);
  d = fx('questions'); d.questions = []; assert.match(B.validate('questions', d).join('|'), /at least one question/);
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
  assert.ok(main.includes('id="reply"') && main.includes('Copy my answer'), 'the answer line');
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
test('waves: tasks that share a file or need each other never run at the same time; a bad needs refuses the plan', () => {
  const { waves } = require('../plan-page.js');
  const w = waves([{ id: 'T1', files: ['src/a.js'] }, { id: 'T2', files: ['src/**'] }, { id: 'T3', files: ['docs/x.md'] }, { id: 'T4', files: ['lib/b.js'], needs: ['T3'] }, { id: 'T5', files: ['.\\src\\a.js'] }]);
  assert.deepEqual(w.waves, [['T1', 'T3'], ['T2', 'T4'], ['T5']]); // T2's folder holds T1's and T5's file; T4 waits for T3
  let d = fx('plan'); d.tasks[1].needs = ['T9']; assert.match(B.validate('plan', d).join('|'), /needs T9, which is not a task/);
  d = fx('plan'); d.tasks[0].needs = [d.tasks[1].id]; d.tasks[1].needs = [d.tasks[0].id]; assert.match(B.validate('plan', d).join('|'), /circle/);
  d = fx('plan'); d.tasks.forEach((t) => { delete t.needs; }); d.tasks[1].files = d.tasks[0].files.slice(0, 1);
  const html = B.render('plan', d); assert.match(html, /id="waves"/); assert.match(html, /data-wave="2"/); assert.match(html, /data-wave="check"/);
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

// ---- The questions page reads the behaviour back; the plan and the result page carry the agreed lines ----
const cli = (kind, dir, files) => {
  fs.mkdirSync(dir + '/.flow', { recursive: true });
  for (const [f, v] of Object.entries(files)) { fs.mkdirSync(path.dirname(dir + '/' + f), { recursive: true }); fs.writeFileSync(dir + '/' + f, typeof v === 'string' ? v : JSON.stringify(v)); }
  const r = cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'build-page.js'), kind, '--dir', dir], { encoding: 'utf8' });
  let html = ''; try { html = fs.readFileSync(dir + '/.flow/' + kind + '.html', 'utf8'); } catch (e) { /* not built */ }
  return { code: r.status, err: r.stderr, html };
};
test('questions: the read-back is required, 3 to 6 "When X → Y" lines, and never stands alone: at least one question', () => {
  let d = fx('questions'); delete d.readBack; assert.match(B.validate('questions', d).join('|'), /readBack is missing/);
  d = fx('questions'); d.readBack.examples = []; assert.match(B.validate('questions', d).join('|'), /readBack: examples/);
  d = fx('questions'); d.readBack.examples = d.readBack.examples.slice(0, 2); assert.match(B.validate('questions', d).join('|'), /readBack: examples.*3 to 6/);
  d = fx('questions'); d.readBack.examples[1] = 'The account locks'; assert.match(B.validate('questions', d).join('|'), /readBack: example 2 .*→/);
  d = fx('questions'); d.readBack.examples[0] = 'When x -> ' + 'y'.repeat(160); assert.match(B.validate('questions', d).join('|'), /readBack: example 1 .*160/);
  d = fx('questions'); d.readBack.who = ''; assert.match(B.validate('questions', d).join('|'), /readBack: who is missing/);
  d = fx('questions'); d.readBack.notDoing = ['a', 'b', 'c', 'd', 'e', 'f']; assert.match(B.validate('questions', d).join('|'), /readBack: notDoing/);
  d = fx('questions'); d.readBack.examples[2] = 'When the clock passes 15 minutes -> the login works'; assert.deepEqual(B.validate('questions', d), [], 'the ASCII arrow counts');
  d = fx('questions'); delete d.readBack.notDoing; assert.deepEqual(B.validate('questions', d), [], 'notDoing may be left out');
  d = fx('questions'); d.questions = []; assert.match(B.validate('questions', d).join('|'), /at least one question/, 'the read-back alone is not an interview');
  delete d.readBack; assert.match(B.validate('questions', d).join('|'), /readBack is missing/);
});
test('questions page: the read-back comes first, and the copied line says whether it is right', () => {
  const d = fx('questions'); const html = B.render('questions', d);
  const data = html.slice(html.indexOf('var RB='));
  for (const x of d.readBack.examples) assert.ok(data.includes(JSON.stringify(x).slice(1, -1)), x);
  assert.ok(data.includes(d.readBack.who)); assert.ok(data.includes(d.readBack.notDoing[0]));
  const tpl = fs.readFileSync(path.join(__dirname, '..', 'page-template.html'), 'utf8');
  assert.ok(tpl.indexOf('id="rb"') >= 0 && tpl.indexOf('id="rb"') < tpl.indexOf('id="qs"'), 'the read-back is above the questions');
  assert.match(tpl, /<h2>What I understood<\/h2>/); assert.match(tpl, /'Read-back: right'/); assert.match(tpl, /'Read-back: fix: '/);
  // Nothing is picked for the user: no default, and an unpicked question is copied as NOT ANSWERED.
  assert.match(tpl, /function qcur\(q\)\{return A\[q\.k\]\|\|''\}/); assert.match(tpl, /'NOT ANSWERED'/); assert.doesNotMatch(tpl, /<em>default<\/em>|marked default/);
});
test('plan: spec.agreed holds the confirmed "When X → Y" lines; required for feature and bug, optional for research and refactor', () => {
  let d = fx('plan'); delete d.spec.agreed; assert.match(B.validate('plan', d).join('|'), /spec: agreed is missing/);
  assert.match(B.validate('plan', d, { type: 'bug' }).join('|'), /spec: agreed is missing/);
  for (const type of ['research', 'refactor']) assert.doesNotMatch(B.validate('plan', d, { type }).join('|'), /agreed/, type);
  d = fx('plan'); d.spec.agreed[1] = 'Locked users see the minutes'; assert.match(B.validate('plan', d).join('|'), /spec: agreed line 2 .*→/);
  d = fx('plan'); const rb = fx('questions').readBack;
  assert.deepEqual(B.validate('plan', d, { readBack: rb }), []);
  d.spec.agreed[0] = 'When a user types a wrong password 5 times → the account locks';
  assert.match(B.validate('plan', d, { readBack: rb }).join('|'), /spec: agreed is missing the confirmed line "When a user types a wrong password 5 times in 15 minutes → the account locks for 15 minutes"/);
});
test('plan command line: every read-back line of .flow/questions.json must be in spec.agreed word for word', () => {
  const dir = TMP.make('flowagreed-'); const d = fx('plan'); d.spec.agreed = d.spec.agreed.slice(1);
  const r = cli('plan', dir, { '.flow/plan.json': d, '.flow/questions.json': fx('questions') }); assert.equal(r.code, 1); assert.match(r.err, /agreed is missing the confirmed line "When a user types a wrong password 5 times/);
  const ok = cli('plan', dir, { '.flow/plan.json': fx('plan') }); assert.equal(ok.code, 0, ok.err);
});
test('plan page: the agreed behaviour is a list in the folded More, after the answer; no tests list there', () => {
  const d = fx('plan'); const s = B.render('plan', d);
  const i = s.indexOf('id="agreed"'); assert.ok(i > s.indexOf('id="more"') && s.indexOf('id="more"') > s.indexOf('id="reply"'), 'Agreed behaviour sits in More, after the answer');
  const block = s.slice(s.indexOf('id="more"'), s.indexOf('id="breaks"')); assert.match(block, /Agreed behaviour/);
  assert.equal((block.match(/data-agreed="\d+"/g) || []).length, d.spec.agreed.length);
  for (const x of d.spec.agreed) assert.ok(block.includes(x.replace(/"/g, '&quot;')), x);
  assert.doesNotMatch(block, /test/i, 'no tests on the agreed list');
  const research = fx('plan'); delete research.spec.agreed; research.type = 'research'; delete research.spec.canBreak; assert.doesNotMatch(B.render('plan', research), /id="agreed"/);
});
test('explain: acceptance is required for every flow but research, and names every agreed line word for word', () => {
  let d = fx('explain'); delete d.acceptance; assert.match(B.validate('explain', d).join('|'), /acceptance is missing/);
  assert.match(B.validate('explain', d, { type: 'bug' }).join('|'), /acceptance is missing/);
  assert.doesNotMatch(B.validate('explain', d, { type: 'research' }).join('|'), /acceptance/);
  const agreed = fx('plan').spec.agreed; d = fx('explain');
  assert.deepEqual(B.validate('explain', d, { agreed }), []);
  d.acceptance.pop(); assert.match(B.validate('explain', d, { agreed }).join('|'), /acceptance: the agreed line "When 15 minutes have passed → the user can log in again" is missing/);
});
test('explain command line: agreed lines come from .flow/plan.json; "e2e not run" in VERIFY.md must be said under notVerified', () => {
  const dir = TMP.make('flowx-'); const x = fx('explain'); x.acceptance = x.acceptance.slice(0, 2);
  let r = cli('explain', dir, { '.flow/explain.json': x, '.flow/plan.json': fx('plan') }); assert.equal(r.code, 1); assert.match(r.err, /the agreed line "When 15 minutes have passed/);
  const VER = '# VERIFY\n\nRESULT: GREEN\n\n## Not run\n- e2e: not run (no command). Set commands.e2e in agentio.config.json\n';
  const y = fx('explain'); y.notVerified = ['The real database'];
  r = cli('explain', dir, { '.flow/explain.json': y, '.flow/plan.json': fx('plan'), '.flow/VERIFY.md': VER }); assert.equal(r.code, 1); assert.match(r.err, /notVerified.*e2e/);
  r = cli('explain', dir, { '.flow/explain.json': fx('explain') }); assert.equal(r.code, 0, r.err);
  r = cli('explain', dir, { '.flow/explain.json': y, '.flow/VERIFY.md': '# VERIFY\n\nRESULT: GREEN\n\n## e2e: pass\n' }); assert.equal(r.code, 0, 'e2e ran: nothing to say: ' + r.err);
});
test('explain page: .flow/screens.json shows the screenshots in the Record, by relative path, before and after', () => {
  const dir = TMP.make('flowshots-');
  const r = cli('explain', dir, { '.flow/explain.json': fx('explain'), '.flow/screens/desk.png': 'x', '.flow/screens/phone.png': 'x', 'shots/old desk.png': 'x',
    '.flow/screens.json': { desktop: '.flow/screens/desk.png', phone: '.flow/screens/phone.png', before: { desktop: 'shots/old desk.png', phone: 'https://example.com/a.png' } } });
  assert.equal(r.code, 0, r.err);
  const data = r.html.slice(r.html.indexOf('var X='));
  assert.ok(data.includes('"screens/desk.png"') && data.includes('"screens/phone.png"'), 'paths relative to the page');
  assert.ok(data.includes('"../shots/old%20desk.png"'), 'a before shot from the project root');
  assert.doesNotMatch(r.html, /example\.com/, 'only local files: the page works offline');
  assert.match(r.html, /<img src="'\+h\(/, 'the template draws the images, escaped');
  const none = cli('explain', TMP.make('flownoshots-'), { '.flow/explain.json': fx('explain') }); assert.equal(none.code, 0); assert.doesNotMatch(none.html, /"shots":\[\{/);
});
test('improve: required at the end of a flow, a list or { none }; a chat page may leave it out', () => {
  const d = fx('explain'); delete d.improve;
  assert.match(B.validate('explain', d, { inFlow: true }).join('|'), /improve is missing/);
  assert.ok(!B.validate('explain', d).some((p) => /improve/.test(p)), 'no flow: not required');
  d.improve = { none: 'the flow ran with no wait and no friction' }; assert.deepEqual(B.validate('explain', d, { inFlow: true }), []);
  d.improve = []; assert.match(B.validate('explain', d, { inFlow: true }).join('|'), /improve must be/);
  d.improve = { none: '' }; assert.match(B.validate('explain', d, { inFlow: true }).join('|'), /improve must be/);
});
