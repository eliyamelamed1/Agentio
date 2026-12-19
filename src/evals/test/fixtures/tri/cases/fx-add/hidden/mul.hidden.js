'use strict';
const test = require('node:test'); const assert = require('node:assert'); const m = require('../src/math.js');
test('multiplies', () => assert.equal(typeof m.mul === 'function' && m.mul(2, 3), 6));
