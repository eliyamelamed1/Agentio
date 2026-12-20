import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConflictError, NotFoundError, createPlatform, createStore } from '../src/index.ts';

const clock = (t = 0) => { const c = { t, now: () => c.t }; return c; };
const ids = (docs: { id: string }[]) => docs.map((d) => d.id);
const DAY = 86400000;

test('hidden follow-up store: soft remove hides, restore brings back in place, indexes follow', () => {
  const s = createStore(() => 0);
  s.createCollection('c', { indexes: ['k'] });
  for (const [id, k] of [['a', 1], ['b', 1], ['c', 2]] as const) s.insert('c', { id, k });
  const seen: string[] = [];
  s.onChange((e) => seen.push(e.type + ':' + e.id));
  assert.equal(s.softRemove('c', 'a'), true);
  assert.equal(s.softRemove('c', 'a'), false);
  assert.equal(s.softRemove('c', 'nope'), false);
  assert.equal(s.get('c', 'a'), undefined);
  assert.deepEqual(ids(s.find('c')), ['b', 'c']);
  assert.deepEqual(ids(s.find('c', { filter: { k: 1 } })), ['b']);
  assert.equal(s.count('c', { k: 1 }), 1);
  assert.throws(() => s.update('c', 'a', { z: 1 }), NotFoundError);
  assert.throws(() => s.insert('c', { id: 'a' }), ConflictError);
  assert.deepEqual(ids(s.find('c', {}, { includeDeleted: true })), ['a', 'b', 'c']);
  assert.deepEqual(ids(s.find('c', { filter: { k: 1 } }, { includeDeleted: true })), ['a', 'b']);
  assert.equal(s.restore('c', 'a').id, 'a');
  assert.throws(() => s.restore('c', 'a'), NotFoundError);
  assert.throws(() => s.restore('c', 'nope'), NotFoundError);
  assert.deepEqual(ids(s.find('c')), ['a', 'b', 'c']);
  assert.deepEqual(ids(s.find('c', { filter: { k: 1 } })), ['a', 'b']);
  assert.deepEqual(seen, ['soft-remove:a', 'restore:a']);
  s.softRemove('c', 'b');
  assert.equal(s.remove('c', 'b'), true); // for good, even when hidden
  assert.throws(() => s.restore('c', 'b'), NotFoundError);
  assert.equal(s.insert('c', { id: 'b' }).id, 'b');
});

test('hidden follow-up store: transactions undo soft removes and restores; purge by age', () => {
  const c = clock(0);
  const s = createStore(c.now);
  s.createCollection('c', { indexes: ['k'] });
  for (const id of ['a', 'b', 'c', 'd']) s.insert('c', { id, k: 1 });
  s.softRemove('c', 'a'); // hidden at 0
  assert.throws(() => s.transaction((tx) => { tx.restore('c', 'a'); tx.softRemove('c', 'b'); throw new Error('x'); }), /x/);
  assert.deepEqual(ids(s.find('c', { filter: { k: 1 } })), ['b', 'c', 'd']);
  assert.deepEqual(ids(s.find('c', {}, { includeDeleted: true })), ['a', 'b', 'c', 'd']);
  c.t = 1000; s.softRemove('c', 'b'); // hidden at 1000
  c.t = 5000;
  assert.equal(s.purgeDeleted(5000), 1); // a is 5000 old, b is 4000
  assert.deepEqual(ids(s.find('c', {}, { includeDeleted: true })), ['b', 'c', 'd']);
  assert.equal(s.purgeDeleted(4000), 1);
  assert.equal(s.purgeDeleted(0), 0); // nothing hidden is left
  assert.deepEqual(ids(s.find('c', {}, { includeDeleted: true })), ['c', 'd']);
});

const setup = () => {
  const c = clock(0);
  const p = createPlatform({ now: c.now, users: { root: 'admin', ann: 'editor', bob: 'editor', vi: 'viewer' } });
  const r = (user: string, method: string, path: string, body?: unknown) => p.handle({ user, method, path, body });
  r('root', 'POST', '/collections', { name: 'a', indexes: ['k'] });
  return { c, p, r };
};

test('hidden follow-up api: DELETE hides, restore shows, query and tx follow', () => {
  const { p, r } = setup();
  r('ann', 'POST', '/c/a', { id: 'x', k: 1 });
  r('ann', 'POST', '/c/a', { id: 'y', k: 1 });
  assert.equal(r('ann', 'DELETE', '/c/a/x').status, 204);
  assert.equal(r('vi', 'GET', '/c/a/x').status, 404);
  assert.equal(r('ann', 'DELETE', '/c/a/x').status, 404);
  assert.equal(r('ann', 'PATCH', '/c/a/x', { patch: { z: 1 } }).status, 404);
  assert.equal((r('vi', 'POST', '/c/a/query', { filter: { k: 1 } }).body as { total: number }).total, 1);
  assert.equal(r('ann', 'POST', '/c/a', { id: 'x' }).status, 409);
  assert.equal(r('vi', 'POST', '/c/a/x/restore').status, 403);
  assert.equal(r('ann', 'POST', '/c/a/y/restore').status, 404); // not hidden
  assert.equal(r('ann', 'POST', '/c/a/nope/restore').status, 404);
  assert.equal(r('ann', 'POST', '/c/zzz/x/restore').status, 404);
  const back = r('ann', 'POST', '/c/a/x/restore');
  assert.equal(back.status, 200);
  assert.equal((back.body as { id: string }).id, 'x');
  assert.equal(r('vi', 'GET', '/c/a/x').status, 200);
  const t = r('ann', 'POST', '/tx', { ops: [{ op: 'remove', coll: 'a', id: 'y' }] });
  assert.equal(t.status, 200);
  assert.equal(p.store.get('a', 'y'), undefined);
  assert.equal(r('ann', 'POST', '/tx', { ops: [{ op: 'remove', coll: 'a', id: 'y' }] }).status, 404);
  assert.deepEqual(p.audit({ id: 'x' }).map((e) => e.type + ':' + e.actor), ['insert:ann', 'soft-remove:ann', 'restore:ann']);
  assert.deepEqual(p.audit({ id: 'y' }).map((e) => e.type), ['insert', 'soft-remove']);
});

test('hidden follow-up api: purge-deleted job removes after a day, as the system', () => {
  const { c, p, r } = setup();
  r('ann', 'POST', '/c/a', { id: 'x' });
  r('ann', 'POST', '/c/a', { id: 'y' });
  c.t = 1000; r('ann', 'DELETE', '/c/a/x');
  c.t = 1000 + DAY - 1; p.jobs.runDue();
  assert.equal(r('ann', 'POST', '/c/a/x/restore').status, 200);
  r('ann', 'DELETE', '/c/a/x'); // hidden again at 1000 + DAY - 1
  const at = c.t;
  c.t = at + DAY; p.jobs.runDue();
  assert.equal(r('ann', 'POST', '/c/a/x/restore').status, 404);
  assert.equal(p.store.find('a', {}, { includeDeleted: true }).length, 1);
  const last = p.audit({ id: 'x' }).at(-1)!;
  assert.deepEqual([last.type, last.actor, last.at], ['remove', 'system', at + DAY]);
  assert.ok('purge-deleted' in (r('root', 'GET', '/jobs').body as object));
});

test('hidden follow-up api: ownership', () => {
  const { p, r } = setup();
  const a = r('ann', 'POST', '/c/a', { id: 'x', _owner: 'bob', k: 1 });
  assert.equal((a.body as { _owner: string })._owner, 'ann');
  assert.equal(r('bob', 'PATCH', '/c/a/x', { patch: { k: 2 } }).status, 403);
  assert.equal(r('bob', 'PATCH', '/c/a/nope', { patch: { k: 2 } }).status, 404); // 404 before 403
  assert.equal(r('bob', 'DELETE', '/c/a/x').status, 403);
  assert.equal(p.store.get('a', 'x')!.k, 1);
  const ok = r('ann', 'PATCH', '/c/a/x', { patch: { k: 3, _owner: 'bob' } });
  assert.equal(ok.status, 200);
  assert.equal((ok.body as { _owner: string })._owner, 'ann');
  assert.equal(r('root', 'PATCH', '/c/a/x', { patch: { k: 4 } }).status, 200);
  assert.equal(r('bob', 'GET', '/c/a/x').status, 200);
  assert.equal(r('ann', 'DELETE', '/c/a/x').status, 204);
  assert.equal(r('bob', 'POST', '/c/a/x/restore').status, 403);
  assert.equal(r('root', 'POST', '/c/a/x/restore').status, 200);
  p.store.insert('a', { id: 'ownerless' });
  assert.equal(r('ann', 'PATCH', '/c/a/ownerless', { patch: { k: 1 } }).status, 403);
  assert.equal(r('root', 'PATCH', '/c/a/ownerless', { patch: { k: 1 } }).status, 200);
});

test('hidden follow-up api: ownership inside /tx undoes everything', () => {
  const { p, r } = setup();
  r('ann', 'POST', '/c/a', { id: 'mine', k: 1 });
  r('bob', 'POST', '/c/a', { id: 'his', k: 1 });
  const res = r('ann', 'POST', '/tx', { ops: [{ op: 'insert', coll: 'a', doc: { id: 'new', _owner: 'bob' } }, { op: 'update', coll: 'a', id: 'mine', patch: { k: 2 } }, { op: 'remove', coll: 'a', id: 'his' }] });
  assert.equal(res.status, 403);
  assert.equal((res.body as { index: number }).index, 2);
  assert.equal(p.store.get('a', 'new'), undefined);
  assert.equal(p.store.get('a', 'mine')!.k, 1);
  assert.notEqual(p.store.get('a', 'his'), undefined);
  const ok = r('ann', 'POST', '/tx', { ops: [{ op: 'insert', coll: 'a', doc: { id: 'new', _owner: 'bob' } }, { op: 'update', coll: 'a', id: 'new', patch: { k: 5 } }, { op: 'remove', coll: 'a', id: 'new' }] });
  assert.equal(ok.status, 200);
  assert.equal(p.store.get('a', 'new'), undefined);
  assert.deepEqual(p.store.find('a', { filter: { _owner: 'ann' } }, { includeDeleted: true }).map((d) => d.id), ['mine', 'new']);
});
