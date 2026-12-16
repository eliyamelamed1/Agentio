'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { slugify } = require('../src/slug');
test('slugify', () => { assert.equal(slugify('Hello, World!'), 'hello-world'); assert.equal(slugify('  a  b  '), 'a-b'); assert.equal(slugify(''), ''); });
