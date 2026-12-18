'use strict';
const TMP = require('../../../../../test/tmp.js');
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const B = require('../build-page.js');
const fx = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', n + '.json'), 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const { offline } = require('./offline.js'); // the Heebo font's two hosts are the only web addresses a page may carry

for (const kind of ['questions', 'plan', 'explain']) {
  test(kind + ': the real example is valid and builds one offline page', () => {
    assert.deepEqual(B.validate(kind, fx(kind)), []);
    const html = B.render(kind, fx(kind));
    assert.match(html, /<title>[^<]*Lock an account after failed logins/); assert.doesNotMatch(offline(html), /https?:\/\//); assert.doesNotMatch(html, /FLOW_DATA|FLOW_TITLE/);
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
test('questions: 2 to 4 options, no default, 1 to 12 questions', () => {
  let d = fx('questions'); d.questions[0].options.pop(); assert.match(B.validate('questions', d).join('|'), /options/);
  assert.deepEqual(B.validate('questions', fx('questions')), []);
  d = fx('questions'); d.questions[1].options[0].default = true; assert.match(B.validate('questions', d).join('|'), /no option is a default/);
  d = fx('questions'); d.questions = []; assert.match(B.validate('questions', d).join('|'), /at least one question/);
  d = fx('questions'); d.questions = Array(13).fill(d.questions[0]).map((q, i) => Object.assign(clone(q), { key: 'k' + i })); assert.match(B.validate('questions', d).join('|'), /limit 12/);
});
test('text cannot break out of the page', () => {
  const d = fx('plan'); d.spec.why = 'a </script><script>alert(1)</script> <b>b</b>'; d.spec.afterPic = [{ t: '<img src=x onerror=alert(1)>' }];
  const html = B.render('plan', d); const base = B.render('plan', fx('plan')); // the same page with harmless text: the same number of script tags
  assert.equal((html.match(/<\/script>/g) || []).length, (base.match(/<\/script>/g) || []).length); assert.equal((html.match(/<script>/g) || []).length, (base.match(/<script>/g) || []).length);
  assert.doesNotMatch(html, /<img/); assert.doesNotMatch(html, /<script>alert/); assert.ok(html.includes('&lt;/script&gt;'), 'the text is on the page, escaped');
});
test('command line: writes .flow/plan.html, or exits 1 and lists every problem', () => {
  const dir = TMP.make('flowp-'); fs.mkdirSync(dir + '/.flow');
  fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify(fx('plan')));
  const run = () => cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'build-page.js'), 'plan', '--dir', dir], { encoding: 'utf8' });
  assert.equal(run().status, 0);
  // Content, not size: the look's style and font alone are far bigger than a body, so a size floor passes even with an empty body.
  const page = fs.readFileSync(dir + '/.flow/plan.html', 'utf8');
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const d = fx('plan'); const main = page.slice(page.indexOf('<h1>'));
  for (const t of d.tasks) { assert.ok(main.includes('data-ticket="' + t.id + '"'), 'ticket id ' + t.id); assert.ok(main.includes(esc(t.title)), 'ticket title ' + t.id); }
  assert.ok(main.includes('id="ok"') && main.includes('id="impl"') && main.includes('>Auto<'), 'the answer buttons');
  assert.ok(main.includes(esc(d.title)) && main.includes(esc(d.spec.why)), 'the title and the spec');
  assert.match(page, /<meta name="flow-plan" content="[0-9a-f]{40}">/, 'the plan page carries its fingerprint');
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
  const { waves } = require('../parts/plan-rules.js'); // moved with the templates' removal (T7): plan-page.js is gone, the rule lives in the parts
  const w = waves([{ id: 'T1', files: ['src/a.js'] }, { id: 'T2', files: ['src/**'] }, { id: 'T3', files: ['docs/x.md'] }, { id: 'T4', files: ['lib/b.js'], needs: ['T3'] }, { id: 'T5', files: ['.\\src\\a.js'] }]);
  assert.deepEqual(w.waves, [['T1', 'T3'], ['T2', 'T4'], ['T5']]); // T2's folder holds T1's and T5's file; T4 waits for T3
  let d = fx('plan'); d.tasks[1].needs = ['T9']; assert.match(B.validate('plan', d).join('|'), /needs T9, which is not a task/);
  d = fx('plan'); d.tasks[0].needs = [d.tasks[1].id]; d.tasks[1].needs = [d.tasks[0].id]; assert.match(B.validate('plan', d).join('|'), /circle/);
  d = fx('plan'); d.tasks.forEach((t) => { delete t.needs; }); d.tasks[1].files = d.tasks[0].files.slice(0, 1);
  const html = B.render('plan', d); assert.match(html, /id="waves"/); assert.match(html, /data-wave="2"/); assert.match(html, /Then one check of all the pieces together/);
});
test('the page escapes quotes in everything it writes', () => {
  // The page's own script writes the questions and options as html (parts/interview-view.js): text goes through its escape, and the only
  // values put in an attribute raw are the numbers of the lists.
  const V = require('../parts/interview-view.js'); const evil = 'x" autofocus onfocus="alert(1)<b>';
  assert.match(V.FUNCTIONS.map((f) => f.toString()).join('\n'), /'"': '&quot;'/, 'the escape covers the double quote');
  const Q = [{ sec: V.GROUPS[0], short: evil, title: evil, opts: [{ t: evil, d: evil, rec: true }], addedAt: 0 }];
  const html = V.stepperHtml(Q, [0], [null], 0, {}, 0) + V.optionsHtml(Q[0], null, evil);
  assert.doesNotMatch(html, /" autofocus|onfocus="alert/, 'the quote cannot close an attribute'); assert.doesNotMatch(html, /<b>/); assert.ok(html.includes('&quot; autofocus'));
  const raw = [...(V.FUNCTIONS.map((f) => f.toString()).join('\n')).matchAll(/data-[a-z]+="' \+ ([^+]*) \+ '"/g)].map((m) => m[1]);
  assert.deepEqual(raw.filter((x) => x !== 'k'), [], 'a raw value in an attribute is only a list number');
  // and the server's own parts escape the same way: the page of a plan carries the text, never as a tag
  const d = fx('plan'); d.spec.why = evil; assert.doesNotMatch(B.render('plan', d), /onfocus="alert/);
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
  const data = html.slice(html.indexOf('const D = '));
  for (const x of d.readBack.examples) assert.ok(data.includes(JSON.stringify(x).slice(1, -1)), x); // the lines the answer text starts with
  assert.ok(data.includes(d.readBack.who)); assert.ok(data.includes(d.readBack.notDoing[0]));
  // The read-back (who it is for) sits above the questions: "Understand" comes before "Questions" in the left column, and the not-doing list is on the page.
  assert.ok(html.indexOf('>Understand<') >= 0 && html.indexOf('>Understand<') < html.indexOf('>Questions<'), 'the read-back is above the questions');
  assert.ok(html.includes('id="notdoing"'), 'the not-doing list has its place');
  // Nothing is picked for the user: the page opens with no option pressed, and no option is marked as a default.
  assert.doesNotMatch(html, /<em>default<\/em>|marked default/);
  const V = require('../parts/interview-view.js'); const Q = [{ sec: V.GROUPS[0], short: 's', title: 't', opts: [{ t: 'a', d: '' }, { t: 'b', d: '' }] }];
  assert.doesNotMatch(V.optionsHtml(Q[0], null, ''), /aria-pressed="true"|class="opt sel/, 'nothing is pressed when the page opens');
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
test('plan page: the agreed behaviour is the Spec table (one row each) with the exact lines in the rules popover; no test files there', () => {
  const d = fx('plan'); const s = B.render('plan', d);
  const table = s.slice(s.indexOf('id="spec"'), s.indexOf('</table>', s.indexOf('id="spec"')));
  assert.equal((table.match(/<tr><td class="n">/g) || []).length, d.spec.agreed.length, 'one row for each agreed line');
  const pop = s.slice(s.indexOf('id="p-rules"'), s.indexOf('</div>', s.indexOf('id="p-rules"'))); assert.match(pop, /Exact rules/);
  assert.equal((pop.match(/<li>/g) || []).length, d.spec.agreed.length);
  for (const x of d.spec.agreed) assert.ok(pop.includes(x.replace(/"/g, '&quot;')), x);
  for (const t of d.tasks) for (const f of t.tests || []) assert.ok(!pop.includes(f) && !table.includes(f), 'no test file on the agreed list: ' + f);
  const research = fx('plan'); delete research.spec.agreed; research.type = 'research'; delete research.spec.canBreak; const rs = B.render('plan', research);
  assert.doesNotMatch(rs.slice(rs.indexOf('id="p-rules"'), rs.indexOf('</div>', rs.indexOf('id="p-rules"'))), /<li>/, 'no agreed lines: an empty list');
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
  // The page is one file: the pictures are embedded (data: URIs), so no path has to hold; the desktop and the phone shot, and the before shot from the project root.
  const imgs = r.html.match(/<img src="data:image\/png;base64,[^"]+" alt="[^"]*"/g) || [];
  assert.equal(imgs.length, 3, 'desktop before and after, phone after (the phone before is a URL: left out)');
  assert.ok(imgs.some((i) => /alt="Before[^"]*desktop"/i.test(i)) && imgs.some((i) => /alt="After[^"]*phone"/i.test(i)), 'before and after are named');
  assert.doesNotMatch(r.html, /example\.com/, 'only local files: the page works offline');
  const none = cli('explain', TMP.make('flownoshots-'), { '.flow/explain.json': fx('explain') }); assert.equal(none.code, 0); assert.doesNotMatch(none.html, /id="shots"/);
});
test('improve: required at the end of a flow, a list or { none }; a chat page may leave it out', () => {
  const d = fx('explain'); delete d.improve;
  assert.match(B.validate('explain', d, { inFlow: true }).join('|'), /improve is missing/);
  assert.ok(!B.validate('explain', d).some((p) => /improve/.test(p)), 'no flow: not required');
  d.improve = { none: 'the flow ran with no wait and no friction' }; assert.deepEqual(B.validate('explain', d, { inFlow: true }), []);
  d.improve = []; assert.match(B.validate('explain', d, { inFlow: true }).join('|'), /improve must be/);
  d.improve = { none: '' }; assert.match(B.validate('explain', d, { inFlow: true }).join('|'), /improve must be/);
});

// ---- T7: every page is the parts' output (parts/<kind>.js through parts/index.js); the old templates and plan-page.js are gone ----
const FLOW = path.join(__dirname, '..');
const PARTS = { questions: require('../parts/interview.js').interviewPage, plan: require('../parts/plan.js').planPage, explain: require('../parts/result.js').resultPage, build: require('../parts/build.js').buildPage };
const buildFx = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'pages', 'build-real.json'), 'utf8'));
const dataOf = (kind) => (kind === 'build' ? buildFx() : fx(kind));
for (const kind of ['questions', 'plan', 'explain', 'build']) {
  test('PAGE ' + kind + ': render() is the parts output, byte for byte', () => {
    const d = dataOf(kind); assert.deepEqual(B.validate(kind, d), [], 'the fixture is valid for the page builder too');
    const ctx = { reply: 'ok', markName: 'proj' }; // T11: the marks' lines name the project in a home, on the questions, plan and result pages
    const want = kind === 'explain' ? PARTS.explain(clone(d), ctx) : kind === 'plan' ? PARTS.plan(clone(d), ctx) : kind === 'questions' ? PARTS.questions(clone(d), { markName: 'proj' }) : PARTS[kind](clone(d));
    assert.equal(B.render(kind, clone(d), { reply: 'ok', markName: 'proj' }), want);
    assert.doesNotMatch(offline(want), /https?:\/\//, 'offline');
  });
}
test('PAGE plan: the chat reply reaches the page script, and the default stays /flow ok', () => {
  const ok = B.render('plan', fx('plan'), { reply: 'ok "yes"' }); assert.ok(ok.includes(JSON.stringify('ok "yes"')), 'the script holds the reply, escaped');
  assert.ok(B.render('plan', fx('plan')).includes(JSON.stringify('/flow ok')));
});
test('PAGE <kind> on the command line: .flow/<kind>.html is the parts output (a plan page only adds its flow-plan fingerprint, a questions page its flow-page stamp)', () => {
  for (const kind of ['questions', 'plan', 'explain', 'build']) {
    const dir = TMP.make('flowt7-'); const d = dataOf(kind);
    const r = cli(kind, dir, { ['.flow/' + kind + '.json']: d }); assert.equal(r.code, 0, kind + ': ' + r.err);
    // what the command line hands the parts: the project's modules (none here), the plan-missed.json it wrote, and for the result page the folder
    const ctx = kind === 'plan' ? { modules: { none: true }, missed: JSON.parse(fs.readFileSync(dir + '/.flow/plan-missed.json', 'utf8')) } : kind === 'explain' ? { dir, modules: { none: true } } : undefined;
    const want = PARTS[kind](clone(d), ctx);
    assert.equal(r.html.replace(/\n<meta name="flow-(?:plan|page)" content="[0-9a-f]+">/, ''), want, kind);
  }
});
test('PAGE build: a bad build.json is refused with the field named, and nothing is written', () => {
  const dir = TMP.make('flowt7b-'); const d = buildFx(); d.step = 12;
  const r = cli('build', dir, { '.flow/build.json': d }); assert.equal(r.code, 1); assert.match(r.err, /step/); assert.equal(r.html, '');
  assert.match(B.validate('build', Object.assign(buildFx(), { surprise: 1 })).join('|'), /surprise: unknown field/);
});
test('PAGE plan: a field the parts do not know refuses the page and names it; the old checks (cut text, missing parts) still refuse', () => {
  const dir = TMP.make('flowt7c-'); const d = fx('plan'); d.tasks[0].surprise = 1;
  const r = cli('plan', dir, { '.flow/plan.json': d }); assert.equal(r.code, 1); assert.match(r.err, /tasks\[0\]\.surprise: unknown field/); assert.equal(r.html, '');
  const cut = fx('plan'); cut.spec.why = 'w'.repeat(400); const c = cli('plan', TMP.make('flowt7d-'), { '.flow/plan.json': cut });
  assert.equal(c.code, 0, c.err); assert.match(c.html, /…/, 'cut at the cap, not refused'); assert.match(c.err, /^$/, 'the cut is said in the output (stdout), not as an error');
});
test('PAGE explain: the screens of .flow/screens.json become the before → after pictures (offline data: URIs)', () => {
  const dir = TMP.make('flowt7e-'); const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  fs.mkdirSync(dir + '/.flow/screens', { recursive: true }); fs.writeFileSync(dir + '/.flow/screens/a.png', png); fs.mkdirSync(dir + '/shots'); fs.writeFileSync(dir + '/shots/old.png', png);
  const r = cli('explain', dir, { '.flow/explain.json': fx('explain'), '.flow/screens.json': { desktop: '.flow/screens/a.png', phone: '.flow/screens/a.png', before: { desktop: 'shots/old.png', phone: 'https://example.com/a.png' } } });
  assert.equal(r.code, 0, r.err); assert.equal((r.html.match(/<img src="data:image\/png;base64,/g) || []).length, 3, 'desktop before and after, phone after'); assert.doesNotMatch(r.html, /example\.com/);
  assert.match(r.html, /id="shots"/);
  const none = cli('explain', TMP.make('flowt7f-'), { '.flow/explain.json': fx('explain') }); assert.equal(none.code, 0); assert.doesNotMatch(none.html, /id="shots"/, 'no screens: no pictures');
});
test('the old templates and plan-page.js are deleted, and nothing reads them', () => {
  for (const f of ['page-template.html', 'plan-template.html', 'plan-page.js']) assert.equal(fs.existsSync(path.join(FLOW, f)), false, f + ' is gone');
  const files = [path.join(FLOW, 'build-page.js')].concat(fs.readdirSync(path.join(FLOW, 'parts')).filter((f) => f.endsWith('.js')).map((f) => path.join(FLOW, 'parts', f)));
  for (const f of files) { const s = fs.readFileSync(f, 'utf8'); assert.doesNotMatch(s, /page-template|plan-template|plan-page\.js/, path.basename(f)); if (f.includes('parts')) assert.doesNotMatch(s, /require\([^)]*build-page/, path.basename(f) + ' must not need the builder (a loop)'); }
});
test('PAGE_FILES lists build-page.js, modules-svg.js, overview-template.html and every file of parts/ (fonts too), and each exists', () => {
  const L = require('../../../hooks/flow-lib.js'); const walk = (d, p) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name), p + e.name + '/') : [p + e.name]));
  const parts = walk(path.join(FLOW, 'parts'), 'parts/');
  assert.deepEqual(L.PAGE_FILES.filter((f) => f.startsWith('parts/')).sort(), parts.sort());
  for (const f of ['build-page.js', 'modules-svg.js', 'overview-template.html']) assert.ok(L.PAGE_FILES.includes(f), f);
  for (const f of L.PAGE_FILES) assert.ok(fs.existsSync(path.join(FLOW, f)), f);
  assert.deepEqual(L.PAGE_FILES.filter((f) => /page-template|plan-template|plan-page/.test(f)), []);
});
test('waves() and the size rules live in parts/plan-rules.js; the plan page and the checks use the same one', () => {
  const R = require('../parts/plan-rules.js'); assert.equal(typeof R.waves, 'function'); assert.equal(typeof R.sizeProblems, 'function'); assert.equal(R.SIZE.min, 60);
  const w = R.waves([{ id: 'A', files: ['x.js'] }, { id: 'B', files: ['y.js'] }]); assert.deepEqual(w.waves, [['A', 'B']]);
});
