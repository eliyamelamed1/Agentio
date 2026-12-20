import assert from 'node:assert/strict';
import { test } from 'node:test';
import { importCsv } from '../src/import.ts';

test('hidden: a clean file gives rows, no errors and totals per category', () => {
  const r = importCsv('date,description,category,amount\n2026-01-05,Bread,Food,-12.5\n2026-01-06,Salary,Pay,1000\n2026-01-07,Milk,food,-7.25\n');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.rows[0], { date: '2026-01-05', description: 'Bread', category: 'food', amountAgorot: -1250 });
  assert.deepEqual(r.totals, { food: -1975, pay: 100000 });
});

test('hidden: the header is found by name, in any order and case; extra columns are ignored', () => {
  const r = importCsv(' Amount ,Note,CATEGORY,Date,Description\r\n3.10,x,fun,2026-02-01,Cinema\r\n');
  assert.deepEqual(r.rows, [{ date: '2026-02-01', description: 'Cinema', category: 'fun', amountAgorot: 310 }]);
});

test('hidden: a missing column throws, naming it', () => {
  assert.throws(() => importCsv('date,description,amount\n2026-01-01,x,1\n'), /category/);
});

test('hidden: quoted fields keep commas, "" and line breaks; line numbers follow the file', () => {
  const r = importCsv('date,description,category,amount\n2026-03-01,"Rent, March",home,-4000\n2026-03-02,"Say ""hi""",fun,-1\n2026-03-03,"two\nlines",fun,-2\n2026-13-01,bad,fun,1\n');
  assert.equal(r.rows[0].description, 'Rent, March');
  assert.equal(r.rows[1].description, 'Say "hi"');
  assert.equal(r.rows[2].description, 'two\nlines');
  assert.deepEqual(r.errors.map((e) => e.line), [6]);
});

test('hidden: bad rows are reported with their line and kind, and left out of the totals', () => {
  const r = importCsv(['date,description,category,amount', '2026-02-30,a,x,1', '2028-02-29,leap,x,1', '2026-01-01,b,x,1.234', '2026-01-01,c,x,abc',
    '2026-01-01,d, ,1', '2026-01-01,e,x', '', '2026-01-01,f,x,1,extra', '2026-01-02,g,x,1,000'].join('\n'));
  assert.deepEqual(r.errors.map((e) => e.line), [2, 4, 5, 6, 7, 9, 10]);
  assert.match(r.errors[0].message, /date/);
  assert.match(r.errors[1].message, /amount/);
  assert.match(r.errors[2].message, /amount/);
  assert.match(r.errors[3].message, /category/);
  assert.match(r.errors[4].message, /fields/);
  assert.match(r.errors[5].message, /fields/);
  assert.deepEqual(r.totals, { x: 100 });
});

test('hidden: a repeat of an earlier good row is a duplicate naming that line', () => {
  const r = importCsv('date,description,category,amount\n2026-01-01,Coffee,food,-9\n2026-01-01,Coffee,Food,-9.00\n2026-01-01,Coffee,food,-10\n');
  assert.equal(r.rows.length, 2);
  assert.equal(r.errors.length, 1);
  assert.equal(r.errors[0].line, 3);
  assert.match(r.errors[0].message, /duplicate/);
  assert.match(r.errors[0].message, /\b2\b/);
});

test('hidden: amounts become whole agorot without float drift', () => {
  const r = importCsv('date,description,category,amount\n2026-01-01,a,x,0.29\n2026-01-02,b,x,1234.56\n2026-01-03,c,x,-0.07\n2026-01-04,d,x,5\n');
  assert.deepEqual(r.rows.map((t) => t.amountAgorot), [29, 123456, -7, 500]);
});
