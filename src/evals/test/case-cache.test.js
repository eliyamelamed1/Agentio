'use strict';
// The mechanics case cache of one test run (evals/mechanics.js runShared; evals/check.js uses it only when AGENTIO_EVALS_CASE_CACHE is set,
// which run-tests.js does for its own run). A passing case is reused only when everything it runs on is byte-identical: a changed byte in
// an installed file, the explain fixture, the case, the driving code or the environment runs it again; a failing case is never stored.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, kitCopy, ROOT } = H;

const CODE = "const M=require(process.argv[1]+'/src/evals/mechanics.js');const c=JSON.parse(require('fs').readFileSync(process.argv[2],'utf8'));"
  + "const r=M.runShared([c],process.argv[3],process.argv[4]);process.stdout.write('\\nRESULT '+JSON.stringify({pass:r.pass,shared:r.shared,message:r.cases[0].message})+'\\n')";
/** One case through runShared: driver is the kit whose evals/mechanics.js drives it, kit the kit it installs. */
function run(driver, caseFile, kit, dir, extraEnv) {
  const r = H.cp.spawnSync(process.execPath, ['-e', CODE, driver, caseFile, kit, dir], { cwd: ROOT, encoding: 'utf8', env: H.env(extraEnv), maxBuffer: 64 * 1024 * 1024, timeout: 300000 });
  const m = /^RESULT (.+)$/m.exec(r.stdout || ''); assert.ok(m, 'no result: ' + r.stderr + r.stdout);
  return JSON.parse(m[1]);
}
const stored = (dir) => fs.readdirSync(dir).filter((f) => /^[0-9a-f]{40}\.json$/.test(f)).length;

test('A passing case is reused on a byte-identical install; any changed depended-on file, the case, the driver or the env runs it again', { timeout: 600000 }, () => {
  const dir = H.tmp('casecache-'); const caseFile = path.join(H.tmp('casecachecase-'), 'case.json');
  const c = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'evals', 'cases', 'mechanics', 'secret-write-blocked.json'), 'utf8')); fs.writeFileSync(caseFile, JSON.stringify(c));
  const kA = kitCopy();
  assert.deepEqual(run(ROOT, caseFile, kA, dir), { pass: 1, shared: 0, message: c.promise || '' }, 'first run: computed');
  assert.equal(stored(dir), 1, 'the pass is stored');
  assert.equal(run(ROOT, caseFile, kA, dir).shared, 1, 'the same kit again: reused');
  // Another copy, with files no install carries changed: the installed tree is the same bytes, so it is reused.
  const kB = kitCopy({ git: true }); fs.writeFileSync(kB + '/notes.txt', 'x\n'); fs.appendFileSync(kB + '/src/evals/baseline.json', '\n');
  assert.equal(run(ROOT, caseFile, kB, dir).shared, 1, 'a copy elsewhere with a non-installed change: reused');
  // An installed file's body changed (not even a checklist id): runs again, and passes.
  const kC = kitCopy(); fs.appendFileSync(kC + '/src/guides/testing/SKILL.md', '\nOne more plain sentence.\n');
  assert.deepEqual(run(ROOT, caseFile, kC, dir), { pass: 1, shared: 0, message: c.promise || '' }, 'an installed skill text changed: runs');
  // The weakened kit: really runs, fails by name, and the failure is never stored (so it runs again next time too).
  const kD = kitCopy(); fs.rmSync(kD + '/src/guards/rules/secrets.js'); const n = stored(dir);
  for (let i = 0; i < 2; i++) { const r = run(ROOT, caseFile, kD, dir); assert.equal(r.pass, 0, 'a kit without its secrets rule fails'); assert.equal(r.shared, 0); assert.match(r.message, /expected blocked by secrets/); }
  assert.equal(stored(dir), n, 'no failure stored');
  // The one file a step reads from the kit itself (the explain fixture).
  const kE = kitCopy(); fs.appendFileSync(kE + '/src/workflow/skills/flow/test/fixtures/explain.json', '\n');
  assert.equal(run(ROOT, caseFile, kE, dir).shared, 0, 'the explain fixture changed: runs');
  // The case itself.
  const caseFile2 = path.join(path.dirname(caseFile), 'case2.json'); fs.writeFileSync(caseFile2, JSON.stringify(Object.assign({}, c, { promise: (c.promise || '') + ' (changed)' })));
  assert.equal(run(ROOT, caseFile2, kA, dir).shared, 0, 'the case changed: runs');
  // The driving code: a module mechanics.js requires (test/installed/helper.js) changed by one comment; an unchanged copy elsewhere is reused.
  const kF = kitCopy(); fs.appendFileSync(kF + '/test/installed/helper.js', '\n// one more comment\n');
  assert.equal(run(kF, caseFile, kA, dir).shared, 0, 'the driver changed: runs');
  const kG = kitCopy(); assert.equal(run(kG, caseFile, kA, dir).shared, 1, 'the same driver bytes from another folder: reused');
  // The environment (but the per-process temp and home paths).
  assert.equal(run(ROOT, caseFile, kA, dir, { AGENTIO_CASE_CACHE_PROBE: '1' }).shared, 0, 'an extra environment variable: runs');
  assert.equal(run(ROOT, caseFile, kA, dir, { TMPDIR: H.tmp('casecachetmp-') }).shared, 1, 'another temp dir: reused');
});

test('Never on by default: check.js reads the cache folder only from AGENTIO_EVALS_CASE_CACHE, and only run-tests.js sets it', () => {
  const check = fs.readFileSync(path.join(ROOT, 'src', 'evals', 'check.js'), 'utf8');
  assert.match(check, /const shared = process\.env\.AGENTIO_NO_CACHE !== '1' && process\.env\.AGENTIO_EVALS_CASE_CACHE;/);
  assert.match(check, /shared \? M\.runShared\(cases\.mechanics, KIT, path\.resolve\(shared\)\) : M\.run\(cases\.mechanics, KIT\)/);
  const setters = []; const walk = (d) => { for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const p = d ? d + '/' + e.name : e.name; if (['.git', 'node_modules', '.claude', 'vendor'].includes(e.name)) continue; if (e.isDirectory()) walk(p); else if (/\.js$/.test(e.name) && p !== 'src/evals/test/case-cache.test.js' && /AGENTIO_EVALS_CASE_CACHE: /.test(fs.readFileSync(path.join(ROOT, p), 'utf8'))) setters.push(p); } };
  walk(''); assert.deepEqual(setters, ['run-tests.js']);
});
