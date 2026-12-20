import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compare, maxSatisfying, satisfies, sort } from '../src/index.ts';

const BUDGET_MS = 4000;
const timed = (f: () => void): number => { const t = performance.now(); f(); return performance.now() - t; };
let seed = 2024;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
const versions = Array.from({ length: 200000 }, () => `${rnd(30)}.${rnd(30)}.${rnd(30)}${rnd(5) === 0 ? `-rc.${rnd(9)}` : ''}`);

test('stress: maxSatisfying over 200,000 versions, 30 ranges', () => {
  const ranges = ['^3.4.5', '~7.8', '>=10 <12 || 20.x', '1.2.3 - 4.5.6', '<2', '*', '^0.2.3', '>=29.29.0', '5.x', '^12.0.0-rc.1'];
  let n = 0;
  const ms = timed(() => { for (let k = 0; k < 30; k++) if (maxSatisfying(versions, ranges[k % ranges.length]) !== null) n++; });
  assert.ok(n >= 9);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: sort 200,000 versions', () => {
  let s: string[] = [];
  const ms = timed(() => { s = sort(versions); });
  for (let i = 1; i < 2000; i++) assert.ok(compare(s[i * 50 - 50], s[i * 50]) <= 0);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: satisfies called 100,000 times with a few ranges', () => {
  const ranges = ['^3.4.5', '~7.8', '>=10 <12 || 20.x', '1.2.3 - 4.5.6'];
  let n = 0;
  const ms = timed(() => { for (let i = 0; i < 100000; i++) if (satisfies(versions[i], ranges[i % 4])) n++; });
  assert.ok(n > 0);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});
