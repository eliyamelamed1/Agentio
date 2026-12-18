'use strict';
// A change after the review never stops an Auto flow for good (issue 128; owner's answer Q3, 18 Dec): a file put back exactly as it was
// reviewed clears by itself; a real change still goes back to a fresh review; a review that still fails after its last round closes the
// flow anyway, and ship opens the pull request without auto-merge, its findings first (the owner's look decides the merge).
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs');
const HH = require('./helper');

const agentWrite = (dir, rel, text, type) => {
  HH.L.guard('independence').record([{ dir, rel }], { tool_name: 'Write', agent_id: 'agent-' + type + '-1', agent_type: type, tool_input: { content: text } });
  fs.writeFileSync(dir + '/' + rel, text);
};
function atResult() {
  const d = HH.project(); HH.at(d, 'plan');
  agentWrite(d, '.flow/PLAN-CRITIC.md', 'Reviewer: definition-checker\nModel: test\nI did not write this.\nReviewed: plan ' + HH.L.planHash(d) + '\n- no finding\n', 'definition-checker');
  HH.say(d, 'flow auto');
  fs.writeFileSync(d + '/green', ''); fs.writeFileSync(d + '/.flow/explain.html', '<html>');
  HH.setState(d, { phase: 'explain', approvals: { plan: true, explain: false }, approvedPlan: HH.L.planHash(d), decision: { none: 'set by the test' }, reviewMode: 'strong' });
  require('../flow-seal').sealPlan(d, HH.state(d));
  HH.cli(d, 'verify');
  agentWrite(d, '.flow/REVIEW.md', 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: code ' + HH.L.treeHash(d) + '\nRESULT: PASS\n', 'codebase-owner');
  HH.setState(d, { reviewed: require('../flow-approve').reviewed(d) });
  return d;
}
const late = () => ({ kind: 'after-review', what: 'docs/INDEX.md', detail: 'changed in retro, after the last review: not reviewed', task: 'T1', phase: 'retro', at: new Date().toISOString() });

test('late change: a file put back exactly as reviewed clears by itself; the flow closes', () => {
  const d = atResult(); HH.setState(d, { loosened: [late()] }); // changed after the review, then put back: the project is as reviewed
  const r = HH.cli(d, 'auto-ok'); assert.equal(r.code, 0, r.err);
  assert.equal(HH.state(d).approvals.explain, true);
});

test('late change: a real change since the review still goes back to a fresh review', () => {
  const d = atResult(); HH.setState(d, { loosened: [late()] });
  fs.writeFileSync(d + '/src-late.js', 'module.exports = 2;\n');
  const r = HH.cli(d, 'auto-ok'); assert.equal(r.code, 1); assert.match(r.err, /review/);
  assert.equal(HH.state(d).approvals.explain, false);
});

test('late change: the review still failing after its last round closes the flow; the merge waits for the owner, findings first', () => {
  const d = atResult(); HH.setState(d, { reviewOpen: true, reviewRounds: 2, reviewFindings: '2 findings' });
  fs.writeFileSync(d + '/.flow/explain.html', '<html>Review: still failing after 2 rounds');
  const r = HH.cli(d, 'auto-ok'); assert.equal(r.code, 0, r.err);
  const s = HH.state(d); assert.equal(s.approvals.explain, true);
  assert.match(s.reviewWaits, /still fails after 2 rounds/);
  assert.match(r.out, /Waits for the owner: the review still fails after 2 rounds/);
});
