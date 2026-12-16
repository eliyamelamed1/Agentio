'use strict';
// The installer's test files leave no temp folders behind (each holds a copy of the kit's hooks), also when run directly with
// `node --test <file>`: each makes its folders through test/tmp-record.js, which removes them in an after() hook and, when the file
// has a temp dir of its own (run-tests.js gives each file one), fails the file if anything is left there: its spawned processes'
// folders too. Only the hook-text cache (guards/context.js) may stay. So every run of the suite checks the five files themselves; this
// file checks the recorder on a small sample file (a kit install in a spawned child), instead of running the five again.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const FILES = ['test/install.test.js', 'test/home-install.test.js', 'src/guides/test/guides-install.test.js', 'src/team/test/team-install.test.js', 'src/scripts/test/chat-pack.test.js'];
const SAMPLE = path.join(ROOT, 'test', 'fixtures', 'tmp-record-sample.js');
const KEEP = new Set(['agentio-hooktext']);
/** The sample file with node --test in a temp dir of its own; own: whether AGENTIO_OWN_TMP names it (as run-tests.js does). */
function runSample(extra, own) {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'agentio-cleanup-'));
  const env = Object.assign({}, process.env, { TMPDIR: t, TEMP: t, TMP: t }, extra); delete env.NODE_TEST_CONTEXT; delete env.AGENTIO_OWN_TMP; if (own) env.AGENTIO_OWN_TMP = t;
  const r = cp.spawnSync(process.execPath, ['--test', SAMPLE], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const left = fs.readdirSync(t).filter((n) => !KEEP.has(n)); fs.rmSync(t, { recursive: true, force: true });
  return { r, left, out: String(r.stdout) + String(r.stderr) };
}

test('each installer test file makes its temp folders through the recorder, before it makes any', () => {
  for (const f of FILES) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8'); const m = /require\('((?:\.\.?\/)+(?:test\/)?)tmp-record\.js'\)/.exec(src); const at = m && path.resolve(path.dirname(path.join(ROOT, f)), m[1], 'tmp-record.js') === path.join(ROOT, 'test', 'tmp-record.js') ? m.index : -1;
    assert.ok(at > 0, f + ' requires test/tmp-record.js'); const first = src.search(/mkdtempSync\(|\btmp\(/);
    assert.ok(first < 0 || first > at, f + ': no temp folder before the recorder is in place');
  }
});
test('the recorder removes what a file made, also when run directly with node --test', { timeout: 120000 }, () => {
  const s = runSample({}, false); assert.equal(s.r.status, 0, s.out.slice(-2000)); assert.deepEqual(s.left, []);
  const o = runSample({}, true); assert.equal(o.r.status, 0, o.out.slice(-2000)); assert.deepEqual(o.left, []);
});
test('with a temp dir of its own, a file that leaves a folder behind (a spawned child\'s) fails and names it', { timeout: 120000 }, () => {
  const o = runSample({ RECORD_LEAK: '1' }, true); assert.equal(o.r.status, 1, o.out.slice(-2000)); assert.match(o.out, /temp folders left behind: 1 \(rec-leak-/);
  const d = runSample({ RECORD_LEAK: '1' }, false); assert.equal(d.r.status, 0, 'a shared temp dir is not checked: ' + d.out.slice(-1000)); assert.equal(d.left.length, 1);
});
test('run-tests.js gives every test file its own temp dir and names it: there a leaking file fails', { timeout: 120000 }, () => {
  const env = Object.assign({}, process.env, { RECORD_LEAK: '1' }); delete env.NODE_TEST_CONTEXT; delete env.AGENTIO_OWN_TMP;
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'run-tests.js'), '--only', SAMPLE], { cwd: ROOT, env, encoding: 'utf8' });
  assert.equal(r.status, 1, r.stdout); assert.match(r.stdout, /temp folders left behind: 1 \(rec-leak-/);
});
