'use strict';
// Sample test file for test/run-tests.test.js: makes temp dirs the way the real tests do (directly and in a spawned child). Not a *.test.js, so the runner never picks it up by itself.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
test('leaks temp dirs', () => {
  fs.mkdtempSync(path.join(os.tmpdir(), 'leak-a-')); fs.writeFileSync(fs.mkdtempSync(path.join(os.tmpdir(), 'leak-b-')) + '/f', 'x');
  cp.spawnSync(process.execPath, ['-e', "require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'leak-c-'))"]);
  assert.ok(!process.env.LEAKER_FAIL, 'asked to fail');
});
