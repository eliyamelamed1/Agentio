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

test('improve --archive: the latest report of each project is summed, then the same rules run over all projects', () => {
  const fs = require('fs'); const os = require('os'); const path = require('path'); const { combine, runArchive } = require('../improve');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-'));
  const line = (o) => JSON.stringify(Object.assign({ at: 'x', medianMinutes: 5 }, o));
  fs.writeFileSync(path.join(d, 'a.jsonl'), line({ tasks: 1, byTier: { 0: 1 }, blocks: 0, tierGrew: 0 }) + '\n' + line({ tasks: 6, byTier: { 2: 6 }, blocks: 1, tierGrew: 3 }) + '\n');
  fs.writeFileSync(path.join(d, 'b.jsonl'), line({ tasks: 4, byTier: { 2: 2, 0: 2 }, blocks: 0, tierGrew: 1 }) + '\n');
  const r = combine(d); assert.deepStrictEqual([r.projects, r.tasks, r.tierGrew, r.byTier['2']], [2, 10, 4, 8]);
  assert.match(runArchive(d), /2 projects, 10 tasks[\s\S]*tier-grew[\s\S]*tier-2-share|2 projects, 10 tasks[\s\S]*Proposal/);
  fs.rmSync(d, { recursive: true, force: true });
});
