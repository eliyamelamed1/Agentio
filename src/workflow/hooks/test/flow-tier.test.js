'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { tierFor, FILE_THRESHOLD } = require('../flow-tier');

test('tierFor: one file, no risk, clear, one step is tier 0', () => {
  const r = tierFor({ files: 1, risk: false, clear: true }); assert.equal(r.tier, 0); assert.match(r.why, /\S/);
});
test('tierFor: two files with no risk is still tier 0', () => { assert.equal(tierFor({ files: 2, risk: false, clear: true }).tier, 0); });
test('tierFor: risk beats size: one file marked risky is tier 2 and the reason names the risk', () => {
  const r = tierFor({ files: 1, risk: true, clear: true }); assert.equal(r.tier, 2); assert.match(r.why, /risk/i);
});
test('tierFor: the file threshold gives tier 2 and the reason names the files', () => {
  const r = tierFor({ files: FILE_THRESHOLD, risk: false, clear: true }); assert.equal(r.tier, 2); assert.match(r.why, new RegExp(String(FILE_THRESHOLD)));
  assert.equal(tierFor({ files: FILE_THRESHOLD - 1, risk: false, clear: true }).tier, 0);
});
test('tierFor: an unclear task is tier 2', () => {
  const r = tierFor({ files: 1, risk: false, clear: false }); assert.equal(r.tier, 2); assert.match(r.why, /clear/i);
});
test('tierFor: a few steps in up to two files is tier 1', () => {
  assert.equal(tierFor({ files: 2, risk: false, clear: true, steps: 3 }).tier, 1);
  assert.equal(tierFor({ files: 2, risk: false, clear: true, steps: 1 }).tier, 0);
});
test('tierFor: the same input always gives the same answer', () => {
  const a = tierFor({ files: 4, risk: false, clear: true, steps: 2 }); const b = tierFor({ files: 4, risk: false, clear: true, steps: 2 });
  assert.deepEqual(a, b);
});
test('tierFor: a bad input is refused, never guessed', () => {
  assert.throws(() => tierFor({ files: -1, risk: false, clear: true }), /files/);
  assert.throws(() => tierFor({ files: 'x', risk: false, clear: true }), /files/);
  assert.throws(() => tierFor({ files: 1, risk: 'maybe', clear: true }), /risk/);
  assert.throws(() => tierFor({ files: 1, risk: false, clear: 'yes' }), /clear/);
});
