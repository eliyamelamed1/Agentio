'use strict';
// The home's own flow builds the kit: the approved task's kit sources may change; the rest of the kit stays locked.
// And a stop during build runs only the changed tests, never the full suite.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path');
const { fs, at, setState, state, hook, project, homeRepo, hedit, hbash, L } = require('./helper');

function kitHome() {
  const w = homeRepo(); const h = w.home;
  for (const f of ['src/workflow/hooks/flow-guard.js', 'src/workflow/hooks/flow-lib.js', 'src/factory/cards.js', 'src/factory/trackers/jira.js', 'install.js', '.claude/hooks/flow-guard.js', '.claude/settings.json']) {
    fs.mkdirSync(path.dirname(h + '/' + f), { recursive: true }); fs.writeFileSync(h + '/' + f, '');
  }
  return w;
}
const T1 = { id: 'T1', title: 'adapter', files: ['src/factory/trackers/github.js', 'src/workflow/hooks/flow-lib.js'], tests: ['src/factory/test/github.test.js'], redSeen: true };

test('home flow in build: the current task\'s kit sources may change; other sources, the live copy and the installer stay locked', () => {
  const w = kitHome(); const h = w.home;
  at(h, 'build', { tasks: [T1], current: 'T1' });
  for (const f of ['src/factory/trackers/github.js', 'src/workflow/hooks/flow-lib.js'])
    assert.equal(hedit(h, h, h + '/' + f, 'Write').code, 0, 'task file: ' + f + ' ' + hedit(h, h, h + '/' + f, 'Write').err);
  for (const f of ['src/workflow/hooks/flow-guard.js', 'src/factory/cards.js', '.claude/hooks/flow-guard.js', '.claude/settings.json', 'install.js'])
    assert.equal(hedit(h, h, h + '/' + f, 'Write').code, 2, 'not the task\'s: ' + f);
  assert.equal(hbash(h, h, 'node install.js --home').code, 2, 'the installer stays locked');
  assert.equal(hbash(h, h, 'rm -rf factory').code, 2, 'a folder write is never a task file');
});
test('home flow in review, or with no approved plan: the kit sources stay locked (verify keeps the plan\'s files open)', () => {
  const w = kitHome(); const h = w.home;
  at(h, 'build', { tasks: [T1], current: 'T1' });
  setState(h, { phase: 'verify' });
  assert.equal(hedit(h, h, h + '/src/factory/trackers/github.js', 'Write').code, 0, 'verify: a plan file may change');
  setState(h, { phase: 'review' });
  assert.equal(hedit(h, h, h + '/src/factory/trackers/github.js', 'Write').code, 2, 'review: locked');
  setState(h, { phase: 'build', approvals: { plan: false, explain: false } });
  assert.equal(hedit(h, h, h + '/src/factory/trackers/github.js', 'Write').code, 2, 'no approved plan: locked');
});
test('a project\'s flow never unlocks the home\'s kit sources', () => {
  const w = kitHome(); const h = w.home;
  at(w.a, 'build', { tasks: [Object.assign({}, T1)], current: 'T1' });
  assert.equal(hedit(h, h, h + '/src/factory/trackers/github.js', 'Write').code, 2);
});
test('runChecks: changed uses testChanged when set, and says so; without it, the full test', () => {
  const d = project(); fs.mkdirSync(d + '/.flow', { recursive: true });
  fs.writeFileSync(d + '/.flow/config.json', JSON.stringify({ test: 'node -e "process.exit(1)"', testChanged: 'node -e ""' }));
  let c = L.runChecks(d, { changed: true }); assert.equal(c.green, true); assert.equal(c.changedOnly, true); assert.match(c.results[0].cmd, /-e ""/);
  c = L.runChecks(d); assert.equal(c.green, false); assert.equal(c.changedOnly, false);
  fs.writeFileSync(d + '/.flow/config.json', JSON.stringify({ test: 'node -e "process.exit(1)"' }));
  c = L.runChecks(d, { changed: true }); assert.equal(c.green, false, 'no testChanged: the full test runs'); assert.equal(c.changedOnly, false);
});
test('a stop in build runs the changed tests: green lets the stop go but does not count as verified', () => {
  const d = project(); at(d, 'build');
  fs.writeFileSync(d + '/.flow/config.json', JSON.stringify({ test: 'node -e "process.exit(1)"', testChanged: 'node -e ""' }));
  const r = hook('flow-proof.js', d, { hook_event_name: 'Stop' });
  assert.equal(r.code, 0, r.err); assert.notEqual(state(d).verified, true);
});
