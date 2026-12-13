'use strict';
// Review round 2, security fixes: a replan that is only started does not turn off the red-checks rule at the Stop (only a ready
// replan, waiting for the user, may stop, once, with the red line); start and cancel leave a trace in the timeline. "your picks"
// counts only outside the "label: value" parts of the copied line. A test path owned by any locked task stays locked. The open-review
// banner names the findings file.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { project, cli, state, setState, say, at, fs, critic, page, TASKS, edit, hook } = require('./helper');
const T = require('../flow-timeline');
const stop = (d) => hook('flow-proof.js', d, { hook_event_name: 'Stop' });

const T3 = { id: 'T3', title: 'remember me', files: ['src/remember.js'], tests: ['src/_tests/remember.test.js'] };
function writePlan(dir, tasks) {
  fs.writeFileSync(dir + '/.flow/tasks.json', JSON.stringify(tasks));
  fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks: tasks.map((t) => ({ id: t.id, files: t.files.concat(t.tests) })) }));
}
/** Build, checks red (no `green` file): T1 ran red and is locked, T2 is current. */
function building() {
  const d = project(); at(d, 'build');
  fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/src/_tests/login.test.js', 'red');
  const s = state(d); s.tasks[0].redSeen = true; s.tasks[0].locked = true; s.tasks[0].redAt = new Date().toISOString();
  setState(d, { tasks: s.tasks, current: 'T2' });
  return d;
}

// ---- A. replan and the Stop proof ----
test('replan only started, checks red: the stop is blocked with the red message and a round is counted', () => {
  const d = building(); assert.equal(cli(d, 'replan', '--start').code, 0);
  const r = stop(d); assert.equal(r.code, 2); assert.match(r.err, /checks are red \(round 1 of/); assert.equal(state(d).proofRounds, 1);
  assert.equal(stop(d).code, 2, 'every stop, not only the first'); assert.equal(state(d).proofRounds, 2);
});
test('replan ready (waits for the user), checks red: the stop passes only after the red line, and no round is counted', () => {
  const d = building(); setState(d, { redNoted: true }); // an earlier question's note does not carry over to this stop
  assert.equal(cli(d, 'replan', '--start').code, 0); writePlan(d, TASKS.concat(T3)); page(d); critic(d);
  assert.equal(cli(d, 'replan').code, 0); assert.equal(state(d).replan.ready, true);
  const r = stop(d); assert.equal(r.code, 2); assert.match(r.err, /tests red, see \.flow\/VERIFY\.md/);
  assert.equal(state(d).proofRounds || 0, 0);
  assert.equal(stop(d).code, 0, 'said once: the turn that asks the user may end');
});
test('replan --start and --cancel each leave an event in the timeline', () => {
  const d = building();
  assert.equal(cli(d, 'replan', '--start').code, 0); assert.equal(cli(d, 'replan', '--cancel').code, 0);
  const ks = T.read(d).map((e) => e.k);
  assert.ok(ks.includes('replan-start'), ks.join(',')); assert.ok(ks.includes('replan-cancel'), ks.join(','));
  assert.ok(ks.lastIndexOf('replan-cancel') > ks.lastIndexOf('replan-start'));
});

// ---- B. "your picks" outside the label: value parts only ----
test('questions: "Your picks" as a label in the copied line does not answer an open question', () => {
  const asked = () => { const d = project(); cli(d, 'start', 'feature', 'x'); fs.writeFileSync(d + '/.flow/questions.html', '<html>'); assert.equal(cli(d, 'asked').code, 0); return d; };
  for (const words of ['Read-back: right · Scope: NOT ANSWERED · Your picks: Fast', 'Read-back: right · Scope: NOT ANSWERED · Speed: Go with your  picks']) {
    const d = asked(); const r = say(d, words);
    assert.match(r.out, /ask those again/, words); assert.equal(state(d).answered, false, words);
  }
  for (const words of ['your picks please', 'Your  picks.', 'Read-back: right · Scope: NOT ANSWERED · your picks']) {
    const d = asked(); const r = say(d, words);
    assert.match(r.out, /pick of every question/, words); assert.equal(state(d).answered, true, words);
  }
});

// ---- E. a test path that any locked task owns stays locked ----
test('guard: a test owned by a locked task is blocked even when an unlocked task that also names it comes first', () => {
  const d = project(); at(d, 'build');
  fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/src/_tests/login.test.js', 'red');
  const now = new Date().toISOString();
  setState(d, { current: 'T1', tasks: [
    { id: 'T1', title: 'new', files: ['src/logout.js'], tests: ['src/_tests/*.test.js'], redSeen: false, locked: false },
    { id: 'T2', title: 'login', files: ['src/login.js'], tests: ['src/_tests/login.test.js'], redSeen: true, locked: true, redAt: now }] });
  const r = edit(d, 'src/_tests/login.test.js'); assert.equal(r.code, 2); assert.match(r.err, /is locked: it already ran red for T2/);
});

// ---- F. the open-review banner names the findings file ----
test('PAGE explain: the "still failing" banner names the findings file', () => {
  const d = project(); at(d, 'explain', { reviewOpen: true, reviewRounds: 4, reviewFindings: '.flow/REVIEW-4.md' }); fs.rmSync(d + '/.flow/explain.html');
  const x = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures', 'explain.json'), 'utf8'));
  x.review.left = [{ finding: 'The lock count is not reset', why: 'still failing after 4 review rounds' }]; fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(x));
  const r = cp.spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'skills', 'flow', 'build-page.js'), 'explain', '--dir', d], { encoding: 'utf8', env: process.env });
  assert.equal(r.status, 0, r.stderr);
  assert.match(fs.readFileSync(d + '/.flow/explain.html', 'utf8'), /var NOTE="Review: still failing after 4 rounds[^"]*\.flow\/REVIEW-4\.md/);
});
