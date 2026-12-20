import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRouter } from '../src/index.ts';

const make = (...patterns: string[]) => { const r = createRouter<string>(); for (const p of patterns) r.add(p, p); return r; };
const hit = (r: ReturnType<typeof make>, url: string) => { const m = r.match(url); return m && { value: m.value, params: m.params }; };

test('hidden: static, parameter and wildcard segments', () => {
  const r = make('/', '/users', '/users/:id', '/users/:id/posts/:post', '/files/*');
  assert.deepEqual(hit(r, '/'), { value: '/', params: {} });
  assert.deepEqual(hit(r, '/users'), { value: '/users', params: {} });
  assert.deepEqual(hit(r, '/users/42'), { value: '/users/:id', params: { id: '42' } });
  assert.deepEqual(hit(r, '/users/42/posts/7'), { value: '/users/:id/posts/:post', params: { id: '42', post: '7' } });
  assert.deepEqual(hit(r, '/files/a/b/c.txt'), { value: '/files/*', params: { '*': 'a/b/c.txt' } });
  assert.deepEqual(hit(r, '/files/x'), { value: '/files/*', params: { '*': 'x' } });
  assert.equal(r.match('/nope'), null);
  assert.equal(r.match('/users/42/posts'), null);
  assert.equal(r.size(), 5);
});

test('hidden: a wildcard needs one or more segments', () => {
  const r = make('/files/*');
  assert.equal(r.match('/files'), null);
  assert.equal(r.match('/files/'), null);
  assert.deepEqual(hit(r, '/files/a/'), { value: '/files/*', params: { '*': 'a' } });
});

test('hidden: static beats parameter beats wildcard', () => {
  const r = make('/a/*', '/a/:x', '/a/b');
  assert.equal(hit(r, '/a/b')?.value, '/a/b');
  assert.deepEqual(hit(r, '/a/c'), { value: '/a/:x', params: { x: 'c' } });
  assert.deepEqual(hit(r, '/a/c/d'), { value: '/a/*', params: { '*': 'c/d' } });
});

test('hidden: a choice that leads nowhere is given up (backtracking)', () => {
  const r = make('/a/b/c', '/a/:x/d', '/*');
  assert.deepEqual(hit(r, '/a/b/c'), { value: '/a/b/c', params: {} });
  assert.deepEqual(hit(r, '/a/b/d'), { value: '/a/:x/d', params: { x: 'b' } });
  assert.deepEqual(hit(r, '/a/b/e'), { value: '/*', params: { '*': 'a/b/e' } });
  const r2 = make('/p/:a/q/:b', '/p/x/*');
  assert.deepEqual(hit(r2, '/p/x/q/1'), { value: '/p/x/*', params: { '*': 'q/1' } });
  assert.deepEqual(hit(r2, '/p/y/q/1'), { value: '/p/:a/q/:b', params: { a: 'y', b: '1' } });
});

test('hidden: the parameters of the winning path only', () => {
  const r = make('/a/:x/b/:y/zzz', '/a/:p/b/:q');
  assert.deepEqual(hit(r, '/a/1/b/2'), { value: '/a/:p/b/:q', params: { p: '1', q: '2' } });
  assert.deepEqual(hit(r, '/a/1/b/2/zzz'), { value: '/a/:x/b/:y/zzz', params: { x: '1', y: '2' } });
});

test('hidden: a trailing slash, a query and a hash are ignored; an empty segment is no match', () => {
  const r = make('/users/', '/users/:id', '/*');
  assert.equal(hit(r, '/users/')?.value, '/users/');
  assert.deepEqual(hit(r, '/users/9/?page=2#top'), { value: '/users/:id', params: { id: '9' } });
  assert.deepEqual(hit(r, '/users?x=/y'), { value: '/users/', params: {} });
  assert.deepEqual(hit(r, '/users#/a/b'), { value: '/users/', params: {} });
  assert.equal(r.match('/users//9'), null);
  assert.equal(r.match('users'), null);
  assert.equal(r.match(''), null);
  assert.equal(r.match('?a=/b'), null);
});

test('hidden: percent-escapes are decoded in parameters, not in static or wildcard segments', () => {
  const r = make('/s/:q', '/w/*', '/caf%C3%A9');
  assert.deepEqual(hit(r, '/s/a%20b%2Fc'), { value: '/s/:q', params: { q: 'a b/c' } });
  assert.deepEqual(hit(r, '/s/100%'), { value: '/s/:q', params: { q: '100%' } });
  assert.deepEqual(hit(r, '/s/%E0%A4%A'), { value: '/s/:q', params: { q: '%E0%A4%A' } });
  assert.equal(hit(r, '/caf%C3%A9')?.value, '/caf%C3%A9');
  assert.equal(r.match('/café'), null);
});

test('hidden: static segments are case sensitive; a segment that looks like a parameter name is plain text in a url', () => {
  const r = make('/Users/:id');
  assert.equal(r.match('/users/1'), null);
  assert.deepEqual(hit(r, '/Users/:id'), { value: '/Users/:id', params: { id: ':id' } });
  assert.deepEqual(hit(r, '/Users/*'), { value: '/Users/:id', params: { id: '*' } });
});

test('hidden: add throws for a bad pattern and changes nothing', () => {
  const r = createRouter<number>();
  for (const bad of ['users', '', '/a//b', '/a/*/b', '/a/:', '/a/:b-c', '/a/:id/b/:id', '/a/*/*']) assert.throws(() => r.add(bad, 1), Error, JSON.stringify(bad));
  assert.equal(r.size(), 0);
  assert.equal(r.match('/a'), null);
  r.add('/a/:id', 1);
  assert.throws(() => r.add('/a/:other', 2), Error);
  assert.throws(() => r.add('/a/:id/', 2), Error);
  assert.equal(r.size(), 1);
  assert.deepEqual(r.match('/a/5'), { value: 1, params: { id: '5' } });
});

test('hidden: the same shape clashes whatever the names; other shapes do not', () => {
  const r = createRouter<string>();
  r.add('/u/:id', 'p'); r.add('/u/*', 'w'); r.add('/u', 's'); r.add('/u/:id/x', 'px'); r.add('/', 'root');
  assert.throws(() => r.add('/u/*', 'again'), Error);
  assert.throws(() => r.add('/u', 'again'), Error);
  assert.throws(() => r.add('/', 'again'), Error);
  assert.throws(() => r.add('/u/:name/x', 'again'), Error);
  assert.equal(r.size(), 5);
  r.add('/u/:id/y', 'ok');
  assert.equal(r.size(), 6);
});

test('hidden: a failed add leaves no half-made route', () => {
  const r = createRouter<string>();
  r.add('/a/:x', 'one');
  assert.throws(() => r.add('/a/:y/b/:y', 'bad'), Error);
  assert.throws(() => r.add('/a/:z', 'clash'), Error);
  assert.equal(r.match('/a/1/b/2'), null);
  assert.equal(r.size(), 1);
});
