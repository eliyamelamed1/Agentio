import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createQueue } from '../src/index.ts';

const clock = (t = 0) => { const c = { t, now: () => c.t }; return c; };
const drain = (q: { pop(): { id: string } | undefined }) => { const out: string[] = []; for (let j = q.pop(); j; j = q.pop()) out.push(j.id); return out; };

test('hidden: bigger priority first, equal priorities in the order they were pushed', () => {
  const q = createQueue<string>(() => 0);
  q.push('a', 'A', 1); q.push('b', 'B', 5); q.push('c', 'C', 1); q.push('d', 'D', 5); q.push('e', 'E', -2);
  assert.deepEqual(q.pop(), { id: 'b', item: 'B', priority: 5 });
  assert.deepEqual(drain(q), ['d', 'a', 'c', 'e']);
  assert.equal(q.pop(), undefined);
  assert.equal(q.size(), 0);
});

test('hidden: peek takes nothing out; size and has follow the waiting jobs', () => {
  const q = createQueue<number>(() => 0);
  assert.equal(q.peek(), undefined);
  q.push('x', 1, 3); q.push('y', 2, 4);
  assert.deepEqual(q.peek(), { id: 'y', item: 2, priority: 4 });
  assert.equal(q.size(), 2);
  assert.equal(q.has('x'), true);
  assert.equal(q.has('zzz'), false);
  q.pop();
  assert.equal(q.has('y'), false);
  assert.equal(q.size(), 1);
});

test('hidden: infinite priorities order, NaN throws and changes nothing', () => {
  const q = createQueue<number>(() => 0);
  q.push('lo', 0, -Infinity); q.push('hi', 0, Infinity); q.push('mid', 0, 0);
  assert.throws(() => q.push('bad', 0, Number.NaN), RangeError);
  assert.throws(() => q.push('bad2', 0, 1, Number.NaN), RangeError);
  assert.throws(() => q.setPriority('mid', Number.NaN), RangeError);
  assert.equal(q.has('bad'), false);
  assert.deepEqual(q.ids(), ['hi', 'mid', 'lo']);
  assert.deepEqual(drain(q), ['hi', 'mid', 'lo']);
});

test('hidden: a duplicate id throws and changes nothing; a used id can be pushed again', () => {
  const q = createQueue<string>(() => 0);
  q.push('a', 'first', 1);
  assert.throws(() => q.push('a', 'second', 9), Error);
  assert.equal(q.size(), 1);
  assert.deepEqual(q.pop(), { id: 'a', item: 'first', priority: 1 });
  q.push('a', 'third', 2);
  assert.equal(q.cancel('a'), true);
  q.push('a', 'fourth', 3);
  assert.deepEqual(q.pop(), { id: 'a', item: 'fourth', priority: 3 });
});

test('hidden: setPriority puts the job behind the equals, also when the number is the same', () => {
  const q = createQueue<number>(() => 0);
  q.push('a', 0, 1); q.push('b', 0, 1); q.push('c', 0, 1);
  assert.equal(q.setPriority('a', 1), true);
  assert.deepEqual(q.ids(), ['b', 'c', 'a']);
  assert.equal(q.setPriority('c', 5), true);
  assert.equal(q.setPriority('c', 1), true);
  assert.deepEqual(q.ids(), ['b', 'a', 'c']);
  assert.equal(q.setPriority('b', 9), true);
  assert.deepEqual(drain(q), ['b', 'a', 'c']);
  assert.equal(q.setPriority('b', 1), false);
  assert.equal(q.setPriority('nope', 1), false);
});

test('hidden: cancel', () => {
  const q = createQueue<number>(() => 0);
  q.push('a', 0, 1); q.push('b', 0, 2); q.push('c', 0, 3);
  assert.equal(q.cancel('b'), true);
  assert.equal(q.cancel('b'), false);
  assert.equal(q.cancel('missing'), false);
  assert.equal(q.size(), 2);
  assert.deepEqual(drain(q), ['c', 'a']);
});

test('hidden: a job is expired at its deadline, not after it', () => {
  const c = clock(10);
  const q = createQueue<string>(c.now);
  q.push('late', 'x', 1, 10);
  assert.equal(q.size(), 0);
  assert.equal(q.has('late'), false);
  q.push('ok', 'y', 1, 11);
  assert.equal(q.size(), 1);
  c.t = 10.5;
  assert.equal(q.has('ok'), true);
  c.t = 11;
  assert.equal(q.has('ok'), false);
  assert.equal(q.size(), 0);
  assert.equal(q.pop(), undefined);
});

test('hidden: expired jobs are not counted by size, peek or pop even when nobody popped since', () => {
  const c = clock(0);
  const q = createQueue<number>(c.now);
  q.push('a', 0, 9, 5); q.push('b', 0, 8, 7); q.push('c', 0, 1); q.push('d', 0, 7, 3);
  assert.equal(q.size(), 4);
  c.t = 4;
  assert.equal(q.size(), 3);
  assert.deepEqual(q.ids(), ['a', 'b', 'c']);
  c.t = 6;
  assert.equal(q.size(), 2);
  assert.deepEqual(q.peek(), { id: 'b', item: 0, priority: 8 });
  c.t = 7;
  assert.deepEqual(q.pop(), { id: 'c', item: 0, priority: 1 });
  assert.equal(q.pop(), undefined);
});

test('hidden: an expired job cannot be changed or cancelled, and its id can be used again', () => {
  const c = clock(0);
  const q = createQueue<number>(c.now);
  q.push('a', 1, 5, 10);
  c.t = 10;
  assert.equal(q.setPriority('a', 6), false);
  assert.equal(q.cancel('a'), false);
  q.push('a', 2, 1);
  assert.deepEqual(q.pop(), { id: 'a', item: 2, priority: 1 });
});

test('hidden: a duplicate of a job that expired meanwhile is not a duplicate', () => {
  const c = clock(0);
  const q = createQueue<number>(c.now);
  q.push('a', 1, 1, 5);
  c.t = 6;
  q.push('a', 2, 1);
  assert.deepEqual(q.pop(), { id: 'a', item: 2, priority: 1 });
});

test('hidden: a random mix agrees with a plain model', () => {
  let seed = 4242;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const c = clock(0);
  const q = createQueue<number>(c.now);
  type J = { id: string; priority: number; seq: number; deadline: number };
  let model: J[] = [];
  let seq = 0;
  const live = () => model.filter((j) => j.deadline > c.t);
  const sorted = () => live().sort((x, y) => (y.priority - x.priority) || (x.seq - y.seq));
  for (let step = 0; step < 1500; step++) {
    c.t += rnd(3) === 0 ? 1 : 0;
    const op = rnd(6);
    const id = 'j' + rnd(40);
    if (op <= 1) {
      const pr = rnd(5); const dl = rnd(3) === 0 ? c.t + rnd(30) : Number.POSITIVE_INFINITY;
      const dup = live().some((j) => j.id === id);
      if (dup) assert.throws(() => q.push(id, 0, pr, dl), Error);
      else { q.push(id, 0, pr, dl); model = live(); if (dl > c.t) model.push({ id, priority: pr, seq: seq++, deadline: dl }); }
    } else if (op === 2) { const e = sorted()[0]; const g = q.pop(); assert.equal(g?.id, e?.id); if (e) model = live().filter((j) => j !== e); }
    else if (op === 3) { const pr = rnd(5); const j = live().find((x) => x.id === id); assert.equal(q.setPriority(id, pr), !!j); if (j) { j.priority = pr; j.seq = seq++; } }
    else if (op === 4) { const j = live().find((x) => x.id === id); assert.equal(q.cancel(id), !!j); if (j) model = live().filter((x) => x !== j); }
    else assert.equal(q.size(), live().length);
    assert.deepEqual(q.ids(), sorted().map((j) => j.id));
  }
});
