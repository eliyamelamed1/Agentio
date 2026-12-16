'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { sumColumn } = require('../sum.js');

test('sums a column by its header name', () => { assert.equal(sumColumn('name,qty\na,2\nb,3\n', 'qty'), 5); });
test('an unknown column throws', () => { assert.throws(() => sumColumn('a,b\n1,2\n', 'c'), /no column c/); });
test('a value that is not a number throws with its line', () => { assert.throws(() => sumColumn('a\n1\nx\n', 'a'), /line 3/); });
