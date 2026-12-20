import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compile } from '../src/index.ts';

const all = (p: string, t: string) => compile(p).findAll(t).map((m) => `${m.start},${m.end}`).join(' ');

test('hidden: literals, dot, and the whole-text rule of test()', () => {
  assert.equal(compile('abc').test('abc'), true);
  assert.equal(compile('abc').test('abcd'), false);
  assert.equal(compile('abc').test('xabc'), false);
  assert.equal(compile('a.c').test('abc'), true);
  assert.equal(compile('a.c').test('a\nc'), false);
  assert.equal(compile('').test(''), true);
  assert.equal(compile('').test('a'), false);
  assert.equal(compile(']}').test(']}'), true);
});

test('hidden: search finds the leftmost match, and the longest at that start', () => {
  assert.deepEqual(compile('a|ab').search('ab'), { start: 0, end: 2 });
  assert.deepEqual(compile('ab|a').search('ab'), { start: 0, end: 2 });
  assert.deepEqual(compile('b+').search('abbbc'), { start: 1, end: 4 });
  assert.deepEqual(compile('(a|ab)(c|bcd)').search('abcd'), { start: 0, end: 4 });
  assert.deepEqual(compile('x*').search('abc'), { start: 0, end: 0 });
  assert.equal(compile('z').search('abc'), null);
});

test('hidden: a later start with a longer match loses to an earlier start', () => {
  assert.deepEqual(compile('abcd|bcdefg|cd').search('abcdefg'), { start: 0, end: 4 });
  assert.deepEqual(compile('b|abcd').search('abcd'), { start: 0, end: 4 });
  assert.deepEqual(compile('cd|abcdx').search('abcdx'), { start: 0, end: 5 });
});

test('hidden: search from an index', () => {
  const r = compile('a+');
  assert.deepEqual(r.search('aabaa', 2), { start: 3, end: 5 });
  assert.deepEqual(r.search('aabaa', 1), { start: 1, end: 2 });
  assert.equal(r.search('aabaa', 5), null);
  assert.deepEqual(compile('x*').search('abc', 3), { start: 3, end: 3 });
  for (const bad of [-1, 4, 1.5, Number.NaN]) assert.throws(() => compile('a').search('abc', bad), RangeError, String(bad));
});

test('hidden: findAll, with empty matches', () => {
  assert.equal(all('a*', 'baac'), '0,0 1,3 3,3 4,4');
  assert.equal(all('a', 'banana'), '1,2 3,4 5,6');
  assert.equal(all('', 'ab'), '0,0 1,1 2,2');
  assert.equal(all('x', 'abc'), '');
  assert.equal(all('a|ab', 'abab'), '0,2 2,4');
  assert.equal(all('\\d+', 'a12b345'), '1,3 4,7');
});

test('hidden: ^ and $ are about the whole text, wherever they stand', () => {
  assert.deepEqual(compile('^a').search('ba'), null);
  assert.deepEqual(compile('a$').search('ab'), null);
  assert.deepEqual(compile('a$').search('ba'), { start: 1, end: 2 });
  assert.deepEqual(compile('^a').search('aa', 1), null);
  assert.equal(compile('a^b').test('ab'), false);
  assert.equal(compile('a$b').test('ab'), false);
  assert.equal(compile('^$').test(''), true);
  assert.equal(compile('(^a|b)c').test('ac'), true);
  assert.equal(compile('(^a|b)c').test('bc'), true);
  assert.equal(all('^', 'ab'), '0,0');
  assert.equal(all('$', 'ab'), '2,2');
  assert.equal(all('^a|b$', 'aab'), '0,1 2,3');
});

test('hidden: escapes and classes', () => {
  assert.equal(compile('\\d\\d').test('42'), true);
  assert.equal(compile('\\D').test('4'), false);
  assert.equal(compile('\\w+').test('ab_9'), true);
  assert.equal(compile('\\w').test('-'), false);
  assert.equal(compile('\\W').test('-'), true);
  assert.equal(compile('\\s\\S').test(' x'), true);
  assert.equal(compile('\\s').test('\t'), true);
  assert.equal(compile('\\n\\t\\r').test('\n\t\r'), true);
  assert.equal(compile('\\.\\*\\\\\\(\\[').test('.*\\(['), true);
  assert.equal(compile('a\\-b').test('a-b'), true);
  assert.equal(compile('\\q').test('q'), true);
  assert.equal(compile('.').test('é'), true);
});

test('hidden: sets', () => {
  assert.equal(compile('[abc]+').test('cab'), true);
  assert.equal(compile('[a-c]').test('d'), false);
  assert.equal(compile('[^a-c]').test('d'), true);
  assert.equal(compile('[^a-c]').test('\n'), true);
  assert.equal(compile('[]a]+').test(']a]'), true);
  assert.equal(compile('[^]a]').test(']'), false);
  assert.equal(compile('[a-]+').test('a-a'), true);
  assert.equal(compile('[-a]+').test('-a'), true);
  assert.equal(compile('[\\d_]+').test('1_2'), true);
  assert.equal(compile('[\\w.]+').test('a.b'), true);
  assert.equal(compile('[\\]\\\\]+').test(']\\'), true);
  assert.equal(compile('[.*+?]+').test('.*+?'), true);
  assert.equal(compile('[a-cx-z]+').test('azb'), true);
  assert.equal(compile('[\\S]').test(' '), false);
  assert.equal(compile('[\\n]').test('\n'), true);
});

test('hidden: groups, alternation and empty alternatives', () => {
  assert.equal(compile('(ab)+').test('ababab'), true);
  assert.equal(compile('(ab)+').test('aba'), false);
  assert.equal(compile('a|').test(''), true);
  assert.equal(compile('a|').test('a'), true);
  assert.equal(compile('(|a)b').test('b'), true);
  assert.equal(compile('()').test(''), true);
  assert.equal(compile('(a|b)*c').test('abbac'), true);
  assert.equal(compile('((a)|(b))+').test('abba'), true);
  assert.equal(compile('(a(b(c)))').test('abc'), true);
  assert.deepEqual(compile('(a|)+b').search('xaab'), { start: 1, end: 4 });
});

test('hidden: repeats', () => {
  assert.equal(compile('a{3}').test('aaa'), true);
  assert.equal(compile('a{3}').test('aa'), false);
  assert.equal(compile('a{2,}').test('aaaaa'), true);
  assert.equal(compile('a{2,}').test('a'), false);
  assert.equal(compile('a{2,4}').test('aaaaa'), false);
  assert.equal(compile('a{2,4}').test('aaaa'), true);
  assert.equal(compile('a{0}b').test('b'), true);
  assert.equal(compile('a{0,0}b').test('b'), true);
  assert.equal(compile('(ab){2}').test('abab'), true);
  assert.equal(compile('(ab){0,2}c').test('c'), true);
  assert.equal(compile('(a?){3}').test(''), true);
  assert.equal(compile('(a*)*').test('aaa'), true);
  assert.equal(compile('(a*)+').test(''), true);
  assert.equal(compile('a+').test(''), false);
  assert.equal(compile('a?').test('aa'), false);
  assert.deepEqual(compile('a{1000}').search('a'.repeat(1000)), { start: 0, end: 1000 });
  assert.deepEqual(compile('a{2,3}').search('aaaa'), { start: 0, end: 3 });
  assert.equal(all('a{2}', 'aaaaa'), '0,2 2,4');
});

test('hidden: pattern errors are SyntaxErrors', () => {
  const bad = ['*a', 'a**', 'a+?', '(*)', '|*', '^*', '$+', 'a|*', '(', ')', 'a)', '(a', '((a)', '[', '[a', '[^', '[]', '[z-a]', '\\', 'a\\', '[a\\', 'a{', 'a{x}', 'a{1', 'a{1,', 'a{,2}', 'a{2,1}', 'a{1001}', 'a{0,1001}', 'a{ 1}', 'a{1, 2}', 'a{-1}', '{1}', '(a|{2})', 'a{1}{2}'];
  for (const p of bad) assert.throws(() => compile(p), SyntaxError, JSON.stringify(p));
  for (const ok of ['a{1000}', 'a{0,1000}', 'a{0}', 'x}', 'x]', '[]]', '[a-a]', '[+]', '(a)(b)', '()*', '(|)']) assert.doesNotThrow(() => compile(ok), JSON.stringify(ok));
});

test('hidden: a random mix agrees with JavaScript RegExp where the two mean the same', () => {
  // patterns without alternation inside repeats and without nested optional parts: leftmost-first and leftmost-longest agree
  const pats = ['a+b', 'a*b', '[ab]+c', 'x?y+', '(ab)*c', '\\d{2,3}', 'a.c', '[^a]+', 'ab|cd', 'a{2}b?', '^a*', 'b$'];
  const alpha = 'abcxy12';
  let seed = 31337;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (let k = 0; k < 400; k++) {
    const p = pats[rnd(pats.length)];
    const t = Array.from({ length: rnd(10) }, () => alpha[rnd(alpha.length)]).join('');
    const js = new RegExp(p).exec(t);
    const mine = compile(p).search(t);
    if (['ab|cd'].includes(p) || !js) { assert.equal(mine === null, js === null, `${p} on ${t}`); if (js && mine) assert.equal(mine.start, js.index); continue; }
    assert.deepEqual(mine, { start: js.index, end: js.index + js[0].length }, `${p} on ${t}`);
  }
});
