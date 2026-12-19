import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PlanError } from '../src/plan.ts';

test('a PlanError carries its line', () => {
  const e = new PlanError('bad', 3);
  assert.equal(e.line, 3);
  assert.ok(e instanceof Error);
});
