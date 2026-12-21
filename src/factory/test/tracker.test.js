'use strict';
// The tracker adapter: { create(card), update(card, change), link(card) }. "none" (the default) keeps cards as files only; "jira" also
// moves a ticket. Its network calls go through an injected fetch, so these tests record them; a failure never blocks a flow.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, fcli, factoryProject, card, meta } = H;
const T = require(path.join(H.FACTORY, 'trackers', 'index.js'));
const JIRA = { type: 'jira', baseUrl: 'https://example.atlassian.net', project: 'PROJ', userEnv: 'T_JIRA_USER', tokenEnv: 'T_JIRA_TOKEN', statusMap: { intake: 'To Do', building: 'In Progress', 'gate-b': 'In Review', done: 'Done' } };
const ENV = { T_JIRA_USER: 'me@example.com', T_JIRA_TOKEN: 'not-a-real-token' };
/** A fake fetch: records each call, answers like Jira. */
function fakeJira(opts) {
  const calls = []; const o = opts || {}; let status = 'To Do';
  const res = (code, body) => ({ status: code, ok: code >= 200 && code < 300, json: async () => body });
  const fetch = async (url, init) => {
    const call = { method: (init && init.method) || 'GET', url: String(url), body: init && init.body ? JSON.parse(init.body) : null, auth: init && init.headers && init.headers.Authorization }; calls.push(call);
    if (o.down) throw new Error('getaddrinfo ENOTFOUND example.atlassian.net');
    if (call.method === 'POST' && /\/rest\/api\/3\/issue$/.test(call.url)) return res(201, { key: 'PROJ-12' });
    if (/\/issue\/PROJ-12\?fields=status$/.test(call.url)) return res(200, { fields: { status: { name: status } } });
    if (call.method === 'GET' && /\/transitions$/.test(call.url)) return res(200, { transitions: [{ id: '11', to: { name: 'To Do' } }, { id: '21', to: { name: 'In Progress' } }, { id: '31', to: { name: 'In Review' } }, { id: '41', to: { name: 'Done' } }] });
    if (call.method === 'POST' && /\/transitions$/.test(call.url)) { status = { 11: 'To Do', 21: 'In Progress', 31: 'In Review', 41: 'Done' }[call.body.transition.id]; return res(204, null); }
    return res(404, {});
  };
  return { fetch, calls };
}

test('With no tracker in the config, a card runs its life cycle with files only', async () => {
  const a = T.adapter(undefined, {}); assert.equal(a.name, 'none');
  assert.equal(await a.create({ meta: { id: '0001' } }), null); assert.equal(await a.update({ meta: {} }, { status: 'done' }), null); assert.equal(a.link({ meta: {} }), null);
  // The life cycle on files: new → start → set done, and nothing waits for a tracker.
  const d = factoryProject(); const c = card(d, 'Files only'); assert.equal(fcli(d, ['start', c.id]).code, 0); assert.equal(fcli(d, ['set', c.id, 'status', 'done']).code, 0);
  const m = meta(c.file); assert.equal(m.status, 'done'); assert.equal(m.tracker, ''); assert.equal(m.trackerPending, undefined);
  assert.match(fcli(d, ['sync']).out, /^No tracker in agentio\.config\.json: the cards are the record\.$/m);
});

test('With Jira in the config, the same card also updates its ticket', async () => {
  const { fetch, calls } = fakeJira(); const a = T.adapter(JIRA, { fetch, env: ENV });
  const c = { meta: { id: '0001', title: 'Lock accounts', status: 'intake', tracker: '' } };
  assert.equal(await a.create(c), 'PROJ-12');
  assert.deepEqual(calls[0].body, { fields: { project: { key: 'PROJ' }, summary: 'Lock accounts', issuetype: { name: 'Task' } } });
  assert.equal(calls[0].auth, 'Basic ' + Buffer.from('me@example.com:not-a-real-token').toString('base64'));
  c.meta.tracker = 'PROJ-12';
  assert.equal(await a.update(c, { status: 'building' }), 'PROJ-12: To Do → In Progress');
  assert.equal(await a.update(c, { status: 'building' }), 'PROJ-12: already In Progress', 'no second move');
  assert.equal(await a.update(c, { status: 'ready' }), null, 'a status with no mapping is not sent');
  assert.equal(a.link(c), 'https://example.atlassian.net/browse/PROJ-12');
  assert.deepEqual(calls.map((x) => x.method + ' ' + x.url.replace('https://example.atlassian.net/rest/api/3/', '')), ['POST issue', 'GET issue/PROJ-12?fields=status', 'GET issue/PROJ-12/transitions', 'POST issue/PROJ-12/transitions', 'GET issue/PROJ-12?fields=status']);
});

test('sync: each status change waits on the card until the tracker took it; a network failure is one warning line and a retry noted, never a block', async () => {
  const d = factoryProject({ tracker: JIRA }); const c = card(d, 'Sync me');
  const F = require(path.join(H.FACTORY, 'lib.js'));
  F.setStatus(d, c.id, 'building'); assert.equal(meta(c.file).trackerPending, 'building');
  const down = fakeJira({ down: true }); const out = [];
  const r1 = await F.sync(d, { fetch: down.fetch, env: ENV, say: (l) => out.push(l) });
  assert.equal(r1.failed, 1); assert.deepEqual(out, ['[factory] tracker: card 0001: getaddrinfo ENOTFOUND example.atlassian.net. Kept on the card; the next sync retries.']);
  assert.equal(meta(c.file).trackerPending, 'building'); assert.match(meta(c.file).trackerRetry, /^\d{4}-\d{2}-\d{2}T.* getaddrinfo ENOTFOUND/);
  const up = fakeJira(); const r2 = await F.sync(d, { fetch: up.fetch, env: ENV, say: () => {} });
  assert.equal(r2.failed, 0); const m = meta(c.file); assert.equal(m.tracker, 'PROJ-12'); assert.equal(m.trackerPending, undefined); assert.equal(m.trackerRetry, undefined);
  const cli = fcli(d, ['sync'], { env: { T_JIRA_USER: '', T_JIRA_TOKEN: '' } }); assert.equal(cli.code, 0, 'never fails the command');
});

test('A token is never read from a file: the config names the environment variables; a token in the config is refused', async () => {
  const withToken = Object.assign({}, JIRA, { token: 'abc' });
  await assert.rejects(T.adapter(withToken, { fetch: fakeJira().fetch, env: ENV }).create({ meta: { title: 'x' } }), /never put a token in agentio\.config\.json: set the environment variable T_JIRA_TOKEN/);
  await assert.rejects(T.adapter(JIRA, { fetch: fakeJira().fetch, env: {} }).create({ meta: { title: 'x' } }), /the environment variables T_JIRA_USER and T_JIRA_TOKEN are not set/);
  const src = ['index.js', 'jira.js', 'none.js'].map((f) => fs.readFileSync(path.join(H.FACTORY, 'trackers', f), 'utf8')).join('\n');
  assert.doesNotMatch(src, /atlassian\.net\/|\bKA[N]-\d/, 'no site or key of anyone\'s in the adapter');
});

test('An unknown tracker type is refused with the list', () => {
  assert.throws(() => T.adapter({ type: 'trello' }, {}), /factory\.tracker\.type must be one of: none, jira/);
});

test('A token key in the tracker config is refused when the config loads: every command (check, start, list), not only sync', () => {
  const d = factoryProject({ tracker: Object.assign({}, JIRA, { token: 'abc' }) });
  for (const args of [['list'], ['check', '1'], ['start', '1'], ['new', 'x']]) {
    const r = fcli(d, args); assert.equal(r.code, 1, args[0]);
    assert.match(r.err, /^\[factory\] factory\.tracker has a "token" key: never put a token in agentio\.config\.json\. Remove the key and set the environment variable T_JIRA_TOKEN\.$/m, args[0]);
  }
  assert.equal(fs.existsSync(d + '/backlog'), false, 'nothing made');
});

test('A plain-http baseUrl is refused unless it is localhost or 127.0.0.1', async () => {
  for (const url of ['http://example.atlassian.net', 'http://10.0.0.5:8080']) {
    const d = factoryProject({ tracker: Object.assign({}, JIRA, { baseUrl: url }) }); const r = fcli(d, ['list']); assert.equal(r.code, 1, url);
    assert.match(r.err, new RegExp('factory\\.tracker\\.baseUrl must start with https:// \\(plain http only for localhost or 127\\.0\\.0\\.1\\), got "' + url.replace(/[.]/g, '\\.') + '"\\.'));
    await assert.rejects(T.adapter(Object.assign({}, JIRA, { baseUrl: url }), { fetch: fakeJira().fetch, env: ENV }).create({ meta: { title: 'x' } }), /baseUrl must start with https:\/\//);
  }
  for (const url of ['http://localhost:8080', 'http://127.0.0.1:5000', 'https://example.atlassian.net']) assert.equal(fcli(factoryProject({ tracker: Object.assign({}, JIRA, { baseUrl: url }) }), ['list']).code, 0, url);
});
