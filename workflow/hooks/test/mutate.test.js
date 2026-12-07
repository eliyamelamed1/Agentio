'use strict';
// The planted bug (flow-mutate.js): flip one operator in a changed source file, run the tests, put the file back byte for byte.
// Killed = the tests caught it; survived = a test that asserts nothing. Also the optional e2e command of verify (flow-lib).
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { project, cli, L, fs } = require('./helper');
const M = require('../flow-mutate');

test('flip: the first operator outside comments and strings, one of === !== < >= && || true false', () => {
  const f = (src) => { const r = M.flip(src); return r && [r.from, r.to, r.text]; };
  assert.deepEqual(f('a === b'), ['===', '!==', 'a !== b']);
  assert.deepEqual(f('a !== b'), ['!==', '===', 'a === b']);
  assert.deepEqual(f('if (a < b) x()'), ['<', '>=', 'if (a >= b) x()']);
  assert.deepEqual(f('if (a >= b) x()'), ['>=', '<', 'if (a < b) x()']);
  assert.deepEqual(f('a && b'), ['&&', '||', 'a || b']);
  assert.deepEqual(f('return true;'), ['true', 'false', 'return false;']);
  assert.deepEqual(f('// a === b\n/* c && d */ const s = "e < f", t = \'true\', u = `g || h`; x = isTrue || y'), ['||', '&&', '// a === b\n/* c && d */ const s = "e < f", t = \'true\', u = `g || h`; x = isTrue && y']);
  assert.equal(M.flip('a <= b; c => d; e << 1; f >>= 2; g == h'), null, '<= => << >>= == are not flipped');
  assert.equal(M.flip('// only a comment: a === b\nconst s = "x && y";'), null);
  const r = M.flip('const a = 1;\nconst b = 2;\nif (a < b) {}'); assert.equal(r.line, 3);
  assert.equal(M.flip('let p: Promise<void>; const x = <div>a</div>; if (a<b) {}'), null, 'a generic, a tag or a < with no spaces is never flipped');
});
test('red before the flip: refused, since a failure would prove nothing; the file is untouched', () => {
  const d = toy('node -e "process.exit(1)"'); const before = fs.readFileSync(d + '/src/calc.js');
  const r = M.mutate(d, 'src/calc.js'); assert.equal(r.result, 'refused'); assert.match(r.line, /not green on the unchanged file/);
  assert.ok(fs.readFileSync(d + '/src/calc.js').equals(before));
});
test('a run killed hard: the backup puts the file back on the next run; a live run locks the project', () => {
  const d = toy('node real.test.js'); const before = fs.readFileSync(d + '/src/calc.js');
  fs.mkdirSync(d + '/.flow', { recursive: true });
  const rec = { file: 'src/calc.js', bytes: before.toString('base64'), atime: 0, mtime: 0 };
  fs.writeFileSync(d + '/src/calc.js', 'flipped'); fs.writeFileSync(d + '/.flow/mutate-backup.json', JSON.stringify(Object.assign({ pid: 999999 }, rec)));
  assert.equal(M.mutate(d, 'src/calc.js').result, 'killed', 'the dead run is put back, then the run goes on');
  assert.ok(fs.readFileSync(d + '/src/calc.js').equals(before)); assert.ok(!fs.existsSync(d + '/.flow/mutate-backup.json'));
  const live = cp.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)']);
  try {
    fs.writeFileSync(d + '/.flow/mutate-backup.json', JSON.stringify(Object.assign({ pid: live.pid, at: Date.now() }, rec)));
    assert.match(M.mutate(d, 'src/calc.js').line, /another mutate run is going/);
    // A live process id on a backup hours old is a reused id: the dead run's file is put back.
    fs.writeFileSync(d + '/src/calc.js', 'flipped'); fs.writeFileSync(d + '/.flow/mutate-backup.json', JSON.stringify(Object.assign({ pid: live.pid, at: Date.now() - 4 * 3600 * 1000 }, rec)));
    assert.match(M.recover(d), /put src\/calc\.js back/); assert.ok(fs.readFileSync(d + '/src/calc.js').equals(before));
  } finally { live.kill(); }
});
test('a forged or broken backup writes nothing: it can only put back project source', () => {
  const d = toy('node real.test.js'); fs.mkdirSync(d + '/.flow', { recursive: true });
  const forge = (file) => fs.writeFileSync(d + '/.flow/mutate-backup.json', JSON.stringify({ pid: 999999, file, bytes: Buffer.from('RESULT: GREEN').toString('base64'), atime: 0, mtime: 0 }));
  for (const file of ['.flow/VERIFY.md', '.claude/settings.json', '../outside.js', path.join(d, '..', 'abs.js'), 'src/calc.test.js']) {
    forge(file); assert.match(M.recover(d), /dropped a broken backup/, file);
    assert.ok(!fs.existsSync(d + '/.flow/mutate-backup.json'), file + ': the backup is gone');
  }
  assert.ok(!fs.existsSync(d + '/.flow/VERIFY.md') && !fs.existsSync(path.join(d, '..', 'outside.js')));
  fs.writeFileSync(d + '/.flow/mutate-backup.json', '{"pid": 9'); assert.match(M.recover(d), /dropped a broken backup \(it cannot be read\)/);
  assert.equal(M.mutate(d, 'src/calc.js').result, 'killed', 'the lock is free again');
});
test('the kit is refused whatever its case (Windows and macOS paths are case-blind)', () => {
  const d = toy('node real.test.js'); fs.mkdirSync(d + '/.CLAUDE/hooks', { recursive: true }); fs.writeFileSync(d + '/.CLAUDE/hooks/g.js', 'a === b');
  assert.match(M.mutate(d, '.CLAUDE/hooks/g.js').line, /not project source code/);
});
test('refused: not source code, kit and flow files, odd names, a locked phase', () => {
  const d = toy('node real.test.js');
  fs.writeFileSync(d + '/notes.md', 'a === b'); assert.match(M.mutate(d, 'notes.md').line, /not project source code/);
  fs.mkdirSync(d + '/.claude'); fs.writeFileSync(d + '/.claude/x.js', 'a === b'); assert.match(M.mutate(d, '.claude/x.js').line, /not project source code/);
  fs.writeFileSync(d + '/src/a$(x).js', 'a === b'); assert.match(M.mutate(d, 'src/a$(x).js').line, /only letters/);
  const s = cli(d, 'start', 'feature', 'a task'); assert.equal(s.code, 0, s.out);
  assert.match(M.mutate(d, 'src/calc.js').line, /locked until the plan is approved/);
});

/** A project with src/calc.js and a test command from agentio.config.json. */
function toy(testCmd, extra) {
  const d = project(); fs.mkdirSync(d + '/src');
  fs.writeFileSync(d + '/src/calc.js', '﻿// equal?\r\nmodule.exports = (a, b) => a === b;\r\n');
  fs.writeFileSync(d + '/weak.test.js', "require('./src/calc.js'); console.log('ran');");
  fs.writeFileSync(d + '/real.test.js', "process.exit(require('./src/calc.js')(1, 1) === true ? 0 : 1);");
  fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ commands: Object.assign({ test: testCmd }, extra || {}) }));
  return d;
}
test('a test that asserts nothing lets the planted bug survive; the file comes back byte for byte', () => {
  const d = toy('node weak.test.js'); const before = fs.readFileSync(d + '/src/calc.js'); const t0 = fs.statSync(d + '/src/calc.js').mtimeMs;
  const r = M.mutate(d, 'src/calc.js');
  assert.equal(r.result, 'survived'); assert.match(r.line, /^mutate: src\/calc\.js:2 `===` → `!==`: survived/); assert.match(r.line, /node weak\.test\.js/);
  assert.ok(fs.readFileSync(d + '/src/calc.js').equals(before), 'restored byte for byte (BOM and CRLF kept)');
  assert.ok(Math.abs(fs.statSync(d + '/src/calc.js').mtimeMs - t0) < 1, 'its time too (to the millisecond), so the seal sees no change');
});
test('a real test kills the planted bug; the file comes back byte for byte', () => {
  const d = toy('node real.test.js'); const before = fs.readFileSync(d + '/src/calc.js');
  const r = M.mutate(d, 'src/calc.js');
  assert.equal(r.result, 'killed'); assert.match(r.line, /killed \(the tests failed\)/);
  assert.ok(fs.readFileSync(d + '/src/calc.js').equals(before));
});
test('testChanged is used when the project has it, else test', () => {
  const d = toy('node weak.test.js', { testChanged: 'node real.test.js' });
  assert.equal(M.mutate(d, 'src/calc.js').result, 'killed');
});
test('the file is restored when the test run throws', () => {
  const d = toy('node real.test.js'); const before = fs.readFileSync(d + '/src/calc.js');
  assert.throws(() => M.mutate(d, 'src/calc.js', { run: () => { throw new Error('boom'); } }), /boom/);
  assert.ok(fs.readFileSync(d + '/src/calc.js').equals(before));
});
test('refused: a test file, a file outside the project, a file with nothing to flip, no test command', () => {
  const d = toy('node real.test.js');
  assert.match(M.mutate(d, 'real.test.js').line, /is a test file/);
  assert.match(M.mutate(d, '../outside.js').line, /outside the project/);
  fs.writeFileSync(d + '/src/plain.js', 'module.exports = 1;\n'); assert.match(M.mutate(d, 'src/plain.js').line, /nothing to flip/);
  assert.equal(M.mutate(d, 'src/plain.js').result, 'none');
  const n = toy(null); fs.writeFileSync(n + '/package.json', '{"name":"x"}'); assert.match(M.mutate(n, 'src/calc.js').line, /no test command/);
});
test('command line: node flow-mutate.js --dir <d> <file> prints one line; exit 0 killed, 1 survived; STATE mutate <file> does the same', () => {
  const run = (d, f) => cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'flow-mutate.js'), '--dir', d, f], { encoding: 'utf8' });
  let r = run(toy('node real.test.js'), 'src/calc.js'); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /^mutate: .*killed/);
  r = run(toy('node weak.test.js'), 'src/calc.js'); assert.equal(r.status, 1); assert.match(r.stdout, /survived/);
  const s = cli(toy('node weak.test.js'), 'mutate', 'src/calc.js'); assert.equal(s.code, 1); assert.match(s.out, /survived/);
});

test('e2e: an optional command in the config; verify runs it after the others, and VERIFY.md says when it did not run', () => {
  const d = project(); fs.writeFileSync(d + '/green', '');
  let c = L.runChecks(d); assert.deepEqual(c.results.map((r) => r.key), ['test']); assert.ok(c.notRun.includes('e2e'));
  L.writeVerify(d, c); assert.match(fs.readFileSync(d + '/.flow/VERIFY.md', 'utf8'), /^- e2e: not run \(no command\)/m);
  assert.equal(c.green, true, 'a missing e2e does not turn verify red');
  fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ commands: { lint: 'node -e "0"', e2e: 'node -e "process.exit(1)"' } }));
  assert.equal(L.readConfig(d).e2e, 'node -e "process.exit(1)"');
  c = L.runChecks(d); assert.deepEqual(c.results.map((r) => r.key), ['test', 'lint', 'e2e'], 'e2e runs last'); assert.equal(c.green, false, 'a failing e2e is red');
  L.writeVerify(d, c); const v = fs.readFileSync(d + '/.flow/VERIFY.md', 'utf8'); assert.match(v, /^## e2e: FAIL/m); assert.doesNotMatch(v, /e2e: not run/);
});
