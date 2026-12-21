'use strict';
// T14: tests make their temp folders through test/tmp.js, which removes them in after(). A direct `node --test <file>` leaves nothing behind
// (run-tests.js sets its own TMPDIR per file, so a leak only showed up outside it). Samples: three files that used to call mkdtempSync themselves.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const TMP = require('./tmp.js'); const ROOT = path.resolve(__dirname, '..');
const SAMPLES = ['src/scripts/test/vendor.test.js', 'src/scripts/test/decisions.test.js', 'src/scripts/test/board-drift.test.js'];
const KEEP = new Set(['agentio-hooktext']); // the hook-text cache (guards/context.js), by design

test('the shared helper makes a folder and removes it when the file is done', () => {
  const d = TMP.make('tmpleak-'); assert.ok(fs.existsSync(d)); assert.ok(d.startsWith(os.tmpdir()));
  assert.ok(TMP.made().includes(d), 'it is on the list the after() hook cleans');
});
test('a direct node --test of three sample files leaves no temp folder behind', { timeout: 300000 }, () => {
  const t = TMP.make('tmpleak-run-'); const bad = [];
  for (const f of SAMPLES) {
    const env = Object.assign({}, process.env, { TMPDIR: t, TEMP: t, TMP: t }); delete env.NODE_TEST_CONTEXT;
    const r = cp.spawnSync(process.execPath, ['--test', path.join(ROOT, f)], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    assert.equal(r.status, 0, f + ' failed:\n' + String(r.stdout).slice(-1500));
    const left = fs.readdirSync(t).filter((n) => !KEEP.has(n)); if (left.length) bad.push(f + ': ' + left.join(', '));
    for (const n of left) fs.rmSync(path.join(t, n), { recursive: true, force: true });
  }
  assert.deepEqual(bad, []);
});
test('no test file outside the helpers calls fs.mkdtempSync itself (the 5 installer files use their own recorder, test/tmp-record.js, checked by test-cleanup)', () => {
  const OWN = new Set(['test/tmp.js', 'test/tmp-leak.test.js', 'test/test-cleanup.test.js', 'test/run-tests.test.js', 'test/fixtures/tmp-leaker.js', 'test/tmp-record.js', 'test/fixtures/tmp-record-sample.js', 'test/install.test.js', 'test/doctor.test.js', 'src/core/test/core.test.js', 'test/home-install.test.js', 'src/guides/test/guides-install.test.js', 'src/team/test/team-install.test.js', 'src/scripts/test/chat-pack.test.js', 'src/guards/test/helper.js', 'src/workflow/hooks/test/helper.js']);
  const found = []; const walk = (d) => { for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const p = d + '/' + e.name; if (e.isDirectory()) walk(p); else if (e.name.endsWith('.js') && !OWN.has(p) && /mkdtempSync/.test(fs.readFileSync(path.join(ROOT, p), 'utf8'))) found.push(p); } };
  for (const d of ['test', 'src/core/test']) walk(d);
  assert.deepEqual(found, []);
});
