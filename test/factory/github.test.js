'use strict';
// The github tracker: issues over REST, the board "Agentio flow" over GraphQL (Projects v2), all against a local fake GitHub.
// Nothing here reaches real GitHub: the adapter's host is always 127.0.0.1 (and under AGENTIO_TEST it refuses anything else).
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, factoryProject, card, meta } = H;
const T = require(path.join(H.FACTORY, 'trackers', 'index.js'));
const fakeGithub = require('./fake-github');
const COLUMNS = ['Interview', 'Plan', 'Approve plan', 'Build', 'Verify + Review', 'Approve result', 'Done'];
const cfgFor = (f, extra) => Object.assign({ type: 'github', repo: 'example-org/example-repo', apiUrl: 'http://127.0.0.1:' + f.port }, extra || {});
const withFake = async (opts, fn) => { const f = await fakeGithub.start(opts); try { await fn(f); } finally { await f.close(); } };
const mk = (f, extra, env, say) => T.adapter(cfgFor(f, extra), { fetch: globalThis.fetch, env: Object.assign({ GITHUB_TOKEN: 'not-a-real-token' }, env || {}), say: say || (() => {}), gh: () => null });
const c0 = (tracker) => ({ meta: { id: '0001', title: 'Lock accounts', status: 'intake', tracker: tracker || '' } });
const names = (p) => p.field.options.map((x) => x.name);

test('github adapter: when a card is created, moves a column and is done', async () => {
  await withFake({}, async (f) => {
    const a = mk(f); assert.equal(a.name, 'github');
    const c = c0(); const key = await a.create(c);
    assert.equal(key, '12'); c.meta.tracker = key;
    assert.equal(f.state.issues[12].title, 'Lock accounts');
    assert.equal(f.state.projects.length, 1); assert.equal(f.state.projects[0].title, 'Agentio flow');
    assert.deepEqual(names(f.state.projects[0]), COLUMNS, 'a new board has exactly the 7 columns');
    assert.equal(f.columnOf(12), 'Interview');
    assert.equal(await a.update(c, { column: 'Build' }), '#12: Build'); assert.equal(f.columnOf(12), 'Build');
    assert.equal(await a.update(c, { status: 'gate-b' }), '#12: Verify + Review'); assert.equal(f.columnOf(12), 'Verify + Review');
    assert.match(await a.update(c, { status: 'done' }), /^#12: Done, closed$/);
    assert.equal(f.columnOf(12), 'Done'); assert.equal(f.state.issues[12].state, 'closed'); assert.equal(f.state.issues[12].state_reason, 'completed');
    assert.equal(a.link(c), 'http://127.0.0.1:' + f.port + '/example-org/example-repo/issues/12');
    for (const x of f.calls) { assert.equal(x.auth, 'Bearer not-a-real-token'); assert.equal(x.ua, 'agentio-factory'); }
    await assert.rejects(() => a.update(c, { column: 'Nowhere' }), /not one of the 7 columns/);
  });
});

test('the board is found by name, made once if missing, with exactly the 7 columns; a missing column is added', async () => {
  await withFake({}, async (f) => {
    const a = mk(f); await a.create(c0()); await mk(f).create(c0()); await mk(f).create(c0());
    assert.equal(f.state.projects.length, 1, 'found by name, not made again');
    assert.equal(f.calls.filter((x) => x.body && x.body.operationName === 'CreateBoard').length, 1);
    assert.deepEqual(names(f.state.projects[0]), COLUMNS);
  });
  await withFake({ boards: [{ title: 'Other board', options: ['Todo'] }, { title: 'Agentio flow', options: COLUMNS.filter((x) => x !== 'Approve plan').concat('Extra') }] }, async (f) => {
    const key = await mk(f).create(c0());
    assert.equal(f.state.projects.length, 2, 'the existing board is used, none made');
    assert.deepEqual(names(f.state.projects[1]).sort(), COLUMNS.concat('Extra').sort(), 'the missing column is added, the others kept');
    assert.equal(f.columnOf(Number(key)), 'Interview');
  });
});

test('done closes completed; dropped closes not planned; a closed issue is never reopened by sync', async () => {
  await withFake({}, async (f) => {
    const a = mk(f); const c = c0(await a.create(c0())); await a.create(c0());
    await a.update(c, { status: 'done' }); assert.deepEqual([f.state.issues[12].state, f.state.issues[12].state_reason], ['closed', 'completed']);
    await a.update(c0('13'), { status: 'dropped' }); assert.deepEqual([f.state.issues[13].state, f.state.issues[13].state_reason], ['closed', 'not_planned']);
    const before = f.calls.length;
    await a.update(c, { status: 'building' }); assert.equal(f.state.issues[12].state, 'closed', 'sync never reopens');
    assert.equal(f.columnOf(12), 'Build', 'the column still follows');
    assert.ok(!f.calls.slice(before).some((x) => x.method === 'PATCH'), 'no PATCH at all');
    await a.reopen(c); assert.equal(f.state.issues[12].state, 'open', 'only an explicit reopen opens it again');
  });
});

test('read returns title, body, state and comments with their authors; comment POSTs the text', async () => {
  await withFake({}, async (f) => {
    const a = mk(f); const key = await a.create(c0());
    await a.comment(key, 'Plan approved.'); await a.comment('#' + key, 'Result approved.');
    f.state.issues[12].comments.push({ user: { login: 'someone-else' }, body: 'Please also check X', created_at: '2026-02-02T00:00:00Z' });
    assert.deepEqual(f.calls.filter((x) => x.method === 'POST' && /comments$/.test(x.url)).map((x) => x.body), [{ body: 'Plan approved.' }, { body: 'Result approved.' }]);
    const r = await a.read('github#12');
    assert.equal(r.number, 12); assert.equal(r.title, 'Lock accounts'); assert.equal(typeof r.body, 'string'); assert.equal(r.state, 'open');
    assert.deepEqual(r.comments.map((x) => [x.author, x.body]), [['agentio-user', 'Plan approved.'], ['agentio-user', 'Result approved.'], ['someone-else', 'Please also check X']]);
    await mk(f).update(c0('12'), { status: 'done' }); assert.equal((await a.read('12')).state, 'closed');
    await assert.rejects(() => a.read('99'), /HTTP 404/);
    await assert.rejects(() => a.read('abc'), /not an issue number/);
  });
});

test('token: GITHUB_TOKEN, tokenEnv override, else gh auth token; a token key in the config is refused', async () => {
  await withFake({}, async (f) => {
    const auth = async (extra, env, gh) => { f.calls.length = 0; await T.adapter(cfgFor(f, extra), { fetch: globalThis.fetch, env, say: () => {}, gh: gh || (() => null) }).read('12').catch(() => {}); return f.calls[0] && f.calls[0].auth; };
    await mk(f).create(c0());
    assert.equal(await auth({}, { GITHUB_TOKEN: 'from-env' }), 'Bearer from-env');
    assert.equal(await auth({ tokenEnv: 'MY_GH' }, { GITHUB_TOKEN: 'a', MY_GH: 'from-named' }), 'Bearer from-named');
    assert.equal(await auth({}, {}, () => 'from-gh-login'), 'Bearer from-gh-login');
    assert.equal(await auth({}, { GITHUB_TOKEN: 'wins' }, () => 'from-gh-login'), 'Bearer wins', 'the variable beats the login');
    f.calls.length = 0;
    await assert.rejects(() => T.adapter(cfgFor(f), { fetch: globalThis.fetch, env: {}, gh: () => null }).read('12'), /GITHUB_TOKEN.*gh auth login/s);
    for (const k of ['token', 'apiToken', 'password']) await assert.rejects(() => T.adapter(cfgFor(f, { [k]: 'x' }), { fetch: globalThis.fetch, env: { GITHUB_TOKEN: 't' }, gh: () => null }).read('12'), /never put a token in agentio\.config\.json/);
    assert.equal(f.calls.length, 0, 'nothing is sent with a refused config or no token');
    const d = factoryProject({ tracker: { type: 'github', repo: 'example-org/example-repo', token: 'x' } });
    assert.match(H.fcli(d, ['sync']).out + H.fcli(d, ['sync']).err, /never put a token in agentio\.config\.json/);
  });
});

test('a token without the project right: the issue is made, the board skipped, one line naming gh auth refresh -s project', async () => {
  await withFake({ noProject: true }, async (f) => {
    const lines = []; const a = mk(f, {}, {}, (l) => lines.push(l)); const c = c0();
    const key = await a.create(c); assert.equal(key, '12'); assert.equal(f.state.issues[12].title, 'Lock accounts');
    c.meta.tracker = key; await a.update(c, { column: 'Build' }); await a.update(c, { status: 'done' });
    assert.equal(f.state.issues[12].state, 'closed', 'the issue part still works');
    assert.equal(lines.length, 1); assert.match(lines[0], /gh auth refresh -s project/);
    assert.equal(f.state.projects.length, 0);
  });
});

test('network down: the change stays on the card, one warning', async () => {
  const d = factoryProject({ tracker: { type: 'github', repo: 'example-org/example-repo', apiUrl: 'http://127.0.0.1:9' } }); const c = card(d, 'Sync me');
  const F = require(path.join(H.FACTORY, 'lib.js'));
  F.setStatus(d, c.id, 'building', { at: new Date().toISOString(), prompt: 'ok' }); assert.equal(meta(c.file).trackerPending, 'building');
  const out = []; const env = { GITHUB_TOKEN: 'not-a-real-token' };
  const r1 = await F.sync(d, { fetch: globalThis.fetch, env, gh: () => null, say: (l) => out.push(l) });
  assert.equal(r1.failed, 1); assert.equal(out.length, 1); assert.match(out[0], /^\[factory\] tracker: card 0001: .*Kept on the card; the next sync retries\.$/);
  assert.equal(meta(c.file).trackerPending, 'building');
  await withFake({}, async (f) => {
    const cfg = path.join(d, 'agentio.config.json'); const j = JSON.parse(fs.readFileSync(cfg, 'utf8')); j.factory.tracker.apiUrl = 'http://127.0.0.1:' + f.port; fs.writeFileSync(cfg, JSON.stringify(j));
    const r2 = await F.sync(d, { fetch: globalThis.fetch, env, gh: () => null, say: () => {} });
    assert.equal(r2.failed, 0); assert.equal(meta(c.file).tracker, '12'); assert.equal(meta(c.file).trackerPending, undefined); assert.equal(f.columnOf(12), 'Build');
  });
});

test('fresh install ships github.js; it names no real owner or repo', () => {
  assert.ok(T.TYPES.includes('github')); assert.throws(() => T.adapter({ type: 'gitlab' }, {}), /must be one of: none, jira, github/);
  const src = fs.readFileSync(path.join(H.FACTORY, 'trackers', 'github.js'), 'utf8');
  assert.ok(!/eliyamelamed|github\.com\/[\w.-]+\/[\w.-]+/i.test(src), 'no owner/repo in the source');
  assert.ok(!/readFileSync|writeFileSync|appendFileSync/.test(src), 'a token is never read from or written to a file');
});

test('under a test run (AGENTIO_TEST set) the adapter never calls a host other than localhost: one line, nothing sent', async () => {
  const calls = []; const fetch = async (url) => { calls.push(String(url)); return { status: 200, ok: true, json: async () => ({}) }; };
  const env = { AGENTIO_TEST: '1', GITHUB_TOKEN: 't' };
  for (const extra of [{}, { apiUrl: 'https://ghe.example.com/api/v3' }, { apiUrl: 'http://example.com' }]) {
    const a = T.adapter({ type: 'github', repo: 'example-org/example-repo' }, { fetch, env, gh: () => null });
    const b = T.adapter(Object.assign({ type: 'github', repo: 'example-org/example-repo' }, extra), { fetch, env, gh: () => null });
    for (const x of [a, b]) await assert.rejects(() => x.create(c0()), (e) => /localhost/.test(e.message) && !/\n/.test(e.message));
  }
  assert.deepEqual(calls, []);
  // Outside a test run, plain http to another host is refused too.
  await assert.rejects(() => T.adapter({ type: 'github', repo: 'example-org/example-repo', apiUrl: 'http://example.com' }, { fetch, env: { GITHUB_TOKEN: 't' }, gh: () => null }).create(c0()), /https/);
  assert.deepEqual(calls, []);
});
