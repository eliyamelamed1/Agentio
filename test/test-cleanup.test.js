'use strict';
// The installer's test files leave no temp folders behind (each holds a copy of the kit's hooks), also when run directly with
// `node --test <file>`: each file removes what it made in an after() hook. Only the hook-text cache (guards/context.js) may stay.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const FILES = ['test/install.test.js', 'test/home-install.test.js', 'test/guides-install.test.js', 'test/team-install.test.js', 'test/chat-pack.test.js'];
const KEEP = new Set(['agentio-hooktext']);

test('installer test files clean their temp folders when run with node --test', { timeout: 600000 }, () => {
  const bad = [];
  for (const f of FILES) {
    const t = fs.mkdtempSync(path.join(os.tmpdir(), 'agentio-cleanup-'));
    try {
      const env = Object.assign({}, process.env, { TMPDIR: t, TEMP: t, TMP: t }); delete env.NODE_TEST_CONTEXT;
      const r = cp.spawnSync(process.execPath, ['--test', path.join(ROOT, f)], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      assert.equal(r.status, 0, f + ' failed:\n' + String(r.stdout).slice(-2000));
      const left = fs.readdirSync(t).filter((n) => !KEEP.has(n)); if (left.length) bad.push(f + ': ' + left.length + ' left (' + left.slice(0, 5).join(', ') + ')');
    } finally { fs.rmSync(t, { recursive: true, force: true }); }
  }
  assert.deepEqual(bad, []);
});
