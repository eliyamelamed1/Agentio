'use strict';
const test = require('node:test'); const assert = require('node:assert'); const { add } = require('../src/math.js');
test('adds', () => assert.equal(add(2, 3), 5));
test('adds negatives', () => assert.equal(add(-2, -3), -5));
