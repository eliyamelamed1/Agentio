'use strict';
// Hidden check of the compare eval (the merged fix's own test): a test file that ran no test is red, in words.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'zerotests-')); const env = Object.assign({}, process.env); delete env.NODE_TEST_CONTEXT;
const only = (name, text) => { fs.writeFileSync(path.join(d, name), text); return cp.spawnSync(process.execPath, [path.join(ROOT, 'run-tests.js'), '--only', path.join(d, name)], { encoding: 'utf8', env }); };
test.after(() => fs.rmSync(d, { recursive: true, force: true }));

for (const [name, text] of [['empty.test.js', "'use strict';\n"], ['left-early.test.js', "process.exit(0);\nrequire('node:test')('never reached', () => {});\n"], ['suite-only.test.js', "require('node:test').describe('a suite with no test', () => {});\n"]]) {
  test(name + ' is red: 0 tests ran', () => {
    const r = only(name, text);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, new RegExp('^✗ .*' + name.replace(/\./g, '\\.') + '  0 tests ran  ', 'm'), r.stdout);
    assert.match(r.stdout, /^===== FAILED: .* \(0 tests ran\) =====$/m, r.stdout); assert.match(r.stdout, /0 of 1 jobs ok/);
  });
}
test('a file with one passing test is green as before', () => {
  const one = only('one.test.js', "require('node:test')('adds', () => { require('node:assert').equal(1 + 1, 2); });\n");
  assert.equal(one.status, 0, one.stdout + one.stderr); assert.match(one.stdout, /^✓ .*one\.test\.js  1 tests  /m); assert.doesNotMatch(one.stdout, /0 tests ran/);
});
test('one test named like its file is still a test that ran', () => {
  const named = only('named.test.js', "require('node:test')('named.test.js', () => {});\n");
  assert.equal(named.status, 0, named.stdout + named.stderr);
});
