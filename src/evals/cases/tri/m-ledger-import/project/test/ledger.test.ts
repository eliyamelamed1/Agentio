import assert from 'node:assert/strict';
import { test } from 'node:test';
import { balance, formatAgorot } from '../src/ledger.ts';

test('formats agorot as shekels', () => {
  assert.equal(formatAgorot(123456), '1234.56');
  assert.equal(formatAgorot(-5), '-0.05');
});

test('balance sums the amounts', () => {
  assert.equal(balance([{ date: '2026-01-01', description: 'x', category: 'food', amountAgorot: -250 }, { date: '2026-01-02', description: 'y', category: 'pay', amountAgorot: 1000 }]), 750);
});
