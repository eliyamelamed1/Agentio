'use strict';
// T2, beside the locked loose-own-test.test.js: the strict way blocks as today; the record's lines are the real diff; the result page
// lists the fix first with its lines; comments and strings do not fool the floor; a call another rule blocks records nothing.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, L, project, hook, cli, state, setState, say, at, TASKS } = require('./helper');
const LG = require('../flow-loose-guard'); const U = require('../flow-unlock'); const S = require('../flow-seal');
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const LAUNCH = process.env.AGENTIO_TEST_LAUNCH ? path.resolve(process.env.AGENTIO_TEST_LAUNCH) : path.join(ROOT, 'guards', 'launch.js');
const BUILD = path.join(HOOKS, '..', 'skills', 'flow', 'build-page.js');
const FX = path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures', 'explain.json');
const TEST = 'src/_tests/login.test.js';
const OLD = "const assert = require('assert');\ntest('login', () => {\n  assert.equal(login('a'), 'wrong');\n  assert.ok(true);\n});\n";
const unset = () => fs.rmSync(require('../flow-loose').file(), { force: true });
function pre(d, tool, ti) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); delete env.FLOW_HOOK;
  const r = require('../../../test/inproc.js').spawnSync(process.execPath, [LAUNCH, 'PreToolUse'], { input: JSON.stringify({ cwd: d, hook_event_name: 'PreToolUse', session_id: 's-own', tool_name: tool, tool_input: ti }), encoding: 'utf8', env });
  return { code: r.status, err: r.stderr };
}
/** A Write or Edit through the launcher; the file changes only when nothing blocked it. */
function write(d, text) { const r = pre(d, 'Write', { file_path: d + '/' + TEST, content: text }); if (r.code === 0) fs.writeFileSync(d + '/' + TEST, text); return r; }
function edit(d, from, to) { const r = pre(d, 'Edit', { file_path: d + '/' + TEST, old_string: from, new_string: to }); if (r.code === 0) fs.writeFileSync(d + '/' + TEST, fs.readFileSync(d + '/' + TEST, 'utf8').replace(from, to)); return r; }
function locked(way) {
  const d = project(); say(d, way === 'strict' ? 'flow strict' : 'flow trust');
  fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/' + TEST, OLD);
  at(d, 'build', { decision: { none: 'nothing decided' } }); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0, locked: i === 0 })) });
  return d;
}

test('the strict way: my locked test stays blocked, as today, and nothing is recorded or parked', () => {
  const d = locked('strict');
  const r = write(d, OLD.replace("'wrong'", "'ok'")); assert.equal(r.code, 2); assert.match(r.err, /is locked: it already ran red for T1/);
  assert.equal(edit(d, "'wrong'", "'ok'").code, 2, 'nor by Edit');
  const s = state(d); assert.ok(!(s.unlocks || []).length && !(s.loosened || []).length && !(s.parked || []).length);
  assert.equal(fs.readFileSync(d + '/' + TEST, 'utf8'), OLD); unset();
});
test('the loose way: a shell write to my locked test stays blocked (its text cannot be read first); the Write or Edit tool is named', () => {
  const d = locked();
  const r = hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'echo x > ' + TEST } });
  assert.equal(r.code, 2); assert.match(r.err, /with the Write or Edit tool/); assert.ok(!(state(d).loosened || []).length); unset();
});
test('the record\'s lines are the real diff since the lock, through two fixes; the seal takes each new text; the old text is kept', () => {
  const d = locked();
  assert.equal(edit(d, "'wrong'", "'ok'").code, 0);
  let u = state(d).unlocks[0]; assert.equal(u.loose, true); assert.equal(u.task, 'T1'); assert.equal(u.why, LG.WHY);
  assert.deepEqual(u.lines, require('../flow-supervisor').diffLines(OLD, fs.readFileSync(d + '/' + TEST, 'utf8')));
  const first = u.sha; assert.equal(first, S.sha(fs.readFileSync(d + '/' + TEST)));
  assert.equal(edit(d, '  assert.ok(true);\n', '  assert.ok(true);\n  assert.equal(login(\'b\'), \'ok\');\n').code, 0, 'a second fix, one more check');
  const s = state(d); assert.equal(s.unlocks.length, 1, 'one record per test'); u = s.unlocks[0];
  assert.notEqual(u.sha, first); assert.equal(u.from, S.sha(Buffer.from(OLD)), 'old text: the locked one');
  assert.deepEqual(u.lines, { minus: ["  assert.equal(login('a'), 'wrong');"], plus: ["  assert.equal(login('a'), 'ok');", "  assert.equal(login('b'), 'ok');"] });
  assert.equal(fs.readFileSync(U.oldFile(u.from), 'utf8'), OLD, 'the locked text, kept in the state home');
  const c = U.change(d, u); assert.equal(c.removed, 1); assert.equal(c.added, 2);
  assert.equal(s.loosened.filter((x) => x.kind === 'test-changed').length, 2, 'each fix recorded');
  assert.deepEqual(Array.from(S.check(d, s)), [], 'sealed again'); assert.ok(!/SEAL BROKEN/.test(say(d, 'hello').out));
  assert.match(cli(d, 'status').out, /fixed by me in the loose way/, 'STATE status names it');
  assert.notEqual(cli(d, 'unlock', TEST).code, 0, 'the signed unlock is not needed for it'); unset();
});
test('the result page lists the fix first, with its old and new lines, and no second agent is claimed', () => {
  const d = locked(); assert.equal(write(d, OLD.replace("'wrong'", "'ok'")).code, 0);
  const x = JSON.parse(fs.readFileSync(FX, 'utf8')); x.unlocks = [{ test: TEST, why: LG.WHY }]; x.parked = [];
  fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(x));
  const r = cp.spawnSync(process.execPath, [BUILD, 'explain', '--dir', d], { encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }) });
  assert.equal(r.status, 0, r.stderr); const html = fs.readFileSync(d + '/.flow/explain.html', 'utf8');
  const X = JSON.parse(/^var X=(.*);$/m.exec(html)[1]);
  assert.equal(X[0].id, 'past'); assert.equal(X[0].groups[0][0], 'Tests I changed');
  assert.deepEqual(X[0].groups[0][2][0][4].slice().sort(), ["+   assert.equal(login('a'), 'ok');", "-   assert.equal(login('a'), 'wrong');"], 'the old and new lines, as the hooks read them');
  assert.deepEqual(X[0].groups[0][2][0][4], U.change(d, state(d).unlocks[0]).lines);
  const unl = X.find((i) => i.id === 'unl'); assert.ok(unl.mine); assert.doesNotMatch(unl.title, /second agent/);
  x.unlocks = []; fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(x));
  assert.notEqual(cp.spawnSync(process.execPath, [BUILD, 'explain', '--dir', d], { encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }) }).status, 0, 'a page that leaves it out is refused'); unset();
});
test('comments and strings do not fool the floor: a check removed and padded back in a comment or a string is refused', () => {
  const d = locked();
  const pad = OLD.replace("  assert.ok(true);\n", "  // assert.ok(true); test('x')\n  const s = 'assert expect test(';\n");
  const r = write(d, pad); assert.equal(r.code, 2); assert.match(r.err, /fewer tests or checks/); assert.match(r.err, /1 tests and 3 checks before, 1 and 2 after/);
  assert.equal(edit(d, "  assert.equal(login('a'), 'wrong');\n", '').code, 2, 'by Edit too');
  const s = state(d); assert.equal(s.parked.length, 1, 'one point for the test'); assert.ok(!s.needYou); assert.ok(!(s.unlocks || []).length);
  assert.ok(s.loosened.some((x) => x.kind === 'need' && x.what === s.parked[0].what));
  assert.equal(write(d, OLD.replace("'wrong'", "'ok'") + "test('more', () => { assert.ok(1); });\n").code, 0, 'more tests and checks: applied'); unset();
});
test('a fix another rule blocks (a secret) records nothing; the guard run alone records at once', () => {
  const d = locked(); const key = '-----BEGIN ' + 'RSA PRIVATE KEY-----';
  assert.equal(write(d, OLD.replace("'wrong'", "'ok'") + '// ' + key + '\n').code, 2, 'the secrets rule blocks it');
  assert.ok(!(state(d).unlocks || []).length && !(state(d).loosened || []).length, 'nothing recorded for a blocked call');
  const r = hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: d + '/' + TEST, content: OLD.replace("'wrong'", "'ok'") } });
  assert.equal(r.code, 0, r.err); assert.equal(state(d).unlocks.length, 1);
  say(d, 'flow strict'); assert.equal(write(d, OLD.replace("'wrong'", "'fine'")).code, 2, 'back in the strict way: locked again'); unset();
});
// Review 3 (.flow/REVIEW-3.md): node:test's own forms skip a test as surely as the .skip call: the rule and the fix floor both refuse them.
const FROM = "test('login', () => {";
const SKIPS = ["test('login', { skip: 'later' }, () => {", "test('login', { todo: true }, () => {", "test('login', (t) => {\n  t.skip();",
  "test('login', function () {\n  this.skip();", "test('login', (t) => {\n  t.todo('later');"];
test('review 3: a skip in a node:test form ({ skip }, { todo }, t.skip()) of my locked test is refused in the loose way, as in the strict way', () => {
  for (const to of SKIPS) {
    for (const way of ['loose', 'strict']) {
      const d = locked(way); const r = edit(d, FROM, to);
      assert.equal(r.code, 2, way + ': not blocked: ' + to); assert.equal(fs.readFileSync(d + '/' + TEST, 'utf8'), OLD);
      const s = state(d); assert.ok(!(s.unlocks || []).length && !(s.loosened || []).some((x) => x.kind === 'test-changed'), way + ': recorded as a fix: ' + to); unset();
    }
  }
});
test('review 3: the guard run alone (no rule beside it) refuses a fix that adds a skip and parks it for the end; { skip: false } goes through', () => {
  const d = locked();
  const r = hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: d + '/' + TEST, old_string: FROM, new_string: SKIPS[0] } });
  assert.equal(r.code, 2, r.err); assert.match(r.err, /skips a test/); assert.match(r.err, /kept for the end/);
  const s = state(d); assert.equal(s.parked.length, 1); assert.match(s.parked[0].what, /^allow a skipped test in src\/_tests\/login\.test\.js$/);
  assert.ok(s.loosened.some((x) => x.kind === 'need' && x.what === s.parked[0].what)); assert.ok(!(s.unlocks || []).length);
  assert.equal(edit(d, FROM, "test('login', { skip: false }, () => {").code, 0, '{ skip: false } runs the test');
  assert.ok(state(d).loosened.some((x) => x.kind === 'test-changed'), 'recorded as my fix'); unset();
});
test('review 3: the rule\'s count reads the node:test, mocha and pytest skips; an option, a name or a string with the word does not count', () => {
  const { count } = L.guard('rules/no-skip-tests');
  for (const s of ["test('a', { skip: 'later' }, fn)", "test('a', {todo: true}, fn)", "test('a', {\n  timeout: 9,\n  skip: process.platform === 'win32',\n}, fn)",
    "test('a', { 'skip': 'later' }, fn)", '(t) => { t.skip(); }', "ctx.todo('later')", 'this.skip()', "pytest.skip('later')", "pytest.xfail('bug')",
    "@pytest.mark.skipif(sys.platform == 'win32', reason='x')", '@pytest.mark.xfail\ndef test_a(): pass', 'pytestmark = pytest.mark.skip', "@unittest.skipIf(True, 'x')"])
    assert.equal(count(s), 1, 'not counted: ' + s);
  for (const s of ["test('a', { skip: false }, fn)", "test('a', { skip: 0 }, fn)", "test('a', { todo: undefined }, fn)", "const skipList = ['a'];",
    'parse(s, { skipEmpty: true })', "const note = { title: 'todo: buy milk' };", 'list.skip(1)', 'assert.ok(!t.skipped)', 'assert.equal(r.todo, 1)', "const o = { skipped: 1, todos: [] };"])
    assert.equal(count(s), 0, 'counted: ' + s);
});
test('a locked test a command changed: the loose way records it and seals the new text; a delete, or the strict way, still breaks the seal', () => {
  const d = locked(); const NEW = OLD.replace("'wrong'", "'ok'");
  fs.writeFileSync(d + '/' + TEST, NEW); // what a command the guard let through (or another tool) wrote
  assert.doesNotMatch(say(d, 'go on').out, /SEAL BROKEN/);
  const rec = (state(d).loosened || []).filter((x) => x.kind === 'test-changed' && x.what === TEST);
  assert.equal(rec.length, 1); assert.match(rec[0].detail, /changed by a command/);
  assert.deepEqual(Array.from(S.check(d, state(d))), [], 'the new text is the seal');
  fs.rmSync(d + '/' + TEST); assert.match(say(d, 'go on').out, /SEAL BROKEN/, 'a deleted locked test still stops'); unset();
  const e = locked('strict'); fs.writeFileSync(e + '/' + TEST, NEW);
  assert.match(say(e, 'go on').out, /SEAL BROKEN/, 'the strict way: as before'); assert.ok(!(state(e).loosened || []).length); unset();
});
