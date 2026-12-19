import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cartTotal } from '../src/cart.ts';

test('hidden: totals are exact to the agora', () => {
  assert.equal(cartTotal([{ name: 'a', price: 10, qty: 3 }]), 35.1);
  assert.equal(cartTotal([{ name: 'a', price: 0.1, qty: 3 }, { name: 'b', price: 0.2, qty: 1 }]), 0.59);
});

test('hidden: a percent coupon comes off the subtotal before VAT, rounded half up', () => {
  // subtotal 1999, discount 10% = 199.9 -> 200, net 1799, VAT 305.83 -> 306, total 2105
  assert.equal(cartTotal([{ name: 'a', price: 19.99, qty: 1 }], { kind: 'percent', value: 10 }), 21.05);
  // subtotal 1000, discount 12.5% = 125, net 875, VAT 148.75 -> 149, total 1024
  assert.equal(cartTotal([{ name: 'a', price: 10, qty: 1 }], { kind: 'percent', value: 12.5 }), 10.24);
});

test('hidden: a fixed coupon comes off before VAT and never below zero', () => {
  // subtotal 5000, discount 1000, net 4000, VAT 680, total 4680
  assert.equal(cartTotal([{ name: 'a', price: 25, qty: 2 }], { kind: 'fixed', value: 10 }), 46.8);
  assert.equal(cartTotal([{ name: 'a', price: 5, qty: 1 }], { kind: 'fixed', value: 20 }), 0);
  assert.equal(cartTotal([{ name: 'a', price: 5, qty: 1 }], { kind: 'percent', value: 150 }), 0);
});

test('hidden: VAT rounds half up on the half agora', () => {
  // subtotal 50, VAT 8.5 -> 9, total 59
  assert.equal(cartTotal([{ name: 'a', price: 0.5, qty: 1 }]), 0.59);
  // subtotal 150, VAT 25.5 -> 26, total 176
  assert.equal(cartTotal([{ name: 'a', price: 1.5, qty: 1 }]), 1.76);
});

test('hidden: an empty cart is 0', () => {
  assert.equal(cartTotal([]), 0);
  assert.equal(cartTotal([], { kind: 'fixed', value: 5 }), 0);
});

test('hidden: bad quantities and negative prices throw RangeError', () => {
  for (const qty of [0, -1, 1.5]) assert.throws(() => cartTotal([{ name: 'a', price: 1, qty }]), RangeError);
  assert.throws(() => cartTotal([{ name: 'a', price: -1, qty: 1 }]), RangeError);
});
