'use strict';
// The config checks and the sync lines fit the tracker: a github tracker is told GITHUB_TOKEN (not Jira's variable), its repo and
// apiUrl are checked at every command, and sync says "Issue #12" for GitHub, "Ticket PROJ-12" for Jira.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { path, factoryProject, card, meta, fcli } = H;
const fakeGithub = require('./fake-github');
const F = require(path.join(H.FACTORY, 'lib.js'));
const GH = { type: 'github', repo: 'acme/widgets' };
const problems = (tracker) => F.configProblems(factoryProject({ tracker }));

test('github config: repo acme/widgets accepted; acme, a/b/c, ../x refused', () => {
  assert.deepEqual(problems(GH), []);
  for (const repo of ['acme', 'a/b/c', '../x', 'a/..', '', 'a b/c']) {
    const p = problems({ type: 'github', repo }); assert.equal(p.length, 1, '"' + repo + '"');
    assert.match(p[0], /factory\.tracker\.repo must be "owner\/name"/);
  }
  assert.equal(problems({ type: 'github' }).length, 1, 'no repo at all');
  assert.deepEqual(problems({ type: 'jira', baseUrl: 'https://x.atlassian.net', project: 'PROJ' }), [], 'a Jira tracker has no repo');
});

test('github config: apiUrl http://localhost:8080 accepted for tests; a plain-http host or a bad board is refused', () => {
  assert.deepEqual(problems(Object.assign({ apiUrl: 'http://localhost:8080' }, GH)), []);
  assert.deepEqual(problems(Object.assign({ apiUrl: 'https://ghe.example.com/api/v3' }, GH)), []);
  const p = problems(Object.assign({ apiUrl: 'http://example.com' }, GH));
  assert.equal(p.length, 1); assert.match(p[0], /factory\.tracker\.apiUrl must start with https:\/\/ \(plain http only for localhost or 127\.0\.0\.1\), got "http:\/\/example\.com"/);
  assert.match(problems(Object.assign({ board: 7 }, GH))[0], /factory\.tracker\.board must be a name/);
  assert.deepEqual(problems(Object.assign({ board: 'My board' }, GH)), []);
});

test('github config: when a github tracker has a token key, a plain-http apiUrl or a bad repo, it is refused at every command, naming GITHUB_TOKEN', () => {
  const d = factoryProject({ tracker: { type: 'github', repo: '../x', token: 'abc', apiUrl: 'http://example.com' } });
  for (const args of [['list'], ['check', '1'], ['start', '1'], ['new', 'x']]) {
    const r = fcli(d, args); assert.equal(r.code, 1, args[0]);
    assert.match(r.err, /factory\.tracker has a "token" key: never put a token in agentio\.config\.json\. Remove the key and set the environment variable GITHUB_TOKEN\./, args[0]);
    assert.doesNotMatch(r.err, /JIRA_API_TOKEN/);
    assert.match(r.err, /factory\.tracker\.apiUrl must start with https:\/\//); assert.match(r.err, /factory\.tracker\.repo must be "owner\/name"/);
  }
  const own = problems({ type: 'github', repo: 'a/b', token: 'x', tokenEnv: 'MY_GH' }); assert.match(own[0], /environment variable MY_GH\./);
  assert.match(problems({ type: 'jira', token: 'x' })[0], /environment variable JIRA_API_TOKEN\./, 'Jira keeps its own name');
});

test('github config: sync says Issue #12 for github, Ticket PROJ-12 for jira', async () => {
  const f = await fakeGithub.start({});
  try {
    const d = factoryProject({ tracker: { type: 'github', repo: 'acme/widgets', apiUrl: 'http://127.0.0.1:' + f.port } }); const c = card(d, 'Sync me');
    F.setStatus(d, c.id, 'ready'); const out = [];
    const r = await F.sync(d, { fetch: globalThis.fetch, env: { GITHUB_TOKEN: 'not-a-real-token', AGENTIO_TEST: '1' }, say: (l) => out.push(l), gh: () => null });
    assert.equal(r.failed, 0, out.join('\n')); assert.equal(meta(c.file).tracker, '12');
    assert.ok(out.some((l) => /^Issue #12(: \S+)? for card 0001\.$/.test(l)), out.join('\n'));
    assert.ok(!out.some((l) => /^Ticket /.test(l)));
  } finally { await f.close(); }
  const JIRA = { type: 'jira', baseUrl: 'https://example.atlassian.net', project: 'PROJ', userEnv: 'T_JIRA_USER', tokenEnv: 'T_JIRA_TOKEN' };
  const d = factoryProject({ tracker: JIRA }); const c = card(d, 'Sync me too'); F.setStatus(d, c.id, 'ready'); const out = [];
  const res = (code, body) => ({ status: code, ok: code < 300, json: async () => body });
  const fetch = async (url, init) => ((init && init.method) === 'POST' && /\/issue$/.test(String(url)) ? res(201, { key: 'PROJ-12' }) : res(404, {}));
  await F.sync(d, { fetch, env: { T_JIRA_USER: 'u', T_JIRA_TOKEN: 't' }, say: (l) => out.push(l) });
  assert.ok(out.some((l) => /^Ticket PROJ-12(: \S+)? for card 0001\.$/.test(l)), out.join('\n'));
});
