'use strict';
// The hook files stay small: the home flow's kit-task check lives in flow-home.js (not flow-guard.js), every hook file stays under
// 300 lines, and the per-prompt reply-style line stays short while it still names the skill and its first rule.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path');
const { fs, L, at, state, setState, homeRepo } = require('./helper');
const SRC = path.resolve(__dirname, '..');
const H = require('../flow-home');

const T1 = { id: 'T1', title: 'adapter', files: ['factory/trackers/github.js', 'workflow/hooks/flow-lib.js'], tests: ['test/factory/github.test.js'], redSeen: true };
/** A home whose own flow is in build on T1, with its approved plan. */
function homeInBuild() {
  const w = homeRepo(); const h = w.home;
  at(h, 'build', { tasks: [T1], current: 'T1' });
  return { h, real: L.real(h) };
}
const item = (real, rel, extra) => Object.assign({ kind: 'path', abs: real + '/' + rel }, extra || {});

test('every hook file has fewer than 300 lines', () => {
  for (const f of fs.readdirSync(SRC).filter((x) => x.endsWith('.js')))
    assert.ok(fs.readFileSync(SRC + '/' + f, 'utf8').split('\n').length < 300, f + ' has 300 lines or more');
});
test('flow-home.js owns the home flow\'s kit-task check, and flow-guard.js calls it from there', () => {
  assert.equal(typeof H.homePlanFile, 'function', 'flow-home.js exports homePlanFile');
  const guard = fs.readFileSync(SRC + '/flow-guard.js', 'utf8');
  assert.doesNotMatch(guard, /function homePlanFile\b/, 'flow-guard.js no longer defines it');
  assert.match(guard, /H\.homePlanFile\(/, 'flow-guard.js uses the one in flow-home.js');
});
test('homePlanFile: a kit source named in the current task of the home\'s approved flow in tests or build is the task\'s; nothing else is', () => {
  const { h, real } = homeInBuild();
  const st = () => state(h);
  assert.equal(H.homePlanFile(real, st(), item(real, 'factory/trackers/github.js')), true, 'task file, build');
  assert.equal(H.homePlanFile(real, st(), item(real, 'workflow/hooks/flow-lib.js')), true, 'task file, build');
  assert.equal(H.homePlanFile(real, st(), item(real, 'factory/cards.js')), false, 'a kit source outside the task');
  assert.equal(H.homePlanFile(real, st(), item(real, 'factory', { folder: true })), false, 'a folder write is never a task file');
  assert.equal(H.homePlanFile(real, st(), item(real, 'factory/trackers/*.js', { glob: true })), false, 'a glob is never a task file');
  assert.equal(H.homePlanFile(real, null, item(real, 'factory/trackers/github.js')), false, 'no home flow');
  setState(h, { phase: 'tests' });
  assert.equal(H.homePlanFile(real, st(), item(real, 'factory/trackers/github.js')), true, 'task file, tests');
  setState(h, { phase: 'verify' });
  assert.equal(H.homePlanFile(real, st(), item(real, 'factory/trackers/github.js')), false, 'verify: locked');
  setState(h, { phase: 'build', approvals: { plan: false, explain: false } });
  assert.equal(H.homePlanFile(real, st(), item(real, 'factory/trackers/github.js')), false, 'no approved plan: locked');
});
test('the per-prompt reply-style line is at most 110 characters and still names the skill and "next action first"', () => {
  const m = /^const ADHD = '([^'\\]*)';$/m.exec(fs.readFileSync(SRC + '/flow-turn.js', 'utf8'));
  assert.ok(m, 'flow-turn.js defines the ADHD line as one plain string');
  assert.ok(m[1].length <= 110, 'the line has ' + m[1].length + ' characters: ' + m[1]);
  assert.match(m[1], /i-have-adhd\/SKILL\.md/, 'names the skill file');
  assert.match(m[1], /next action first/, 'names its first rule');
});
