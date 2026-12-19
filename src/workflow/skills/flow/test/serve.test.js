'use strict';
// serve.js: the local interview server (issue 102). Real child processes on a temp project; every one is killed after.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const net = require('net'); const http = require('http'); const cp = require('child_process');
const TMP = require('../../../../../test/tmp.js');
const SERVE = path.join(__dirname, '..', 'serve.js');
const FIX = path.join(__dirname, 'fixtures', 'questions.json');
const kids = [];
test.after(() => { for (const c of kids) if (c.exitCode === null && c.signalCode === null) c.kill('SIGKILL'); });

const env = (extra) => { const e = Object.assign({}, process.env, extra); delete e.CLAUDE_CODE_REMOTE; return e; };
function project() { const d = TMP.make('serve-'); fs.mkdirSync(d + '/.flow'); fs.copyFileSync(FIX, d + '/.flow/questions.json'); return d; }
const listen = (port) => new Promise((res) => { const s = net.createServer(); s.once('error', () => res(null)); s.listen(port, '127.0.0.1', () => res(s)); });
const close = (list) => Promise.all(list.map((s) => new Promise((r) => s.close(r))));
// n consecutive ports held open (the caller closes them), or null when one is busy
async function hold(base, n) {
  const got = [];
  for (let p = base; p < base + n; p++) { const s = await listen(p); if (!s) { await close(got); return null; } got.push(s); }
  return got;
}
async function freeBase(n) {
  for (;;) { const base = 20000 + Math.floor(Math.random() * 30000); const h = await hold(base, n); if (h) { await close(h); return base; } }
}
// the server's first stdout line (the URL), or its exit code when it ends first
function start(dir, port, extraEnv, extraArgs) {
  const child = cp.spawn(process.execPath, [SERVE, '--dir', dir, '--port', String(port)].concat(extraArgs || []), { env: env(extraEnv) });
  kids.push(child);
  let out = '', err = '';
  child.stderr.on('data', (b) => { err += b; });
  return new Promise((res) => {
    child.stdout.on('data', (b) => {
      out += b; const nl = out.indexOf('\n'); if (nl < 0) return;
      const line = out.slice(0, nl); const u = new URL(line);
      res({ child, line, port: +u.port, token: u.searchParams.get('t') });
    });
    child.on('exit', (code) => res({ child, code, err }));
  });
}
const exited = (child, ms) => new Promise((res, rej) => {
  if (child.exitCode !== null || child.signalCode !== null) return res(child.exitCode);
  const t = setTimeout(() => rej(new Error('still running after ' + ms + ' ms')), ms);
  child.on('exit', (code) => { clearTimeout(t); res(code); });
});
async function stop(s) { s.child.kill('SIGTERM'); const code = await exited(s.child, 5000); if (process.platform !== 'win32') assert.equal(code, 0, 'SIGTERM exits cleanly'); }
function req(port, method, pathq, o = {}) {
  const body = o.body === undefined ? null : typeof o.body === 'string' ? o.body : JSON.stringify(o.body);
  const headers = { host: o.host || '127.0.0.1:' + port };
  if (body !== null) headers['content-type'] = o.type || 'application/json';
  return new Promise((res, rej) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: pathq, headers }, (resp) => {
      let text = ''; resp.on('data', (b) => { text += b; }); resp.on('end', () => res({ status: resp.statusCode, text }));
    });
    r.on('error', rej); if (body !== null) r.write(body); r.end();
  });
}
const state = async (s) => JSON.parse((await req(s.port, 'GET', '/api/state?t=' + s.token)).text);
// the questions fingerprint the page was built with (local-db.js sends it with every save)
const printOf = (file) => require('../local-store.js').questionsPrint(require('../serve.js').questionList(JSON.parse(fs.readFileSync(file, 'utf8'))));
const PRINT = printOf(FIX);
const saveAns = (s, data) => req(s.port, 'POST', '/api/doc?t=' + s.token, { body: { path: 'answers/main', data, print: PRINT } });
const run = (dir, ...args) => cp.spawnSync(process.execPath, [SERVE, ...args, '--dir', dir], { env: env(), encoding: 'utf8' });

test('the page is served with the token, holds the adapter before its own script and the question text', async () => {
  const s = await start(project(), await freeBase(1));
  try {
    assert.match(s.line, /^http:\/\/127\.0\.0\.1:\d+\/\?t=[0-9a-f]{32,}$/, 'one line: the URL with the token');
    const r = await req(s.port, 'GET', '/?t=' + s.token);
    assert.equal(r.status, 200);
    assert.match(r.text, /What does a locked user see\?/);
    const adapter = r.text.indexOf('window.claude'); const own = r.text.indexOf('function runtime');
    assert.ok(adapter > 0 && adapter < own, 'the adapter comes before the page script');
  } finally { await stop(s); }
});

test('serve: when a request has no token or a foreign Host, should be refused and nothing is written', async () => {
  const dir = project(); const s = await start(dir, await freeBase(1));
  try {
    assert.equal((await req(s.port, 'GET', '/')).status, 403);
    assert.equal((await req(s.port, 'GET', '/?t=wrong')).status, 403);
    assert.equal((await req(s.port, 'POST', '/api/doc', { body: { path: 'answers/main', data: { ans: [0] } } })).status, 403);
    assert.equal((await req(s.port, 'POST', '/api/doc?t=' + s.token, { host: 'evil.example:' + s.port, body: { path: 'answers/main', data: { ans: [0] } } })).status, 403);
    assert.equal((await req(s.port, 'GET', '/?t=' + s.token, { host: 'evil.example' })).status, 403);
    assert.equal((await req(s.port, 'POST', '/api/doc?t=' + s.token, { type: 'text/plain', body: '{"path":"answers/main","data":{"ans":[0]}}' })).status, 415);
    assert.equal((await req(s.port, 'POST', '/api/doc?t=' + s.token, { body: { path: 'answers/main', data: { ans: ['x'.repeat(300000)] } } })).status, 413);
    assert.deepEqual(fs.readdirSync(dir + '/.flow'), ['questions.json'], 'nothing written');
    assert.equal((await req(s.port, 'GET', '/?t=' + s.token, { host: 'localhost:' + s.port })).status, 200, 'localhost is fine');
  } finally { await stop(s); }
});

test('saved answers survive a restart; a reworded question loses only its answer', async () => {
  const dir = project(); const port = await freeBase(1);
  const a = await start(dir, port);
  try {
    assert.equal((await saveAns(a, { ans: [1, 'my words', 0], submitted: '2026-12-17T10:00:00Z', mode: 'plan' })).status, 200);
  } finally { await stop(a); }
  assert.ok(JSON.stringify(JSON.parse(fs.readFileSync(dir + '/.flow/answers.json', 'utf8'))).includes('"limit"'), 'kept by question key');
  const b = await start(dir, port);
  try {
    const st = await state(b);
    assert.equal(st.answers.exists, true);
    assert.deepEqual(st.answers.data, { ans: [1, 'my words', 0], submitted: '2026-12-17T10:00:00Z', mode: 'plan' });
    const q = JSON.parse(fs.readFileSync(FIX, 'utf8')); q.questions[1].question = 'What does a locked user see on the page?';
    fs.writeFileSync(dir + '/.flow/questions.json', JSON.stringify(q));
    assert.deepEqual((await state(b)).answers.data.ans, [1, null, 0]);
  } finally { await stop(b); }
});

test('threads and follow-ups are stored and read back with their ids', async () => {
  const dir = project(); const s = await start(dir, await freeBase(1));
  try {
    const msgs = [{ who: 'You', text: 'why 5?', t: '10:00' }];
    assert.equal((await req(s.port, 'POST', '/api/doc?t=' + s.token, { body: { path: 'threads/q1', data: { msgs }, print: PRINT } })).status, 200);
    assert.equal((await req(s.port, 'POST', '/api/doc?t=' + s.token, { body: { path: 'threads/qc', data: { msgs }, print: PRINT } })).status, 200);
    const add = await req(s.port, 'POST', '/api/add?t=' + s.token, { body: { collection: 'extra', data: { title: 'More?', opts: [] }, print: PRINT } });
    const id = JSON.parse(add.text).id; assert.ok(id);
    const st = await state(s);
    assert.deepEqual(st.threads.map((d) => d.id).sort(), ['q1', 'qc']);
    assert.deepEqual(st.threads.find((d) => d.id === 'q1').data.msgs, msgs);
    assert.deepEqual(st.extra, [{ id, data: { title: 'More?', opts: [] } }]);
    assert.ok(fs.existsSync(dir + '/.flow/threads.json') && fs.existsSync(dir + '/.flow/extra.json'));
  } finally { await stop(s); }
});

test('a taken port: the server comes up on the next one', async () => {
  const base = await freeBase(2); const held = await hold(base, 1);
  try {
    const s = await start(project(), base);
    try { assert.equal(s.port, base + 1); } finally { await stop(s); }
  } finally { await close(held); }
});

test('all 20 ports taken: exit code 1 and the error on stderr', async () => {
  const base = await freeBase(20); const held = await hold(base, 20);
  try {
    const s = await start(project(), base);
    assert.equal(s.code, 1); assert.match(s.err, /no free port/);
  } finally { await close(held); }
});

test('reply adds a Claude message to the thread of the question as numbered on the page, or c', () => {
  const dir = project();
  const r = run(dir, 'reply', '2', 'Five is the usual number.');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(run(dir, 'reply', 'c', 'Looks complete.').status, 0);
  const th = JSON.parse(fs.readFileSync(dir + '/.flow/threads.json', 'utf8'));
  assert.equal(th.q.message.msgs[0].who, 'Claude'); assert.equal(th.q.message.msgs[0].text, 'Five is the usual number.');
  assert.equal(th.c.msgs[0].text, 'Looks complete.');
  assert.equal(run(dir, 'reply', '9', 'no such').status, 1);
});

test('answers prints the chosen option titles, own text and NOT ANSWERED', async () => {
  const dir = project(); const s = await start(dir, await freeBase(1));
  try { await saveAns(s, { ans: [0, null, 'only per account'], submitted: '2026-12-17T10:00:00Z', mode: 'auto' }); } finally { await stop(s); }
  const r = run(dir, 'answers');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /5 tries, 15 minutes/); assert.match(r.stdout, /NOT ANSWERED/); assert.match(r.stdout, /only per account/);
  assert.match(r.stdout, /2026-12-17T10:00:00Z/);
  assert.match(run(project(), 'answers').stdout, /NOT ANSWERED/, 'no file: every question open');
});

test('the server exits when .flow is removed, and after the idle limit', async () => {
  const dir = project(); const s = await start(dir, await freeBase(1));
  fs.rmSync(dir + '/.flow', { recursive: true, force: true });
  await exited(s.child, 5000);
  const idle = await start(project(), await freeBase(1), { FLOW_SERVE_IDLE_MS: '300' });
  await exited(idle.child, 5000);
});

test('a recorded server that stops on idle removes its serve.json, and a running wait ends', async () => {
  const dir = project(); const s = await start(dir, await freeBase(1), { FLOW_SERVE_IDLE_MS: '1500' }, ['--record']);
  assert.ok(s.line, s.err); assert.equal(JSON.parse(fs.readFileSync(dir + '/.flow/serve.json', 'utf8')).pid, s.child.pid);
  if (process.platform !== 'win32') assert.equal(fs.statSync(dir + '/.flow/serve.json').mode & 0o777, 0o600, 'the record holds the token: the owner only');
  const w = cp.spawn(process.execPath, [SERVE, 'wait', '--dir', dir], { env: env() }); kids.push(w);
  let out = ''; w.stdout.on('data', (b) => { out += b; });
  await exited(s.child, 5000);
  assert.equal(fs.existsSync(dir + '/.flow/serve.json'), false, 'the record is gone with the server');
  assert.equal(await exited(w, 3000), 0); assert.match(out, /server stopped/i);
});

test('a recorded server stopped by SIGTERM removes its serve.json; one that no longer names it is left alone', async () => {
  const dir = project(); const s = await start(dir, await freeBase(1), {}, ['--record']);
  await stop(s);
  // Windows ends a killed process at once, with no handler run: there the engine's stop removes the record, and wait checks the pid.
  if (process.platform !== 'win32') assert.equal(fs.existsSync(dir + '/.flow/serve.json'), false);
  const other = project(); const t = await start(other, await freeBase(1), {}, ['--record']);
  fs.writeFileSync(other + '/.flow/serve.json', JSON.stringify({ pid: 1, url: 'x' })); // another server's record: this one stops, the file stays
  await exited(t.child, 5000); assert.equal(JSON.parse(fs.readFileSync(other + '/.flow/serve.json', 'utf8')).pid, 1);
});

test('wait ends when serve.json names a pid that is no longer alive', async () => {
  const dir = project(); const dead = cp.spawnSync(process.execPath, ['-e', '0']).pid;
  fs.writeFileSync(dir + '/.flow/serve.json', JSON.stringify({ pid: dead, url: 'x' }));
  const w = cp.spawn(process.execPath, [SERVE, 'wait', '--dir', dir], { env: env() }); kids.push(w);
  let out = ''; w.stdout.on('data', (b) => { out += b; });
  assert.equal(await exited(w, 3000), 0); assert.match(out, /server stopped/i);
});

test('serve: when questions.json was rebuilt under an open page, a save with the old or no fingerprint is refused with 409 and nothing is written', async () => {
  const dir = project(); const s = await start(dir, await freeBase(1));
  try {
    assert.equal((await saveAns(s, { ans: [1, 0, 1] })).status, 200);
    const before = fs.readFileSync(dir + '/.flow/answers.json', 'utf8');
    const q = JSON.parse(fs.readFileSync(FIX, 'utf8'));
    q.questions.unshift(Object.assign({}, q.questions[0], { key: 'new', label: 'New', question: 'A new first question?' }));
    fs.writeFileSync(dir + '/.flow/questions.json', JSON.stringify(q));
    const post = (route, body) => req(s.port, 'POST', '/api/' + route + '?t=' + s.token, { body });
    assert.equal((await saveAns(s, { ans: [1, 0, 1] })).status, 409, 'the old fingerprint');
    assert.equal((await post('doc', { path: 'answers/main', data: { ans: [1, 0, 1] } })).status, 409, 'no fingerprint');
    assert.equal((await post('doc', { path: 'threads/q1', data: { msgs: [{ who: 'You', text: 'x', t: '10:00' }] }, print: PRINT })).status, 409);
    assert.equal((await post('add', { collection: 'extra', data: { title: 'More?' }, print: PRINT })).status, 409);
    assert.equal(fs.readFileSync(dir + '/.flow/answers.json', 'utf8'), before, 'answers.json unchanged');
    assert.equal(fs.existsSync(dir + '/.flow/threads.json') || fs.existsSync(dir + '/.flow/extra.json'), false, 'nothing else written');
    const now = printOf(dir + '/.flow/questions.json');
    assert.equal((await post('doc', { path: 'answers/main', data: { ans: [0, 1, 0, 1] }, print: now })).status, 200, 'a reloaded page saves');
  } finally { await stop(s); }
});

test('serve: when Claude replied after the page\'s last poll, a chat post that lacks the reply keeps it before the new message', async () => {
  const dir = project(); const s = await start(dir, await freeBase(1));
  const chat = (msgs) => req(s.port, 'POST', '/api/doc?t=' + s.token, { body: { path: 'threads/q1', data: { msgs }, print: PRINT } });
  try {
    const why = { who: 'You', text: 'why?', t: '10:00' }; const and = { who: 'You', text: 'and?', t: '10:01' };
    assert.equal((await chat([why])).status, 200);
    assert.equal(run(dir, 'reply', '2', 'Because.').status, 0);
    assert.equal((await chat([why, and])).status, 200);
    const msgs = JSON.parse(fs.readFileSync(dir + '/.flow/threads.json', 'utf8')).q.message.msgs;
    assert.deepEqual(msgs.map((m) => m.who + ': ' + m.text), ['You: why?', 'Claude: Because.', 'You: and?']);
  } finally { await stop(s); }
});

test('a malformed request path answers 400 and the server runs on', async () => {
  const s = await start(project(), await freeBase(1));
  try {
    assert.equal((await req(s.port, 'GET', '//[?t=' + s.token)).status, 400);
    assert.equal((await req(s.port, 'GET', '/?t=' + s.token)).status, 200);
  } finally { await stop(s); }
});
