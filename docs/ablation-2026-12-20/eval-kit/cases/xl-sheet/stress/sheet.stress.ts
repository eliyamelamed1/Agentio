import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSheet } from '../src/index.ts';

const BUDGET_MS = 5000;
const timed = (f: () => void): number => { const t = performance.now(); f(); return performance.now() - t; };

test('stress: a chain of 9,000 cells built from the top, then changed at the top', () => {
  const s = createSheet();
  const ms = timed(() => { s.set('A1', '1'); for (let r = 2; r <= 9000; r++) s.set(`A${r}`, `=A${r - 1}+1`); s.set('A1', '5'); });
  assert.equal(s.get('A9000'), 9004);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: a chain of 9,000 cells built from the bottom up', () => {
  const s = createSheet();
  const ms = timed(() => { for (let r = 9000; r >= 2; r--) s.set(`A${r}`, `=A${r - 1}+1`); s.set('A1', '1'); });
  assert.equal(s.get('A9000'), 9000);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: a huge range over a nearly empty sheet, and cells that depend on it', () => {
  const s = createSheet();
  const ms = timed(() => {
    s.set('A1', '1'); s.set('B2', '2');
    for (let i = 1; i <= 300; i++) s.set(`ZZ${i}`, `=SUM(A1:YY9999)+${i}`);
    for (let i = 0; i < 300; i++) s.set('B2', String(i));
  });
  assert.equal(s.get('ZZ1'), 301);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: 2,000 formulas over wide ranges, one change at a time', () => {
  const s = createSheet();
  for (let r = 1; r <= 100; r++) for (const c of ['A', 'B', 'C']) s.set(`${c}${r}`, String(r));
  for (let i = 1; i <= 2000; i++) s.set(`E${i}`, `=SUM(A1:C100)+${i}`);
  const ms = timed(() => { for (let i = 0; i < 100; i++) s.set('A1', String(i)); });
  assert.equal(s.get('E1'), 15249);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: a deep nest of parentheses and a long formula', () => {
  const s = createSheet();
  const n = 300;
  s.set('A1', `=${'('.repeat(n)}1${')'.repeat(n)}`);
  assert.equal(s.get('A1'), 1);
  s.set('A2', `=${Array.from({ length: 3000 }, () => '1').join('+')}`);
  assert.equal(s.get('A2'), 3000);
});

test('stress: a cycle among 3,000 cells and recovery', () => {
  const s = createSheet();
  for (let r = 1; r < 3000; r++) s.set(`A${r}`, `=A${r + 1}+1`);
  s.set('A3000', '=A1');
  assert.deepEqual(s.get('A1'), { error: '#CYCLE' });
  s.set('A3000', '0');
  assert.equal(s.get('A1'), 2999);
});

test('stress: insertRow and copy over 2,000 formulas', () => {
  const s = createSheet();
  s.set('A1', '1');
  for (let r = 2; r <= 2000; r++) s.set(`A${r}`, `=A${r - 1}+1`);
  const ms = timed(() => { for (let i = 0; i < 20; i++) s.insertRow(1); });
  assert.equal(s.get('A2020'), 2000);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});
