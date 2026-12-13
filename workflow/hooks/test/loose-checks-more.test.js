'use strict';
// T4, beside the locked loose-checks.test.js: the strict way as today (the Stop hook runs the checks, red rounds count); the time limit
// (floor, 2 x the last green run, cap, the config wins, each rise recorded); a run that timed out runs once more; the red run of one
// task runs its own test files, else the full run; the result page never says green on a red tree; the engine's own records are left
// out of the verified tree; and the last step of the locked case as the design has it: at the result page only the final approval waits.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, L, project, hook, cli, state, setState, say, at, signedReview, TASKS } = require('./helper');
const LO = require('../flow-loose'); const LC = require('../flow-loose-checks'); const H = require('../flow-home');
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
const BUILD = path.join(HOOKS, '..', 'skills', 'flow', 'build-page.js');
const FX = path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures', 'explain.json');
const unset = () => fs.rmSync(LO.file(), { force: true });
/** A flow at `phase` (both tasks red), the loose way when `loose`; its test command leaves a mark each time it runs, red until `green`. */
function flowAt(phase, loose, patch) {
  unset(); const d = project(); fs.writeFileSync(d + '/check.js', "require('fs').appendFileSync('ran', 'x'); process.exit(require('fs').existsSync('green') ? 0 : 1)");
  if (loose) assert.match(say(d, 'flow trust').out, /the loose way/);
  at(d, phase, patch); setState(d, { tasks: TASKS.map((t) => Object.assign({}, t, { redSeen: true })) });
  return d;
}
const page = (d, patch) => {
  const x = JSON.parse(fs.readFileSync(FX, 'utf8')); x.parked = (state(d).parked || []).map((p) => ({ what: p.what, why: p.why })); if (patch) patch(x);
  fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(x)); fs.rmSync(d + '/.flow/explain.html', { force: true });
  const b = cp.spawnSync(process.execPath, [BUILD, 'explain', '--dir', d], { encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }) });
  let html = ''; try { html = fs.readFileSync(d + '/.flow/explain.html', 'utf8'); } catch (e) { /* not built */ }
  const m = /^var NOTE=(.*);$/m.exec(html); return { code: b.status, err: b.stderr, NOTE: m ? JSON.parse(m[1]) : null };
};
/** The red full runs at the gates up to the fix limit, from verify: the flow is in review after them. */
function redToLimit(d) {
  let r = null; for (let i = 0; i <= L.FIX_ROUNDS; i++) { cli(d, 'verify'); r = cli(d, 'next'); if (r.code === 0) break; }
  assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'review');
}

test('the strict way as today: a turn that ends on red runs the checks and counts a red round', () => {
  const d = flowAt('build', false);
  const r = hook('flow-proof.js', d, { hook_event_name: 'Stop', session_id: 's-strict' }); assert.equal(r.code, 2, 'the stop is blocked on red');
  assert.ok(fs.existsSync(d + '/ran'), 'the checks ran at the turn end'); assert.equal(state(d).proofRounds, 1, 'one red round');
  for (const s of ['verify', 'simplify']) { const e = flowAt(s, false); cli(e, 'verify'); assert.notEqual(cli(e, 'next').code, 0, s + ': red never leaves the step in the strict way'); assert.ok(!state(e).testsRed); }
});

test('the time limit: floor 240 s, 2 x the last green run, cap 900 s; the config wins; each rise recorded and said', () => {
  assert.deepEqual([LC.engineSec(0), LC.engineSec(100000), LC.engineSec(200000), LC.engineSec(450000), LC.engineSec(2000000)], [240, 240, 400, 900, 900]);
  assert.deepEqual([LC.raised(240), LC.raised(480), LC.raised(900)], [480, 900, 900]);
  const d = flowAt('verify', true); const cfg = L.readConfig(d);
  assert.deepEqual(LC.limit(d, cfg), { sec: 240, config: false }, 'nothing kept yet: the floor');
  const st = state(d); const rises = LC.after(d, cfg, true, [{ ms: 300000 }, { ms: 1000 }]);
  assert.deepEqual(rises.map((x) => [x.from, x.to]), [[240, 600]], '2 x the longest command of the green run');
  const said = LC.said(d, st, { rises }); assert.match(said[0], /Time limit raised from 240 s to 600 s/);
  assert.equal(st.loosened.filter((x) => x.kind === 'time-limit').length, 1, 'the rise is recorded'); assert.match(st.loosened[0].detail, /raised from 240 s/);
  assert.equal(LC.limit(d, cfg).sec, 600, 'kept for the next run');
  assert.deepEqual(LC.after(d, cfg, true, [{ ms: 5000000 }]).map((x) => x.to), [900], 'never past the cap');
  assert.deepEqual(LC.after(d, cfg, false, [{ ms: 5000000 }]), [], 'a changed-files run or a red run sets nothing');
  fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ commands: { timeoutSec: 30 } }));
  assert.deepEqual(LC.limit(d, L.readConfig(d)), { sec: 30, config: true }, 'the config wins'); assert.deepEqual(LC.after(d, L.readConfig(d), true, [{ ms: 300000 }]), []);
});

test('a run that timed out runs once more with the limit raised; not under the config\'s limit, not past the cap, not when the Bash cap stopped it', () => {
  const d = flowAt('verify', true); const cfg = L.readConfig(d);
  const calls = []; const slowOnce = (cmd, dir, sec) => { calls.push(sec); return calls.length === 1 ? { cmd, ok: false, timedOut: true, ms: sec * 1000 } : { cmd, ok: true, timedOut: false, ms: 1000 }; };
  let r = LC.timed(d, cfg, 'node slow.js', slowOnce, () => Infinity);
  assert.deepEqual(calls, [240, 480], 'once more at 2 x'); assert.ok(r.ok); assert.equal(r.retried, 480); assert.deepEqual(r.rises.map((x) => [x.from, x.to]), [[240, 480]]);
  const st = state(d); assert.match(LC.said(d, st, { results: [r] })[0], /from 240 s to 480 s/); assert.equal(st.loosened[0].kind, 'time-limit');
  calls.length = 0; r = LC.timed(d, cfg, 'node slow.js', slowOnce, () => 570);
  assert.deepEqual(calls, [480, 570], 'a STATE command gives a run at most 570 s'); assert.ok(r.notes.some((n) => /at most 570 s/.test(n)), 'and says so');
  calls.length = 0; r = LC.timed(d, cfg, 'node slow.js', slowOnce, () => 300);
  assert.deepEqual(calls, [300], 'cut by the Bash cap: no rise, no second run'); assert.ok(!r.again && r.timedOut && r.cut === 300, 'counted as timed out (review 1, finding 4)'); assert.equal(LC.limit(d, cfg).sec, 900);
  calls.length = 0; r = LC.timed(d, cfg, 'node slow.js', slowOnce, () => Infinity); assert.deepEqual(calls, [900], 'at the cap: no second run'); assert.ok(r.timedOut);
  const red = state(d); red.gateRounds = 0; assert.match(LC.gate(d, red, { green: false, results: [Object.assign({ key: 'test' }, LC.timed(d, cfg, 'x', (c) => ({ cmd: c, ok: false, timedOut: true, ms: 1 }), () => 100))] }).join('\n'), /Red full run 1 of/);
  assert.equal(red.gateRounds, 1, 'a run the Bash cap cut is a red round: the next one is cut the same way');
  const e = flowAt('verify', true); const again = LC.timed(e, cfg, 'x', (c) => ({ cmd: c, ok: false, timedOut: true, ms: 1 }), ((n) => () => (n++ ? 100 : Infinity))(0));
  assert.ok(again.again, 'timed out at its limit, no time left for the raised one: run it again'); assert.equal(LC.limit(e, cfg).sec, 480, 'the raised limit is kept');
  const red2 = state(e); red2.gateRounds = 0; assert.match(LC.gate(e, red2, { green: false, results: [Object.assign({ key: 'test' }, again)] }).join('\n'), /not counted/); assert.equal(red2.gateRounds, 0, 'that one is no red round');
  fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ commands: { timeoutSec: 30 } }));
  calls.length = 0; r = LC.timed(d, L.readConfig(d), 'node slow.js', slowOnce, () => Infinity); assert.deepEqual(calls, [30], 'the config\'s limit: no retry'); assert.ok(r.timedOut);
});

test('the red run of one task: its own test files with the kit\'s runner or commands.testFile; else the full run, never a failure', () => {
  const d = project(); fs.writeFileSync(d + '/run-tests.js', '');
  assert.equal(LC.redCmd(d, { test: 'node run-tests.js' }, ['a.test.js', 'b.test.js']), 'node run-tests.js --only "a.test.js" && node run-tests.js --only "b.test.js"');
  assert.equal(LC.redCmd(d, { test: 'node run-tests.js', testFile: 'npx vitest run {files}' }, ['a.test.js']), 'npx vitest run "a.test.js"', 'testFile wins');
  assert.equal(LC.redCmd(d, { test: 'npm test' }, ['a.test.js']), 'npm test', 'no per-file command: the full run');
  assert.equal(LC.redCmd(project(), { test: 'node run-tests.js' }, ['a.test.js']), 'node run-tests.js', 'no runner file: the full run');
  for (const [runner, want] of [["require('fs').writeFileSync('args', process.argv.slice(2).join(' ')); process.exit(1)", '--only src/_tests/login.test.js'], [null, '']]) {
    const e = project(); at(e, 'tests'); fs.mkdirSync(e + '/src/_tests', { recursive: true }); fs.writeFileSync(e + '/src/_tests/login.test.js', '// test\n');
    if (runner) { fs.writeFileSync(e + '/run-tests.js', runner); fs.writeFileSync(e + '/agentio.config.json', JSON.stringify({ commands: { test: 'node run-tests.js' } })); }
    const r = cli(e, 'red'); assert.equal(r.code, 0, r.err); assert.ok(state(e).tasks[0].redSeen);
    if (runner) assert.equal(fs.readFileSync(e + '/args', 'utf8'), want, 'one file'); else assert.ok(!fs.existsSync(e + '/args'));
  }
});

test('the result page never says green on a red tree; a green run later takes the point and the record back', () => {
  const d = flowAt('verify', true); redToLimit(d);
  assert.ok(state(d).testsRed); assert.equal(state(d).loosened.filter((x) => x.kind === 'tests-red').length, 1);
  let p = page(d, (x) => { x.summary.proof = ['All tests pass on the final code']; });
  assert.notEqual(p.code, 0, 'refused'); assert.match(p.err, /cannot say it passed/);
  p = page(d, (x) => { x.summary.proof = ['The full run is still red']; }); assert.equal(p.code, 0, p.err); assert.match(p.NOTE, /^Tests fail/);
  fs.writeFileSync(d + '/green', ''); assert.equal(cli(d, 'verify').code, 0);
  const s = state(d); assert.ok(!s.testsRed && !(s.parked || []).length && !s.loosened.some((x) => x.kind === 'tests-red'), 'taken back'); assert.ok(s.verified);
});

test('the engine\'s own records are left out of the verified tree in the loose way: retro needs no second full run after them', () => {
  for (const loose of [true, false]) {
    const d = flowAt('retro', loose); fs.writeFileSync(d + '/green', '');
    fs.writeFileSync(d + '/.flow/RETRO.md', '- one lesson\n'); assert.equal(cli(d, 'pace', '--none', 'a toy flow').code, 0);
    assert.equal(cli(d, 'verify').code, 0); assert.equal(cli(d, 'decision', '--none', 'nothing new was decided').code, 0);
    for (const rec of H.records(d)) { const f = d + '/' + rec + (/\.\w+$/.test(rec) ? '' : '/x.md'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'a record'); }
    const r = cli(d, 'next');
    if (loose) { assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'explain'); } else assert.match(r.err, /no green full run after the flow's records/);
    if (loose) { fs.writeFileSync(d + '/src-change.js', 'x'); assert.ok(!LC.sameTree(d, state(d)), 'any other file still counts'); }
  }
});

test('the loose way, red after the fix limit: at the result page no need waits and only the final approval waits (the locked case, corrected)', () => {
  const d = flowAt('verify', true); redToLimit(d); assert.ok(!state(d).needYou);
  signedReview(d, 'RESULT: PASS\n## Fix\n## Skipped\n'); assert.equal(cli(d, 'next').code, 0);
  fs.writeFileSync(d + '/.flow/RETRO.md', '- the tests stayed red\n');
  for (const args of [['decision', '--none', 'nothing new was decided'], ['pace', '--none', 'a toy flow']]) assert.equal(cli(d, ...args).code, 0, args[0]);
  cli(d, 'verify'); const r = cli(d, 'next'); assert.equal(r.code, 0, r.err);
  assert.equal(state(d).phase, 'explain'); const s = state(d);
  assert.ok(!s.needYou, 'at the result page: ' + s.needYou); assert.equal(L.waiting(s), L.stopWaiting(s), 'at the result page only the final approval waits');
  assert.match(L.waiting(s), /check the explain page/); unset();
});
