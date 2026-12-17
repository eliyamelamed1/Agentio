'use strict';
// Auto mode at the result: a green, reviewed result with its decision record closes the flow by STATE auto-ok (flow-approve.js result),
// with a receipt naming the user's pick of auto mode; anything else is refused with the reason, and STATE auto-stop "<why>" stops the
// flow loudly (one "CRITICAL for the user:" line). Plan mode keeps the user's own /flow ok; the engine closes no flow without a receipt.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs');
const HH = require('./helper');

/** A record written the way a separate agent writes it: the hooks see its agent id and type (strong mode). */
const agentWrite = (dir, rel, text, type) => {
  HH.L.guard('independence').record([{ dir, rel }], { tool_name: 'Write', agent_id: 'agent-' + type + '-1', agent_type: type, tool_input: { content: text } });
  fs.writeFileSync(dir + '/' + rel, text);
};
const strongCritic = (dir) => agentWrite(dir, '.flow/PLAN-CRITIC.md', 'Reviewer: definition-checker\nModel: test\nI did not write this.\nReviewed: plan ' + HH.L.planHash(dir) + '\n- no finding\n', 'definition-checker');
const strongReview = (dir) => agentWrite(dir, '.flow/REVIEW.md', 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: code ' + HH.L.treeHash(dir) + '\nRESULT: PASS\n', 'codebase-owner');

/** A feature flow at the explain stop in the mode the user typed (picked before the plan ok), its page built, green when `green`.
 *  Its critic and review are written by separate agents (strong mode), or by the main agent when `weak`. */
function atResult(mode, green, weak) {
  const d = HH.project(); HH.at(d, 'plan'); if (!weak) strongCritic(d); if (mode) HH.say(d, 'flow ' + mode);
  if (green !== false) fs.writeFileSync(d + '/green', '');
  fs.writeFileSync(d + '/.flow/explain.html', '<html>');
  HH.setState(d, { phase: 'explain', approvals: { plan: true, explain: false }, approvedPlan: HH.L.planHash(d), decision: { none: 'set by the test' }, reviewMode: weak ? 'weak' : 'strong' }); // the review gate keeps its mode
  require('../flow-seal').sealPlan(d, HH.state(d));
  HH.cli(d, 'verify');
  if (weak) HH.signedReview(d, 'RESULT: PASS\n'); else strongReview(d);
  return d;
}

test('auto-result: auto mode, green, review passed, decision kept -> STATE auto-ok closes the flow with a receipt naming auto mode', () => {
  const d = atResult('auto');
  const r = HH.cli(d, 'auto-ok');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /the result, by auto mode \(the user's pick\)/); assert.match(r.out, /Auto mode approved the result/);
  const s = HH.state(d);
  assert.equal(s.approvals.explain, true); assert.equal(s.active, false); assert.ok(s.done);
  assert.ok(s.receipts.explain && s.receipts.explain.by === 'auto', 'the explain receipt is kept, marked auto');
});

test('auto-result: a review the hooks saw with no agent id (weak mode) -> auto-ok refused', () => {
  const d = atResult('auto', true, true);
  const r = HH.cli(d, 'auto-ok'); assert.equal(r.code, 1); assert.match(r.err, /weak mode|separate agent/); assert.equal(HH.state(d).approvals.explain, false);
});

test('auto-result: retro\'s records change the code after the review (docs/retro, docs/flow-stats) -> auto-ok still closes on the review gate\'s strong pass', () => {
  const d = atResult('auto');
  fs.mkdirSync(d + '/docs/retro', { recursive: true }); fs.writeFileSync(d + '/docs/retro/x.md', '# Retro\n'); // as STATE decision writes it
  assert.equal(HH.cli(d, 'verify').code, 0); // retro is left only after a green run after its last record
  const r = HH.cli(d, 'auto-ok'); assert.equal(r.code, 0, r.err); assert.equal(HH.state(d).approvals.explain, true);
});

test('auto-result: an open review -> refused with the reason and the way on (fix, or auto-stop)', () => {
  const d = atResult('auto'); HH.setState(d, { reviewOpen: true, reviewRounds: 3 });
  fs.writeFileSync(d + '/.flow/explain.html', '<html>Review: still failing after 3 rounds');
  const r = HH.cli(d, 'auto-ok');
  assert.equal(r.code, 1); assert.match(r.err, /review/i); assert.match(r.err, /auto-stop/); assert.match(r.err, /2 retries/);
  const s = HH.state(d); assert.equal(s.approvals.explain, false); assert.equal(s.active, true);
});

test('auto-result: VERIFY red or missing -> refused', () => {
  const red = atResult('auto', false);
  let r = HH.cli(red, 'auto-ok'); assert.equal(r.code, 1); assert.match(r.err, /GREEN/); assert.match(r.err, /auto-stop/);
  assert.equal(HH.state(red).active, true);
  const gone = atResult('auto'); fs.rmSync(gone + '/.flow/VERIFY.md');
  r = HH.cli(gone, 'auto-ok'); assert.equal(r.code, 1); assert.match(r.err, /GREEN/); assert.equal(HH.state(gone).approvals.explain, false);
});

test('auto-result: a parked safety-list point refuses; any other parked point is listed for the PR body', () => {
  const at = new Date().toISOString();
  const safe = atResult('auto'); HH.setState(safe, { parked: [{ what: 'which colour the new button label should use', why: 'a product taste call', task: 'T1', at }] });
  let r = HH.cli(safe, 'auto-ok'); assert.equal(r.code, 0, r.err);
  assert.match(r.out, /PR body/); assert.match(r.out, /which colour the new button label should use/);
  const risky = atResult('auto'); HH.setState(risky, { parked: [{ what: 'the production API key for the mail service', why: 'only the owner holds it', task: 'T1', at }] });
  r = HH.cli(risky, 'auto-ok'); assert.equal(r.code, 1); assert.match(r.err, /a secret/); assert.match(r.err, /auto-stop/);
  assert.equal(HH.state(risky).active, true);
});

test('auto-result: Plan mode -> auto-ok at the result is refused; the user\'s /flow ok still closes it as before', () => {
  for (const mode of ['plan', null]) {
    const d = atResult(mode);
    const r = HH.cli(d, 'auto-ok'); assert.equal(r.code, 1, String(mode)); assert.match(r.err, /Plan mode/);
    assert.equal(HH.state(d).approvals.explain, false);
    const o = HH.say(d, '/flow ok'); assert.match(o.out, /The user approved the result\. The flow is closed\. Say so in one line\./);
    const s = HH.state(d); assert.equal(s.approvals.explain, true); assert.equal(s.active, false);
  }
});

test('auto-result: STATE auto-stop "<why>" stops the flow, keeps the why, and gives one critical line to post', () => {
  const d = atResult('auto'); HH.setState(d, { reviewOpen: true });
  const r = HH.cli(d, 'auto-stop', 'the review still fails after two retries');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^CRITICAL for the user: .*the review still fails after two retries/m);
  assert.match(r.out, /chat/); assert.match(r.out, /push/i); assert.match(r.out, /merge/);
  const s = HH.state(d); assert.equal(s.active, false); assert.ok(s.stopped); assert.equal(s.approvals.explain, false);
  assert.equal(s.autoStop.why, 'the review still fails after two retries'); assert.ok(s.autoStop.at);
  // Plan mode: no auto-stop; the user stops the flow.
  const p = atResult('plan'); const q = HH.cli(p, 'auto-stop', 'something went wrong here');
  assert.equal(q.code, 1); assert.equal(HH.state(p).active, true);
  // A why is required.
  const n = atResult('auto'); assert.equal(HH.cli(n, 'auto-stop').code, 1);
});

test('auto-result: the engine closes no flow without a receipt; an auto receipt counts only in auto mode with the user\'s pick', () => {
  const at = new Date().toISOString();
  const base = { active: false, done: at, approvals: { plan: true, explain: true } };
  assert.match(HH.L.closeProblem(Object.assign({}, base, { receipts: {} })), /0011/);
  assert.match(HH.L.closeProblem(Object.assign({}, base, { mode: 'plan' })), /0011/);
  const auto = { explain: { at, prompt: 'flow auto', by: 'auto' } };
  assert.match(HH.L.closeProblem(Object.assign({}, base, { receipts: auto })), /0011/, 'Plan mode: an auto receipt closes nothing');
  assert.match(HH.L.closeProblem(Object.assign({}, base, { mode: 'auto', receipts: auto })), /0011/, 'no receipt of the user\'s pick');
  assert.equal(HH.L.closeProblem(Object.assign({}, base, { mode: 'auto', receipts: Object.assign({ mode: { at, prompt: 'flow auto' } }, auto) })), null);
  assert.equal(HH.L.closeProblem(Object.assign({}, base, { receipts: { explain: { at, prompt: '/flow ok' } } })), null, 'the user\'s own ok, as before');
});

test('auto-result: in auto mode the result stop waits for no one and names auto-ok and auto-stop; Plan mode still stops', () => {
  const a = atResult('auto'); const out = HH.say(a, 'hello there').out;
  assert.match(out, /auto-ok/); assert.match(out, /auto-stop/); assert.doesNotMatch(out, /NEED YOU/);
  const p = atResult('plan'); const po = HH.say(p, 'hello there').out;
  assert.match(po, /NEED YOU/); assert.doesNotMatch(po, /auto-ok/);
});
