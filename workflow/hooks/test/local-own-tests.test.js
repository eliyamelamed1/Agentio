'use strict';
// The owner's switch "flow": { "localTests": "own" } (flow-own.js, docs/decisions/0026): a flow's local runs are its own tests, the test
// files its tasks name one by one plus the test files changed since it opened; the full suite is GitHub's. Off: as before.
const test = require('node:test'); const assert = require('node:assert');
const cp = require('child_process');
const { fs, project, hook, cli, state, say, at, homeRepo, TASKS } = require('./helper');
const git = (d, cmd) => cp.spawnSync('git -c user.email=a@b -c user.name=t -c init.defaultBranch=main ' + cmd, { cwd: d, shell: true, encoding: 'utf8' });
const MARK = "require('fs').appendFileSync('ran', 'x'); process.exit(require('fs').existsSync('green') ? 0 : 1)"; // the full command leaves a mark
const ONE = "require('fs').writeFileSync('ran-files', process.argv.slice(2).sort().join('\\n')); process.exit(require('fs').existsSync('green') ? 0 : 1)"; // the per-file command keeps its files
const NONE = /not verified locally: this flow has no test file of its own; GitHub runs the full suite/;
/** A committed project with a full and a per-file test command, three test files and the given "flow" settings. */
function repo(flow) {
  const d = project(); fs.writeFileSync(d + '/check.js', MARK); fs.writeFileSync(d + '/one.js', ONE); fs.writeFileSync(d + '/green', '');
  fs.writeFileSync(d + '/agentio.config.json', JSON.stringify(Object.assign({ commands: { test: 'node check.js', testFile: 'node one.js {files}' } }, flow ? { flow } : {})));
  for (const f of ['src/_tests/login.test.js', 'src/_tests/logout.test.js', 'lib/_tests/old.test.js', 'lib/_tests/same.test.js']) { fs.mkdirSync(d + '/' + f.replace(/\/[^/]+$/, ''), { recursive: true }); fs.writeFileSync(d + '/' + f, '// a test\n'); }
  fs.writeFileSync(d + '/.gitignore', 'ran\nran-files\ngreen\n.flow\n'); git(d, 'init -q'); git(d, 'add -A'); git(d, 'commit -qm init');
  return d;
}
const ranFiles = (d) => { try { return fs.readFileSync(d + '/ran-files', 'utf8').split('\n'); } catch (e) { return null; } };
const WITH_GLOB = TASKS.map((t, i) => Object.assign({ redSeen: true, locked: false }, t, i ? { tests: t.tests.concat('lib/_tests/**') } : {}));

test('switch on: verify runs the test files the tasks name and the ones changed since the flow opened, in one command, not the full one; a glob entry is not expanded', () => {
  const d = repo({ localTests: 'own' }); at(d, 'verify', { tasks: WITH_GLOB });
  fs.appendFileSync(d + '/lib/_tests/old.test.js', '// changed in this flow\n'); fs.writeFileSync(d + '/lib/_tests/new.test.js', '// added in this flow\n');
  const r = cli(d, 'verify'); assert.equal(r.code, 0, r.out + r.err);
  assert.deepEqual(ranFiles(d), ['lib/_tests/new.test.js', 'lib/_tests/old.test.js', 'src/_tests/login.test.js', 'src/_tests/logout.test.js'], 'lib/_tests/same.test.js matches the glob but did not change');
  assert.ok(!fs.existsSync(d + '/ran'), 'the full command did not run');
  assert.equal(state(d).verified, true); assert.equal(cli(d, 'next').code, 0, 'verify is left on the green own run');
});
test('switch off: verify runs commands.test as before', () => {
  const d = repo(null); at(d, 'verify', { tasks: WITH_GLOB });
  const r = cli(d, 'verify'); assert.equal(r.code, 0, r.out + r.err);
  assert.ok(fs.existsSync(d + '/ran'), 'the full command ran'); assert.equal(ranFiles(d), null, 'the per-file command did not');
});
test('the switch is the project\'s own: a home that sets it does not switch it on for its projects', () => {
  const w = homeRepo(); fs.writeFileSync(w.home + '/agentio.config.json', JSON.stringify({ home: true, commands: { test: null }, flow: { localTests: 'own' } }));
  fs.writeFileSync(w.a + '/check.js', MARK); fs.writeFileSync(w.a + '/green', ''); at(w.a, 'verify');
  const r = cli(w.a, 'verify'); assert.equal(r.code, 0, r.out + r.err);
  assert.ok(fs.existsSync(w.a + '/ran'), 'the project\'s full command ran'); assert.doesNotMatch(r.out, NONE);
});
test('switch on, no test file of its own (the strict way): verify says "not verified locally", nothing runs, and the flow moves on; a turn end is not held up', () => {
  const d = repo({ localTests: 'own' }); fs.rmSync(d + '/green'); // a full run would be red
  at(d, 'build', { tasks: [Object.assign({}, TASKS[0], { tests: ['nowhere/_tests/**'], redSeen: true })] });
  const stop = hook('flow-proof.js', d, { hook_event_name: 'Stop', session_id: 's-own' }); assert.equal(stop.code, 0, 'the turn ends: ' + stop.err); assert.ok(!state(d).needYou, 'nobody is called');
  at2(d, 'verify');
  const r = cli(d, 'verify'); assert.equal(r.code, 0, r.out + r.err); assert.match(r.out, NONE);
  assert.match(fs.readFileSync(d + '/.flow/VERIFY.md', 'utf8'), NONE); assert.ok(!fs.existsSync(d + '/ran') && ranFiles(d) === null, 'no test command ran');
  assert.equal(state(d).verified, false, 'not green'); assert.ok(state(d).loosened.some((x) => NONE.test(x.what + '; ' + x.detail)), 'kept for the result page');
  const n = cli(d, 'next'); assert.equal(n.code, 0, n.err); assert.equal(state(d).phase, 'review');
});
test('switch on, no test file of its own (the loose way): the same result, recorded for the result page, and the flow moves on', () => {
  const d = repo({ localTests: 'own' }); fs.rmSync(d + '/green');
  try {
    assert.match(say(d, 'flow trust').out, /the loose way/);
    at(d, 'verify', { tasks: [Object.assign({}, TASKS[0], { tests: ['nowhere/_tests/**'], redSeen: true })] });
    const r = cli(d, 'verify'); assert.equal(r.code, 0, r.out + r.err); assert.match(r.out, NONE);
    assert.ok(!fs.existsSync(d + '/ran') && ranFiles(d) === null, 'no test command ran');
    assert.ok(state(d).loosened.some((x) => NONE.test(x.what + '; ' + x.detail)), 'kept for the result page'); assert.ok(!state(d).testsRed, 'not a red run');
    const n = cli(d, 'next'); assert.equal(n.code, 0, n.err); assert.equal(state(d).phase, 'review');
  } finally { say(d, 'flow strict'); }
});
/** The open flow moved to another phase, as `next` would leave it. */
function at2(d, phase) { require('./helper').setState(d, { phase }); require('../flow-seal').sync(d, state(d), true); }
