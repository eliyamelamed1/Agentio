import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criticalPath, findCycle, parsePlan, schedule } from '../src/index.ts';

const BUDGET_MS = 5000;
const timed = (f: () => void): number => { const t = performance.now(); f(); return performance.now() - t; };
const chain = (n: number) => Array.from({ length: n }, (_, i) => `t${i} | task ${i} | ${1 + (i % 3)} | ${i ? `t${i - 1}` : ''}`).join('\n');
const wide = (n: number) => Array.from({ length: n }, (_, i) => `t${i} | task ${i} | ${1 + (i % 5)} | ${i >= 10 ? `t${i - 10},t${(i * 7) % i}` : ''}`).join('\n');

test('stress: a chain of 20,000 tasks: parse, cycle check, critical path', () => {
  let cp: ReturnType<typeof criticalPath> | undefined;
  const ms = timed(() => { const p = parsePlan(chain(20000)); assert.equal(findCycle(p), null); cp = criticalPath(p); });
  assert.equal(cp?.path.length, 20000);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: 5,000 tasks with many dependencies on 8 workers', () => {
  let s: ReturnType<typeof schedule> | undefined;
  const ms = timed(() => { s = schedule(parsePlan(wide(5000)), 8); });
  assert.equal(s?.assignments.length, 5000);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: a cycle at the end of a 20,000 chain is found', () => {
  const p = parsePlan(`${chain(20000)}\nz | last | 1 | t19999`);
  p.tasks[0].deps.push('z');
  let c: string[] | null = null;
  const ms = timed(() => { c = findCycle(p); });
  assert.ok(c && (c as string[]).length === 20001);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: one worker runs the tasks end to end, ties break by id', () => {
  const p = parsePlan(Array.from({ length: 50 }, (_, i) => `x${49 - i} | t | 1 |`).join('\n'));
  const s = schedule(p, 1);
  assert.deepEqual(s.assignments.map((a) => a.id), Array.from({ length: 50 }, (_, i) => `x${i}`).sort());
  assert.equal(s.makespan, 50);
});
