import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSheet } from '../src/index.ts';

const build = (cells: Record<string, string>) => { const s = createSheet(); for (const [r, i] of Object.entries(cells)) s.set(r, i); return s; };
const err = (code: string) => ({ error: code });

test('hidden: $ may stand before the column and the row, also in ranges, and means the same cell', () => {
  const s = build({ A1: '2', B2: '3', C1: '=$A$1+A$1+$A1+$a$1*B2', C2: '=SUM($A$1:b2)+$B2', C3: '=$A$1:B2', D1: '=A$', D2: '=$A', D3: '=$1' });
  assert.equal(s.get('C1'), 12);
  assert.equal(s.get('C2'), 8);
  assert.deepEqual(s.get('C3'), err('#VALUE'));
  for (const r of ['D1', 'D2', 'D3']) assert.deepEqual(s.get(r), err('#PARSE'), r);
  assert.deepEqual(s.precedents('C1'), ['A1', 'B2']);
  assert.deepEqual(s.precedents('C2'), ['A1:B2', 'B2']);
  assert.deepEqual(s.dependents('A1'), ['C1', 'C2', 'C3']);
});

test('hidden: copy moves the references that have no $ and keeps the rest of the text', () => {
  const s = build({ A1: '=B1 + $B$1 +B$1+ $B1', B1: '4' });
  assert.deepEqual(s.copy('A1', 'C3'), ['C3']);
  assert.equal(s.input('C3'), '=D3 + $B$1 +D$1+ $B3');
  s.set('A5', '=SUM(B1:C2)&"B1"');
  s.copy('A5', 'A7');
  assert.equal(s.input('A7'), '=SUM(B3:C4)&"B1"');
  s.set('E5', '=$B$1:C$2');
  s.copy('E5', 'F9');
  assert.equal(s.input('F9'), '=$B$1:D$2');
  s.copy('A5', 'A5');
  assert.equal(s.input('A5'), '=SUM(B1:C2)&"B1"');
});

test('hidden: copy of text, numbers and empty cells; the list it returns', () => {
  const s = build({ A1: 'hello', A2: '5', A3: '=A2*2', B1: 'old', B3: '=1' });
  assert.deepEqual(s.copy('A1', 'B1'), ['B1']);
  assert.equal(s.get('B1'), 'hello');
  assert.deepEqual(s.copy('A2', 'B2'), ['B2']);
  assert.equal(s.get('B2'), 5);
  assert.deepEqual(s.copy('A3', 'B3'), ['B3']);
  assert.equal(s.input('B3'), '=B2*2');
  assert.equal(s.get('B3'), 10);
  assert.deepEqual(s.copy('Z9', 'B3'), ['B3']);
  assert.equal(s.input('B3'), null);
  assert.deepEqual(s.copy('A2', 'B2'), []);
  assert.throws(() => s.copy('A0', 'B1'), RangeError);
  assert.throws(() => s.copy('A1', 'A10000'), RangeError);
  assert.equal(s.get('B1'), 'hello');
});

test('hidden: a reference that leaves the grid when copied becomes #REF, a range with such an end becomes #REF whole', () => {
  const s = build({ B2: '=A1+1', C3: '=SUM(A1:C3)+1', D1: '=ZY1', E1: '=$A1+E$1' });
  s.copy('B2', 'A1');
  assert.equal(s.input('A1'), '=#REF+1');
  assert.deepEqual(s.get('A1'), err('#REF'));
  s.copy('C3', 'B2');
  assert.equal(s.input('B2'), '=SUM(#REF)+1');
  s.copy('C3', 'D4');
  assert.equal(s.input('D4'), '=SUM(B2:D4)+1');
  s.copy('D1', 'ZZ1');
  assert.equal(s.input('ZZ1'), '=#REF');
  s.copy('E1', 'A9999');
  assert.equal(s.input('A9999'), '=$A9999+A$1');
  s.copy('E1', 'B9999');
  assert.equal(s.input('B9999'), '=$A9999+B$1');
  s.copy('E1', 'A1');
  assert.equal(s.input('A1'), '=$A1+A$1');
});

test('hidden: insertRow moves cells and references; a range that spans the new row grows', () => {
  const s = build({ A1: '1', A2: '2', A3: '=SUM(A1:A2)', B3: '=A2*10', C1: '=$A$3+A3', D1: '=A1+A2' });
  assert.deepEqual(s.insertRow(2), ['A2', 'A3', 'B3', 'A4', 'B4']);
  assert.equal(s.input('A1'), '1');
  assert.equal(s.input('A2'), null);
  assert.equal(s.input('A3'), '2');
  assert.equal(s.input('A4'), '=SUM(A1:A3)');
  assert.equal(s.input('B4'), '=A3*10');
  assert.equal(s.input('C1'), '=$A$4+A4');
  assert.equal(s.input('D1'), '=A1+A3');
  assert.deepEqual([s.get('A4'), s.get('B4'), s.get('C1'), s.get('D1')], [3, 20, 6, 3]);
  assert.deepEqual(s.set('A2', '5'), ['C1', 'A2', 'A4']);
  assert.deepEqual([s.get('A4'), s.get('C1')], [8, 16]);
  assert.deepEqual(s.precedents('A4'), ['A1:A3']);
});

test('hidden: insertRow at the first row, past the data, and with text and errors', () => {
  const s = build({ A1: 'x', B1: '=A1&"A1"', C1: '=1/0', D1: '=B$1' });
  assert.deepEqual(s.insertRow(1), ['A1', 'B1', 'C1', 'D1', 'A2', 'B2', 'C2', 'D2']);
  assert.equal(s.input('B2'), '=A2&"A1"');
  assert.equal(s.input('D2'), '=B$2');
  assert.equal(s.get('B2'), 'xA1');
  assert.deepEqual(s.insertRow(50), []);
  assert.deepEqual(s.insertRow(3), []);
  assert.equal(s.input('B2'), '=A2&"A1"');
  assert.deepEqual(s.get('C2'), err('#DIV/0'));
});

test('hidden: insertRow refuses a bad row, or a cell that would leave the grid, and then changes nothing', () => {
  const s = build({ A1: '1', B1: '=A1+1', A9999: '9' });
  for (const bad of [0, 10000, 1.5, -1, Number.NaN]) assert.throws(() => s.insertRow(bad), RangeError, String(bad));
  assert.throws(() => s.insertRow(2), RangeError);
  assert.equal(s.input('A9999'), '9');
  assert.equal(s.input('A1'), '1');
  assert.equal(s.get('B1'), 2);
  s.set('A9999', '');
  s.set('A9998', '8');
  assert.deepEqual(s.insertRow(9998), ['A9998', 'A9999']);
  assert.equal(s.get('A9999'), 8);
});

test('hidden: copy and insertRow keep the sheet live: later changes still flow', () => {
  const s = build({ A1: '1', B1: '=A1*2' });
  for (let r = 2; r <= 5; r++) { s.copy('A1', `A${r}`); s.set(`A${r}`, `=A${r - 1}+1`); s.copy('B1', `B${r}`); }
  assert.deepEqual([s.get('A5'), s.get('B5')], [5, 10]);
  s.insertRow(3);
  assert.deepEqual(s.set('A1', '10'), ['A1', 'B1', 'A2', 'B2', 'A4', 'B4', 'A5', 'B5', 'A6', 'B6']);
  assert.deepEqual([s.get('A6'), s.get('B6'), s.input('B6')], [14, 28, '=A6*2']);
  assert.equal(s.get('A3'), null);
});
