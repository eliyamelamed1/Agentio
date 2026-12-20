import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRouter } from '../src/index.ts';

const BUDGET_MS = 4000;
const timed = (f: () => void): number => { const t = performance.now(); f(); return performance.now() - t; };
let seed = 5;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };

test('stress: 20,000 patterns, 100,000 matches', () => {
  const r = createRouter<number>();
  for (let i = 0; i < 20000; i++) r.add(`/s${i % 200}/r${i}/:id/tail${i % 7}`, i);
  r.add('/*', -1);
  let ok = 0;
  const ms = timed(() => {
    for (let i = 0; i < 100000; i++) {
      const k = rnd(20000);
      const m = r.match(`/s${k % 200}/r${k}/${i}/tail${k % 7}`);
      if (m && m.value === k && m.params.id === String(i)) ok++;
    }
  });
  assert.equal(ok, 100000);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: misses fall back to the wildcard fast', () => {
  const r = createRouter<number>();
  for (let i = 0; i < 20000; i++) r.add(`/a/${i}/b`, i);
  r.add('/*', -1);
  const ms = timed(() => { for (let i = 0; i < 100000; i++) assert.equal(r.match(`/a/${20000 + i}/b`)?.value, -1); });
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: backtracking over deep patterns stays quick', () => {
  const r = createRouter<string>();
  const deep = Array.from({ length: 25 }, (_, i) => `s${i}`);
  // each prefix has a static branch that dead-ends and a parameter branch that works
  r.add(`/${deep.join('/')}/end`, 'static');
  r.add(`/${deep.map((_, i) => `:p${i}`).join('/')}/end`, 'params');
  const ms = timed(() => { for (let i = 0; i < 20000; i++) { const m = r.match(`/${deep.join('/')}/end`); assert.equal(m?.value, 'static'); const n = r.match(`/${deep.slice(0, 24).join('/')}/zz/end`); assert.equal(n?.value, 'params'); } });
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: a very long url and a wildcard', () => {
  const r = createRouter<number>();
  r.add('/f/*', 1);
  const url = `/f/${Array.from({ length: 50000 }, (_, i) => `seg${i}`).join('/')}`;
  let m: ReturnType<typeof r.match> = null;
  const ms = timed(() => { m = r.match(url); });
  assert.equal(m?.value, 1);
  assert.equal((m?.params['*'] ?? '').split('/').length, 50000);
  assert.ok(ms < 1000, `took ${Math.round(ms)} ms`);
});
