import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, maxSatisfying, parse, satisfies, sort } from '../src/index.ts';

const SATISFIES: [string, string, boolean][] = [
["1.2.3", "1.2.3", true],
["1.2.3", "=1.2.3", true],
["1.2.3+build.5", "1.2.3", true],
["1.2.4", "1.2.3", false],
["1.2.3", ">1.2.3", false],
["1.2.4", ">1.2.3", true],
["1.2.3", ">=1.2.3", true],
["1.2.3", "<1.2.3", false],
["1.2.2", "<=1.2.3", true],
["1.2.3", ">= 1.2.3", true],
["1.2.3", ">=   1.2.0   <   1.3.0", true],
["1.2.9", "1.2", true],
["1.3.0", "1.2", false],
["1.9.9", "1", true],
["2.0.0", "1", false],
["1.2.5", "1.2.x", true],
["1.2.5", "1.2.*", true],
["7.0.0", "*", true],
["0.0.0", "x", true],
["3.1.4", "", true],
["3.1.4", "  ", true],
["1.2.0", ">1.2", false],
["1.9.0", ">1.2", true],
["1.3.0", ">1.2", true],
["2.0.0", ">1", true],
["1.9.9", ">1", false],
["1.2.0", ">=1.2", true],
["1.1.9", ">=1.2", false],
["1.1.9", "<1.2", true],
["1.2.0", "<1.2", false],
["1.2.9", "<=1.2", true],
["1.3.0", "<=1.2", false],
["1.9.9", "<=1", true],
["2.0.0", "<=1", false],
["0.9.9", "<1", true],
["1.0.0", "<1", false],
["1.2.3", "~1.2.3", true],
["1.2.9", "~1.2.3", true],
["1.3.0", "~1.2.3", false],
["1.2.2", "~1.2.3", false],
["1.2.0", "~1.2", true],
["1.3.0", "~1.2", false],
["1.9.0", "~1", true],
["2.0.0", "~1", false],
["0.2.9", "~0.2.3", true],
["0.3.0", "~0.2.3", false],
["1.2.3", "^1.2.3", true],
["1.9.9", "^1.2.3", true],
["2.0.0", "^1.2.3", false],
["1.2.2", "^1.2.3", false],
["0.2.9", "^0.2.3", true],
["0.3.0", "^0.2.3", false],
["0.2.2", "^0.2.3", false],
["0.0.3", "^0.0.3", true],
["0.0.4", "^0.0.3", false],
["1.2.0", "^1.2", true],
["1.9.0", "^1.2", true],
["2.0.0", "^1.2", false],
["0.0.9", "^0.0", true],
["0.1.0", "^0.0", false],
["0.9.9", "^0.x", true],
["1.0.0", "^0.x", false],
["1.5.0", "^1.x", true],
["0.0.9", "^0.0.x", true],
["0.1.0", "^0.0.x", false],
["0.5.1", "^0", true],
["1.0.0", "^0", false],
["1.2.3", "1.2.3 - 2.3.4", true],
["2.3.4", "1.2.3 - 2.3.4", true],
["2.3.5", "1.2.3 - 2.3.4", false],
["1.2.2", "1.2.3 - 2.3.4", false],
["1.2.0", "1.2 - 2.3.4", true],
["2.3.9", "1.2.3 - 2.3", true],
["2.4.0", "1.2.3 - 2.3", false],
["2.9.9", "1.2.3 - 2", true],
["3.0.0", "1.2.3 - 2", false],
["1.2.3", "  1.2.3   -   2.3.4  ", true],
["1.2.3", "1.0.0 || 1.2.3", true],
["1.1.0", "1.0.0 || 1.2.3", false],
["0.5.0", "<0.1.0 || >=1.5.0", false],
["1.0.0", "<0.1.0 || >=1.5.0", false],
["9.9.9", "<0.1.0 || >=1.5.0", true],
["5.0.0", "1.2.3 ||", true],
["5.0.0", "|| 1.2.3", true],
["1.2.3", ">=1.0.0 <2.0.0 || 3.x", true],
["3.4.5", ">=1.0.0 <2.0.0 || 3.x", true],
["2.5.0", ">=1.0.0 <2.0.0 || 3.x", false],
["1.2.3-beta", "^1.2.0", false],
["1.2.3-beta", "*", false],
["1.2.3-beta", ">=1.2.3-alpha", true],
["1.2.4-beta", ">=1.2.3-alpha", false],
["1.2.3-alpha", ">=1.2.3-beta", false],
["1.2.3-beta.4", "^1.2.3-beta.2", true],
["1.2.3-beta.1", "^1.2.3-beta.2", false],
["1.2.3", "^1.2.3-beta.2", true],
["1.3.0-beta.1", "^1.2.3-beta.2", false],
["1.3.0", "^1.2.3-beta.2", true],
["2.0.0-pre", "<2.0.0", false],
["2.0.0-pre", "<2.0.0-rc", true],
["1.9.9-x", "<2.0.0", false],
["1.2.3-beta", "1.2.3-beta", true],
["1.2.3-beta.1", "1.2.3-beta", false],
["1.2.3-beta", "1.2.3", false],
["1.2.3-beta", ">=1.2.3-alpha || ^1.3.0", true],
["1.3.5-beta", ">=1.2.3-alpha || ^1.3.5-alpha", true],
["1.3.5-beta", ">=1.2.3-alpha <1.4.0", false],
["1.2.3-rc.1", "~1.2.3-rc.0", true],
["1.2.4-rc.1", "~1.2.3-rc.0", false],
["1.2.3-beta", "1.2.3-alpha - 1.2.3-gamma", true],
["1.2.3-beta", "1.2.0 - 1.2.3", false],
["not-a-version", "*", false],
["1.2", "*", false],
["v1.2.3", "*", false],
["01.2.3", "*", false],
["1.2.3-01", "*", false]
];
const COMPARES: [string, string, number][] = [["1.0.0","2.0.0",-1],["2.0.0","2.1.0",-1],["2.1.0","2.1.1",-1],["1.0.0-alpha","1.0.0",-1],["1.0.0-alpha","1.0.0-alpha.1",-1],["1.0.0-alpha.1","1.0.0-alpha.beta",-1],["1.0.0-alpha.beta","1.0.0-beta",-1],["1.0.0-beta","1.0.0-beta.2",-1],["1.0.0-beta.2","1.0.0-beta.11",-1],["1.0.0-beta.11","1.0.0-rc.1",-1],["1.0.0-rc.1","1.0.0",-1],["1.0.0-B","1.0.0-a",-1],["1.0.0+a","1.0.0+b",0],["1.0.0-1","1.0.0-a",-1],["1.0.0-a-b","1.0.0-a",1],["9007199254740991.0.0","9007199254740991.0.1",-1],["1.10.0","1.9.0",1],["1.0.0-0","1.0.0-00a",-1]];

test('hidden: parse', () => {
  assert.deepEqual(parse('1.2.3'), { major: 1, minor: 2, patch: 3, prerelease: [], build: [] });
  assert.deepEqual(parse('10.20.30-alpha.1.x-y.7a+b.5.c'), { major: 10, minor: 20, patch: 30, prerelease: ['alpha', 1, 'x-y', '7a'], build: ['b', '5', 'c'] });
  assert.deepEqual(parse('1.0.0-0.3.7'), { major: 1, minor: 0, patch: 0, prerelease: [0, 3, 7], build: [] });
  assert.deepEqual(parse('1.0.0+001'), { major: 1, minor: 0, patch: 0, prerelease: [], build: ['001'] });
  assert.deepEqual(parse('9007199254740991.0.0')?.major, 9007199254740991);
});

test('hidden: strings that are not versions', () => {
  for (const bad of ['', '1', '1.2', '1.2.3.4', 'v1.2.3', ' 1.2.3', '1.2.3 ', '01.2.3', '1.02.3', '1.2.03', '-1.2.3', '1.2.3-', '1.2.3-a..b', '1.2.3-01', '1.2.3-a.01', '1.2.3+', '1.2.3+a..b', '1.2.3-é', '9007199254740992.0.0', '1.2.x', '1.2.3-a_b']) assert.equal(parse(bad), null, JSON.stringify(bad));
});

test('hidden: compare follows the precedence rules', () => {
  for (const [a, b, want] of COMPARES) { assert.equal(compare(a, b), want, a + ' vs ' + b); assert.equal(compare(b, a), -want || 0, b + ' vs ' + a); }
  assert.equal(compare('1.2.3', '1.2.3'), 0);
  assert.throws(() => compare('1.2', '1.2.3'), TypeError);
  assert.throws(() => compare('1.2.3', 'x'), TypeError);
});

test('hidden: sort is stable and descending keeps the input order of equals', () => {
  const list = ['1.10.0', '1.2.0', '1.2.0+b', '1.0.0-rc.1', '1.0.0', '1.2.0+a', '1.0.0-beta.11', '1.0.0-beta.2', '1.0.0-alpha'];
  assert.deepEqual(sort(list), ['1.0.0-alpha', '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1', '1.0.0', '1.2.0', '1.2.0+b', '1.2.0+a', '1.10.0']);
  assert.deepEqual(sort(list, true), ['1.10.0', '1.2.0', '1.2.0+b', '1.2.0+a', '1.0.0', '1.0.0-rc.1', '1.0.0-beta.11', '1.0.0-beta.2', '1.0.0-alpha']);
  assert.deepEqual(list[0], '1.10.0');
  assert.throws(() => sort(['1.0.0', 'nope']), TypeError);
  assert.deepEqual(sort([]), []);
});

test('hidden: satisfies, one line per rule', () => {
  for (const [v, r, want] of SATISFIES) assert.equal(satisfies(v, r), want, JSON.stringify(v) + ' in ' + JSON.stringify(r));
});

test('hidden: a bad range is a TypeError', () => {
  for (const r of ['1.2.3.4', '>=', '~~1', '^', '1.2.3 -', 'foo', '>=foo', '1.2.3 - ', '- 1.2.3', '1.2.3-beta.01', '1.2-beta', '1.x-beta', '>= >=1', '1.2.3 - 2.0.0 - 3.0.0', '>=1.2.3 <', 'a.b.c', '1.2.3-', '1..3', '1.2.3+']) assert.throws(() => satisfies('1.2.3', r), TypeError, JSON.stringify(r));
  assert.throws(() => maxSatisfying([], 'foo'), TypeError);
});

test('hidden: maxSatisfying', () => {
  assert.equal(maxSatisfying(['1.2.3', '1.10.0', '1.9.9', '2.0.0-beta', '2.0.0', '1.10.0+x'], '^1'), '1.10.0');
  assert.equal(maxSatisfying(['1.2.3', '1.10.0', '1.9.9', '2.0.0-beta', '2.0.0'], '<2'), '1.10.0');
  assert.equal(maxSatisfying(['1.0.0-beta', '1.0.0-alpha'], '>=1.0.0-alpha'), '1.0.0-beta');
  assert.equal(maxSatisfying(['1.0.0-beta', '1.0.0-alpha'], '^1.0.0'), null);
  assert.equal(maxSatisfying(['x', '1.0.0', '1.0.0+b', '1.0.0+a'], '1.0.0'), '1.0.0');
  assert.equal(maxSatisfying(['x', '1.0.0+b', '1.0.0+a', '1.0.0'], '1.0.0'), '1.0.0+b');
  assert.equal(maxSatisfying([], '*'), null);
  assert.equal(maxSatisfying(['0.1.0', '1.0.0'], '1.5.x'), null);
});
