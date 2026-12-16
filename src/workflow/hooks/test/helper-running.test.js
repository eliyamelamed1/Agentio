'use strict';
// T5: while a helper agent (a sub-agent) of this session is still working, a stop with red checks counts no red round.
// More cases (the limits, two helpers, the launcher, the installer): helper-running-more.test.js.
const test = require('node:test'); const assert = require('node:assert');
const { project, hook, state, at } = require('./helper');
const stop = (d, session) => hook('flow-proof.js', d, { hook_event_name: 'Stop', session_id: session });
const helper = (d, session, event) => { const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); delete env.FLOW_HOOK; require('../../../../test/inproc.js').spawnSync(process.execPath, [require('path').join(__dirname, '..', '..', '..', 'guards', 'launch.js'), event], { input: JSON.stringify({ cwd: d, hook_event_name: event, session_id: session, agent_id: 'helper-1', agent_type: 'builder' }), encoding: 'utf8', env }); };

test('red checks while a helper runs: the stop goes through and no round is counted', () => {
  const d = project(); at(d, 'build');
  helper(d, 's-running', 'SubagentStart');
  const r = stop(d, 's-running');
  assert.equal(r.code, 0);
  assert.match(r.out, /a helper agent is still working: no round counted/i);
  assert.equal(state(d).proofRounds || 0, 0);
});

test('the helper ended: the next red stop counts a round as before', () => {
  const d = project(); at(d, 'build');
  helper(d, 's-ended', 'SubagentStart');
  assert.equal(stop(d, 's-ended').code, 0);
  helper(d, 's-ended', 'SubagentStop');
  const r = stop(d, 's-ended');
  assert.equal(r.code, 2);
  assert.match(r.err, /round 1 of 6/);
  assert.equal(state(d).proofRounds, 1);
});
