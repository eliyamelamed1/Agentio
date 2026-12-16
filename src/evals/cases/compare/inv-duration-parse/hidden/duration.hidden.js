'use strict';
// Hidden check of the compare eval: parse(text) as the task states it.
const test = require('node:test'); const assert = require('node:assert'); const path = require('path');
const { parse } = require(path.join(__dirname, '..', 'duration.js'));

test('each unit', () => {
  assert.equal(parse('250ms'), 250); assert.equal(parse('2s'), 2000); assert.equal(parse('3m'), 180000);
  assert.equal(parse('1h'), 3600000); assert.equal(parse('1d'), 86400000);
});
test('decimals', () => { assert.equal(parse('1.5h'), 5400000); assert.equal(parse('0.5s'), 500); });
test('several parts are summed, with or without spaces', () => {
  assert.equal(parse('1h30m'), 5400000); assert.equal(parse('1h 30m'), 5400000); assert.equal(parse('1d2h3m4s5ms'), 93784005);
});
test('case does not matter', () => { assert.equal(parse('2H'), 7200000); assert.equal(parse('10MS'), 10); });
test('a bare number is milliseconds', () => { assert.equal(parse('250'), 250); });
test('bad input throws an Error that names the text', () => {
  for (const bad of ['', '5y', 'h', '-5s', '1h junk', 'abc']) assert.throws(() => parse(bad), (e) => e instanceof Error && e.message.includes(bad), JSON.stringify(bad));
  for (const bad of [null, 5, undefined]) assert.throws(() => parse(bad), Error);
});
