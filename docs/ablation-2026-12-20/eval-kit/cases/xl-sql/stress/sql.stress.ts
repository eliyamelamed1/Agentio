import assert from 'node:assert/strict';
import { test } from 'node:test';
import { query } from '../src/index.ts';

const BUDGET_MS = 5000;
const timed = (f: () => void): number => { const t = performance.now(); f(); return performance.now() - t; };
let seed = 11;
const rnd = (n: number) => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (((t ^ (t >>> 14)) >>> 0) % n); };

test('stress: a join of two tables of 20,000 rows on a key', () => {
  const a = Array.from({ length: 20000 }, (_, i) => ({ id: i, k: i % 20000, v: i }));
  const b = Array.from({ length: 20000 }, (_, i) => ({ k: (i * 7) % 20000, w: i }));
  let rows: unknown[] = [];
  const ms = timed(() => { rows = query({ a, b }, 'SELECT a.id AS id, b.w AS w FROM a JOIN b ON a.k = b.k'); });
  assert.equal(rows.length, 20000);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: a left join of 20,000 rows with an extra condition', () => {
  const a = Array.from({ length: 20000 }, (_, i) => ({ id: i, k: i }));
  const b = Array.from({ length: 20000 }, (_, i) => ({ k: i * 2, w: i }));
  let rows: Record<string, unknown>[] = [];
  const ms = timed(() => { rows = query({ a, b }, 'SELECT a.id AS id, b.w AS w FROM a LEFT JOIN b ON b.k = a.k AND b.w >= 0'); });
  assert.equal(rows.length, 20000);
  assert.equal(rows.filter((r) => r.w === null).length, 10000);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: GROUP BY over 200,000 rows', () => {
  const t = Array.from({ length: 200000 }, () => ({ g: rnd(1000), h: rnd(5), v: rnd(100) }));
  let rows: Record<string, unknown>[] = [];
  const ms = timed(() => { rows = query({ t }, 'SELECT g, h, COUNT(*) AS n, SUM(v) AS s, AVG(v) AS a, COUNT(DISTINCT v) AS d FROM t GROUP BY g, h HAVING COUNT(*) > 10 ORDER BY g, h'); });
  assert.ok(rows.length > 2000);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: ORDER BY and LIMIT over 200,000 rows', () => {
  const t = Array.from({ length: 200000 }, (_, i) => ({ id: i, k: rnd(1000), s: `s${rnd(5000)}` }));
  let rows: Record<string, unknown>[] = [];
  const ms = timed(() => { rows = query({ t }, 'SELECT id, k FROM t WHERE s LIKE \'s1%\' ORDER BY k DESC, id LIMIT 10 OFFSET 5'); });
  assert.equal(rows.length, 10);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: DISTINCT over 200,000 rows', () => {
  const t = Array.from({ length: 200000 }, () => ({ a: rnd(300), b: rnd(300) }));
  let rows: unknown[] = [];
  const ms = timed(() => { rows = query({ t }, 'SELECT DISTINCT a, b FROM t ORDER BY a, b'); });
  assert.ok(rows.length > 20000);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: a long WHERE with 500 conditions over 2,000 rows', () => {
  const t = Array.from({ length: 2000 }, (_, i) => ({ id: i, v: i % 10 }));
  const cond = Array.from({ length: 500 }, (_, i) => `v <> ${i + 100}`).join(' AND ');
  let rows: unknown[] = [];
  const ms = timed(() => { rows = query({ t }, `SELECT id FROM t WHERE ${cond}`); });
  assert.equal(rows.length, 2000);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});
