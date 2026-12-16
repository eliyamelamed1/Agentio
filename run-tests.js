#!/usr/bin/env node
'use strict';
// The kit's tests. Node 18+, Windows and Linux (no shell globs). Test FILES run in parallel, each in its own process with its own
// temp HOME (the helpers make one), at most 4 at once (fewer on fewer CPUs; --workers <n> or AGENTIO_TEST_WORKERS overrides).
//   node run-tests.js            full: every *.test.js under test/, workflow/ and each module's test/ folder, evals Level 1 (evals/check.js --compare), the
//                                guide page's freshness (scripts/guide.js --check). The gate: verify and before a push.
//   node run-tests.js --quick    while building: everything except the installed-kit layer (test/installed/) and evals Level 1
//   node run-tests.js --set windows  the files where Windows behaves differently (paths, shells, processes, the installer, hooks); pull
//                                requests run this on the Windows job, everything else runs the full set. Skips the evals/guide extras and any
//                                pure-logic file listed in NOT_WINDOWS, and prints how many.
//   node run-tests.js --set windows --changed [--base <ref>]  the intersection of the two (full --changed fallbacks keep the whole windows set)
//   node run-tests.js --changed [--base <ref>]  while building: only the tests that cover the files changed since <ref> (default:
//                                the merge-base with main) plus uncommitted ones (scripts/test-map.js says which and why); an
//                                unmapped change runs the full set and says why
// Output: one line per file as it finishes, then every failure in full, then the totals. Exit 1 when anything failed; a test file that
// ran no test counts as failed ("0 tests ran").
// Temp dirs: every test file runs with its own TMPDIR/TEMP/TMP (a fresh dir under the real temp dir), so every mkdtemp in the test, in its
// helpers and in the scripts it spawns lands there; the dir is removed when the file ends. A failed file keeps it only with
// AGENTIO_KEEP_TMP=1, and the kept path is printed. AGENTIO_OWN_TMP names it, so a file can check what it left there (test/tmp-record.js). (`node --test <file>` alone does not go through here and still leaves its dirs.)
//   node run-tests.js --part k/n  every n-th test file (k from 1): run the whole set in n parts, one at a time
//   node run-tests.js --only <file> [<file> ...]  these test files (one, or several in one run), no extras, with its own temp dir like every file: the way to run one test file while
//                                building (the guard blocks `node --test <file>` on a file that names a hook). Writes no times and marks nothing green.
// Each other run writes its times to os.tmpdir()/agentio-test-times.json (node src/scripts/test-times.js --last prints the slowest).
// Hook calls: the tests call the hooks, the launcher and flow-state.js of the sources inside the test process (test/inproc.js), not in a
// node process each. AGENTIO_TEST_SPAWN=1 node run-tests.js ... starts a real process for every one of them, as before; the installed-kit
// layer (test/installed/) always does, and workflow/hooks/test/inproc.test.js runs each command both ways and compares the answers.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = __dirname;
const SKIP = new Set(['node_modules', '.git', 'fixtures', 'vendor']);
// Files that cannot share the machine with others. Every file makes its own temp HOME, lock dir and ports, so the only reason is time:
// TIMING holds the tests that check a product time budget (launch: ms per hook event; seal: the per-prompt check on 2,000 files).
// The budgets are claims about the product, so they are never raised; instead those files (and their installed-tree run,
// test/installed/suites-timing.test.js) run one at a time AFTER the parallel pool, on an otherwise idle machine.
const TIMING = ['src/guards/test/launch.test.js', 'src/workflow/hooks/test/seal.test.js'];
const SERIAL = TIMING.concat(['test/installed/suites-timing.test.js']);
const QUICK_OUT = [/^test\/installed\//, /^src\/evals\/test\/(level1|gate)\.test\.js$/]; // the installed-kit e2e layer, evals Level 1 mechanics
// --set windows: the DEFAULT is to run a file; a file leaves the set only by being named here, with the reason it behaves the same on every OS
// (no path, shell, line-ending or process behaviour is under test; the temp dirs and spawned node/git it uses are plumbing). test/run-tests.test.js
// pins this list: every path exists, none mentions win32/platform, and a new test file is in the set until someone lists it here.
// Audited file by file (2026-12): none qualifies. Even the logic-heavy ones (factory cards/tracker/weekly/gates, evals, decisions, facts, guides,
// vendor, flow-stats, plan pages) go through helpers that make temp HOMEs, git repos and spawned node processes, so they stay in. An entry needs a
// reason AND must pass the guard in test/run-tests.test.js (no spawn/git/tmpdir/HOME/hooks/installer/CRLF, in the file or in a local helper it requires).
// What the windows set skips today is the evals Level 1 and guide-page jobs (Linux runs them); the real saving is --changed.
const NOT_WINDOWS = {};
const KEEP_TMP = process.env.AGENTIO_KEEP_TMP === '1';
const TIMES = path.join(os.tmpdir(), 'agentio-test-times.json');
const rel = (f) => path.relative(ROOT, f).replace(/\\/g, '/');
function find(dir, acc) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) find(p, acc); else if (e.name.endsWith('.test.js')) acc.push(p);
  }
  return acc;
}
const allFiles = () => require('./src/scripts/test-map').TEST_DIRS.reduce((acc, d) => find(path.join(ROOT, d), acc), []).sort(); // each module's test/ folder
const EVALS = { name: 'evals Level 1 (src/evals/check.js --compare)', args: [path.join(ROOT, 'src', 'evals', 'check.js'), '--compare', '--no-record'] };
const GUIDE = { name: 'guide page (src/scripts/guide.js --check)', args: [path.join(ROOT, 'src', 'scripts', 'guide.js'), '--check'] };
const inWindowsSet = (relPath) => !NOT_WINDOWS[relPath];
module.exports = { inWindowsSet, NOT_WINDOWS, allFiles, QUICK_OUT, SERIAL, TIMING };
if (require.main !== module) return;

const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const set = opt('--set');
if (set && set !== 'windows') { console.error('run-tests: unknown --set ' + set + ' (known: windows)'); process.exit(2); }
// --only: one file and nothing else. It never marks anything green: no times file (not the flow's verified state, not the push gate's
// record either: neither is written by this runner, only by flow-state.js verify and guards/prepush.js), and its summary says "only".
// Several files: a list after --only (up to the next --option), or --only again; they run in this one run, on its workers.
const only = []; argv.forEach((a, i) => { if (a === '--only') for (let j = i + 1; j < argv.length && !argv[j].startsWith('--'); j++) only.push(path.resolve(argv[j])); });
const mode = only.length ? 'only' : argv.includes('--quick') ? 'quick' : argv.includes('--changed') ? 'changed' : 'full';
const cpus = (os.availableParallelism ? os.availableParallelism() : os.cpus().length) || 1;
const workers = Math.max(1, Number(opt('--workers') || process.env.AGENTIO_TEST_WORKERS) || Math.min(4, cpus));
let files = allFiles(); let extra = [EVALS, GUIDE];
if (only.length) { files = Array.from(new Set(only)); extra = []; }
if (mode === 'quick') { files = files.filter((f) => !QUICK_OUT.some((re) => re.test(rel(f)))); extra = [GUIDE]; }
if (mode === 'changed') {
  const pick = require('./src/scripts/test-map').pick(ROOT, { base: opt('--base') });
  for (const l of pick.why) console.log(l);
  if (!pick.full) { files = pick.tests.map((t) => path.join(ROOT, t)); extra = pick.guide ? [GUIDE] : []; }
  if (!files.length && !extra.length) { console.log('Nothing to run.'); process.exit(0); }
}
let skipped = 0;
// --set windows --changed: the intersection. --changed that falls back to the full set (unmapped change, no base) leaves all of the windows set.
if (set === 'windows') {
  const n = files.length; files = files.filter((f) => inWindowsSet(rel(f))); skipped = n - files.length; extra = [];
  if (!files.length) { console.log('Nothing to run: no changed test is in the windows set.'); process.exit(0); }
}
// --part k/n (or AGENTIO_TEST_PART=k/n, which the push gate's `prepush.js --run --part k/n` sets): only every n-th test file,
// counted on the sorted names so the n parts together are the whole set whatever ran before; the extra jobs go with part 1.
const part = opt('--part') || process.env.AGENTIO_TEST_PART;
delete process.env.AGENTIO_TEST_PART; // never passed on: a test that runs the suite or the gate itself must see the whole set
if (part && mode !== 'only') {
  const m = /^(\d+)\/(\d+)$/.exec(part); const k = m ? Number(m[1]) : 0; const n = m ? Number(m[2]) : 0;
  if (!m || k < 1 || k > n) { console.error('run-tests: --part wants k/n with 1 <= k <= n, got ' + part); process.exit(2); }
  const names = files.map(rel).sort();
  files = files.filter((f) => names.indexOf(rel(f)) % n === k - 1); if (k !== 1) extra = [];
  console.log('Part ' + k + ' of ' + n + ': ' + files.length + ' test files.');
}
let last = {}; try { last = JSON.parse(fs.readFileSync(TIMES, 'utf8')).files || {}; } catch (e) { /* first run */ }
// Slowest first, so the long ones do not start last; the serial ones after the pool. TAP is asked for by name: num() and failures()
// read TAP, and Node 23+ prints its spec reporter by default even into a pipe (every file then counted "0 tests").
const jobs = files.map((f) => ({ name: rel(f), args: ['--test', '--test-reporter=tap', f], serial: SERIAL.includes(rel(f)) })).concat(extra.map((x) => Object.assign({ serial: false }, x)))
  .sort((a, b) => (last[b.name] || 30000) - (last[a.name] || 30000));
// One mechanics case cache for this run (evals/mechanics.js runShared): a case that passed on a byte-identical installed kit, with the same
// case and driving code, earlier in this run is not run again by another evals check. Made on first use, removed when the run ends.
const CASES = path.join(os.tmpdir(), 'agentio-evals-cases-' + require('crypto').randomBytes(6).toString('hex'));
// One V8 code cache for the run (NODE_COMPILE_CACHE, Node 22.1+; older Node ignores it): the thousands of hook processes the tests spawn
// compile the same files. Never for the SERIAL jobs: their time budgets are measured the way a user's hooks run. A cache the caller set
// is used as it is; ours is removed when the run ends.
const NCC = process.env.NODE_COMPILE_CACHE ? null : path.join(os.tmpdir(), 'agentio-ncc-' + require('crypto').randomBytes(6).toString('hex'));
const env = Object.assign({}, process.env, { AGENTIO_TEST: '1', AGENTIO_EVALS_CASE_CACHE: CASES }, NCC ? { NODE_COMPILE_CACHE: NCC } : {}); delete env.NODE_TEST_CONTEXT;
const t0 = Date.now(); const done = []; const fmt = (ms) => (ms / 1000).toFixed(1) + ' s';
const num = (out, k) => { const m = new RegExp('^# ' + k + ' (\\d+)\\s*$', 'gm'); let v = 0; let x; while ((x = m.exec(out))) v = Number(x[1]); return v; };
// A test job that ran no test proves nothing, so it is red ("0 tests ran"). Node reports a file with no test in it (an empty file, one that
// left before its first test) as ONE passing test named after the file itself, exit 0; a file with only empty suites as "# tests 0".
const flat = (s) => String(s).replace(/[\\/]/g, '').toLowerCase(); // TAP doubles a backslash; a drive letter's case is not kept
function ranNone(job, r) {
  if (job.args[0] !== '--test' || r.code !== 0) return false; if (r.tests === 0) return true;
  const m = /^ok 1 - (.+?)\s*$/m.exec(r.out); const f = job.args[job.args.length - 1];
  return r.tests === 1 && num(r.out, 'suites') === 0 && !!m && [f, path.relative(ROOT, f)].some((p) => flat(p) === flat(m[1])); // its full path, or the one from here
}
function runOne(job) {
  return new Promise((resolve) => {
    const start = Date.now(); let out = '';
    // Lower-case name (not mkdtemp's mixed case): a test may lower-case its temp path (guard-probes, as Windows hashes it) and must find it.
    let tmp = null; try { tmp = path.join(os.tmpdir(), 'agentio-t-' + require('crypto').randomBytes(6).toString('hex')); fs.mkdirSync(tmp); } catch (e) { tmp = null; /* run without a private temp dir */ }
    const jobEnv = Object.assign({}, env, tmp ? { TMPDIR: tmp, TEMP: tmp, TMP: tmp, AGENTIO_OWN_TMP: tmp } : {}); if (job.serial && NCC) delete jobEnv.NODE_COMPILE_CACHE;
    const child = cp.spawn(process.execPath, job.args, { cwd: ROOT, env: jobEnv });
    child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => {
      const r = { job, code, out, ms: Date.now() - start, tests: num(out, 'tests'), pass: num(out, 'pass'), fail: num(out, 'fail'), skipped: num(out, 'skipped') };
      r.none = ranNone(job, r); if (r.none) r.tests = r.pass = 0; const ok = code === 0 && !r.none; r.bad = !ok;
      if (tmp) { if (!ok && KEEP_TMP) console.log('  kept temp dir of ' + job.name + ': ' + tmp); else try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch (e) { console.log('  could not remove ' + tmp + ': ' + e.message); } }
      console.log((ok ? '✓ ' : '✗ ') + job.name + '  ' + (job.args[0] === '--test' ? (r.none ? '0 tests ran' : r.tests + ' tests' + (r.fail ? ', ' + r.fail + ' failed' : '') + (r.skipped ? ', ' + r.skipped + ' skipped' : '')) + '  ' : '') + fmt(r.ms));
      done.push(r); resolve();
    });
  });
}
async function pool(list, n) { const q = list.slice(); await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await runOne(q.shift()); })); }
/** The failing tests of one TAP output, each with its diagnostics block; a crash with no "not ok" line shows its last lines. */
function failures(r) {
  const lines = r.out.split(/\r?\n/); const keep = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\s*)not ok /.exec(lines[i]); if (!m) continue;
    keep.push(lines[i]); for (let j = i + 1; j < lines.length; j++) { keep.push(lines[j]); if (lines[j] === m[1] + '  ...') { i = j; break; } }
  }
  return keep.length ? keep.join('\n') : lines.slice(-40).join('\n');
}
(async () => {
  console.log('run-tests ' + mode + (set ? ' --set ' + set + ' (' + skipped + ' files skipped, evals and guide checks left to the Linux job)' : '') + ': ' + jobs.length + ' jobs, ' + workers + ' workers');
  await pool(jobs.filter((j) => !j.serial), workers);
  await pool(jobs.filter((j) => j.serial), 1);
  for (const d of [CASES, NCC].filter(Boolean)) try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch (e) { console.log('  could not remove ' + d + ': ' + e.message); }
  const bad = done.filter((r) => r.bad);
  for (const r of bad) console.log('\n===== FAILED: ' + r.job.name + ' (' + (r.none ? '0 tests ran' : 'exit ' + r.code) + ') =====\n' + (r.none ? 'No test ran in this file, so it proves nothing: it has no test, or it ended before its first one.' : r.job.args[0] === '--test' ? failures(r) : r.out.trim()));
  const sum = (k) => done.reduce((n, r) => n + r[k], 0);
  const wall = Date.now() - t0;
  if (mode !== 'only') try { fs.writeFileSync(TIMES, JSON.stringify({ mode, workers, wallMs: wall, files: Object.fromEntries(Object.entries(last).concat(done.map((r) => [r.job.name, r.ms]))) })); } catch (e) { /* only a convenience */ }
  console.log('\n# tests ' + sum('tests') + ' / pass ' + sum('pass') + ' / fail ' + sum('fail') + ' / skipped ' + sum('skipped') + ' · ' + (jobs.length - bad.length) + ' of ' + jobs.length + ' jobs ok · ' + mode + ' · ' + fmt(wall));
  process.exit(bad.length ? 1 : 0);
})();
