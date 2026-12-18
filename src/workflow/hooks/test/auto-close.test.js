'use strict';
// Auto closes by itself (issues 125 and 128): at the result stop of an Auto flow, a file kept "to add" that the final work never needed
// is dropped by the engine and listed, never a /flow drop typed by the owner; a kept owner-only file (the safety list) does not stop the
// close either: it is kept for the owner, and ship opens the pull request without auto-merge, naming it. Plan mode keeps the typed lines.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs');
const HH = require('./helper');

const agentWrite = (dir, rel, text, type) => {
  HH.L.guard('independence').record([{ dir, rel }], { tool_name: 'Write', agent_id: 'agent-' + type + '-1', agent_type: type, tool_input: { content: text } });
  fs.writeFileSync(dir + '/' + rel, text);
};
/** An Auto (or Plan) feature flow at the explain stop, green, reviewed by a separate agent, with files kept to add. */
function atResult(mode, keep) {
  const d = HH.project(); HH.at(d, 'plan');
  agentWrite(d, '.flow/PLAN-CRITIC.md', 'Reviewer: definition-checker\nModel: test\nI did not write this.\nReviewed: plan ' + HH.L.planHash(d) + '\n- no finding\n', 'definition-checker');
  HH.say(d, 'flow ' + mode);
  fs.writeFileSync(d + '/green', ''); fs.writeFileSync(d + '/.flow/explain.html', '<html>');
  HH.setState(d, { phase: 'explain', approvals: { plan: true, explain: false }, approvedPlan: HH.L.planHash(d), decision: { none: 'set by the test' }, reviewMode: 'strong', needAdd: keep });
  require('../flow-seal').sealPlan(d, HH.state(d));
  HH.cli(d, 'verify');
  agentWrite(d, '.flow/REVIEW.md', 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: code ' + HH.L.treeHash(d) + '\nRESULT: PASS\n', 'codebase-owner');
  HH.setState(d, { reviewed: require('../flow-approve').reviewed(d) });
  return d;
}

test('auto-close: a kept file the work never needed is dropped by the engine and listed; the flow closes with no typed line', () => {
  const d = atResult('auto', ['src/unused.js', 'docs/notes.md']);
  const r = HH.cli(d, 'auto-ok'); assert.equal(r.code, 0, r.err);
  const s = HH.state(d);
  assert.equal(s.approvals.explain, true); assert.deepEqual(s.needAdd || [], []);
  assert.deepEqual(s.autoDropped, ['src/unused.js', 'docs/notes.md']);
  assert.match(r.out, /Dropped by Auto \(the final work never needed them\): src\/unused\.js, docs\/notes\.md/);
});

test('auto-close: a kept owner-only file closes the flow too, kept for the owner: no auto-merge, named', () => {
  const d = atResult('auto', ['src/unused.js', '.github/workflows/x.yml']);
  const r = HH.cli(d, 'auto-ok'); assert.equal(r.code, 0, r.err);
  const s = HH.state(d);
  assert.equal(s.approvals.explain, true);
  assert.deepEqual(s.ownerWaits, ['.github/workflows/x.yml']); assert.deepEqual(s.autoDropped, ['src/unused.js']);
  assert.match(r.out, /Waits for the owner \(only the owner may change it\): \.github\/workflows\/x\.yml/);
});

test('auto-close: Plan mode keeps the typed lines (nothing dropped by the engine)', () => {
  const d = atResult('plan', ['src/unused.js']);
  const r = HH.say(d, '/flow ok');
  assert.doesNotMatch(r.out || '', /Dropped by Auto/);
  const s = HH.state(d);
  assert.equal(s.approvals.explain, false); assert.deepEqual(s.needAdd, ['src/unused.js']);
});
