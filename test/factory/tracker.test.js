'use strict';
// The tracker adapter: { create(card), update(card, change), link(card) }. "none" (the default) keeps cards as files only; "github" also
// moves an issue. Its network calls go through an injected fetch, so these tests record them; a failure never blocks a flow.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, fcli, factoryProject, card, meta } = H;
const T = require(path.join(H.FACTORY, 'trackers', 'index.js'));
const GH = { type: 'github', repo: 'o/r', tokenEnv: 'T_GH_TOKEN', statusMap: { intake: 'st: todo', building: 'st: building', 'gate-b': 'st: review', done: 'closed' } };
const ENV = { T_GH_TOKEN: 'not-a-real-token' };
/** A fake fetch: records each call, answers like GitHub Issues. */
function fakeGh(opts) {
  const calls = []; const o = opts || {}; const issue = { number: 12, state: 'open', labels: [{ name: 'st: todo' }, { name: 'bug' }] };
  const res = (code, body) => ({ status: code, ok: code >= 200 && code < 300, json: async () => body });
  const fetch = async (url, init) => {
    const call = { method: (init && init.method) || 'GET', url: String(url), body: init && init.body ? JSON.parse(init.body) : null, auth: init && init.headers && init.headers.Authorization }; calls.push(call);
    if (o.down) throw new Error('getaddrinfo ENOTFOUND api.github.com');
    if (call.method === 'POST' && /\/repos\/o\/r\/issues$/.test(call.url)) return res(201, issue);
    if (/\/repos\/o\/r\/issues\/12$/.test(call.url)) {
      if (call.method === 'PATCH') { if (call.body.state) issue.state = call.body.state; if (call.body.labels) issue.labels = call.body.labels.map((name) => ({ name })); }
      return res(200, issue);
    }
    return res(404, {});
  };
  return { fetch, calls };
}

test('With no tracker in the config, an approved card runs to its gate with files only', async () => {
  const a = T.adapter(undefined, {}); assert.equal(a.name, 'none');
  assert.equal(await a.create({ meta: { id: '0001' } }), null); assert.equal(await a.update({ meta: {} }, { status: 'done' }), null); assert.equal(a.link({ meta: {} }), null);
  // The whole life cycle on files: new → start → plan ok → explain ok, and nothing waits for a tracker.
  const d = factoryProject(); const c = card(d, 'Files only'); assert.equal(fcli(d, ['start', c.id]).code, 0);
  H.cli(d, 'next'); H.setState(d, { phase: 'explain' }); H.cli(d, 'decision', '--none', 'x'); fs.writeFileSync(d + '/.flow/explain.html', '<html>');
  assert.match(H.say(d, 'ok').out, /Approved by the user's message: the result/);
  const m = meta(c.file); assert.equal(m.status, 'done'); assert.equal(m.tracker, ''); assert.equal(m.trackerPending, undefined);
  assert.match(fcli(d, ['sync']).out, /^No tracker in agentio\.config\.json: the cards are the record\.$/m);
});

test('With GitHub in the config, the same card also updates its issue', async () => {
  const { fetch, calls } = fakeGh(); const a = T.adapter(GH, { fetch, env: ENV });
  const c = { meta: { id: '0001', title: 'Lock accounts', status: 'intake', tracker: '' } };
  assert.equal(await a.create(c), '12');
  assert.deepEqual(calls[0].body, { title: 'Lock accounts', labels: ['st: todo'] });
  assert.equal(calls[0].auth, 'Bearer not-a-real-token');
  c.meta.tracker = '12';
  assert.equal(await a.update(c, { status: 'building' }), '#12: st: todo → st: building');
  assert.deepEqual(calls[calls.length - 1].body, { state: 'open', labels: ['bug', 'st: building'] }, 'other labels kept, the old status label replaced');
  assert.equal(await a.update(c, { status: 'building' }), '#12: already st: building', 'no second move');
  assert.equal(await a.update(c, { status: 'ready' }), null, 'a status with no mapping is not sent');
  assert.equal(await a.update(c, { status: 'done' }), '#12: st: building → closed');
  assert.deepEqual(calls[calls.length - 1].body, { state: 'closed', state_reason: 'completed' });
  assert.equal(a.link(c), 'https://github.com/o/r/issues/12');
});

test('sync: each status change waits on the card until the tracker took it; a network failure is one warning line and a retry noted, never a block', async () => {
  const d = factoryProject({ tracker: GH }); const c = card(d, 'Sync me');
  const F = require(path.join(H.FACTORY, 'lib.js'));
  F.setStatus(d, c.id, 'building', { at: new Date().toISOString(), prompt: 'ok' }); assert.equal(meta(c.file).trackerPending, 'building'); // as the engine does: with the plan approval's receipt
  const down = fakeGh({ down: true }); const out = [];
  const r1 = await F.sync(d, { fetch: down.fetch, env: ENV, say: (l) => out.push(l) });
  assert.equal(r1.failed, 1); assert.deepEqual(out, ['[factory] tracker: card 0001: getaddrinfo ENOTFOUND api.github.com. Kept on the card; the next sync retries.']);
  assert.equal(meta(c.file).trackerPending, 'building'); assert.match(meta(c.file).trackerRetry, /^\d{4}-\d{2}-\d{2}T.* getaddrinfo ENOTFOUND/);
  const up = fakeGh(); const r2 = await F.sync(d, { fetch: up.fetch, env: ENV, say: () => {} });
  assert.equal(r2.failed, 0); const m = meta(c.file); assert.equal(m.tracker, '12'); assert.equal(m.trackerPending, undefined); assert.equal(m.trackerRetry, undefined);
  const cli = fcli(d, ['sync'], { env: { T_GH_USER: '', T_GH_TOKEN: '' } }); assert.equal(cli.code, 0, 'never fails the command');
});

test('A token is never read from a file: the config names the environment variables; a token in the config is refused', async () => {
  const withToken = Object.assign({}, GH, { token: 'abc' });
  await assert.rejects(T.adapter(withToken, { fetch: fakeGh().fetch, env: ENV }).create({ meta: { title: 'x' } }), /never put a token in agentio\.config\.json: set the environment variable T_GH_TOKEN/);
  await assert.rejects(T.adapter(GH, { fetch: fakeGh().fetch, env: {} }).create({ meta: { title: 'x' } }), /the environment variable T_GH_TOKEN is not set/);
  const src = ['index.js', 'github.js', 'none.js'].map((f) => fs.readFileSync(path.join(H.FACTORY, 'trackers', f), 'utf8')).join('\n');
  assert.doesNotMatch(src, /\bKA[N]-\d/, 'no site or key of anyone\'s in the adapter');
});

test('An unknown tracker type is refused with the list', () => {
  assert.throws(() => T.adapter({ type: 'trello' }, {}), /factory\.tracker\.type must be one of: none, github/);
});

test('A token key in the tracker config is refused when the config loads: every command (check, start, list), not only sync', () => {
  const d = factoryProject({ tracker: Object.assign({}, GH, { token: 'abc' }) });
  for (const args of [['list'], ['check', '1'], ['start', '1'], ['new', 'x']]) {
    const r = fcli(d, args); assert.equal(r.code, 1, args[0]);
    assert.match(r.err, /^\[factory\] factory\.tracker has a "token" key: never put a token in agentio\.config\.json\. Remove the key and set the environment variable T_GH_TOKEN\.$/m, args[0]);
  }
  const s = H.cli(d, 'start', 'feature', 'x', '--card', '1'); assert.equal(s.code, 1); assert.match(s.err, /factory\.tracker has a "token" key/);
  assert.equal(fs.existsSync(d + '/backlog'), false, 'nothing made');
});

test('A plain-http apiUrl is refused unless it is localhost or 127.0.0.1', async () => {
  for (const url of ['http://api.github.com', 'http://10.0.0.5:8080']) {
    const d = factoryProject({ tracker: Object.assign({}, GH, { apiUrl: url }) }); const r = fcli(d, ['list']); assert.equal(r.code, 1, url);
    assert.match(r.err, new RegExp('factory\\.tracker\\.apiUrl must start with https:// \\(plain http only for localhost or 127\\.0\\.0\\.1\\), got "' + url.replace(/[.]/g, '\\.') + '"\\.'));
    await assert.rejects(T.adapter(Object.assign({}, GH, { apiUrl: url }), { fetch: fakeGh().fetch, env: ENV }).create({ meta: { title: 'x' } }), /apiUrl must start with https:\/\//);
  }
  for (const url of ['http://localhost:8080', 'http://127.0.0.1:5000', 'https://api.github.com']) assert.equal(fcli(factoryProject({ tracker: Object.assign({}, GH, { apiUrl: url }) }), ['list']).code, 0, url);
});

test('sync sends a status only when the engine\'s receipts back it: a hand-edited "done" is not sent', async () => {
  const d = factoryProject({ tracker: GH }); const c = card(d, 'Sync me'); const F = require(path.join(H.FACTORY, 'lib.js'));
  fs.writeFileSync(c.file, fs.readFileSync(c.file, 'utf8').replace(/^tracker(Pending|Retry):.*\n/gm, '').replace(/^status: .*$/m, 'status: done').replace(/^tracker:.*$/m, 'tracker: 12\ntrackerPending: done'));
  const j = fakeGh(); const out = []; await F.sync(d, { fetch: j.fetch, env: ENV, say: (l) => out.push(l) });
  assert.ok(out.includes('[factory] Card 0001: the tracker change to done is not backed by the engine (no receipt): dropped, not sent.'), out.join('\n'));
  assert.equal(j.calls.filter((x) => x.method === 'PATCH').length, 0, 'nothing moved');
  assert.equal(meta(c.file).trackerPending, undefined); assert.equal(meta(c.file).status, 'intake');
});

test('A stopped card: sync moves its ticket back when the status map has ready, else notes it on the card', async () => {
  const F = require(path.join(H.FACTORY, 'lib.js'));
  for (const [map, moved] of [[Object.assign({ ready: 'st: todo' }, GH.statusMap), true], [GH.statusMap, false]]) {
    const d = factoryProject({ tracker: Object.assign({}, GH, { statusMap: map }) }); const c = card(d, 'Stop with ticket'); assert.equal(fcli(d, ['start', c.id]).code, 0);
    F.setStatus(d, c.id, 'building', { at: new Date().toISOString(), prompt: 'ok' });
    const up = fakeGh(); await F.sync(d, { fetch: up.fetch, env: ENV, say: () => {} }); // the issue is st: building
    assert.match(H.say(d, '/flow stop').out, /back to ready/); assert.equal(meta(c.file).status, 'ready'); assert.equal(meta(c.file).trackerPending, 'ready');
    const out = []; await F.sync(d, { fetch: up.fetch, env: ENV, say: (l) => out.push(l) }); const m = meta(c.file);
    assert.equal(m.trackerPending, undefined, 'sent');
    if (moved) { assert.match(out.join('\n'), /#12: st: building → st: todo/); assert.equal(m.trackerNote, undefined); }
    else { assert.match(m.trackerNote, /ticket 12 was not moved back to ready: no status for ready in factory\.tracker\.statusMap/); assert.equal(m.stopped, undefined); }
  }
});
