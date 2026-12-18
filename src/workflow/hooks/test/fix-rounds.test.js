'use strict';
// Red checks and failed reviews are fixed by the agent, not handed to the user (T6): up to 6 fix rounds for red checks, with the
// cause found by a fresh agent from round 3 on (.flow/DIAGNOSIS.md); up to 4 review rounds, then the flow goes on and the explain
// page leads with the open findings; a timed-out run is not a red round.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { project, hook, cli, state, setState, say, at, signedReview, fs } = require('./helper');
const stop = (d) => hook('flow-proof.js', d, { hook_event_name: 'Stop' });
const diagnose = (d) => fs.writeFileSync(d + '/.flow/DIAGNOSIS.md', '# Cause\ncheck.js exits 1 while the file `green` is missing.\n');
const slow = (d) => { fs.writeFileSync(d + '/slow.js', 'setTimeout(() => {}, 3000)'); fs.writeFileSync(d + '/.flow/config.json', JSON.stringify({ test: 'node slow.js', timeoutSec: 1 })); };

test('red stays red: rounds 1 and 2 as before; round 3 demands the cause and does not advance without it', () => {
  const d = project(); at(d, 'build');
  let r = stop(d); assert.equal(r.code, 2); assert.match(r.err, /round 1 of 6/); assert.equal(state(d).proofRounds, 1);
  r = stop(d); assert.equal(r.code, 2); assert.match(r.err, /round 2 of 6/); assert.equal(state(d).proofRounds, 2);
  for (let i = 0; i < 3; i++) {
    r = stop(d); assert.equal(r.code, 2, 'the stop stays blocked');
    assert.match(r.err, /spawn a fresh agent to find the cause and write it to \.flow\/DIAGNOSIS\.md, then fix/);
    assert.equal(state(d).proofRounds, 2, 'no round is counted without the diagnosis'); assert.ok(!state(d).needYou, 'nobody calls the user');
  }
});
test('a DIAGNOSIS.md older than the start of round 3 does not count', () => {
  const d = project(); at(d, 'build'); diagnose(d); const old = new Date(Date.now() - 3600e3); fs.utimesSync(d + '/.flow/DIAGNOSIS.md', old, old);
  stop(d); stop(d);
  let r = stop(d); assert.match(r.err, /DIAGNOSIS\.md/); assert.equal(state(d).proofRounds, 2);
  r = stop(d); assert.match(r.err, /DIAGNOSIS\.md/); assert.equal(state(d).proofRounds, 2, 'still the old file');
  diagnose(d); r = stop(d); assert.match(r.err, /round 3 of 6/); assert.equal(state(d).proofRounds, 3);
});
test('with the diagnosis the rounds go to 6; after round 6 still red, the call names the check and the diagnosis', () => {
  const d = project(); at(d, 'build'); stop(d); stop(d);
  assert.match(stop(d).err, /DIAGNOSIS\.md/); diagnose(d);
  for (let k = 3; k <= 6; k++) { const r = stop(d); assert.equal(r.code, 2); assert.match(r.err, new RegExp('round ' + k + ' of 6')); assert.equal(state(d).proofRounds, k); assert.ok(!state(d).needYou); }
  const r = stop(d); assert.equal(r.code, 2); assert.match(r.err, /Need you/);
  const need = state(d).needYou; assert.match(need, /6 fix rounds/); assert.match(need, /\btest\b/); assert.match(need, /npm test/); assert.match(need, /\.flow\/DIAGNOSIS\.md/);
  assert.equal(stop(d).code, 0, 'the turn that tells the user may end');
});
test('green resets the rounds and the diagnosis demand', () => {
  const d = project(); at(d, 'build'); stop(d); stop(d); stop(d); assert.ok(state(d).diagnoseSince);
  fs.writeFileSync(d + '/green', ''); assert.equal(stop(d).code, 0); assert.equal(state(d).proofRounds, 0); assert.ok(!state(d).diagnoseSince);
});
test('a review failing 4 times: no call to the user at any round; the 4th FAIL goes on to retro with the findings open', () => {
  const d = project(); at(d, 'review'); fs.writeFileSync(d + '/green', '');
  for (let i = 1; i <= 3; i++) {
    cli(d, 'verify'); signedReview(d, 'RESULT: FAIL\n## Fix\n- finding ' + i + '\n');
    const r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'build'); assert.equal(state(d).reviewRounds, i);
    assert.match(r.out, new RegExp('round ' + i + ' of 4')); assert.ok(!state(d).needYou, 'round ' + i + ': no call'); assert.ok(!state(d).reviewOpen);
    setState(d, { phase: 'review' });
  }
  cli(d, 'verify'); signedReview(d, 'RESULT: FAIL\n## Fix\n- finding 4\n');
  const r = cli(d, 'next'); assert.equal(r.code, 0, r.err);
  const s = state(d); assert.equal(s.phase, 'retro'); assert.equal(s.reviewOpen, true); assert.equal(s.reviewRounds, 4); assert.ok(!s.needYou, 'no call to the user');
  assert.match(s.reviewFindings, /\.flow\/REVIEW-4\.md$/); assert.ok(fs.existsSync(d + '/.flow/REVIEW-4.md'));
  assert.match(r.out, /REVIEW-4\.md/);
});
test('the user is never asked about a review: no "one more review round" on an answer', () => {
  const d = project(); at(d, 'retro', { reviewOpen: true, reviewRounds: 4, reviewFindings: '.flow/REVIEW-4.md' });
  const r = say(d, 'go on'); assert.doesNotMatch(r.out + r.err, /review round/i); assert.equal(state(d).reviewRounds, 4);
});
test('a timed-out run is not a red round; two in a row count as one', () => {
  const d = project(); at(d, 'build'); slow(d);
  let r = stop(d); assert.equal(r.code, 2); assert.match(r.err, /timed out/i); assert.equal(state(d).proofRounds || 0, 0, 'one timeout: no round');
  r = stop(d); assert.equal(r.code, 2); assert.equal(state(d).proofRounds, 1, 'two in a row: one round');
  r = stop(d); assert.equal(state(d).proofRounds, 1, 'the next timeout starts a new pair');
});
test('STATE red: a run that timed out is not recorded as red', () => {
  const d = project(); at(d, 'tests'); fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/src/_tests/login.test.js', ''); slow(d);
  const r = cli(d, 'red'); assert.notEqual(r.code, 0); assert.match(r.err, /timed out, not recorded: run it again or narrow the test/);
  assert.equal(state(d).tasks[0].redSeen, false); assert.equal(state(d).tasks[0].locked, false);
});
const FX = path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures', 'explain.json');
const buildExplain = (d, left) => {
  const x = JSON.parse(fs.readFileSync(FX, 'utf8')); x.review.left = left; fs.writeFileSync(d + '/.flow/explain.json', JSON.stringify(x));
  const r = cp.spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'skills', 'flow', 'build-page.js'), 'explain', '--dir', d], { encoding: 'utf8', env: process.env });
  let html = ''; try { html = fs.readFileSync(d + '/.flow/explain.html', 'utf8'); } catch (e) { /* not built */ }
  return { code: r.status, err: r.stderr, html };
};
test('PAGE explain: an open review refuses an empty review.left, and the page leads with "Review: still failing after 4 rounds"', () => {
  const d = project(); at(d, 'explain', { reviewOpen: true, reviewRounds: 4, reviewFindings: '.flow/REVIEW-4.md' }); fs.rmSync(d + '/.flow/explain.html');
  let r = buildExplain(d, []); assert.equal(r.code, 1); assert.match(r.err, /review\.left/); assert.match(r.err, /REVIEW-4\.md/); assert.equal(fs.existsSync(d + '/.flow/explain.html'), false);
  r = buildExplain(d, [{ finding: 'The lock count is not reset after a good login', why: 'still failing after 4 review rounds' }]); assert.equal(r.code, 0, r.err);
  assert.match(r.html, /var NOTE="Review: still failing after 4 rounds/, 'the first line of the page');
  assert.match(r.html, /var X=\[\{"id":"rev"/, 'the review item comes first');
});
test('a closed review: the explain page is as before', () => {
  const d = project(); at(d, 'explain'); const r = buildExplain(d, []); assert.equal(r.code, 0, r.err); assert.doesNotMatch(require('../../skills/flow/test/live-page.js').withoutLook(r.html), /still failing/); // the live look's word list names it
});
test('an ok on an explain page built before the open findings led it approves nothing', () => {
  const d = project(); at(d, 'explain', { reviewOpen: true, reviewRounds: 4, reviewFindings: '.flow/REVIEW-4.md' });
  const r = say(d, '/flow ok'); assert.equal(state(d).approvals.explain, false); assert.match(r.out, /Review: still failing after 4 rounds/);
});
