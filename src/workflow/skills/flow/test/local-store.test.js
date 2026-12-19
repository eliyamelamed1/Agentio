'use strict';
// Keeping the owner's interview answers across edits of the questions, and picking a free local port (issue 102).
const test = require('node:test'); const assert = require('node:assert');
const S = require('../local-store.js');
const q = (key, question, ...titles) => ({ key, question, options: titles.map((title) => ({ title })) });
const base = () => [q('a', 'Which store?', 'File', 'Db'), q('b', 'Which port?', 'Fixed', 'Free'), q('c', 'Which name?', 'Short', 'Long')];
const round = (answers, questions) => S.fromStored(questions, S.toStored(base(), answers));

test('answers come back unchanged for the same questions', () => {
  assert.deepEqual(round([1, 0, null], base()), [1, 0, null]);
});
test('reordered questions keep their answers at the new positions', () => {
  const [a, b, c] = base();
  assert.deepEqual(round([1, 0, 1], [c, a, b]), [1, 1, 0]);
});
test('a reworded question clears only that answer', () => {
  const qs = base(); qs[1] = q('b', 'Which port number?', 'Fixed', 'Free');
  assert.deepEqual(round([1, 0, 1], qs), [1, null, 1]);
});
test('options reordered clears only that answer', () => {
  const qs = base(); qs[0] = q('a', 'Which store?', 'Db', 'File');
  assert.deepEqual(round([1, 0, 1], qs), [null, 0, 1]);
});
test('an option reworded clears only that answer', () => {
  const qs = base(); qs[2] = q('c', 'Which name?', 'Short', 'Longer');
  assert.deepEqual(round([1, 0, 1], qs), [1, 0, null]);
});
test('a removed question clears its answer, the others stay', () => {
  const [a, , c] = base();
  assert.deepEqual(round([1, 0, 1], [a, c]), [1, 1]);
});
test('own text answers behave like option indexes', () => {
  assert.deepEqual(round(['my own', 0, null], base()), ['my own', 0, null]);
  const qs = base(); qs[0] = q('a', 'Which store, exactly?', 'File', 'Db');
  assert.deepEqual(round(['my own', 0, null], qs), [null, 0, null]);
});
test('duplicate or missing keys never crash', () => {
  const dup = [q('a', 'X?', 'p'), q('a', 'Y?', 'p'), { question: 'no key', options: [] }];
  assert.doesNotThrow(() => S.fromStored(dup, S.toStored(dup, [0, 0, 'z'])));
  assert.doesNotThrow(() => S.fromStored(dup, null));
  assert.equal(S.fromStored(dup, {}).length, 3);
});
test('the list fingerprint changes when any question changes and not when nothing does', () => {
  const qs = base(); qs[0] = q('a', 'Which store?', 'File', 'Db2');
  assert.equal(S.questionsPrint(base()), S.questionsPrint(base()));
  assert.notEqual(S.questionsPrint(base()), S.questionsPrint(qs));
});
test('all 20 ports busy: an error names the range tried', async () => {
  const seen = []; await assert.rejects(S.pickPort(4000, async (p) => { seen.push(p); return false; }),
    (e) => e instanceof Error && /4000/.test(e.message) && /4019/.test(e.message) && /no free port/i.test(e.message));
  assert.equal(seen.length, S.PORT_TRIES); assert.equal(S.PORT_TRIES, 20);
});
test('the third port free: it is returned and no later port is tried', async () => {
  const seen = []; const port = await S.pickPort(4000, async (p) => { seen.push(p); return p === 4002; });
  assert.equal(port, 4002); assert.deepEqual(seen, [4000, 4001, 4002]);
});
