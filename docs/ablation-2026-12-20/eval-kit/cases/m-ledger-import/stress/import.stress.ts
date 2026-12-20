import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importCsv } from '../src/import.ts';

const BUDGET_MS = 5000;
const timed = (f: () => void): number => { const t = performance.now(); f(); return performance.now() - t; };

test('stress: 200,000 rows, with duplicates', () => {
  const lines = ['date,description,category,amount'];
  for (let i = 0; i < 200000; i++) lines.push(`2024-01-${String(1 + (i % 28)).padStart(2, '0')},item ${i % 50000},cat${i % 10},${(i % 997) / 10}`);
  let r: ReturnType<typeof importCsv> | undefined;
  const ms = timed(() => { r = importCsv(lines.join('\n')); });
  assert.ok(r && r.rows.length + r.errors.length === 200000);
  assert.ok(r && r.errors.every((e) => /duplicate/.test(e.message)));
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: a quoted field of 1,000,000 characters with line breaks keeps line numbers right', () => {
  const big = `"${'x\n'.repeat(500000)}"`;
  let r: ReturnType<typeof importCsv> | undefined;
  const ms = timed(() => { r = importCsv(`date,description,category,amount\n2024-01-01,${big},food,1\n2024-01-02,b,food,2\nbad,b,food,2`); });
  assert.equal(r?.rows.length, 2);
  assert.equal(r?.errors[0].line, 500004);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: money sums in whole agorot, no float drift over 100,000 rows', () => {
  const lines = ['date,description,category,amount'];
  for (let i = 0; i < 100000; i++) lines.push(`2024-02-01,row ${i},a,0.10`);
  const r = importCsv(lines.join('\n'));
  assert.equal(r.totals.a, 1000000);
});
