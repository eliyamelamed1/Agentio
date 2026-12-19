import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cartTotal } from '../src/cart.ts';

test('one item, no coupon: price plus VAT', () => {
  assert.equal(cartTotal([{ name: 'tea', price: 100, qty: 1 }]), 117);
});
