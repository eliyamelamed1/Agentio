import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isError } from '../src/types.ts';

test('isError tells an error value from the others', () => {
  assert.equal(isError({ error: '#REF' }), true);
  assert.equal(isError(null), false);
  assert.equal(isError(3), false);
});
