'use strict';
// T4, tests at fixed points: in the loose way a turn that ends on red runs no check and counts no round; tests still red after the
// fix limit at the gates are kept for the end, the flow goes on, and the result page leads with the failure.
// More cases (the strict way as today, the time limit, the retry after a timeout, the red run of one task, the page never green on red,
// the engine's records out of the verified hash): loose-checks-more.test.js.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, L, project, hook, cli, state, setState, say, at, signedReview, TASKS } = require('./helper');
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
const BUILD = path.join(HOOKS, '..', 'skills', 'flow', 'build-page.js');
const FX = path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures', 'explain.json');
/** A loose flow at `phase`, both tasks red; its test command leaves a mark each time it runs, and is red (no file `green`). */
function loose(phase) {
  const d = project(); fs.writeFileSync(d + '/check.js', "require('fs').appendFileSync('ran', 'x'); process.exit(require('fs').existsSync('green') ? 0 : 1)");
  assert.match(say(d, 'flow trust').out, /the loose way/);
  at(d, phase); setState(d, { tasks: TASKS.map((t) => Object.assign({}, t, { redSeen: true })) });
  return d;
}
const nothingWaits = (d, step) => { const s = state(d); assert.ok(!s.needYou, step + ': ' + s.needYou); assert.equal(L.waiting(s), null, step); };

test('the loose way: a turn that ends on red runs no check and counts no red round; nothing calls the user', () => {
  const d = loose('build');
  for (let i = 0; i < 3; i++) {
    const r = hook('flow-proof.js', d, { hook_event_name: 'Stop', session_id: 's-checks' }); assert.equal(r.code, 0, 'the turn ends: ' + r.err);
  }
  assert.ok(!fs.existsSync(d + '/ran'), 'no check ran at the turn end');
  assert.equal(state(d).proofRounds || 0, 0, 'no red round counted'); nothingWaits(d, 'after the stops');
});

test('the loose way: tests still red after the fix limit at the gates: kept for the end, the flow reaches the result page, which leads with the failure', () => {
  const d = loose('verify');
  let r = null;
  for (let i = 0; i <= L.FIX_ROUNDS; i++) { cli(d, 'verify'); nothingWaits(d, 'red run ' + (i + 1)); r = cli(d, 'next'); if (r.code === 0) break; }
  assert.equal(r.code, 0, 'the flow goes on after the fix limit: ' + r.err); assert.equal(state(d).phase, 'review');
  assert.equal(state(d).verified, false, 'a red tree is never verified');
  signedReview(d, 'RESULT: PASS\n## Fix\n## Skipped\n'); r = cli(d, 'next'); assert.equal(r.code, 0, r.err);
  fs.writeFileSync(d + '/.flow/RETRO.md', '- the tests stayed red\n');
  for (const args of [['decision', '--none', 'nothing new was decided'], ['pace', '--none', 'a toy flow']]) assert.equal(cli(d, ...args).code, 0, args[0]);
  cli(d, 'verify'); r = cli(d, 'next'); assert.equal(r.code, 0, 'a red full run on the final code, then the result page: ' + r.err);
  assert.equal(state(d).phase, 'explain'); const s = state(d); assert.ok(!s.needYou, 'at the result page: ' + s.needYou); assert.equal(L.waiting(s), L.stopWaiting(s), 'at the result page only the final approval waits');
  const x = JSON.parse(fs.readFileSync(FX, 'utf8')); x.parked = (state(d).parked || []).map((p) => ({ what: p.what, why: p.why })); x.summary.proof = ['The full run is still red'];
  fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(x));
  const b = cp.spawnSync(process.execPath, [BUILD, 'explain', '--dir', d], { encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }) }); assert.equal(b.status, 0, b.stderr);
  const NOTE = JSON.parse(/^var NOTE=(.*);$/m.exec(fs.readFileSync(d + '/.flow/explain.html', 'utf8'))[1]);
  assert.match(NOTE, /^Tests fail/, 'the page leads with the failure: ' + NOTE);
});
