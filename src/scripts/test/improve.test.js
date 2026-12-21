'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { propose } = require('../improve');
const base = { tasks: 10, byTier: { 0: 5, 1: 3, 2: 2 }, medianMinutes: 12, blocks: 3, tierGrew: 1 };
test('improve: nothing under the minimum, nothing when the numbers are fine', () => {
  assert.deepStrictEqual(propose({ ...base, tasks: 7, tierGrew: 7, blocks: 99 }), []);
  assert.deepStrictEqual(propose(base), []);
  assert.deepStrictEqual(propose(null), []);
});
test('improve: each rule fires over its limit, and every proposal predicts and says how it is checked', () => {
  const rules = (r) => propose(r).map((p) => p.rule).sort();
  assert.deepStrictEqual(rules({ ...base, tierGrew: 4 }), ['tier-grew']);
  assert.deepStrictEqual(rules({ ...base, blocks: 11 }), ['blocks']);
  assert.deepStrictEqual(rules({ ...base, byTier: { 2: 6 } }), ['tier-2-share']);
  for (const p of propose({ ...base, tierGrew: 4, blocks: 11, byTier: { 2: 6 } })) { assert.ok(p.predicts && p.check && p.title, p.rule); }
});
