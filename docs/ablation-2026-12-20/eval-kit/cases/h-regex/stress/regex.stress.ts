import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compile } from '../src/index.ts';

const BUDGET_MS = 3000;
const timed = (f: () => void): number => { const t = performance.now(); f(); return performance.now() - t; };

test('stress: (a|a)*b and (a*)*c on 5,000 a\'s', () => {
  const text = 'a'.repeat(5000);
  let r1 = true; let r2 = true; let s1: unknown = 1;
  const ms = timed(() => { r1 = compile('(a|a)*b').test(text); r2 = compile('(a*)*c').test(`${text}`); s1 = compile('(a|aa)+$').search(`${text}b`); });
  assert.equal(r1, false); assert.equal(r2, false); assert.equal(s1, null);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: counted repeats on 5,000 characters', () => {
  const text = 'ab'.repeat(2500);
  let m: unknown; let all = 0;
  const ms = timed(() => { m = compile('(ab){1,1000}c').search(text); all = compile('(ab){1,1000}').findAll(text).length; });
  assert.equal(m, null);
  assert.equal(all, 3);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: a search that fails everywhere on 20,000 characters', () => {
  const text = 'a'.repeat(20000);
  let m: unknown = 1;
  const ms = timed(() => { m = compile('a*b').search(text); });
  assert.equal(m, null);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: findAll on a long text with many matches', () => {
  const text = 'ab '.repeat(30000);
  let n = 0;
  const ms = timed(() => { n = compile('[a-z]+').findAll(text).length; });
  assert.equal(n, 30000);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});

test('stress: a long alternation and a long pattern', () => {
  const words = Array.from({ length: 2000 }, (_, i) => `w${i}x`);
  const r = compile(`(${words.join('|')})+`);
  let ok = false;
  const ms = timed(() => { ok = r.test('w1999xw0xw1000x'.repeat(200)); });
  assert.equal(ok, true);
  assert.ok(ms < BUDGET_MS, `took ${Math.round(ms)} ms`);
});
