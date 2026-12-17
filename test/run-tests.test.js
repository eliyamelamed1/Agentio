'use strict';
// node run-tests.js: its modes (full, --quick, --changed) and scripts/test-map.js, which maps changed files to the tests that cover them.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const M = require(path.join(ROOT, 'src', 'scripts', 'test-map.js'));
const RT = require(path.join(ROOT, 'run-tests.js'));
const pick = (files) => M.pick(ROOT, { files });

test('A change to one rule picks only its tests, not the whole suite', () => {
  const r = pick(['src/guards/rules/no-poll.js']);
  assert.equal(r.full, false, r.why.join('\n'));
  assert.ok(r.tests.includes('src/guards/test/rules.test.js'), r.tests.join());
  assert.ok(r.tests.length <= 6, 'its own tests (they import it or name it), not every launcher test: ' + r.tests.join());
  assert.ok(!r.tests.some((t) => /^src\/workflow\/hooks\/test\//.test(t)), r.tests.join());
  assert.match(r.why[0], /^\[test-map\] src\/guards\/rules\/no-poll\.js → \d+ test files? \(/);
});

test('A change to a shared library picks its dependants through the import map, transitively', () => {
  const r = pick(['src/workflow/hooks/flow-seal.js']); assert.equal(r.full, false);
  for (const t of ['src/workflow/hooks/test/seal.test.js', 'test/installed/kit.test.js', 'src/guards/test/launch.test.js']) assert.ok(r.tests.includes(t), t + ' reaches flow-seal.js: ' + r.tests.join());
  const g = pick(['src/guards/test/helper.js']).tests; // shared by the guards tests, and through factory/test/helper.js by the factory tests
  for (const t of ['src/guards/test/rules.test.js', 'src/factory/test/gates.test.js']) assert.ok(g.includes(t), t + ': ' + g.join());
  assert.ok(!g.includes('src/workflow/hooks/test/state.test.js') && g.length < 40, g.join()); // 32 with the flow-issue tests (issue 108)
  assert.ok(pick(['test/doctor.test.js']).tests.includes('test/doctor.test.js'), 'a changed test runs');
  const helper = pick(['test/installed/helper.js']).tests; assert.ok(helper.includes('test/installed/pace.test.js') && helper.includes('test/doctor.test.js'), helper.join());
});

test('An unmapped change falls back to the full run and says why; a skill .md adds the guide check', () => {
  const r = pick(['notes/some-new-file.txt']);
  assert.equal(r.full, true); assert.match(r.why[r.why.length - 1], /^\[test-map\] Full run: no test is known to cover notes\/some-new-file\.txt\.$/);
  const md = pick(['src/workflow/skills/flow/pace.md']); assert.equal(md.full, false); assert.equal(md.guide, true, md.why.join('\n'));
});

test('--changed with git: the files since a base, committed or not, and new untracked files', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mapgit-'));
  const git = (...a) => cp.spawnSync('git', ['-c', 'user.email=a@b', '-c', 'user.name=t', '-c', 'init.defaultBranch=main'].concat(a), { cwd: d, encoding: 'utf8' });
  fs.mkdirSync(d + '/test'); fs.writeFileSync(d + '/a.js', '1'); fs.writeFileSync(d + '/test/a.test.js', "require('../a.js')");
  git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'x'); git('checkout', '-qb', 'work');
  fs.writeFileSync(d + '/a.js', '2'); fs.writeFileSync(d + '/b.js', 'new');
  const c = M.changedFiles(d); assert.deepEqual(c.files, ['a.js', 'b.js']);
  const r = M.pick(d, {}); assert.equal(r.full, true, 'b.js is covered by nothing'); assert.match(r.why.join('\n'), /a\.js → 1 test file \(reached by import\)/);
});

test('The modes: --quick leaves out the installed-kit layer and evals Level 1; only the timing files run serially, with the reason', () => {
  const all = RT.allFiles().map((f) => path.relative(ROOT, f).replace(/\\/g, '/'));
  const out = all.filter((f) => RT.QUICK_OUT.some((re) => re.test(f)));
  assert.deepEqual(out.sort(), ['src/evals/test/gate.test.js', 'src/evals/test/level1.test.js'].concat(all.filter((f) => f.startsWith('test/installed/'))).sort());
  assert.ok(all.includes('test/run-tests.test.js') && all.includes('src/workflow/hooks/test/state.test.js'));
  // Serial only for time budgets: the timing files and their installed-tree run, after the pool (run-tests.js says why).
  assert.deepEqual(RT.SERIAL, ['src/guards/test/launch.test.js', 'src/workflow/hooks/test/seal.test.js', 'test/installed/suites-timing.test.js']);
  assert.match(fs.readFileSync(path.join(ROOT, 'run-tests.js'), 'utf8'), /run one at a time AFTER the parallel pool/);
  const src = fs.readFileSync(path.join(ROOT, 'run-tests.js'), 'utf8');
  assert.match(src, /Math\.min\(4, cpus\)/, 'at most 4 workers');
});

test('--changed with no main or master to compare with says so and runs the full set (not "nothing changed")', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mapnobase-'));
  const git = (...a) => cp.spawnSync('git', ['-c', 'user.email=a@b', '-c', 'user.name=t', '-c', 'init.defaultBranch=work'].concat(a), { cwd: d, encoding: 'utf8' });
  fs.writeFileSync(d + '/a.js', '1'); git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'x');
  const r = M.pick(d, {});
  assert.equal(r.full, true); assert.match(r.why.join('\n'), /^\[test-map\] No main or master branch to compare with \(give --base <ref>\): the full run\.$/m);
});

const OS_SENSITIVE = /child_process|spawnSync|execSync|execFileSync|spawn\(|mkdtemp|tmpdir|\.git\b|install\.js|hooks?\b|\\r\\n|CRLF|kitCopy|twoKits|H\.(run|bash|git|project)|gitInit|HOME|USERPROFILE|win32|process\.platform|os\.platform|path\.sep/;
test('--set windows: every excluded file exists, is a test, and is not OS-sensitive; a new file stays in the set until listed', () => {
  const all = RT.allFiles().map((f) => path.relative(ROOT, f).replace(/\\/g, '/'));
  const names = Object.keys(RT.NOT_WINDOWS);
  assert.ok(OS_SENSITIVE.test(fs.readFileSync(path.join(ROOT, 'src/evals/test/gate.test.js'), 'utf8')), 'the guard recognises a test that spawns and uses HOME');
  for (const n of names) {
    assert.ok(all.includes(n), n + ' is listed in NOT_WINDOWS but is not a test file');
    assert.ok(RT.NOT_WINDOWS[n].length > 5, n + ' needs a reason');
    const src = fs.readFileSync(path.join(ROOT, n), 'utf8');
    assert.ok(!OS_SENSITIVE.test(src), n + ' touches processes, git, temp dirs, HOME, hooks or the installer: it belongs in the windows set');
    for (const m of src.matchAll(/require\((['"])(\.[^'"]*)\1\)/g)) { // a local helper that does, makes the file as sensitive
      const hp = path.join(path.dirname(path.join(ROOT, n)), m[2]).replace(/(\.js)?$/, '.js');
      assert.ok(!OS_SENSITIVE.test(fs.readFileSync(hp, 'utf8')), n + ' requires ' + hp + ', which touches processes, git, temp dirs or HOME');
    }
  }
  for (const must of ['src/guards/test/', 'src/workflow/hooks/test/', 'test/installed/', 'test/doctor.test.js', 'src/scripts/test/chat-pack.test.js', 'test/home-install.test.js', 'src/workflow/hooks/test/independence.test.js', 'src/guards/test/prepush.test.js'])
    assert.ok(!names.some((n) => n.startsWith(must)), must + ' must stay in the windows set');
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'run-tests.js'), '--set', 'bogus'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
});

test('--set windows --changed: the intersection of the changed tests and the windows set; an unmapped change falls back to the full pick', () => {
  const inter = (files) => pick(files).tests.filter(RT.inWindowsSet);
  assert.ok(inter(['src/guards/rules/no-poll.js']).includes('src/guards/test/rules.test.js'));
  assert.deepEqual(inter(['src/factory/test/cards.test.js']), pick(['src/factory/test/cards.test.js']).tests, 'while NOT_WINDOWS is empty, the intersection is the whole pick');
  assert.ok(RT.inWindowsSet('src/guards/test/rules.test.js'));
  assert.ok(pick(['notes/some-new-file.txt']).full, 'unmapped: full, so the windows set runs whole');
});

test('Temp dirs: a test file leaves none behind (its own and its children\'s); a failed one is kept only with AGENTIO_KEEP_TMP=1, path printed', () => {
  const leaker = path.join(ROOT, 'test', 'fixtures', 'tmp-leaker.js');
  const run = (extraEnv) => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'tmpclean-'));
    const env = Object.assign({}, process.env, { TMPDIR: base, TEMP: base, TMP: base }, extraEnv); delete env.NODE_TEST_CONTEXT;
    const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'run-tests.js'), '--only', leaker], { encoding: 'utf8', env });
    return { r, base, left: fs.readdirSync(base).filter((n) => n !== 'agentio-test-times.json') };
  };
  const ok = run({}); assert.equal(ok.r.status, 0, ok.r.stdout); assert.deepEqual(ok.left, [], 'no temp dir remains'); fs.rmSync(ok.base, { recursive: true, force: true });
  const bad = run({ LEAKER_FAIL: '1' }); assert.equal(bad.r.status, 1); assert.deepEqual(bad.left, [], 'a failed file is cleaned too without AGENTIO_KEEP_TMP'); fs.rmSync(bad.base, { recursive: true, force: true });
  const kept = run({ LEAKER_FAIL: '1', AGENTIO_KEEP_TMP: '1' }); assert.equal(kept.left.length, 1, 'kept: ' + kept.left);
  assert.ok(kept.r.stdout.includes(path.join(kept.base, kept.left[0])), 'the kept path is printed: ' + kept.r.stdout); fs.rmSync(kept.base, { recursive: true, force: true });
});

test('A test file that ran no test is red, in words ("0 tests ran"); a file with one passing test is green as before', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'zerotests-')); const env = Object.assign({}, process.env); delete env.NODE_TEST_CONTEXT;
  const only = (name, text) => { fs.writeFileSync(path.join(d, name), text); return cp.spawnSync(process.execPath, [path.join(ROOT, 'run-tests.js'), '--only', path.join(d, name)], { encoding: 'utf8', env }); };
  // Node reports a file with no test in it as one passing test named after the file, exit 0: it read green.
  for (const [name, text] of [['empty.test.js', "'use strict';\n"], ['left-early.test.js', "process.exit(0);\nrequire('node:test')('never reached', () => {});\n"], ['suite-only.test.js', "require('node:test').describe('a suite with no test', () => {});\n"]]) {
    const r = only(name, text);
    assert.equal(r.status, 1, name + ': ' + r.stdout + r.stderr);
    assert.match(r.stdout, new RegExp('^✗ .*' + name.replace(/\./g, '\\.') + '  0 tests ran  ', 'm'), r.stdout);
    assert.match(r.stdout, /^===== FAILED: .* \(0 tests ran\) =====$/m, r.stdout); assert.match(r.stdout, /0 of 1 jobs ok/);
  }
  const one = only('one.test.js', "require('node:test')('adds', () => { require('node:assert').equal(1 + 1, 2); });\n");
  assert.equal(one.status, 0, one.stdout + one.stderr); assert.match(one.stdout, /^✓ .*one\.test\.js  1 tests  /m); assert.doesNotMatch(one.stdout, /0 tests ran/);
  // One test whose name is the file's own name is still a test that ran.
  const named = only('named.test.js', "require('node:test')('named.test.js', () => {});\n");
  assert.equal(named.status, 0, named.stdout + named.stderr);
  fs.rmSync(d, { recursive: true, force: true });
});

test('--only with several files runs each of them in one run; the one-file form works as before', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'onlymany-')); const env = Object.assign({}, process.env); delete env.NODE_TEST_CONTEXT;
  for (const n of ['a', 'b', 'c']) fs.writeFileSync(path.join(d, n + '.test.js'), "require('node:test')('" + n + "', () => {});\n");
  const f = (n) => path.join(d, n + '.test.js'); const run = (...args) => cp.spawnSync(process.execPath, [path.join(ROOT, 'run-tests.js')].concat(args), { encoding: 'utf8', env });
  for (const args of [['--only', f('a'), f('b')], ['--only', f('a'), '--only', f('b'), '--workers', '2']]) {
    const r = run(...args); assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^✓ .*a\.test\.js  1 tests  /m); assert.match(r.stdout, /^✓ .*b\.test\.js  1 tests  /m); assert.doesNotMatch(r.stdout, /c\.test\.js/);
    assert.match(r.stdout, /2 of 2 jobs ok · only/);
  }
  assert.match(run('--only', f('c')).stdout, /1 of 1 jobs ok · only/);
  fs.rmSync(d, { recursive: true, force: true });
});
test('src/scripts/measure-machine.js --no-test: one table, then one JSON line with the numbers; it leaves nothing in the temp folder', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'measure-'));
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'src', 'scripts', 'measure-machine.js'), '--no-test', '--tmp', base], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const out = JSON.parse(r.stdout.trim().split(/\r?\n/).pop());
  for (const k of ['nodeStartMs', 'gitStartMs', 'shellStartMs', 'create2000FilesMs', 'copy2000FilesMs', 'liveNodeProcesses']) assert.equal(typeof out[k], 'number', k + ': ' + JSON.stringify(out));
  assert.ok(out.nodeStartMs > 0 && out.liveNodeProcesses >= 1, JSON.stringify(out)); assert.ok(!('testFileMs' in out), '--no-test runs no test file');
  assert.match(r.stdout, /^Machine measurement$/m); assert.deepEqual(fs.readdirSync(base), [], 'its temp folder is removed');
  fs.rmSync(base, { recursive: true, force: true });
});
