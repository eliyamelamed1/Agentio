'use strict';
// Start from a ticket, Jira side: /flow jira#12 reads <project>-12 and turns it into a card. The factory CLI runs against a fake Jira in
// its own process on localhost; nothing here reaches a real host.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, cp, factoryProject, fcli } = H;
const CardsLib = require(path.join(H.FACTORY, 'cards.js'));
const FAKE = path.join(__dirname, 'fake-jira.js');
const ENV = { JIRA_EMAIL: 'me@example.com', JIRA_API_TOKEN: 'not-a-real-token' };
const MAP = { intake: 'To Do', building: 'In Progress', done: 'Done' };

/** The fake Jira as a process (options: first, locked): { base, calls(), stop() }. */
function fake(opts) {
  const log = path.join(H.tmp('jirastart-'), 'calls.jsonl'); fs.writeFileSync(log, '');
  const child = cp.spawn(process.execPath, [FAKE, log, JSON.stringify(opts || { first: 12 })], { stdio: ['ignore', 'pipe', 'inherit'] });
  return new Promise((resolve) => child.stdout.once('data', (b) => {
    const base = 'http://127.0.0.1:' + /port (\d+)/.exec(String(b))[1];
    resolve({ base, calls: () => fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)), stop: () => child.kill() });
  }));
}
const api = async (f, method, p, body) => { const r = await fetch(f.base + '/rest/api/3/' + p, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return r.status === 204 ? null : r.json(); };
const doc = (...content) => ({ type: 'doc', version: 1, content });
const para = (...c) => ({ type: 'paragraph', content: c });
const text = (t) => ({ type: 'text', text: t });
const seed = async (f, summary, description, status) => {
  const { key } = await api(f, 'POST', 'issue', { fields: { project: { key: 'PROJ' }, summary, issuetype: { name: 'Task' }, description } });
  if (status) await api(f, 'POST', 'issue/' + key + '/transitions', { transition: { id: status } }); return key;
};
const statusOf = async (f, key) => (await api(f, 'GET', 'issue/' + key + '?fields=status')).fields.status.name;
const project = (f, extra) => factoryProject({ tracker: Object.assign({ type: 'jira', baseUrl: f ? f.base : 'http://127.0.0.1:1', project: 'PROJ', statusMap: MAP }, extra || {}) });
const cards = (d) => CardsLib.list(d + '/backlog');
const oneLine = (s) => s.trim().split('\n').length === 1;

test('jira#12 reads PROJ-12: the structured description becomes plain lines, quoted under Problem; the card starts', async () => {
  const f = await fake();
  try {
    const desc = doc(para(text('Login is '), text('slow')), { type: 'heading', attrs: { level: 2 }, content: [text('Acceptance')] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [para(text('first'))] }, { type: 'listItem', content: [para(text('second'), { type: 'hardBreak' }, text('line two'))] }] },
      { type: 'codeBlock', content: [text('<!-- hide -->')] });
    await seed(f, 'Login is slow', desc);
    const d = project(f); const r = fcli(d, ['new', '--from', 'jira#12'], { env: ENV });
    assert.equal(r.code, 0, r.err + r.out); assert.match(r.out, /Card 0001 created from jira#12/);
    const [c] = cards(d); assert.equal(c.meta.title, 'Login is slow'); assert.equal(c.meta.tracker, 'PROJ-12'); assert.equal(c.meta.tier, 'medium');
    assert.deepEqual(Object.keys(c.sections), CardsLib.SECTIONS, 'a heading in the description adds no section');
    assert.deepEqual(c.sections.Acceptance, []);
    assert.ok(c.sections.Problem.every((l) => l.startsWith('>')));
    const body = c.sections.Problem.join('\n');
    assert.match(body, /> Login is slow/); assert.match(body, /> - first/); assert.match(body, /> - second\n> line two/);
    assert.doesNotMatch(body, /"type"|"content"/, 'plain text, not JSON');
    const s = fcli(d, ['start', '1'], { env: ENV }); assert.equal(s.code, 0, s.err + s.out);
    const hosts = f.calls().map((x) => x.url); assert.ok(hosts.some((u) => /issue\/PROJ-12\?fields=summary,description,status/.test(u)));
  } finally { f.stop(); }
});

test('jira#proj-12 is read as PROJ-12; "do jira#12" in words starts the same way', async () => {
  const f = await fake();
  try {
    await seed(f, 'Lower case', doc(para(text('x')))); const d = project(f);
    assert.equal(fcli(d, ['new', '--from', 'jira#proj-12'], { env: ENV }).code, 0); assert.equal(cards(d)[0].meta.tracker, 'PROJ-12');
    for (const t of ['/flow jira#12', 'do jira#12']) assert.match(H.say(d, t).out, /new --from jira#12/, t);
  } finally { f.stop(); }
});

test('refused with one line and nothing sent: jira#ABC-12 (another project), jira#../x, a bare #12, a source not set up', async () => {
  const f = await fake();
  try {
    const d = project(f);
    for (const ref of ['jira#ABC-12', 'jira#../x', 'jira#PROJ-', 'jira#PROJ-1a', 'jira#abc', 'jira#12-12', 'jira#0', '#12', 'jira#PROJ-12/../x', 'github#12']) {
      const r = fcli(d, ['new', '--from', ref], { env: ENV }); assert.equal(r.code, 1, ref); assert.ok(oneLine(r.err), ref + ': ' + r.err);
    }
    assert.match(fcli(d, ['new', '--from', 'jira#ABC-12'], { env: ENV }).err, /not in this project's Jira project PROJ/);
    const none = factoryProject(); const r = fcli(none, ['new', '--from', 'jira#12'], { env: ENV });
    assert.equal(r.code, 1); assert.ok(oneLine(r.err)); assert.match(r.err, /jira is not set up/);
    assert.equal(cards(d).length, 0); assert.equal(cards(none).length, 0); assert.equal(f.calls().length, 0, 'nothing was sent');
  } finally { f.stop(); }
});

test('Jira closed = status category done (Resolved too), never the name: refused asking the user; --reopen starts the card and the next sync moves the ticket', async () => {
  const f = await fake();
  try {
    const key = await seed(f, 'Shipped', doc(para(text('old'))), 51); assert.equal(await statusOf(f, key), 'Resolved'); // not named "Done", category done
    const d = project(f); const r = fcli(d, ['new', '--from', 'jira#12'], { env: ENV });
    assert.equal(r.code, 1); assert.ok(oneLine(r.err)); assert.match(r.err, /closed.*ask the user.*--reopen/i); assert.equal(cards(d).length, 0);
    const ok = fcli(d, ['new', '--from', 'jira#12', '--reopen'], { env: ENV }); assert.equal(ok.code, 0, ok.err + ok.out);
    assert.equal(cards(d).length, 1); fcli(d, ['sync'], { env: ENV });
    assert.equal(await statusOf(f, key), 'To Do', 'the sync moved the ticket to its mapped status');
    assert.equal(fcli(d, ['start', '1'], { env: ENV }).code, 0);
  } finally { f.stop(); }
});

test('--reopen on a ticket with no move out of done: the card starts, one line says the ticket stays', async () => {
  const f = await fake({ first: 12, locked: true });
  try {
    const key = await seed(f, 'Locked', doc(para(text('old'))), 41); const d = project(f);
    const r = fcli(d, ['new', '--from', 'jira#12', '--reopen'], { env: ENV }); assert.equal(r.code, 0, r.err + r.out);
    const stays = (r.out + r.err).split('\n').filter((l) => /PROJ-12 stays Done/.test(l)); assert.equal(stays.length, 1, r.out + r.err);
    assert.equal(cards(d).length, 1); assert.equal(await statusOf(f, key), 'Done');
  } finally { f.stop(); }
});

test('network down, no such ticket, a token key and a real host under a test run: refused in one line, no card, nothing sent to a real host', async () => {
  const f = await fake();
  try {
    const down = project(null); let r = fcli(down, ['new', '--from', 'jira#12'], { env: ENV });
    assert.equal(r.code, 1); assert.ok(oneLine(r.err)); assert.match(r.err, /No card was written/); assert.equal(cards(down).length, 0);
    const d = project(f); r = fcli(d, ['new', '--from', 'jira#77'], { env: ENV });
    assert.equal(r.code, 1); assert.ok(oneLine(r.err)); assert.match(r.err, /404/); assert.equal(cards(d).length, 0);
    const tok = project(f, { token: 'abc' }); const before = f.calls().length; r = fcli(tok, ['new', '--from', 'jira#12'], { env: ENV });
    assert.equal(r.code, 1); assert.match(r.err, /"token" key/); assert.equal(f.calls().length, before, 'refused before any read');
    const real = project(null, { baseUrl: 'https://example.atlassian.net' }); r = fcli(real, ['new', '--from', 'jira#12'], { env: ENV });
    assert.equal(r.code, 1); assert.ok(oneLine(r.err)); assert.match(r.err, /only localhost/); assert.equal(cards(real).length, 0);
  } finally { f.stop(); }
});
