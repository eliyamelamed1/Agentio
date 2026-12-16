'use strict';
// The test lines a flow removed or changed, read by the engine from git (flow-test-changes.js): deleted test files and every removed or
// changed line of a test file since the flow opened, whatever wrote them. Printed by STATE test-changes, written at verify for the reviewer.
const test = require('node:test'); const assert = require('node:assert');
const { fs, project, cli, at } = require('./helper');
const { git } = require('../../../../test/git-words.js');

const LOGIN = "test('login', () => {\n  assert.equal(login('a'), 'ok');\n  assert.equal(login(''), 'no');\n});\n";
function repo() {
  const d = project(); fs.writeFileSync(d + '/check.js', 'process.exit(0)');
  fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ commands: { test: 'node check.js' } }));
  fs.mkdirSync(d + '/src/_tests', { recursive: true });
  fs.writeFileSync(d + '/src/_tests/login.test.js', LOGIN); fs.writeFileSync(d + '/src/_tests/gone.test.js', "test('gone', () => {});\n");
  fs.writeFileSync(d + '/src/app.js', 'old();\n');
  fs.writeFileSync(d + '/.gitignore', '.flow\n'); git(d, 'init -q'); git(d, 'add -A'); git(d, 'commit -qm init');
  return d;
}

test('lists a deleted test file and each removed or changed test line, not source lines; verify writes it for the reviewer', () => {
  const d = repo(); at(d, 'verify');
  fs.rmSync(d + '/src/_tests/gone.test.js'); // a shell delete counts as much as a tool's
  fs.writeFileSync(d + '/src/_tests/login.test.js', LOGIN.replace("  assert.equal(login(''), 'no');\n", '').replace("'ok'", "'yes'"));
  fs.writeFileSync(d + '/src/app.js', 'changed();\n');
  const r = cli(d, 'test-changes'); assert.equal(r.code, 0, r.err);
  assert.match(r.out, /## Deleted test files\n\n- src\/_tests\/gone\.test\.js/);
  assert.match(r.out, /### src\/_tests\/login\.test\.js\n- 2:   assert\.equal\(login\('a'\), 'ok'\);\n- 3:   assert\.equal\(login\(''\), 'no'\);/);
  assert.doesNotMatch(r.out, /old\(\)/, 'a source line is not a test line');
  assert.match(r.out, /name the behaviour that no test checks now, or write "none"/);
  fs.rmSync(d + '/.flow/TEST-CHANGES.md'); cli(d, 'verify');
  assert.match(fs.readFileSync(d + '/.flow/TEST-CHANGES.md', 'utf8'), /gone\.test\.js/, 'verify writes it');
});

test('nothing removed: both lists say none; no git: one line, never an error', () => {
  const d = repo(); at(d, 'verify');
  fs.appendFileSync(d + '/src/_tests/login.test.js', "test('more', () => {});\n"); // added lines are not listed
  const r = cli(d, 'test-changes'); assert.equal(r.code, 0, r.err);
  assert.match(r.out, /## Deleted test files\n\n- none/); assert.match(r.out, /## Removed or changed lines\n\n- none/);
  const n = project(); at(n, 'verify');
  const x = cli(n, 'test-changes'); assert.equal(x.code, 0, x.err); assert.match(x.out, /no git commit to compare with/);
});

test('STATE waves prints the approved plan\'s waves from its files and needs, and refuses a circle', () => {
  const d = repo(); at(d, 'build');
  const plan = (tasks) => fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks }));
  plan([{ id: 'T1', files: ['src/a.js'] }, { id: 'T2', files: ['src/b.js'] }, { id: 'T3', files: ['src/a.js'], needs: [] }]);
  const r = cli(d, 'waves'); assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Wave 1: T1, T2 \(side by side/); assert.match(r.out, /Wave 2: T3\n/); assert.match(r.out, /STATE verify, one check of all the pieces together/);
  plan([{ id: 'T1', files: ['a'], needs: ['T2'] }, { id: 'T2', files: ['b'], needs: ['T1'] }]);
  const c = cli(d, 'waves'); assert.equal(c.code, 1); assert.match(c.out, /circle/);
});
