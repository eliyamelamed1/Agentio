'use strict';
// Auto mode: after a fresh critic signs the plan, the agent approves it itself with STATE auto-ok (flow-approve.js). Plan mode keeps
// the user's /flow ok; auto-ok there, or with no signed critic of this plan, or with a stale page, approves nothing.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs');
const HH = require('./helper');

/** The plan critic's record, written the way a separate agent writes it: the hooks see its agent id and type (strong mode). */
const strongCritic = (dir) => {
  const text = 'Reviewer: definition-checker\nModel: test\nI did not write this.\nReviewed: plan ' + HH.L.planHash(dir) + '\n- no finding\n';
  HH.L.guard('independence').record([{ dir, rel: '.flow/PLAN-CRITIC.md' }], { tool_name: 'Write', agent_id: 'agent-critic-1', agent_type: 'definition-checker', tool_input: { content: text } });
  fs.writeFileSync(dir + '/.flow/PLAN-CRITIC.md', text);
};
/** A feature flow at the plan stop, its page built and its critic signed (by a separate agent unless weak), in the mode the user typed. */
function atPlan(mode, weak) { const d = HH.project(); HH.at(d, 'plan'); if (!weak) strongCritic(d); if (mode) HH.say(d, 'flow ' + mode); return d; }

test('auto-plan: auto mode and a signed critic -> STATE auto-ok approves the plan, with a receipt naming auto mode', () => {
  const d = atPlan('auto');
  const r = HH.cli(d, 'auto-ok');
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Auto mode approved the plan/); assert.match(r.out, /the plan, by auto mode \(the user's pick\)/); assert.match(r.out, /next/);
  const s = HH.state(d); assert.equal(s.approvals.plan, true); assert.equal(s.approvedPlan, HH.L.planHash(d));
  assert.ok(s.receipts.plan && s.receipts.plan.by === 'auto', 'the plan receipt is kept, marked auto');
  assert.match(HH.cli(d, 'status').out, /the plan, by auto mode \(the user's pick\)/);
  const n = HH.cli(d, 'next'); assert.equal(n.code, 0, n.err); assert.notEqual(HH.state(d).phase, 'plan');
});

test('auto-plan: Plan mode (picked or never picked) -> auto-ok is refused; wait for the user\'s /flow ok', () => {
  for (const mode of ['plan', null]) {
    const d = atPlan(mode);
    const r = HH.cli(d, 'auto-ok');
    assert.equal(r.code, 1, String(mode)); assert.match(r.err, /Plan mode/); assert.match(r.err, /\/flow ok/);
    assert.equal(HH.state(d).approvals.plan, false);
  }
});

test('auto-plan: auto mode with no signed critic of this plan, or a stale page -> refused with the reason', () => {
  const d1 = atPlan('auto'); fs.rmSync(d1 + '/.flow/PLAN-CRITIC.md');
  let r = HH.cli(d1, 'auto-ok'); assert.equal(r.code, 1); assert.match(r.err, /PLAN-CRITIC\.md is missing/); assert.equal(HH.state(d1).approvals.plan, false);
  // The plan changed and its page was rebuilt, but the critic signed the old one.
  const d2 = atPlan('auto'); const p = JSON.parse(fs.readFileSync(d2 + '/.flow/plan.json', 'utf8')); p.title = 'changed';
  fs.writeFileSync(d2 + '/.flow/plan.json', JSON.stringify(p)); HH.page(d2);
  r = HH.cli(d2, 'auto-ok'); assert.equal(r.code, 1); assert.match(r.err, /stale/); assert.equal(HH.state(d2).approvals.plan, false);
  // The critic signed the changed plan, but the page shows the old one.
  const d3 = atPlan('auto'); const q = JSON.parse(fs.readFileSync(d3 + '/.flow/plan.json', 'utf8')); q.title = 'changed';
  fs.writeFileSync(d3 + '/.flow/plan.json', JSON.stringify(q)); strongCritic(d3);
  r = HH.cli(d3, 'auto-ok'); assert.equal(r.code, 1); assert.match(r.err, /page was built/); assert.equal(HH.state(d3).approvals.plan, false);
  // No page at all.
  const d4 = atPlan('auto'); fs.rmSync(d4 + '/.flow/plan.html');
  r = HH.cli(d4, 'auto-ok'); assert.equal(r.code, 1); assert.match(r.err, /no plan page/); assert.equal(HH.state(d4).approvals.plan, false);
});

test('auto-plan: a critic the hooks saw with no agent id (weak mode) -> auto-ok refused; the user\'s /flow ok still approves', () => {
  const d = atPlan('auto', true);
  const r = HH.cli(d, 'auto-ok'); assert.equal(r.code, 1); assert.match(r.err, /strong mode/); assert.match(r.err, /separate agent/); assert.equal(HH.state(d).approvals.plan, false);
  const u = atPlan('plan', true); HH.say(u, '/flow ok'); assert.equal(HH.state(u).approvals.plan, true);
});

test('auto-plan: auto-ok outside the plan stop approves nothing', () => {
  const d = HH.project(); HH.at(d, 'build', { mode: 'auto' });
  const r = HH.cli(d, 'auto-ok'); assert.equal(r.code, 1); assert.match(r.err, /plan stop/);
});

test('auto-plan: /flow ok in Plan mode still approves the plan, as before', () => {
  const d = atPlan('plan');
  const r = HH.say(d, '/flow ok');
  assert.match(r.out, /The user approved the plan\. \.flow\/plan\.json and tasks\.json are now frozen\. Run: .* next/);
  assert.equal(HH.state(d).approvals.plan, true);
});

test('auto-plan: in auto mode the plan stop names STATE auto-ok and does not stop for the user; Plan mode still does', () => {
  const a = atPlan('auto');
  const out = HH.say(a, 'hello there').out;
  assert.match(out, /auto-ok/); assert.doesNotMatch(out, /NEED YOU/); assert.doesNotMatch(out, /Reply \/flow ok/);
  const s = { phase: 'plan', approvals: { plan: false }, mode: 'auto' };
  assert.equal(HH.L.stopWaiting(s), null); assert.equal(HH.L.waiting(s), null); assert.match(HH.L.autoStop(s), /STATE auto-ok/);
  const p = atPlan('plan');
  const po = HH.say(p, 'hello there').out;
  assert.match(po, /NEED YOU/); assert.match(po, /Reply \/flow ok/); assert.doesNotMatch(po, /auto-ok/);
  assert.equal(HH.L.autoStop({ phase: 'plan', approvals: { plan: false }, mode: 'plan' }), null);
});

// ---- review round 1 fixes (.flow/REVIEW.md) ----
test('auto-plan fix 5: auto-ok refuses a ready replan (a changed plan is the user\'s ok); in auto mode it is a user stop, the original plan is not', () => {
  const d = atPlan('auto'); assert.equal(HH.cli(d, 'auto-ok').code, 0);
  const L = HH.L; const before = HH.state(d);
  assert.equal(L.stopWaiting(before), null); assert.equal(L.autoStop(before), null);
  HH.setState(d, { phase: 'build', approvals: { plan: false, explain: false }, replan: { from: before.approvedPlan, ready: true, at: new Date().toISOString() } });
  const s = HH.state(d);
  assert.match(L.stopWaiting(s) || '', /changed plan/); assert.doesNotMatch(L.autoStop(s) || '', /auto-ok/);
  const r = HH.cli(d, 'auto-ok'); assert.equal(r.code, 1); assert.match(r.err, /changed plan/i); assert.match(r.err, /user's own \/flow ok/);
  assert.equal(HH.state(d).approvals.plan, false);
  const ps = HH.state(atPlan('auto')); // the original plan: unchanged
  assert.equal(L.stopWaiting(ps), null); assert.match(L.autoStop(ps), /STATE auto-ok/);
});

test('auto-plan fix 11: the plan gate names STATE auto-ok in auto mode, the user\'s /flow ok in plan mode; the unused lines is gone', () => {
  const a = atPlan('auto'); const n = HH.cli(a, 'next'); assert.equal(n.code, 1); assert.match(n.err, /STATE auto-ok/);
  const p = atPlan('plan'); const m = HH.cli(p, 'next'); assert.equal(m.code, 1); assert.match(m.err, /\/flow ok/); assert.doesNotMatch(m.err, /auto-ok/);
  assert.ok(!/const lines = \[\]/.test(fs.readFileSync(require('path').join(__dirname, '..', 'flow-approve.js'), 'utf8')));
});
