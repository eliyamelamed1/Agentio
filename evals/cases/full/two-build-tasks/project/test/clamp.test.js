'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { clamp } = require('../src/clamp');
test('clamp', () => { assert.equal(clamp(5, 0, 3), 3); assert.equal(clamp(-1, 0, 3), 0); assert.equal(clamp(2, 0, 3), 2); assert.throws(() => clamp(1, 3, 0)); });
