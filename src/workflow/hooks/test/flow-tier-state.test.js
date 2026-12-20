'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { project, cli, state, at, fs } = require('./helper');
const T = require('../flow-timeline');

test('STATE tier: prints the task tier and the reason from the rules, with no flow open', () => {
  const d = project(); const r = cli(d, 'tier', '4', 'no', 'yes');
  assert.equal(r.code, 0, r.err); assert.match(r.out, /Task tier 2/); assert.match(r.out, /4 files/);
});
test('STATE tier: risk gives tier 2 and a few steps in one file gives tier 1', () => {
  const d = project();
  assert.match(cli(d, 'tier', '1', 'yes', 'yes').out, /Task tier 2: risk/);
  assert.match(cli(d, 'tier', '1', 'no', 'yes', '3').out, /Task tier 1/);
  assert.match(cli(d, 'tier', '1', 'no', 'yes').out, /Task tier 0/);
});
test('STATE tier: risk and clear also take the words high, medium, low, clear and unclear', () => {
  const d = project();
  assert.match(cli(d, 'tier', '4', 'high', 'clear').out, /Task tier 2/);
  assert.match(cli(d, 'tier', '1', 'low', 'unclear').out, /Task tier 2: the task is not clear/);
  assert.match(cli(d, 'tier', '1', 'low', 'clear').out, /Task tier 0/);
});
test('start: --why with no --tier is refused', () => {
  const d = project(); const r = cli(d, 'start', 'bug', 'fix login', '--why', 'because');
  assert.notEqual(r.code, 0); assert.match(r.err, /--why goes with --tier/);
});
test('STATE tier: a bad input is refused with a usage line', () => {
  const d = project(); const r = cli(d, 'tier', 'many', 'no', 'yes');
  assert.notEqual(r.code, 0); assert.match(r.err, /usage: tier/);
  assert.notEqual(cli(d, 'tier', '1', 'maybe', 'yes').code, 0);
});
test('start --tier --why: saves the task tier and its reason in the state and the timeline, and keeps them out of the task text', () => {
  const d = project(); const r = cli(d, 'start', 'refactor', 'split the parser', '--tier', '2', '--why', '4 files, 3 or more');
  assert.equal(r.code, 0, r.err); const s = state(d);
  assert.equal(s.taskTier, 2); assert.equal(s.taskTierWhy, '4 files, 3 or more'); assert.equal(s.task, 'split the parser');
  const ev = T.read(d).find((e) => e.k === 'start'); assert.equal(ev.taskTier, 2); assert.equal(ev.taskTierWhy, '4 files, 3 or more');
});
test('start: with no --tier the flow opens as before and has no task tier', () => {
  const d = project(); assert.equal(cli(d, 'start', 'bug', 'fix login').code, 0);
  const s = state(d); assert.equal(s.taskTier, undefined); assert.equal(s.task, 'fix login');
});
test('start: a bad --tier value is refused and no flow opens', () => {
  const d = project(); const r = cli(d, 'start', 'bug', 'fix login', '--tier', '7');
  assert.notEqual(r.code, 0); assert.match(r.err, /--tier/); assert.ok(!fs.existsSync(d + '/.flow/state.json') || !state(d).active);
});
test('start: --why is read only inside start, so park keeps its own --why', () => {
  const d = project(); at(d, 'build');
  const r = cli(d, 'park', 'which colour the new button label should use', '--why', 'a product taste call for the owner');
  assert.equal(r.code, 0, r.err); assert.match(JSON.stringify(state(d).parked || state(d)), /a product taste call for the owner/);
});
test('the usage line names tier and the start flags', () => {
  const d = project(); at(d, 'build'); const r = cli(d, 'nonsense'); assert.match(r.err, /tier <files>/); assert.match(r.err, /--tier N --why/);
});
