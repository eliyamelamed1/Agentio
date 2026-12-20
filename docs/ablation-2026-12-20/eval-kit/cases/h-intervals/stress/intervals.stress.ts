import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createIntervalSet } from '../src/index.ts';

const BUDGET_MS = 4000;
const timed = (f: () => void): number => { const t = performance.now(); f(); return performance.now() - t; };
let seed = 777;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };

test('stress: 100,000 random changes with size() and a probe after each', () => {
  const s = createIntervalSet();
  const ms = timed(() => {
    for (let i = 0; i < 100000; i++) {
      const a = rnd(1e9) * 1000 - 5e11;
      const w = rnd(400) + 1;
      if (i % 4 === 3) s.remove(a, a + w * 3); else s.add(a, a + w);
      s.size();
      s.has(a);
    }
  });
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: at and rank over 100,000 ranges', () => {
  const s = createIntervalSet();
  for (let i = 0; i < 100000; i++) s.add(i * 10, i * 10 + 5);
  const ms = timed(() => { for (let i = 0; i < 100000; i++) { const k = rnd(500000); const v = s.at(k) as number; assert.equal(s.rank(v), k); } });
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: changes in the middle of 100,000 ranges, each followed by at()', () => {
  const s = createIntervalSet();
  for (let i = 0; i < 100000; i++) s.add(i * 10, i * 10 + 5);
  const ms = timed(() => { for (let i = 0; i < 20000; i++) { const a = 500000 + (i % 1000) * 10; if (i % 2) s.add(a, a + 5); else s.remove(a, a + 3); s.at(300000 + i); } });
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: wide ranges stay cheap', () => {
  const s = createIntervalSet();
  const ms = timed(() => { for (let i = 0; i < 2000; i++) { s.add(-1e15, 1e15 - i); s.remove(i, 1e14 + i); s.gaps(-1e15, 1e15); } });
  assert.ok(ms < 1000, `took ${Math.round(ms)} ms`);
});
