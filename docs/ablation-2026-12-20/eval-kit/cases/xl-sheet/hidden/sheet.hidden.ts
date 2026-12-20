import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSheet } from '../src/index.ts';

const build = (cells: Record<string, string>) => { const s = createSheet(); for (const [r, i] of Object.entries(cells)) s.set(r, i); return s; };
const err = (code: string) => ({ error: code });

test('hidden: inputs become numbers, booleans, strings and formulas; references are case-insensitive', () => {
  const s = build({ a1: '12', A2: ' -3.5 ', A3: '+.5', A4: '7.', B1: 'true', B2: ' False ', B3: ' hello ', B4: '12abc', C1: '=1+1' });
  assert.deepEqual(['A1', 'A2', 'A3', 'A4'].map((r) => s.get(r)), [12, -3.5, 0.5, 7]);
  assert.deepEqual(['B1', 'B2', 'B3', 'B4'].map((r) => s.get(r)), [true, false, ' hello ', '12abc']);
  assert.equal(s.get('c1'), 2);
  assert.equal(s.get('Z9'), null);
  assert.equal(s.input('B3'), ' hello ');
  assert.equal(s.input('c1'), '=1+1');
  assert.equal(s.input('Z9'), null);
  assert.equal(s.get('zz9999'), null);
  s.set('A1', '');
  assert.equal(s.get('A1'), null);
  assert.equal(s.input('A1'), null);
});

test('hidden: a reference outside the grid throws a RangeError and changes nothing', () => {
  const s = build({ A1: '1' });
  for (const bad of ['A0', 'A10000', 'AAA1', '1A', '', 'A 1', '$A$1']) {
    assert.throws(() => s.set(bad, '5'), RangeError, bad);
    assert.throws(() => s.get(bad), RangeError, bad);
  }
  assert.deepEqual(s.toCSV(), '1');
});

test('hidden: operator precedence and the left chain of the power', () => {
  const v = (f: string) => build({ A1: f }).get('A1');
  assert.equal(v('=2^3^2'), 64);
  assert.equal(v('=-2^2'), 4);
  assert.equal(v('=2^-1'), 0.5);
  assert.equal(v('=1+2*3'), 7);
  assert.equal(v('=(1+2)*3'), 9);
  assert.equal(v('=10-4-3'), 3);
  assert.equal(v('=100/10/5'), 2);
  assert.equal(v('=1+2&3+4'), '37');
  assert.equal(v('=1&2="12"'), true);
  assert.equal(v('=  2 ^ 2 * 3  '), 12);
  assert.equal(v('=3-+2'), 1);
  assert.equal(v('=1<2=TRUE'), true);
});

test('hidden: the text of a number has at most 12 significant digits', () => {
  const v = (f: string) => build({ A1: f }).get('A1');
  assert.equal(v('=0.1+0.2&""'), '0.3');
  assert.equal(v('=1/4&""'), '0.25');
  assert.equal(v('=1/3&""'), '0.333333333333');
  assert.equal(v('=10^21&""'), '1e+21');
  assert.equal(v('=TRUE&FALSE'), 'TRUEFALSE');
  assert.equal(v('="a"&B1&"b"'), 'ab');
  assert.equal(v('="a""b"'), 'a"b');
});

test('hidden: values are turned into numbers by the rules', () => {
  const v = (f: string, extra: Record<string, string> = {}) => build({ ...extra, A1: f }).get('A1');
  assert.equal(v('=TRUE+TRUE'), 2);
  assert.equal(v('="3"+4'), 7);
  assert.equal(v('=" 2.5 "*2'), 5);
  assert.deepEqual(v('="x"+1'), err('#VALUE'));
  assert.equal(v('=B1+1'), 1);
  assert.equal(v('=B1'), 0);
  assert.equal(v('=B1&"x"'), 'x');
  assert.equal(v('=B1+1', { B1: 'TRUE' }), 2);
  assert.deepEqual(v('=1/0'), err('#DIV/0'));
  assert.deepEqual(v('=1/B1'), err('#DIV/0'));
  assert.deepEqual(v('=0^-1'), err('#VALUE'));
  assert.deepEqual(v('=10^400'), err('#VALUE'));
  assert.equal(v('=-"4"'), -4);
});

test('hidden: comparisons', () => {
  const v = (f: string, extra: Record<string, string> = {}) => build({ ...extra, A1: f }).get('A1');
  assert.equal(v('=2<10'), true);
  assert.equal(v('="b"<"A"'), false);
  assert.equal(v('="ABC"="abc"'), true);
  assert.equal(v('=FALSE<TRUE'), true);
  assert.equal(v('=1<>1'), false);
  assert.equal(v('=2>=2'), true);
  assert.equal(v('=1<=0'), false);
  assert.deepEqual(v('=1="1"'), err('#VALUE'));
  assert.deepEqual(v('=TRUE>1'), err('#VALUE'));
  assert.equal(v('=B1=0'), true);
  assert.equal(v('=B1=""'), true);
  assert.equal(v('=B1=FALSE'), true);
  assert.equal(v('=B1=C1'), true);
  assert.equal(v('=B1<1'), true);
});

test('hidden: errors, names and parse failures', () => {
  const v = (f: string) => build({ A1: f }).get('A1');
  for (const bad of ['=', '=1+', '=(1', '=1 2', '=SUM(1,', '="open', '=1+*2', '=A1:', '=SUM(1,,2)', '=1)']) assert.deepEqual(v(bad), err('#PARSE'), bad);
  assert.deepEqual(v('=foo'), err('#NAME'));
  assert.deepEqual(v('=NOPE(1/0)'), err('#NAME'));
  assert.deepEqual(v('=#REF'), err('#REF'));
  assert.deepEqual(v('=A0'), err('#REF'));
  assert.deepEqual(v('=A10000+1'), err('#REF'));
  assert.deepEqual(v('=B1:B2'), err('#VALUE'));
  assert.deepEqual(v('=1+B1:B2'), err('#VALUE'));
  assert.deepEqual(v('=A0:B2'), err('#REF'));
  assert.deepEqual(v('=1/0+#REF'), err('#DIV/0'));
  assert.deepEqual(v('=#REF+1/0'), err('#REF'));
  assert.deepEqual(v('="x"+#REF'), err('#REF'));
  assert.deepEqual(v('=-(1/0)'), err('#DIV/0'));
  assert.deepEqual(v('=1&(1/0)'), err('#DIV/0'));
});

test('hidden: SUM, MIN, MAX, AVERAGE, COUNT over values and ranges', () => {
  const s = build({ A1: '1', A2: '2', A3: 'x', A4: 'TRUE', A5: '', A6: '4', B1: '=SUM(A1:A6)', B2: '=SUM(A6:A1, 10)', B3: '=MIN(A1:A6)', B4: '=MAX(A6:A1)', B5: '=AVERAGE(A1:A6)', B6: '=COUNT(A1:A6)', B7: '=SUM("5", TRUE)', B8: '=MIN(C1:C3)', B9: '=AVERAGE(C1:C3)', B10: '=SUM(A3)', B11: '=SUM("x")', B12: '=COUNT(A1, "5", A3, 7, TRUE)', B13: '=MAX(A1:B1, 0.5)', B14: '=SUM()' });
  assert.deepEqual(['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8'].map((r) => s.get(r)), [7, 17, 1, 4, 7 / 3, 3, 6, 0]);
  assert.deepEqual(s.get('B9'), err('#DIV/0'));
  assert.deepEqual(s.get('B10'), err('#VALUE'));
  assert.deepEqual(s.get('B11'), err('#VALUE'));
  assert.equal(s.get('B12'), 2);
  assert.equal(s.get('B13'), 7);
  assert.deepEqual(s.get('B14'), err('#VALUE'));
});

test('hidden: an error in a range passes on, the first by row then column; COUNT ignores errors', () => {
  const s = build({ A1: '1', B1: '=1/0', A2: '=#REF', B2: '=foo', C1: '=SUM(A1:B2)', C2: '=COUNT(A1:B2)', C3: '=SUM(B2:A1)', C4: '=SUM(A2, B1)', C5: '=MAX(B2:B2, A2)' });
  assert.deepEqual(s.get('C1'), err('#DIV/0'));
  assert.equal(s.get('C2'), 1);
  assert.deepEqual(s.get('C3'), err('#DIV/0'));
  assert.deepEqual(s.get('C4'), err('#REF'));
  assert.deepEqual(s.get('C5'), err('#NAME'));
});

test('hidden: IF and IFERROR only evaluate the branch they need', () => {
  const s = build({ A1: '=IF(TRUE, 1, 1/0)', A2: '=IF(FALSE, 1/0, 2)', A3: '=IF(0, 1)', A4: '=IF(2, "yes", "no")', A5: '=IF("x", 1, 2)', A6: '=IF(B1, 1, 2)', A7: '=IF(1/0, 1, 2)', A8: '=IFERROR(1/0, 9)', A9: '=IFERROR(4, 1/0)', A10: '=IFERROR(#REF, "fallback")', A11: '=IFERROR(1/0, 1/0)', A12: '=IF(TRUE)', A13: '=IF(TRUE, B1)', A14: '=IFERROR(A15, 0)', A15: '=1/0' });
  assert.deepEqual(['A1', 'A2', 'A3', 'A4'].map((r) => s.get(r)), [1, 2, false, 'yes']);
  assert.deepEqual(s.get('A5'), err('#VALUE'));
  assert.equal(s.get('A6'), 2);
  assert.deepEqual(s.get('A7'), err('#DIV/0'));
  assert.deepEqual(['A8', 'A9', 'A10'].map((r) => s.get(r)), [9, 4, 'fallback']);
  assert.deepEqual(s.get('A11'), err('#DIV/0'));
  assert.deepEqual(s.get('A12'), err('#VALUE'));
  assert.equal(s.get('A13'), 0);
  assert.equal(s.get('A14'), 0);
});

test('hidden: AND, OR, NOT', () => {
  const s = build({ A1: 'TRUE', A2: '1', A3: 'x', A4: '', B1: '=AND(A1, A2, 3)', B2: '=AND(A1, 0)', B3: '=OR(0, FALSE, A2)', B4: '=OR(0, FALSE)', B5: '=AND(A1:A4)', B7: '=AND("x")', B8: '=NOT(0)', B9: '=NOT(A1)', B10: '=AND(A4)', B11: '=NOT(1, 2)', B12: '=OR(A4, 1)', B13: '=AND(A1:A2, FALSE)' });
  assert.deepEqual(['B1', 'B2', 'B3', 'B4', 'B5'].map((r) => s.get(r)), [true, false, true, false, true]);
  assert.deepEqual(s.get('B7'), err('#VALUE'));
  assert.deepEqual([s.get('B8'), s.get('B9'), s.get('B10')], [true, false, false]);
  assert.deepEqual(s.get('B11'), err('#VALUE'));
  assert.equal(s.get('B12'), true);
  assert.equal(s.get('B13'), false);
});

test('hidden: ABS, ROUND, LEN, UPPER, LOWER, CONCAT', () => {
  const s = build({ A1: 'ab', A2: '3', A3: '', A4: 'cd', B1: '=ABS(-2.5)', B2: '=ROUND(1.005, 2)', B3: '=ROUND(2.5, 0)', B4: '=ROUND(-2.5, 0)', B5: '=ROUND(1234, -2)', B6: '=ROUND(0.15, 1)', B7: '=ROUND(2.567, 1.9)', B8: '=LEN(A1)', B9: '=LEN(12.50)', B10: '=LEN(A3)', B11: '=UPPER(A1)&LOWER("XY")', B12: '=CONCAT(A1:A4, "!", 5)', B13: '=CONCAT(A1, TRUE)', B14: '=ABS("x")', B15: '=ROUND(1)', B16: '=LEN(1/0)', B17: '=CONCAT(A1:A2, 1/0)', B18: '=ROUND(-0.4, 0)', B19: '=ROUND(1.255, 2)' });
  assert.deepEqual(['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7'].map((r) => s.get(r)), [2.5, 1.01, 3, -3, 1200, 0.2, 2.6]);
  assert.deepEqual(['B8', 'B9', 'B10'].map((r) => s.get(r)), [2, 4, 0]);
  assert.equal(s.get('B11'), 'ABxy');
  assert.equal(s.get('B12'), 'ab3cd!5');
  assert.equal(s.get('B13'), 'abTRUE');
  assert.deepEqual(s.get('B14'), err('#VALUE'));
  assert.deepEqual(s.get('B15'), err('#VALUE'));
  assert.deepEqual(s.get('B16'), err('#DIV/0'));
  assert.deepEqual(s.get('B17'), err('#DIV/0'));
  assert.equal(Object.is(s.get('B18'), -0) || s.get('B18') === 0, true);
  assert.equal(s.get('B19'), 1.26);
});

test('hidden: set returns the cells whose value changed, by row then column', () => {
  const s = createSheet();
  assert.deepEqual(s.set('B2', '=A1+A2'), ['B2']);
  assert.deepEqual(s.set('C1', '=B2*2'), ['C1']);
  assert.deepEqual(s.set('A1', '5'), ['A1', 'C1', 'B2']);
  assert.deepEqual(s.set('A2', '1'), ['C1', 'A2', 'B2']);
  assert.deepEqual(s.set('A1', '5'), []);
  assert.deepEqual(s.set('A1', '5.0'), []);
  assert.deepEqual(s.set('A1', ' 5 '), []);
  assert.deepEqual(s.set('D1', '=IF(A1>100, B2, 7)'), ['D1']);
  assert.deepEqual(s.set('A1', '6'), ['A1', 'C1', 'B2']);
  assert.deepEqual(s.set('B2', '=A1+A2+0'), []);
  assert.deepEqual(s.set('A1', ''), ['A1', 'C1', 'B2']);
  assert.deepEqual(s.set('A1', '=1/0'), ['A1', 'C1', 'D1', 'B2']);
  assert.deepEqual(s.set('A1', '=2/0'), []);
  assert.deepEqual(s.set('A1', '=#REF'), ['A1', 'C1', 'D1', 'B2']);
  assert.deepEqual(s.set('A1', 'TRUE'), ['A1', 'C1', 'D1', 'B2']);
  assert.deepEqual([s.get('B2'), s.get('C1'), s.get('D1')], [2, 4, err('#VALUE')]);
});

test('hidden: a change updates the dependents in a good order (a diamond is evaluated from the top)', () => {
  const s = build({ A1: '1', B1: '=A1+1', B2: '=A1*10', C1: '=B1+B2', D1: '=C1+A1+B2' });
  assert.deepEqual([s.get('C1'), s.get('D1')], [12, 23]);
  assert.deepEqual(s.set('A1', '2'), ['A1', 'B1', 'C1', 'D1', 'B2']);
  assert.deepEqual([s.get('B1'), s.get('B2'), s.get('C1'), s.get('D1')], [3, 20, 23, 45]);
});

test('hidden: a cell that depends on a range depends on every cell of it, also the empty ones', () => {
  const s = build({ A1: '1', C3: '=SUM(A1:B2)', D1: '=C3+1' });
  assert.deepEqual(s.set('B2', '10'), ['D1', 'B2', 'C3']);
  assert.deepEqual(s.set('A3', '5'), ['A3']);
  assert.equal(s.get('C3'), 11);
  assert.deepEqual(s.set('B1', '=A1+B2'), ['B1', 'D1', 'C3']);
  assert.equal(s.get('D1'), 23);
});

test('hidden: cycles give #CYCLE to the cells on them and spread to what reads them; cutting the cycle heals all', () => {
  const s = build({ A1: '=B1', B1: '=C1', C1: '=1', D1: '=A1+1', E1: '=IF(TRUE, 5, A1)', F1: '=IFERROR(A1, "ok")' });
  assert.deepEqual(s.set('C1', '=A1'), ['A1', 'B1', 'C1', 'D1', 'F1']);
  for (const r of ['A1', 'B1', 'C1', 'D1']) assert.deepEqual(s.get(r), err('#CYCLE'), r);
  assert.equal(s.get('E1'), 5, 'a cell that reads the cycle only in a branch it does not take, but is not on it');
  assert.equal(s.get('F1'), 'ok');
  s.set('C1', '=7');
  assert.deepEqual(['A1', 'B1', 'C1', 'D1'].map((r) => s.get(r)), [7, 7, 7, 8]);
  s.set('G1', '=G1');
  assert.deepEqual(s.get('G1'), err('#CYCLE'));
  s.set('H1', '=IF(TRUE, 1, H1)');
  assert.deepEqual(s.get('H1'), err('#CYCLE'));
  s.set('I1', '=SUM(I1:I3)');
  assert.deepEqual(s.get('I1'), err('#CYCLE'));
  s.set('J1', '=SUM(K1:K3)');
  s.set('K2', '=J1');
  assert.deepEqual(s.get('J1'), err('#CYCLE'));
  assert.deepEqual(s.get('K2'), err('#CYCLE'));
  s.set('K2', '3');
  assert.equal(s.get('J1'), 3);
});

test('hidden: precedents and dependents', () => {
  const s = build({ A1: '1', B1: '=A1+SUM(a1:c3, B1)*A1', C1: '=B1+Z99', D1: '=C1', E1: '=A1', F1: '=A0+B1+A10000+SUM(B3:A2)', G1: '=D1', H1: 'text' });
  assert.deepEqual(s.precedents('B1'), ['A1', 'A1:C3', 'B1']);
  assert.deepEqual(s.precedents('F1'), ['B1', 'A2:B3']);
  assert.deepEqual(s.precedents('A1'), []);
  assert.deepEqual(s.precedents('H1'), []);
  assert.deepEqual(s.precedents('Q9'), []);
  assert.deepEqual(s.dependents('A1'), ['B1', 'C1', 'D1', 'E1', 'F1', 'G1']);
  assert.deepEqual(s.dependents('Z99'), ['B1', 'C1', 'D1', 'F1', 'G1']);
  assert.deepEqual(s.dependents('G1'), []);
  assert.deepEqual(s.dependents('B1'), ['B1', 'C1', 'D1', 'F1', 'G1']);
  assert.deepEqual(s.dependents('B2'), ['B1', 'C1', 'D1', 'F1', 'G1']);
  s.set('B1', '5');
  assert.deepEqual(s.dependents('A1'), ['E1']);
});

test('hidden: a column of 9,000 formulas, each adding 1 to the one above, does not overflow and updates quickly', { timeout: 60000 }, () => {
  const s = createSheet();
  s.set('A1', '1');
  for (let r = 2; r <= 9000; r++) s.set(`A${r}`, `=A${r - 1}+1`);
  assert.equal(s.get('A9000'), 9000);
  const t0 = Date.now();
  for (let i = 0; i < 20; i++) { const changed = s.set('A1', String(i + 2)); assert.equal(changed.length, 9000); }
  assert.equal(s.get('A9000'), 9020);
  assert.ok(Date.now() - t0 < 20000);
  assert.equal(s.dependents('A1').length, 8999);
  s.set('A4500', '=A9000');
  assert.deepEqual(s.get('A9000'), err('#CYCLE'));
  assert.equal(s.get('A4499'), 4519);
  s.set('A4500', '=A4499+1');
  assert.equal(s.get('A9000'), 9020);
});

test('hidden: a big range over a nearly empty sheet is quick', { timeout: 30000 }, () => {
  const s = build({ A2: '2', ZZ9999: '3', B5: 'x', C1: '=SUM(A2:ZZ9999)', D1: '=COUNT(ZZ9999:A2)' });
  assert.equal(s.get('C1'), 5);
  assert.equal(s.get('D1'), 2);
  const t0 = Date.now();
  for (let i = 0; i < 50; i++) s.set('A2', String(i));
  assert.ok(Date.now() - t0 < 10000);
  assert.equal(s.get('C1'), 52);
  assert.deepEqual(s.set('ZZ9999', '=1/0'), ['C1', 'D1', 'ZZ9999']);
  assert.deepEqual(s.get('C1'), err('#DIV/0'));
  assert.equal(s.get('D1'), 1);
});

test('hidden: toCSV writes the computed values of the used rectangle', () => {
  const s = build({ A1: 'name', B1: 'say, "hi"', D1: '=1/3', A2: '=A1&"!"', B2: 'two\nlines', C3: 'TRUE', D3: '=1/0', A4: '' });
  assert.equal(s.toCSV(), ['name,"say, ""hi""",,0.333333333333', 'name!,"two\nlines",,', ',,TRUE,#DIV/0'].join('\n'));
  assert.equal(createSheet().toCSV(), '');
  const t = build({ C2: '5' });
  assert.equal(t.toCSV(), ',,\n,,5');
  t.set('C2', '');
  assert.equal(t.toCSV(), '');
});

test('hidden: loadCSV reads quotes and line breaks, makes formulas, and keeps the sheet when a field is outside the grid', () => {
  const s = build({ Z1: 'old' });
  s.loadCSV('a,"b,""c""",=A2+1\r\n5,"line\nbreak",=C1&"x"\r\n');
  assert.deepEqual(['A1', 'B1', 'C1', 'A2', 'B2', 'C2', 'Z1'].map((r) => s.get(r)), ['a', 'b,"c"', 6, 5, 'line\nbreak', '6x', null]);
  s.loadCSV('1,2\n3');
  assert.deepEqual(['A1', 'B1', 'A2', 'B2'].map((r) => s.get(r)), [1, 2, 3, null]);
  s.loadCSV('=B1+1,10\n,\n');
  assert.deepEqual([s.get('A1'), s.get('A2'), s.get('B2')], [11, null, null]);
  assert.equal(s.toCSV(), '11,10');
  const before = s.toCSV();
  assert.throws(() => s.loadCSV(`${'x,'.repeat(702)}y`), RangeError);
  assert.throws(() => s.loadCSV('x\n'.repeat(10000)), RangeError);
  assert.equal(s.toCSV(), before);
  s.loadCSV('x\n'.repeat(9999));
  assert.equal(s.get('A9999'), 'x');
  s.loadCSV('');
  assert.equal(s.toCSV(), '');
  s.loadCSV('1,2,3\n=SUM(A1:C1),,"=1+1"');
  assert.deepEqual([s.get('A2'), s.get('C2')], [6, 2]);
  assert.equal(s.toCSV(), '1,2,3\n6,,2');
});

test('hidden: a small budget', () => {
  const s = createSheet();
  const cents = (r: string) => Math.round((s.get(r) as number) * 100) / 100;
  s.loadCSV(['item,price,qty,total', 'pen,1.20,10,=B2*C2', 'ink,7.5,2,=B3*C3', 'paper,0.05,500,=B4*C4', ',,sum,=SUM(D2:D4)', ',,tax,"=ROUND(D5*0.17, 2)"', ',,grand,=D5+D6'].join('\n'));
  assert.deepEqual(['D2', 'D3', 'D4', 'D5', 'D6', 'D7'].map(cents), [12, 15, 25, 52, 8.84, 60.84]);
  assert.deepEqual(s.set('C2', '20'), ['C2', 'D2', 'D5', 'D6', 'D7']);
  assert.equal(cents('D7'), 74.88);
  assert.equal(s.toCSV().split('\n')[6], ',,grand,74.88');
});
