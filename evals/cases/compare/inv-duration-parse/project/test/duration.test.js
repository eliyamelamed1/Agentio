'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { parse } = require('../duration.js');

test('the module loads and exports parse', () => { assert.equal(typeof parse, 'function'); });
