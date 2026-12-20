import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createJobs, createPlatform, createStore } from '../src/index.ts';

const clock = (t = 0) => { const c = { t, now: () => c.t }; return c; };
const timed = <T>(fn: () => T): [T, number] => { const t = Date.now(); const r = fn(); return [r, Date.now() - t]; };

test('stress: 60,000 documents, 1,500 indexed equality and $in queries stay fast', () => {
  const s = createStore(() => 0);
  s.createCollection('c', { indexes: ['k', 'o.g'] });
  const [, tIns] = timed(() => { for (let i = 0; i < 60000; i++) s.insert('c', { k: i % 1000, o: { g: 'g' + (i % 50) }, i }); });
  assert.ok(tIns < 8000, 'inserts took ' + tIns + ' ms');
  const [n, tQ] = timed(() => {
    let total = 0;
    for (let i = 0; i < 1000; i++) total += s.find('c', { filter: { k: i } }).length;
    for (let i = 0; i < 250; i++) total += s.find('c', { filter: { k: { $in: [i, i + 1, i + 2] } }, limit: 10 }).length;
    for (let i = 0; i < 250; i++) total += s.count('c', { k: i, 'o.g': 'g' + (i % 50) });
    return total;
  });
  assert.ok(n > 60000);
  assert.ok(tQ < 4000, 'queries took ' + tQ + ' ms');
});

test('stress: updates and removes keep the index right at scale', () => {
  const s = createStore(() => 0);
  s.createCollection('c', { indexes: ['k'] });
  for (let i = 0; i < 20000; i++) s.insert('c', { k: i % 100 });
  const [, t] = timed(() => {
    for (let i = 1; i <= 20000; i += 2) s.update('c', 'd' + i, { k: 1000 + (i % 10) });
    for (let i = 2; i <= 20000; i += 4) s.remove('c', 'd' + i);
  });
  assert.ok(t < 4000, 'took ' + t + ' ms');
  assert.equal(s.count('c', { k: 1003 }), 2000);
  let sum = 0;
  for (let k = 0; k < 100; k++) sum += s.count('c', { k });
  assert.equal(sum, 5000);
  assert.equal(s.count('c', {}), 15000);
});

test('stress: a transaction of 8,000 operations is undone completely, with its events and indexes', () => {
  const s = createStore(() => 0);
  s.createCollection('c', { indexes: ['k'] });
  for (let i = 0; i < 5000; i++) s.insert('c', { k: i % 10 });
  let events = 0;
  s.onChange(() => { events++; });
  const before = JSON.stringify(s.find('c'));
  const [, t] = timed(() => {
    assert.throws(() => s.transaction((tx) => {
      for (let i = 1; i <= 3000; i++) tx.update('c', 'd' + i, { k: 77 });
      for (let i = 3001; i <= 5000; i++) tx.remove('c', 'd' + i);
      for (let i = 0; i < 3000; i++) tx.insert('c', { k: 77 });
      throw new Error('undo');
    }), /undo/);
  });
  assert.ok(t < 4000, 'took ' + t + ' ms');
  assert.equal(events, 0);
  assert.equal(s.count('c', { k: 77 }), 0);
  assert.equal(JSON.stringify(s.find('c')), before);
  assert.equal(s.insert('c', {}).id, 'd5001');
});

test('stress: 15,000 API requests, with the audit log and roles', () => {
  const c = clock(0);
  const p = createPlatform({ now: c.now, users: { root: 'admin', ed: 'editor', vi: 'viewer' } });
  p.handle({ user: 'root', method: 'POST', path: '/collections', body: { name: 'a', indexes: ['k'] } });
  const [, t] = timed(() => {
    for (let i = 0; i < 5000; i++) p.handle({ user: 'ed', method: 'POST', path: '/c/a', body: { k: i % 200 } });
    for (let i = 1; i <= 5000; i++) { c.t++; p.handle({ user: 'ed', method: 'PATCH', path: '/c/a/d' + i, body: { patch: { k: (i + 1) % 200 } } }); }
    for (let i = 1; i <= 5000; i++) assert.equal(p.handle({ user: 'vi', method: 'GET', path: '/c/a/d' + i }).status, 200);
  });
  assert.ok(t < 5000, 'took ' + t + ' ms');
  assert.equal(p.audit().length, 10000);
  assert.equal(p.audit({ id: 'd77' }).length, 2);
  const q = p.handle({ user: 'vi', method: 'POST', path: '/c/a/query', body: { filter: { k: 5 }, limit: 3 } });
  assert.equal((q.body as { total: number }).total, 25);
  const [, t2] = timed(() => { for (let i = 0; i < 300; i++) p.audit({ actor: 'ed', id: 'd' + (i + 1) }); });
  assert.ok(t2 < 3000, 'audit filters took ' + t2 + ' ms');
});

test('stress: 6,000 jobs, 30 rounds; and a TTL sweep over 40,000 documents', () => {
  const c = clock(0);
  const j = createJobs(c.now);
  let runs = 0;
  for (let i = 0; i < 6000; i++) j.schedule('j' + i, 10 + (i % 7), () => { runs++; });
  const [, t] = timed(() => { for (let r = 0; r < 30; r++) { c.t += 5; j.runDue(); } });
  assert.ok(runs > 6000);
  assert.ok(t < 3000, 'jobs took ' + t + ' ms');
  const c2 = clock(0);
  const p = createPlatform({ now: c2.now, users: { root: 'admin' } });
  p.store.createCollection('t', { ttlField: 'exp' });
  for (let i = 0; i < 40000; i++) p.store.insert('t', { exp: 1000 + (i % 40) * 1000 });
  const [, t2] = timed(() => { for (let r = 1; r <= 41; r++) { c2.t = r * 1000; p.jobs.runDue(); } });
  assert.equal(p.store.count('t'), 0);
  assert.equal(p.audit({ actor: 'system' }).filter((e) => e.type === 'remove').length, 40000);
  assert.ok(t2 < 8000, 'ttl sweeps took ' + t2 + ' ms');
});
