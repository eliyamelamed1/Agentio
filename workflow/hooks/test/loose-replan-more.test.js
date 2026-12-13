'use strict';
// T6, beside the locked loose-replan.test.js: the strict way still needs the critic before a changed plan is shown; the first plan
// approval needs it in both ways; an unsigned changed plan is not approved once the user went back to the strict way; the words
// mid-work name the light steps in the loose way; a cut on the plan or result page is recorded once and listed; missing parts,
// the agreed lines and the questions page still refuse.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, L, project, cli, state, setState, say, at, page, critic, TASKS } = require('./helper');
const LO = require('../flow-loose');
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
const BUILD = path.join(HOOKS, '..', 'skills', 'flow', 'build-page.js');
const B = require(BUILD);
const FIX = path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures');
const fx = (n) => JSON.parse(fs.readFileSync(path.join(FIX, n + '.json'), 'utf8'));
const T3 = { id: 'T3', title: 'remember me', files: ['src/remember.js'], tests: ['src/_tests/remember.test.js'] };
const unset = () => fs.rmSync(LO.file(), { force: true });

/** A flow in build (loose when asked), T1 red, T2 current; the replan started and the plan changed (T3 added), the page rebuilt, no critic. */
function changed(loose) {
  const d = project(); if (loose) assert.match(say(d, 'flow trust').out, /the loose way/); else unset();
  at(d, 'build'); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0 })), current: 'T2' });
  assert.equal(cli(d, 'replan', '--start').code, 0);
  const tasks = TASKS.concat(T3); fs.writeFileSync(d + '/.flow/tasks.json', JSON.stringify(tasks));
  fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks: tasks.map((t) => ({ id: t.id, files: t.files.concat(t.tests) })) }));
  page(d); fs.rmSync(d + '/.flow/PLAN-CRITIC.md', { force: true }); return d;
}
const build = (d, kind) => cp.spawnSync(process.execPath, [BUILD, kind, '--dir', d], { encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }) });

test('the strict way: a changed plan still needs the critic before it is shown; nothing is recorded', () => {
  const d = changed(false);
  const r = cli(d, 'replan'); assert.notEqual(r.code, 0); assert.match(r.err, /PLAN-CRITIC\.md is missing/);
  assert.equal(state(d).replan.ready, false); assert.ok(!(state(d).loosened || []).length);
  critic(d); const ok = cli(d, 'replan'); assert.equal(ok.code, 0, ok.err); assert.ok(!state(d).replan.unsigned);
  assert.match(say(d, 'ok').out, /approved the changed plan/);
});
test('the loose way with a signed critic: shown as in the strict way, nothing recorded', () => {
  const d = changed(true); critic(d);
  const r = cli(d, 'replan'); assert.equal(r.code, 0, r.err); assert.doesNotMatch(r.out, /no checker rounds/);
  assert.ok(!state(d).replan.unsigned); assert.ok(!(state(d).loosened || []).length); unset();
});
test('the loose way: the record names the change and the user\'s message by its time and sha256, never its text; the ok says no checker signed it', () => {
  const WORDS = 'please also remember the user for a week'; const SHA = require('crypto').createHash('sha256').update(WORDS).digest('hex'); const AT = new Date().toISOString();
  const d = changed(true); setState(d, { userAsks: [{ text: WORDS, sha: SHA, at: AT }] });
  const r = cli(d, 'replan'); assert.equal(r.code, 0, r.err); assert.match(r.out, /no checker rounds before it/); assert.match(r.out, /never into the plan the user approves/);
  const rec = state(d).loosened.filter((x) => x.kind === 'plan-change'); assert.equal(rec.length, 1);
  assert.match(rec[0].what, /added: T3/); assert.ok(rec[0].detail.includes('asked in your message of ' + AT + ' (sha256 ' + SHA + ')'), rec[0].detail);
  assert.ok(!fs.readFileSync(L.mirrorPath(d), 'utf8').includes(WORDS), 'the in-repo copy of the state keeps no text of the message');
  assert.match(say(d, 'hi').out, /NEED YOU: approve the changed plan/, 'the one stop the user picked');
  const ok = say(d, 'ok'); assert.match(ok.out, /No checker signed it \(the loose way\)/); unset();
});
test('an unsigned changed plan, then the user types "flow strict": the ok needs the critic again', () => {
  const d = changed(true); assert.equal(cli(d, 'replan').code, 0); say(d, 'flow strict');
  assert.match(say(d, 'ok').out, /Nothing was approved: .*PLAN-CRITIC\.md is missing/); assert.equal(state(d).approvals.plan, false);
  say(d, 'flow trust'); assert.match(say(d, 'ok').out, /approved the changed plan/); unset();
});
test('the first plan approval needs the critic in both ways', () => {
  for (const loose of [false, true]) {
    const d = project(); if (loose) say(d, 'flow trust'); else unset(); at(d, 'plan'); fs.rmSync(d + '/.flow/PLAN-CRITIC.md');
    assert.match(say(d, 'ok').out, /Nothing was approved: .*PLAN-CRITIC\.md is missing/, loose ? 'loose' : 'strict'); assert.equal(state(d).approvals.plan, false);
  }
  unset();
});
test('words mid-work: the loose way names the light steps (no critic, no supervisor); the strict way as today', () => {
  const a = project(); unset(); at(a, 'build'); const s = say(a, 'please also add a remember me box').out;
  assert.match(s, /critic, STATE replan\) and ask for one \/flow ok, or the supervisor's ok/);
  const b = project(); say(b, 'flow trust'); at(b, 'build'); const l = say(b, 'please also add a remember me box').out;
  assert.match(l, /PAGE plan, STATE replan\) and show the page at once for one \/flow ok, with no checker rounds before it/); assert.doesNotMatch(l, /--supervisor/); unset();
});

test('a cut on the plan page is said, recorded once in the open flow, and the full text stays in plan.json', () => {
  const d = project(); at(d, 'plan'); const plan = fx('plan'); plan.tasks[1].title = 'A'.repeat(99) + 'BBBBBBBBBB'; plan.spec.why = 'w'.repeat(300);
  fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify(plan));
  fs.writeFileSync(d + '/.flow/tasks.json', JSON.stringify(plan.tasks.map((t) => ({ id: t.id, title: t.title, files: t.files, tests: [t.files[t.files.length - 1]] }))));
  const r = build(d, 'plan'); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /2 texts over the length cap cut with "…"/); assert.match(r.stdout, /T2 title \(109 characters, cap 100\)/);
  const cuts = state(d).loosened.filter((x) => x.kind === 'cut'); assert.deepEqual(cuts.map((x) => x.what).sort(), ['plan page: T2 title', 'plan page: spec why']);
  assert.match(cuts[0].detail, /the full text stays in \.flow\/plan\.json/);
  assert.equal(build(d, 'plan').status, 0); assert.equal(state(d).loosened.length, 2, 'built again: no second record');
  assert.ok(fs.readFileSync(d + '/.flow/plan.html', 'utf8').includes('w'.repeat(259) + '…'));
  assert.equal(JSON.parse(fs.readFileSync(d + '/.flow/plan.json', 'utf8')).spec.why.length, 300);
});
test('a cut on the result page: recorded, listed on that very page, and the page is not stale', () => {
  const d = project(); at(d, 'explain'); const x = fx('explain'); x.summary.why = 's'.repeat(400); x.changes[0].how = 'h'.repeat(300);
  fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(x)); fs.rmSync(d + '/.flow/explain.html', { force: true });
  const r = build(d, 'explain'); assert.equal(r.status, 0, r.stderr);
  const html = fs.readFileSync(d + '/.flow/explain.html', 'utf8'); assert.ok(html.includes('Text cut to fit the page')); assert.ok(html.includes('explain page: summary why'));
  assert.equal(state(d).loosened.filter((y) => y.kind === 'cut').length, 2);
  assert.equal(require('../flow-stamp').stale(d, state(d)), null, 'the stamp holds the new records');
});
test('missing parts, the agreed lines, a count over its limit and the questions page still refuse', () => {
  const plan = (patch) => { const p = fx('plan'); patch(p); return p; };
  const cut = (kind, d) => { const c = []; return { p: B.validate(kind, d, { cut: c }).join('|'), c }; };
  assert.match(cut('plan', plan((p) => { delete p.tasks[0].why; })).p, /T1: why is missing/);
  assert.match(cut('plan', plan((p) => { p.spec.today = ['a', 'b', 'c', 'd']; })).p, /today has 4 lines, limit 3/);
  assert.match(cut('plan', plan((p) => { p.spec.agreed[0] = p.spec.agreed[0] + ' '.repeat(2) + 'x'.repeat(200); })).p, /agreed line 1 is empty or over/);
  assert.match(cut('plan', plan((p) => { p.tasks[0].tests = ['src/' + 'x'.repeat(200) + '.test.ts']; })).p, /T1: tests has an empty line or one over/, 'paths are never cut');
  const q = fx('questions'); q.questions[0].label = 'L'.repeat(60); assert.match(cut('questions', q).p, /question 1: label is too long \(60 characters, limit 40\)/);
  assert.match(B.validate('plan', plan((p) => { p.tasks[1].why = 'x'.repeat(400); })).join('|'), /T2: why is too long/, 'validate alone refuses as before');
  const ok = cut('plan', plan((p) => { p.tasks[1].why = 'x'.repeat(400); })); assert.equal(ok.p, ''); assert.deepEqual(ok.c, [{ where: 'T2 why', max: 260, was: 400 }]);
  const dir = project(); fs.mkdirSync(dir + '/.flow'); fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify(plan((p) => { delete p.spec.how; })));
  const r = build(dir, 'plan'); assert.equal(r.status, 1); assert.match(r.stderr, /spec: how is missing/);
});
