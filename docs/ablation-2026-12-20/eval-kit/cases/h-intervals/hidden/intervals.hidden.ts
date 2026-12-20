import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createIntervalSet } from '../src/index.ts';

test('hidden: add counts new integers, and touching ranges become one', () => {
  const s = createIntervalSet();
  assert.equal(s.add(1, 3), 2);
  assert.equal(s.add(3, 5), 2);
  assert.deepEqual(s.ranges(), [[1, 5]]);
  assert.equal(s.add(2, 4), 0);
  assert.equal(s.add(0, 7), 3);
  assert.deepEqual(s.ranges(), [[0, 7]]);
  assert.equal(s.size(), 7);
  assert.equal(s.add(10, 12), 2);
  assert.equal(s.add(7, 10), 3);
  assert.deepEqual(s.ranges(), [[0, 12]]);
});

test('hidden: add bridges several ranges', () => {
  const s = createIntervalSet();
  s.add(0, 2); s.add(4, 6); s.add(8, 10);
  assert.equal(s.add(1, 9), 4);
  assert.deepEqual(s.ranges(), [[0, 10]]);
  assert.equal(s.size(), 10);
});

test('hidden: remove splits a range and counts what was there', () => {
  const s = createIntervalSet();
  s.add(0, 10);
  assert.equal(s.remove(3, 5), 2);
  assert.deepEqual(s.ranges(), [[0, 3], [5, 10]]);
  assert.equal(s.remove(4, 6), 1);
  assert.deepEqual(s.ranges(), [[0, 3], [6, 10]]);
  assert.equal(s.remove(-5, 20), 7);
  assert.deepEqual(s.ranges(), []);
  assert.equal(s.size(), 0);
  assert.equal(s.remove(0, 1), 0);
});

test('hidden: remove at the edges of ranges', () => {
  const s = createIntervalSet();
  s.add(0, 4); s.add(6, 9);
  assert.equal(s.remove(4, 6), 0);
  assert.deepEqual(s.ranges(), [[0, 4], [6, 9]]);
  assert.equal(s.remove(0, 1), 1);
  assert.equal(s.remove(8, 9), 1);
  assert.deepEqual(s.ranges(), [[1, 4], [6, 8]]);
  assert.equal(s.remove(1, 4), 3);
  assert.deepEqual(s.ranges(), [[6, 8]]);
});

test('hidden: an empty range does nothing, a reversed or bad one throws and changes nothing', () => {
  const s = createIntervalSet();
  s.add(2, 5);
  assert.equal(s.add(7, 7), 0);
  assert.equal(s.remove(3, 3), 0);
  assert.deepEqual(s.ranges(), [[2, 5]]);
  for (const [a, b] of [[5, 2], [0.5, 3], [1, 2.5], [Number.NaN, 3], [1, Infinity], [-1e15 - 1, 0], [0, 1e15 + 1]]) {
    assert.throws(() => s.add(a, b), RangeError, `add ${a},${b}`);
    assert.throws(() => s.remove(a, b), RangeError, `remove ${a},${b}`);
    assert.throws(() => s.gaps(a, b), RangeError, `gaps ${a},${b}`);
  }
  assert.deepEqual(s.ranges(), [[2, 5]]);
  assert.equal(s.size(), 3);
});

test('hidden: the limit of 1e15 is allowed and wide ranges are not walked', () => {
  const s = createIntervalSet();
  assert.equal(s.add(-1e15, 1e15), 2e15);
  assert.equal(s.size(), 2e15);
  assert.equal(s.has(0), true);
  assert.equal(s.has(1e15), false);
  assert.equal(s.has(-1e15), true);
  assert.equal(s.remove(-10, 10), 20);
  assert.equal(s.size(), 2e15 - 20);
  assert.equal(s.at(0), -1e15);
  assert.equal(s.at(1e15 - 11), -11);
  assert.equal(s.at(1e15 - 10), 10);
});

test('hidden: has', () => {
  const s = createIntervalSet();
  s.add(5, 8); s.add(-3, -1);
  assert.deepEqual([-4, -3, -2, -1, 0, 4, 5, 7, 8].map((n) => s.has(n)), [false, true, true, false, false, false, true, true, false]);
  assert.equal(s.has(5.5), false);
  assert.equal(s.has(Number.NaN), false);
});

test('hidden: gaps are cut to the asked range', () => {
  const s = createIntervalSet();
  s.add(2, 4); s.add(6, 8);
  assert.deepEqual(s.gaps(0, 10), [[0, 2], [4, 6], [8, 10]]);
  assert.deepEqual(s.gaps(3, 7), [[4, 6]]);
  assert.deepEqual(s.gaps(2, 4), []);
  assert.deepEqual(s.gaps(4, 6), [[4, 6]]);
  assert.deepEqual(s.gaps(5, 5), []);
  assert.deepEqual(s.gaps(-5, 0), [[-5, 0]]);
  assert.deepEqual(s.gaps(7, 20), [[8, 20]]);
  assert.deepEqual(createIntervalSet().gaps(1, 3), [[1, 3]]);
});

test('hidden: at and rank', () => {
  const s = createIntervalSet();
  s.add(10, 13); s.add(20, 22); s.add(-2, 0);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((k) => s.at(k)), [-2, -1, 10, 11, 12, 20, 21, undefined]);
  assert.equal(s.at(-1), undefined);
  assert.equal(s.at(1.5), undefined);
  assert.deepEqual([-5, -2, -1, 0, 5, 10, 11, 13, 15, 20, 21, 22, 99].map((n) => s.rank(n)), [0, 0, 1, 2, 2, 2, 3, 5, 5, 5, 6, 7, 7]);
  assert.throws(() => s.rank(1.5), RangeError);
  for (let k = 0; k < s.size(); k++) assert.equal(s.rank(s.at(k) as number), k);
});

test('hidden: toString, and ranges gives a new array each time that does not change the set', () => {
  const s = createIntervalSet();
  assert.equal(s.toString(), '');
  s.add(7, 9); s.add(1, 5); s.add(-4, -3);
  assert.equal(s.toString(), '[-4,-3) [1,5) [7,9)');
  const r = s.ranges();
  assert.notEqual(r, s.ranges());
  try { r.push([100, 200]); r[0][0] = 99; } catch { /* a frozen result is fine */ }
  assert.deepEqual(s.ranges(), [[-4, -3], [1, 5], [7, 9]]);
});

test('hidden: a random mix agrees with a plain model', () => {
  let seed = 12345;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const s = createIntervalSet();
  const model = new Set<number>();
  for (let step = 0; step < 400; step++) {
    const a = rnd(60) - 10;
    const b = a + rnd(12);
    if (rnd(3) === 0) { let n = 0; for (let x = a; x < b; x++) if (model.delete(x)) n++; assert.equal(s.remove(a, b), n); }
    else { let n = 0; for (let x = a; x < b; x++) if (!model.has(x)) { model.add(x); n++; } assert.equal(s.add(a, b), n); }
    assert.equal(s.size(), model.size);
  }
  const sorted = [...model].sort((x, y) => x - y);
  assert.deepEqual(Array.from({ length: sorted.length }, (_, k) => s.at(k)), sorted);
  for (let n = -12; n < 55; n++) { assert.equal(s.has(n), model.has(n)); assert.equal(s.rank(n), sorted.filter((x) => x < n).length); }
  const rs = s.ranges();
  for (let i = 1; i < rs.length; i++) assert.ok(rs[i - 1][1] < rs[i][0], 'sorted and not touching');
});
