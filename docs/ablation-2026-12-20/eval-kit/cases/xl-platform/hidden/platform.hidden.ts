import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConflictError, NotFoundError, QueryError, createJobs, createPlatform, createStore } from '../src/index.ts';

const clock = (t = 0) => { const c = { t, now: () => c.t }; return c; };
const mk = (opts?: { indexes?: string[]; ttlField?: string }) => { const s = createStore(() => 0); s.createCollection('c', opts); return s; };
const ids = (docs: { id: string }[]) => docs.map((d) => d.id);

test('hidden store: ids, versions, copies and errors', () => {
  const s = mk();
  const a = s.insert('c', { x: 1 });
  assert.deepEqual(a, { id: 'd1', _v: 1, x: 1 });
  assert.equal(s.insert('c', { id: 'd2', y: 1 }).id, 'd2');
  assert.equal(s.insert('c', { z: 1 }).id, 'd3'); // generated ids skip ids in use
  a.x = 99;
  assert.equal(s.get('c', 'd1')!.x, 1);
  assert.throws(() => s.insert('c', { id: 'd1' }), ConflictError);
  assert.throws(() => s.insert('c', { id: '' }), TypeError);
  assert.throws(() => s.insert('c', { id: 5 } as never), TypeError);
  assert.throws(() => s.insert('c', [] as never), TypeError);
  assert.throws(() => s.insert('nope', {}), NotFoundError);
  const u = s.update('c', 'd1', { x: 2, id: 'zzz', _v: 50, w: { n: 1 } });
  assert.deepEqual(u, { id: 'd1', _v: 2, x: 2, w: { n: 1 } });
  assert.throws(() => s.update('c', 'd1', { x: 3 }, 1), ConflictError);
  assert.equal(s.get('c', 'd1')!._v, 2);
  assert.equal(s.update('c', 'd1', { x: 3 }, 2)._v, 3);
  assert.throws(() => s.update('c', 'nope', {}), NotFoundError);
  assert.equal(s.remove('c', 'd1'), true);
  assert.equal(s.remove('c', 'd1'), false);
  assert.equal(s.get('c', 'd1'), undefined);
  assert.throws(() => s.createCollection('c'), ConflictError);
  assert.deepEqual(s.collectionInfo('c'), { indexes: [], ttlField: undefined });
  assert.throws(() => s.collectionInfo('q'), NotFoundError);
  s.createCollection('b', { indexes: ['k'], ttlField: 't' });
  assert.deepEqual(s.collections(), ['c', 'b']);
  assert.deepEqual(s.collectionInfo('b'), { indexes: ['k'], ttlField: 't' });
});

test('hidden query: equality, operators, logic and nested fields', () => {
  const s = mk();
  s.insert('c', { id: 'a', n: 1, s: 'x', o: { p: 5 } });
  s.insert('c', { id: 'b', n: 2, s: 'y', o: { p: 7 } });
  s.insert('c', { id: 'c', n: 3, flag: true });
  s.insert('c', { id: 'd', n: null, s: 'x' });
  const f = (filter: object) => ids(s.find('c', { filter }));
  assert.deepEqual(f({}), ['a', 'b', 'c', 'd']);
  assert.deepEqual(f({ s: 'x' }), ['a', 'd']);
  assert.deepEqual(f({ n: null }), ['d']);
  assert.deepEqual(f({ s: null }), ['c']);
  assert.deepEqual(f({ n: { $gt: 1, $lt: 3 } }), ['b']);
  assert.deepEqual(f({ n: { $gte: 2 } }), ['b', 'c']);
  assert.deepEqual(f({ s: { $gt: 'x' } }), ['b']);
  assert.deepEqual(f({ n: { $gt: 'a' } }), []);
  assert.deepEqual(f({ s: { $ne: 'x' } }), ['b', 'c']);
  assert.deepEqual(f({ n: { $in: [1, 3, null] } }), ['a', 'c', 'd']);
  assert.deepEqual(f({ 'o.p': { $gte: 6 } }), ['b']);
  assert.deepEqual(f({ flag: true }), ['c']);
  assert.deepEqual(f({ $or: [{ n: 1 }, { s: 'y' }] }), ['a', 'b']);
  assert.deepEqual(f({ $and: [{ n: { $gte: 1 } }, { $not: { s: 'x' } }] }), ['b', 'c']);
  assert.deepEqual(f({ $not: { n: { $gte: 2 } } }), ['a', 'd']);
  assert.equal(s.count('c', { s: 'x' }), 2);
  assert.equal(s.count('c'), 4);
});

test('hidden query: bad queries throw QueryError, even on an empty collection', () => {
  const s = mk();
  const bad: object[] = [{ $nope: 1 }, { n: { $bad: 1 } }, { n: [1] }, { n: { a: 1 } }, { n: { $in: 5 } }, { $and: {} }, { $or: 'x' }, { n: { $gt: 1, k: 2 } }, { $not: 5 }];
  for (const filter of bad) assert.throws(() => s.find('c', { filter }), QueryError, JSON.stringify(filter));
  for (const q of [{ limit: -1 }, { offset: 1.5 }, { limit: 0.5 }, { offset: -2 }]) assert.throws(() => s.find('c', q), QueryError);
  assert.deepEqual(s.find('c', { limit: 0 }), []);
});

test('hidden query: sort, ties, missing values last in both directions, paging', () => {
  const s = mk();
  const rows = [{ id: 'a', g: 2, v: 5 }, { id: 'b', g: 1, v: 5 }, { id: 'c', g: 2 }, { id: 'd', g: 1, v: 9 }, { id: 'e', g: 2, v: null }, { id: 'f', g: 1, v: 5 }];
  for (const r of rows) s.insert('c', r);
  const q = (x: object) => ids(s.find('c', x));
  assert.deepEqual(q({ sort: [{ field: 'v' }] }), ['a', 'b', 'f', 'd', 'c', 'e']);
  assert.deepEqual(q({ sort: [{ field: 'v', dir: 'desc' }] }), ['d', 'a', 'b', 'f', 'c', 'e']);
  assert.deepEqual(q({ sort: [{ field: 'g' }, { field: 'v', dir: 'desc' }] }), ['d', 'b', 'f', 'a', 'c', 'e']);
  assert.deepEqual(q({ sort: [{ field: 'v' }], offset: 1, limit: 3 }), ['b', 'f', 'd']);
  assert.deepEqual(q({ filter: { g: 2 }, offset: 2 }), ['e']);
  assert.deepEqual(q({ offset: 10 }), []);
});

test('hidden query: an index gives the same answers, through inserts, updates, removes and undone transactions', () => {
  const plain = mk();
  const ix = mk({ indexes: ['k', 'o.n'] });
  const both = (fn: (s: ReturnType<typeof mk>) => unknown) => { fn(plain); fn(ix); };
  const same = (q: object) => assert.deepEqual(ix.find('c', q), plain.find('c', q), JSON.stringify(q));
  for (let i = 0; i < 40; i++) both((s) => s.insert('c', { k: i % 5, o: { n: String(i % 3) }, i }));
  for (const f of [{ k: 2 }, { k: { $in: [1, 4, 9] } }, { 'o.n': '1' }, { k: 3, i: { $gt: 20 } }, { k: { $eq: 0 } }, { k: null }, { $or: [{ k: 1 }, { k: 2 }] }]) same({ filter: f });
  both((s) => s.update('c', 'd1', { k: 4 }));
  both((s) => s.update('c', 'd2', { o: { n: '9' } }));
  both((s) => s.remove('c', 'd3'));
  both((s) => s.insert('c', { k: 2 }));
  for (const f of [{ k: 4 }, { k: 1 }, { 'o.n': '9' }, { 'o.n': '0' }, { k: 2 }]) same({ filter: f, sort: [{ field: 'i', dir: 'desc' }], limit: 5 });
  for (const s of [plain, ix]) {
    assert.throws(() => s.transaction((tx) => { tx.update('c', 'd4', { k: 99 }); tx.remove('c', 'd5'); tx.insert('c', { k: 99 }); throw new Error('boom'); }), /boom/);
  }
  same({ filter: { k: 99 } });
  assert.equal(ix.count('c', { k: 99 }), 0);
  assert.equal(ix.get('c', 'd4')!._v, plain.get('c', 'd4')!._v);
  same({ filter: { k: 0 } });
});

test('hidden store: transactions undo everything, events come only on commit and in order', () => {
  const s = mk();
  const seen: string[] = [];
  s.onChange((e) => seen.push(e.type + ':' + e.id));
  s.onChange(() => { throw new Error('bad listener'); });
  s.onChange((e) => seen.push('2nd:' + e.id));
  s.insert('c', { id: 'a' });
  assert.deepEqual(seen, ['insert:a', '2nd:a']);
  seen.length = 0;
  const out = s.transaction((tx) => { tx.insert('c', {}); tx.update('c', 'a', { z: 1 }); assert.deepEqual(seen, []); return 7; });
  assert.equal(out, 7);
  assert.deepEqual(seen, ['insert:d1', '2nd:d1', 'update:a', '2nd:a']);
  seen.length = 0;
  assert.throws(() => s.transaction((tx) => { tx.insert('c', {}); tx.remove('c', 'a'); tx.update('c', 'd1', { q: 1 }); throw new RangeError('x'); }), RangeError);
  assert.deepEqual(seen, []);
  assert.deepEqual(ids(s.find('c')), ['a', 'd1']);
  assert.equal(s.get('c', 'a')!._v, 2);
  assert.equal(s.get('c', 'd1')!._v, 1);
  assert.equal(s.insert('c', {}).id, 'd2'); // the counter was undone too
  assert.throws(() => s.transaction(() => s.transaction(() => 1)), /./);
});

test('hidden jobs: due times, order, no catch-up, failures, disabling, cancel', () => {
  const c = clock(0);
  const j = createJobs(c.now);
  const log: string[] = [];
  j.schedule('a', 100, () => log.push('a'));
  j.schedule('b', 50, () => log.push('b'));
  assert.throws(() => j.schedule('a', 10, () => {}), ConflictError);
  assert.throws(() => j.schedule('z', 0, () => {}), RangeError);
  assert.throws(() => j.schedule('z', 1.5, () => {}), RangeError);
  assert.deepEqual(j.runDue(), { ran: [], failed: [] });
  c.t = 100;
  assert.deepEqual(j.runDue(), { ran: ['b', 'a'], failed: [] }); // b is due since 50
  assert.equal(j.status('b')!.nextRun, 150);
  c.t = 1000; // no catch-up: one run each
  assert.deepEqual(j.runDue().ran, ['b', 'a']);
  assert.deepEqual(j.status('a'), { runs: 2, failures: 0, consecutiveFailures: 0, disabled: false, nextRun: 1100 });
  assert.equal(j.status('nope'), undefined);
  // failures
  let bad = true;
  j.schedule('f', 10, () => { if (bad) throw new Error('nope'); });
  for (let i = 0; i < 2; i++) { c.t += 10; const r = j.runDue(); assert.deepEqual(r.failed, [{ name: 'f', error: 'nope' }]); assert.ok(!r.ran.includes('f')); }
  bad = false; c.t += 10; assert.deepEqual(j.runDue().ran, ['f']); // success resets the count
  assert.equal(j.status('f')!.consecutiveFailures, 0);
  bad = true;
  for (let i = 0; i < 3; i++) { c.t += 10; j.runDue(); }
  assert.equal(j.status('f')!.disabled, true);
  c.t += 10; assert.ok(!j.runDue().ran.includes('f')); assert.equal(j.status('f')!.runs, 6);
  bad = false; j.enable('f'); const st = j.status('f')!;
  assert.deepEqual([st.runs, st.consecutiveFailures, st.disabled, st.nextRun], [6, 0, false, c.t + 10]);
  c.t += 10; assert.ok(j.runDue().ran.includes('f'));
  // cancel inside a run
  const c2 = clock(0); const j2 = createJobs(c2.now);
  j2.schedule('x', 10, () => { log.push('x'); j2.cancel('y'); });
  j2.schedule('y', 10, () => log.push('y'));
  c2.t = 10; log.length = 0;
  assert.deepEqual(j2.runDue().ran, ['x']);
  assert.deepEqual(log, ['x']);
  assert.equal(j2.cancel('y'), false);
});

test('hidden api: check order, roles and routes', () => {
  const p = createPlatform({ now: () => 5, users: { root: 'admin', ed: 'editor', vi: 'viewer' } });
  const r = (user: string, method: string, path: string, body?: unknown) => p.handle({ user, method, path, body });
  assert.equal(r('ghost', 'GET', '/nothing').status, 401);
  assert.equal(r('root', 'GET', '/nothing').status, 404);
  assert.equal(r('root', 'PUT', '/c/x/1').status, 404);
  assert.equal(r('ed', 'POST', '/collections', { name: 'a' }).status, 403);
  assert.equal(r('vi', 'POST', '/c/a', {}).status, 403);
  assert.equal(r('root', 'POST', '/collections', {}).status, 400);
  assert.deepEqual(r('root', 'POST', '/collections', { name: 'a', indexes: ['k'] }), { status: 201, body: { name: 'a' } });
  assert.equal(r('root', 'POST', '/collections', { name: 'a' }).status, 409);
  assert.equal(r('ed', 'POST', '/c/zzz', {}).status, 404);
  assert.equal(r('vi', 'POST', '/c/zzz', {}).status, 403); // role before collection
  assert.deepEqual(r('ed', 'POST', '/c/a', { k: 1 }).body, { id: 'd1', _v: 1, k: 1, ...(r('ed', 'GET', '/c/a/d1').body as object) });
  assert.equal(r('ed', 'POST', '/c/a', 'str').status, 400);
  assert.equal(r('ed', 'POST', '/c/a', { id: 'd1' }).status, 409);
  assert.equal(r('vi', 'GET', '/c/a/d1').status, 200);
  assert.equal(r('vi', 'GET', '/c/a/zz').status, 404);
  assert.equal(r('ed', 'PATCH', '/c/a/d1', { patch: { k: 2 }, expectedVersion: 7 }).status, 409);
  assert.equal((r('ed', 'PATCH', '/c/a/d1', { patch: { k: 2 }, expectedVersion: 1 }).body as { k: number; _v: number }).k, 2);
  assert.equal(r('ed', 'PATCH', '/c/a/d1', {}).status, 400);
  assert.equal(r('ed', 'PATCH', '/c/a/zz', { patch: {} }).status, 404);
  for (let i = 0; i < 4; i++) r('ed', 'POST', '/c/a', { k: i });
  const q = r('vi', 'POST', '/c/a/query', { filter: { k: { $lt: 3 } }, sort: [{ field: 'k', dir: 'desc' }], limit: 2, offset: 1 });
  assert.equal(q.status, 200);
  const body = q.body as { items: { k: number }[]; total: number };
  assert.deepEqual(body.items.map((d) => d.k), [2, 1]);
  assert.equal(body.total, 4); // d1 (k=2 after the patch), 0, 1, 2
  assert.equal(r('vi', 'POST', '/c/a/query', { filter: { $zz: 1 } }).status, 400);
  assert.equal(r('ed', 'DELETE', '/c/a/d1').status, 204);
  assert.equal(r('ed', 'DELETE', '/c/a/d1').status, 404);
  assert.equal(r('vi', 'GET', '/jobs').status, 403);
  assert.equal(r('ed', 'GET', '/jobs').status, 403);
  const jobs = r('root', 'GET', '/jobs');
  assert.equal(jobs.status, 200);
  assert.ok('ttl-sweep' in (jobs.body as object));
  assert.equal((jobs.body as Record<string, { runs: number }>)['ttl-sweep'].runs, 0);
});

test('hidden api: /tx is all or nothing and reports the failing op', () => {
  const p = createPlatform({ now: () => 0, users: { ed: 'editor', vi: 'viewer' } });
  p.store.createCollection('a');
  assert.equal(p.handle({ user: 'ed', method: 'POST', path: '/c/a', body: { id: 'x', v: 1 } }).status, 201);
  const ok = p.handle({ user: 'ed', method: 'POST', path: '/tx', body: { ops: [{ op: 'insert', coll: 'a', doc: { id: 'y' } }, { op: 'update', coll: 'a', id: 'x', patch: { v: 2 } }, { op: 'remove', coll: 'a', id: 'y' }] } });
  assert.equal(ok.status, 200);
  const results = (ok.body as { results: { id?: string; _v?: number; v?: number }[] }).results;
  assert.equal(results.length, 3);
  assert.deepEqual([results[0].id, results[0]._v], ['y', 1]);
  assert.deepEqual([results[1].id, results[1]._v, results[1].v], ['x', 2, 2]);
  assert.equal(results[2] as unknown, true);
  assert.equal(p.store.get('a', 'y'), undefined);
  const fail = p.handle({ user: 'ed', method: 'POST', path: '/tx', body: { ops: [{ op: 'insert', coll: 'a', doc: { id: 'n' } }, { op: 'update', coll: 'a', id: 'x', patch: { v: 3 } }, { op: 'update', coll: 'a', id: 'missing', patch: {} }, { op: 'insert', coll: 'a', doc: { id: 'never' } }] } });
  assert.equal(fail.status, 404);
  assert.equal((fail.body as { index: number }).index, 2);
  assert.equal(typeof (fail.body as { error: string }).error, 'string');
  assert.equal(p.store.get('a', 'n'), undefined);
  assert.equal(p.store.get('a', 'x')!._v, 2);
  assert.equal(p.handle({ user: 'ed', method: 'POST', path: '/tx', body: { ops: [{ op: 'insert', coll: 'a', doc: { id: 'x' } }] } }).status, 409);
  assert.equal(p.handle({ user: 'ed', method: 'POST', path: '/tx', body: { ops: [{ op: 'fly', coll: 'a' }] } }).status, 400);
  assert.equal(p.handle({ user: 'ed', method: 'POST', path: '/tx', body: {} }).status, 400);
  assert.equal(p.handle({ user: 'vi', method: 'POST', path: '/tx', body: { ops: [] } }).status, 403);
  assert.deepEqual(p.audit().map((e) => e.id), ['x', 'y', 'x', 'y']);
  assert.deepEqual(p.audit().slice(0, 3).map((e) => e.type), ['insert', 'insert', 'update']);
});

test('hidden ttl: documents expire through the sweep job, seen by the audit log', () => {
  const c = clock(0);
  const p = createPlatform({ now: c.now, users: { root: 'admin' } });
  p.handle({ user: 'root', method: 'POST', path: '/collections', body: { name: 's', ttlField: 'exp' } });
  p.handle({ user: 'root', method: 'POST', path: '/collections', body: { name: 'plain' } });
  for (const [id, exp] of [['a', 500], ['b', 1500], ['c', 1500], ['d', 5000]] as const) p.handle({ user: 'root', method: 'POST', path: '/c/s', body: { id, exp } });
  p.handle({ user: 'root', method: 'POST', path: '/c/s', body: { id: 'noexp', exp: 1e12 } });
  p.handle({ user: 'root', method: 'POST', path: '/c/plain', body: { id: 'p', exp: 1 } });
  c.t = 999; p.jobs.runDue();
  assert.equal(p.store.count('s'), 5);
  c.t = 1000; assert.ok(p.jobs.runDue().ran.includes('ttl-sweep'));
  assert.deepEqual(ids(p.store.find('s')), ['b', 'c', 'd', 'noexp']);
  c.t = 2000; p.jobs.runDue();
  assert.deepEqual(ids(p.store.find('s')), ['d', 'noexp']);
  assert.equal(p.store.get('plain', 'p')!.id, 'p');
  const removed = p.audit({ coll: 's' }).filter((e) => e.type === 'remove');
  assert.deepEqual(removed.map((e) => [e.id, e.actor, e.at]), [['a', 'system', 1000], ['b', 'system', 2000], ['c', 'system', 2000]]);
});

test('hidden audit: seq, actors, filters, no reads, no entries for an undone change', () => {
  const c = clock(10);
  const p = createPlatform({ now: c.now, users: { root: 'admin', ed: 'editor' } });
  p.store.createCollection('a');
  p.store.insert('a', { id: 'direct' });
  c.t = 20;
  p.handle({ user: 'ed', method: 'POST', path: '/c/a', body: { id: 'x' } });
  p.handle({ user: 'ed', method: 'GET', path: '/c/a/x' });
  c.t = 30;
  p.handle({ user: 'ed', method: 'PATCH', path: '/c/a/x', body: { patch: { q: 1 } } });
  p.handle({ user: 'root', method: 'DELETE', path: '/c/a/x' });
  p.handle({ user: 'root', method: 'DELETE', path: '/c/a/x' }); // 404: no entry
  assert.equal(p.audit().length, 4);
  p.handle({ user: 'ed', method: 'POST', path: '/tx', body: { ops: [{ op: 'insert', coll: 'a', doc: { id: 'u' } }, { op: 'remove', coll: 'a', id: 'none' }] } });
  assert.deepEqual(p.audit().map((e) => [e.seq, e.at, e.actor, e.id]), [[1, 10, 'system', 'direct'], [2, 20, 'ed', 'x'], [3, 30, 'ed', 'x'], [4, 30, 'root', 'x']]);
  assert.deepEqual(p.audit().slice(0, 3).map((e) => e.type), ['insert', 'insert', 'update']);
  assert.deepEqual(p.audit({ actor: 'ed' }).map((e) => e.seq), [2, 3]);
  assert.deepEqual(p.audit({ id: 'x', coll: 'a' }).map((e) => e.seq), [2, 3, 4]);
  assert.deepEqual(p.audit({ coll: 'zzz' }), []);
});
