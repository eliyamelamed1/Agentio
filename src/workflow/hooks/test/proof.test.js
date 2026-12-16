'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { project, hook, state, at, fs } = require('./helper');
const stop = (d) => hook('flow-proof.js', d, { hook_event_name: 'Stop' });

test('no flow, or a phase before build: the stop goes through without running anything', () => {
  assert.equal(stop(project()).code, 0);
  const d = project(); at(d, 'tests'); assert.equal(stop(d).code, 0); assert.equal(fs.existsSync(d + '/.flow/VERIFY.md'), false);
});
test('red tests: a test fails in the build phase and the agent tries to stop → block the stop and return the failure', () => {
  const d = project(); at(d, 'build'); const r = stop(d);
  assert.equal(r.code, 2); assert.match(r.err, /test: FAIL/); assert.match(fs.readFileSync(d + '/.flow/VERIFY.md', 'utf8'), /RESULT: RED/);
  assert.equal(state(d).proofRounds, 1);
});
test('green: the stop goes through and VERIFY.md holds the real output', () => {
  const d = project(); at(d, 'build'); fs.writeFileSync(d + '/green', '');
  assert.equal(stop(d).code, 0); assert.match(fs.readFileSync(d + '/.flow/VERIFY.md', 'utf8'), /RESULT: GREEN/); assert.equal(state(d).proofRounds, 0);
});
test('after 6 red rounds (the cause in .flow/DIAGNOSIS.md from round 3) the agent may stop and the user is asked', () => {
  const d = project(); at(d, 'build'); assert.equal(stop(d).code, 2); assert.equal(stop(d).code, 2);
  assert.equal(stop(d).code, 2); fs.writeFileSync(d + '/.flow/DIAGNOSIS.md', 'the cause'); for (let i = 3; i <= 6; i++) assert.equal(stop(d).code, 2);
  const r = stop(d); assert.equal(r.code, 2); assert.match(r.err, /Need you/); assert.match(state(d).needYou, /tests are still red/i);
  assert.equal(stop(d).code, 0, 'the turn that tells the user may end');
});
test('a missing command is reported as not run, and nothing found at all is not green', () => {
  const d = project(); fs.writeFileSync(d + '/package.json', '{"name":"x"}'); at(d, 'build');
  const r = stop(d); assert.equal(r.code, 2); assert.match(state(d).needYou, /no test command/i); assert.equal(stop(d).code, 0);
});
test('typecheck and lint are run when the project has them', () => {
  const d = project({ scripts: { typecheck: 'node -e "process.exit(1)"', lint: 'node -e "0"' } }); at(d, 'build'); fs.writeFileSync(d + '/green', '');
  const r = stop(d); assert.equal(r.code, 2); assert.match(r.err, /typecheck: FAIL/); assert.doesNotMatch(r.err, /lint: FAIL/);
});
