import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criticalPath, findCycle, PlanError, parsePlan, schedule } from '../src/index.ts';

const TEXT = ['# launch plan', 'A | Design | 3 |', 'B | Backend | 5 | A', '', 'C | Frontend | 4 | A', 'D | Docs | 2 |', 'E | Test | 2 | B, C', 'F | Launch | 1 | E,D'].join('\n');

test('hidden: parsePlan reads tasks in file order, skipping comments and blank lines', () => {
  const p = parsePlan(TEXT);
  assert.deepEqual(p.tasks.map((t) => t.id), ['A', 'B', 'C', 'D', 'E', 'F']);
  assert.deepEqual(p.tasks[4], { id: 'E', name: 'Test', days: 2, deps: ['B', 'C'] });
  assert.deepEqual(p.tasks[0].deps, []);
});

test('hidden: parsePlan throws PlanError with the line of the earliest problem', () => {
  const line = (text: string) => { try { parsePlan(text); } catch (e) { assert.ok(e instanceof PlanError); return (e as PlanError).line; } return -1; };
  assert.equal(line('A | a | 2 |\nB | b | 0 | A'), 2);
  assert.equal(line('A | a | 2\nB | b | 1 |'), 1);
  assert.equal(line('A | a | 2 |\nA | again | 1 |'), 2);
  assert.equal(line('# x\nA B | a | 2 |'), 2);
  assert.equal(line('A | a | 2 | Z\nB | b | 1.5 |'), 1);
  assert.equal(line('A | a | 2 |\nB | b | x |\nC | c | 1 | Q'), 2);
});

test('hidden: findCycle finds a cycle of several tasks and of one, and null when there is none', () => {
  const p = parsePlan('A | a | 1 | C\nB | b | 1 | A\nC | c | 1 | B\nD | d | 1 |');
  const c = findCycle(p) as string[];
  assert.deepEqual([...c].sort(), ['A', 'B', 'C']);
  const deps = new Map(p.tasks.map((t) => [t.id, t.deps]));
  c.forEach((id, i) => assert.ok(deps.get(id)?.includes(c[(i + 1) % c.length]), `${id} depends on ${c[(i + 1) % c.length]}`));
  assert.deepEqual(findCycle(parsePlan('X | x | 1 | X')), ['X']);
  assert.equal(findCycle(parsePlan(TEXT)), null);
});

test('hidden: criticalPath gives earliest and latest times, slack and the path', () => {
  const cp = criticalPath(parsePlan(TEXT));
  assert.equal(cp.duration, 11);
  assert.deepEqual(cp.tasks.A, { es: 0, ef: 3, ls: 0, lf: 3, slack: 0 });
  assert.deepEqual(cp.tasks.C, { es: 3, ef: 7, ls: 4, lf: 8, slack: 1 });
  assert.deepEqual(cp.tasks.D, { es: 0, ef: 2, ls: 8, lf: 10, slack: 8 });
  assert.deepEqual(cp.tasks.F, { es: 10, ef: 11, ls: 10, lf: 11, slack: 0 });
  assert.deepEqual(cp.path, ['A', 'B', 'E', 'F']);
});

test('hidden: criticalPath and schedule throw PlanError on a cycle', () => {
  const p = parsePlan('A | a | 1 | B\nB | b | 1 | A');
  assert.throws(() => criticalPath(p), (e: unknown) => e instanceof PlanError && /cycle/.test(e.message));
  assert.throws(() => schedule(p, 2), PlanError);
});

test('hidden: schedule on 2 workers', () => {
  const s = schedule(parsePlan(TEXT), 2);
  assert.equal(s.makespan, 11);
  assert.deepEqual(s.assignments, [
    { id: 'A', worker: 1, start: 0, end: 3 }, { id: 'D', worker: 2, start: 0, end: 2 }, { id: 'B', worker: 1, start: 3, end: 8 },
    { id: 'C', worker: 2, start: 3, end: 7 }, { id: 'E', worker: 1, start: 8, end: 10 }, { id: 'F', worker: 1, start: 10, end: 11 }]);
});

test('hidden: schedule on 1 worker takes least slack first', () => {
  const s = schedule(parsePlan(TEXT), 1);
  assert.equal(s.makespan, 17);
  assert.deepEqual(s.assignments.map((a) => [a.id, a.start]), [['A', 0], ['B', 3], ['C', 8], ['E', 12], ['D', 14], ['F', 16]]);
});

test('hidden: ties go to the longer task, then the smaller id; each to the lowest free worker', () => {
  const p = parsePlan('Q | q | 1 |\nP | p | 3 |\nR | r | 2 | Q');
  assert.deepEqual(schedule(p, 1).assignments.map((a) => a.id), ['P', 'Q', 'R']);
  assert.deepEqual(schedule(p, 2).assignments, [{ id: 'P', worker: 1, start: 0, end: 3 }, { id: 'Q', worker: 2, start: 0, end: 1 }, { id: 'R', worker: 2, start: 1, end: 3 }]);
  assert.deepEqual(schedule(parsePlan('Y | y | 2 |\nX | x | 2 |'), 1).assignments.map((a) => a.id), ['X', 'Y']);
});

test('hidden: schedule refuses fewer than 1 worker', () => {
  assert.throws(() => schedule(parsePlan(TEXT), 0), RangeError);
});
