'use strict';
// Hidden check of the compare eval (the merged change's own test): --only takes several test files in one run.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'onlymany-')); const env = Object.assign({}, process.env); delete env.NODE_TEST_CONTEXT;
for (const n of ['a', 'b', 'c']) fs.writeFileSync(path.join(d, n + '.test.js'), "require('node:test')('" + n + "', () => {});\n");
const f = (n) => path.join(d, n + '.test.js'); const run = (...args) => cp.spawnSync(process.execPath, [path.join(ROOT, 'run-tests.js')].concat(args), { encoding: 'utf8', env });
test.after(() => fs.rmSync(d, { recursive: true, force: true }));

for (const args of [['--only', f('a'), f('b')], ['--only', f('a'), '--only', f('b'), '--workers', '2']]) {
  test('runs each named file in one run: ' + args.filter((a) => a.startsWith('--')).join(' '), () => {
    const r = run(...args); assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^✓ .*a\.test\.js  1 tests  /m); assert.match(r.stdout, /^✓ .*b\.test\.js  1 tests  /m); assert.doesNotMatch(r.stdout, /c\.test\.js/);
    assert.match(r.stdout, /2 of 2 jobs ok · only/);
  });
}
test('the one-file form works as before', () => { assert.match(run('--only', f('c')).stdout, /1 of 1 jobs ok · only/); });
