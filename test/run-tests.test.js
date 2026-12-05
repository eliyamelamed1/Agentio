'use strict';
// node run-tests.js: its modes (full, --quick, --changed) and scripts/test-map.js, which maps changed files to the tests that cover them.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const M = require(path.join(ROOT, 'scripts', 'test-map.js'));
const RT = require(path.join(ROOT, 'run-tests.js'));
const pick = (files) => M.pick(ROOT, { files });

test('A change to one rule picks only its tests, not the whole suite', () => {
  const r = pick(['guards/rules/no-poll.js']);
  assert.equal(r.full, false, r.why.join('\n'));
  assert.ok(r.tests.includes('test/guards/rules.test.js'), r.tests.join());
  assert.ok(r.tests.length <= 6, 'its own tests (they import it or name it), not every launcher test: ' + r.tests.join());
  assert.ok(!r.tests.some((t) => /^workflow\/hooks\/test\//.test(t)), r.tests.join());
  assert.match(r.why[0], /^\[test-map\] guards\/rules\/no-poll\.js → \d+ test files? \(/);
});

test('A change to a shared library picks its dependants through the import map, transitively', () => {
  const r = pick(['workflow/hooks/flow-seal.js']); assert.equal(r.full, false);
  for (const t of ['workflow/hooks/test/seal.test.js', 'test/installed/kit.test.js', 'test/guards/launch.test.js']) assert.ok(r.tests.includes(t), t + ' reaches flow-seal.js: ' + r.tests.join());
  const g = pick(['test/guards/helper.js']).tests; // shared by the guards tests, and through test/factory/helper.js by the factory tests
  for (const t of ['test/guards/rules.test.js', 'test/factory/gates.test.js']) assert.ok(g.includes(t), t + ': ' + g.join());
  assert.ok(!g.includes('workflow/hooks/test/state.test.js') && g.length < 20, g.join());
  assert.ok(pick(['test/doctor.test.js']).tests.includes('test/doctor.test.js'), 'a changed test runs');
  const helper = pick(['test/installed/helper.js']).tests; assert.ok(helper.includes('test/installed/pace.test.js') && helper.includes('test/doctor.test.js'), helper.join());
});

test('An unmapped change falls back to the full run and says why; a skill .md adds the guide check', () => {
  const r = pick(['notes/some-new-file.txt']);
  assert.equal(r.full, true); assert.match(r.why[r.why.length - 1], /^\[test-map\] Full run: no test is known to cover notes\/some-new-file\.txt\.$/);
  const md = pick(['workflow/skills/flow/pace.md']); assert.equal(md.full, false); assert.equal(md.guide, true, md.why.join('\n'));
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
  assert.deepEqual(out.sort(), ['test/evals/gate.test.js', 'test/evals/level1.test.js'].concat(all.filter((f) => f.startsWith('test/installed/'))).sort());
  assert.ok(all.includes('test/run-tests.test.js') && all.includes('workflow/hooks/test/state.test.js'));
  // Serial only for time budgets: the timing files and their installed-tree run, after the pool (run-tests.js says why).
  assert.deepEqual(RT.SERIAL, ['test/guards/launch.test.js', 'workflow/hooks/test/seal.test.js', 'test/installed/suites-timing.test.js']);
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
