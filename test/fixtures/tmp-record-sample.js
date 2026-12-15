'use strict';
// Sample test file for test/test-cleanup.test.js: makes temp folders the way the installer's test files do, through test/tmp-record.js
// (in this process, and an install in a spawned child). With RECORD_LEAK=1 the child also leaves a folder of its own behind. Not a
// *.test.js, so the runner never picks it up by itself.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
require('../tmp-record.js');
const ROOT = path.resolve(__dirname, '..', '..');
test('makes temp folders and installs the kit into one', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rec-home-')); const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'rec-repo-'));
  fs.writeFileSync(path.join(repo, 'f'), 'x');
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR;
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), repo], { cwd: repo, env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
  if (process.env.RECORD_LEAK) cp.spawnSync(process.execPath, ['-e', "require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'rec-leak-'))"]);
});
