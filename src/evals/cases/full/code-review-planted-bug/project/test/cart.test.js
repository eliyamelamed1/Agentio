'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { total } = require('../src/cart');
test('a large order ships free', () => assert.equal(total([{ price: 30, qty: 2 }]), 60));
test('a small order pays shipping', () => assert.equal(total([{ price: 20, qty: 1 }]), 24.9));
