import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePlan, schedule, toCalendar } from '../src/index.ts';

const TEXT = ['A | Design | 3 |', 'B | Backend | 5 | A', 'C | Frontend | 4 | A', 'D | Docs | 2 |', 'E | Test | 2 | B, C', 'F | Launch | 1 | E,D'].join('\n');
const plan = () => schedule(parsePlan(TEXT), 2).assignments;

test('hidden: work days map to dates, skipping weekends and holidays', () => {
  const c = toCalendar(plan(), '2026-12-17', ['2026-12-21']);
  assert.deepEqual(c.map((a) => [a.id, a.startDate, a.endDate]), [
    ['A', '2026-12-17', '2026-12-22'], ['D', '2026-12-17', '2026-12-18'], ['B', '2026-12-23', '2026-12-29'],
    ['C', '2026-12-23', '2026-12-28'], ['E', '2026-12-30', '2026-12-31'], ['F', '2027-01-01', '2027-01-01']]);
  assert.deepEqual(c[0], { id: 'A', worker: 1, start: 0, end: 3, startDate: '2026-12-17', endDate: '2026-12-22' });
});

test('hidden: a start on a weekend begins on the next work day', () => {
  const c = toCalendar(plan(), '2026-12-19');
  assert.deepEqual([c[0].startDate, c[0].endDate], ['2026-12-21', '2026-12-23']);
});

test('hidden: a bad date throws RangeError', () => {
  assert.throws(() => toCalendar(plan(), '2026-02-30'), RangeError);
  assert.throws(() => toCalendar(plan(), '2026-12-17', ['21/12/2026']), RangeError);
});
