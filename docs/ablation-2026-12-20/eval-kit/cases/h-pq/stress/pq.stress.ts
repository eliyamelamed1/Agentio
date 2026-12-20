import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createQueue } from '../src/index.ts';

const BUDGET_MS = 4000;
const timed = (f: () => void): number => { const t = performance.now(); f(); return performance.now() - t; };
let seed = 99;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };

test('stress: 100,000 pushes then pops, in order', () => {
  const q = createQueue<number>(() => 0);
  const ms = timed(() => {
    for (let i = 0; i < 100000; i++) q.push('j' + i, i, rnd(1000));
    let last = Number.POSITIVE_INFINITY;
    for (let j = q.pop(); j; j = q.pop()) { assert.ok(j.priority <= last); last = j.priority; }
  });
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: 100,000 jobs with setPriority, cancel and size() in a mix', () => {
  const q = createQueue<number>(() => 0);
  for (let i = 0; i < 100000; i++) q.push('j' + i, i, rnd(1000));
  const ms = timed(() => {
    for (let i = 0; i < 100000; i++) {
      const id = 'j' + rnd(100000);
      const op = i % 3;
      if (op === 0) q.setPriority(id, rnd(1000)); else if (op === 1) q.cancel(id); else q.size();
    }
    while (q.pop());
  });
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: a clock that moves, 100,000 jobs with deadlines, size() after every tick', () => {
  const c = { t: 0 };
  const q = createQueue<number>(() => c.t);
  for (let i = 0; i < 100000; i++) q.push('j' + i, i, rnd(100), 1 + rnd(20000));
  let left = 100000;
  const ms = timed(() => { for (let t = 1; t <= 20000; t++) { c.t = t; left = q.size(); } });
  assert.equal(left, 0);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: peek and has called many times on a big queue', () => {
  const q = createQueue<number>(() => 0);
  for (let i = 0; i < 100000; i++) q.push('j' + i, i, rnd(1000));
  const ms = timed(() => { for (let i = 0; i < 100000; i++) { q.peek(); q.has('j' + i); } });
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});
