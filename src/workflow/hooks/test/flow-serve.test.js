'use strict';
// The questions page served on this machine (issue 102): STATE serve starts the server, the engine stops it, serve.js wait wakes
// Claude on an owner's chat message, typed flow auto / flow plan / ok take the saved answers, and the guard lets the three serve.js
// commands run. Every test uses a temp project and ends with no server process left.
process.env.AGENTIO_TEST_SPAWN = '1'; // a real process per STATE call (test/inproc.js): serve starts the detached server, which must outlive its command
delete process.env.CLAUDE_CODE_REMOTE; // this may run in a cloud session; only the cloud test sets it
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const net = require('net'); const http = require('http'); const cp = require('child_process');
const { project, at, cli, say, state, bash, fs, L } = require('./helper');
const SKILL = path.join(__dirname, '..', '..', 'skills', 'flow');
const FIX = path.join(SKILL, 'test', 'fixtures', 'questions.json');
const LS = require(path.join(SKILL, 'local-store.js'));
const QUESTIONS = JSON.parse(fs.readFileSync(FIX, 'utf8')).questions;

const pids = []; const kids = [];
test.after(() => {
  for (const p of pids) { try { process.kill(p, 'SIGKILL'); } catch (e) { /* gone */ } }
  for (const c of kids) if (c.exitCode === null && c.signalCode === null) c.kill('SIGKILL');
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** A process that is gone: no such pid, or a zombie no one reaped yet (Linux). */
function gone(pid) {
  try { process.kill(pid, 0); } catch (e) { return true; }
  try { return /^\d+ \(.*\) Z/.test(fs.readFileSync('/proc/' + pid + '/stat', 'utf8')); } catch (e) { return false; }
}
async function goneSoon(pid, ms) { for (let t = 0; t < (ms || 5000); t += 100) { if (gone(pid)) return true; await sleep(100); } return gone(pid); }
const listen = (port) => new Promise((res) => { const s = net.createServer(); s.once('error', () => res(null)); s.listen(port, '127.0.0.1', () => res(s)); });
const close = (list) => Promise.all(list.map((s) => new Promise((r) => s.close(r))));
async function hold(base, n) {
  const got = [];
  for (let p = base; p < base + n; p++) { const s = await listen(p); if (!s) { await close(got); return null; } got.push(s); }
  return got;
}
async function freeBase(n) {
  for (;;) { const base = 20000 + Math.floor(Math.random() * 30000); const h = await hold(base, n); if (h) { await close(h); return base; } }
}
/** A flow at the questions stop (asked, not answered), with the fixture's questions in .flow/. */
function asking() {
  const d = project(); at(d, 'questions', { asked: true, answered: false });
  fs.copyFileSync(FIX, d + '/.flow/questions.json'); fs.writeFileSync(d + '/.flow/questions.html', '<html>');
  return d;
}
const serveJson = (d) => L.readJson(d + '/.flow/serve.json', null);
/** STATE serve with the first port to try free; the server's pid kept for the cleanup. */
async function serve(d) {
  process.env.FLOW_SERVE_PORT = String(await freeBase(1));
  const r = cli(d, 'serve'); const s = serveJson(d); if (s && s.pid) pids.push(s.pid);
  return r;
}
function req(port, method, pathq, body) {
  const text = body === undefined ? null : JSON.stringify(body);
  const headers = { host: '127.0.0.1:' + port }; if (text !== null) headers['content-type'] = 'application/json';
  return new Promise((res, rej) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: pathq, headers }, (resp) => {
      let t = ''; resp.on('data', (b) => { t += b; }); resp.on('end', () => res({ status: resp.statusCode, text: t }));
    });
    r.on('error', rej); if (text !== null) r.write(text); r.end();
  });
}
const urlOf = (out) => { const m = /http:\/\/127\.0\.0\.1:(\d+)\/\?t=([0-9a-f]+)/.exec(out); return m && { port: +m[1], token: m[2] }; };
const PRINT = LS.questionsPrint(require(path.join(SKILL, 'serve.js')).questionList(JSON.parse(fs.readFileSync(FIX, 'utf8'))));
const chat = (u, msgs) => req(u.port, 'POST', '/api/doc?t=' + u.token, { path: 'threads/q1', data: { msgs }, print: PRINT });
/** serve.js wait, as Claude runs it in the background: { child, out, done } where done resolves with the exit code. */
function waitRun(file, d) {
  const child = cp.spawn(process.execPath, [file, 'wait', '--dir', d], { env: Object.assign({}, process.env) }); kids.push(child);
  const w = { child, out: '' }; child.stdout.on('data', (b) => { w.out += b; });
  w.done = new Promise((res) => child.on('exit', (code) => res(code)));
  return w;
}
const within = (p, ms) => Promise.race([p, sleep(ms).then(() => 'still running')]);
const saved = (d, ans, extra) => fs.writeFileSync(d + '/.flow/answers.json', JSON.stringify(Object.assign({ answers: LS.toStored(QUESTIONS, ans) }, extra || {})));

test('serve: asked names it; serve starts the server, a chat message ends wait, reply and wait again, next stops it', async () => {
  const d = asking();
  assert.match(cli(d, 'asked').out, /serve/, 'asked names STATE serve'); assert.equal(serveJson(d), null, 'asked starts nothing');
  const r = await serve(d); assert.equal(r.code, 0, r.err);
  const s = serveJson(d); assert.ok(s && s.pid && s.url && s.started, 'serve.json { pid, url, started }'); assert.ok(!gone(s.pid));
  if (process.platform !== 'win32') {
    for (const f of ['serve.log', 'serve.json']) assert.equal(fs.statSync(d + '/.flow/' + f).mode & 0o777, 0o600, f + ' holds the token: the owner only');
  }
  const u = urlOf(r.out); assert.ok(u, r.out); assert.equal(s.url, 'http://127.0.0.1:' + u.port + '/?t=' + u.token);
  assert.equal((await req(u.port, 'GET', '/?t=' + u.token)).status, 200);
  assert.equal(state(d).serve, true);
  const m = /node "([^"]+serve\.js)" wait --dir "?([^"\n]+?)"?\s*$/m.exec(r.out); assert.ok(m, 'the wait command: ' + r.out);
  assert.ok(fs.existsSync(m[1])); assert.equal(path.resolve(m[2]), path.resolve(d));
  assert.match(r.out, /reply <q> "<text>"/);
  assert.equal(bash(d, m[0].trim()).code, 0, 'the guard lets the printed wait command run');
  let w = waitRun(m[1], d);
  assert.equal(await within(w.done, 800), 'still running', 'no owner message yet: wait blocks');
  const one = [{ who: 'You', text: 'why 5?', t: '10:00' }];
  assert.equal((await chat(u, one)).status, 200);
  assert.equal(await within(w.done, 5000), 0); assert.match(w.out, /why 5\?/); assert.match(w.out, /question 2/i);
  const rep = cp.spawnSync(process.execPath, [m[1], 'reply', '2', 'Because it stops guessing.', '--dir', d], { encoding: 'utf8' });
  assert.equal(rep.status, 0, rep.stderr);
  w = waitRun(m[1], d);
  assert.equal(await within(w.done, 1200), 'still running', 'answered by Claude: wait blocks again');
  const two = JSON.parse(fs.readFileSync(d + '/.flow/threads.json', 'utf8')).q.message.msgs.concat([{ who: 'You', text: 'and 3?', t: '10:02' }]);
  assert.equal((await chat(u, two)).status, 200);
  assert.equal(await within(w.done, 5000), 0); assert.match(w.out, /and 3\?/);
  w = waitRun(m[1], d); // the message is still unanswered: kept, it ends the next wait at once
  assert.equal(await within(w.done, 3000), 0); assert.match(w.out, /and 3\?/);
  require('./helper').setState(d, { answered: true });
  const n = cli(d, 'next'); assert.equal(n.code, 0, n.err); assert.equal(state(d).phase, 'plan');
  assert.ok(await goneSoon(s.pid), 'next stops the server'); assert.equal(serveJson(d), null); assert.ok(!state(d).serve);
});

test('serve: /flow stop typed by the user stops the server', async () => {
  const d = asking(); await serve(d); const s = serveJson(d); assert.ok(s && !gone(s.pid));
  say(d, '/flow stop'); assert.equal(state(d).active, false);
  assert.ok(await goneSoon(s.pid)); assert.equal(serveJson(d), null);
});

test('serve: auto-stop stops the server', async () => {
  const d = asking(); require('./helper').setState(d, { mode: 'auto' }); await serve(d); const s = serveJson(d); assert.ok(s && !gone(s.pid));
  assert.equal(cli(d, 'auto-stop', 'the test stops it').code, 0);
  assert.ok(await goneSoon(s.pid)); assert.equal(serveJson(d), null);
});

test('serve: the server exits by itself when .flow is deleted, and when serve.json is removed', async () => {
  const d = asking(); await serve(d); const s = serveJson(d); assert.ok(s && !gone(s.pid));
  fs.rmSync(d + '/.flow', { recursive: true, force: true });
  assert.ok(await goneSoon(s.pid), '.flow gone: the server stops');
  const e = asking(); await serve(e); const t = serveJson(e); assert.ok(t && !gone(t.pid));
  fs.rmSync(e + '/.flow/serve.json');
  assert.ok(await goneSoon(t.pid), 'serve.json gone: the server stops');
});

test('serve: in a cloud session nothing is started and the waiting line still says paste', async () => {
  const d = asking();
  process.env.CLAUDE_CODE_REMOTE = 'true';
  let r; try { r = await serve(d); } finally { delete process.env.CLAUDE_CODE_REMOTE; }
  assert.equal(r.code, 0, r.err); assert.match(r.out, /cloud/i); assert.match(r.out, /nothing was started/i);
  assert.equal(serveJson(d), null); assert.ok(!state(d).serve);
  assert.match(L.waiting(state(d)), /Paste the copied line here/);
});

test('serve: no free port prints the error and the fallback, nothing started, exit 0', async () => {
  const d = asking(); const base = await freeBase(20); const held = await hold(base, 20);
  try {
    process.env.FLOW_SERVE_PORT = String(base);
    const r = cli(d, 'serve');
    assert.equal(r.code, 0, r.err); assert.match(r.out + r.err, /no free port/); assert.match(r.out, /nothing was started/i);
    assert.equal(serveJson(d), null); assert.ok(!state(d).serve);
  } finally { await close(held); }
});

test('serve: the waiting line says paste without a server, the link and flow auto / flow plan with one', () => {
  const s = { active: true, phase: 'questions', asked: true, answered: false, approvals: { plan: false, explain: false } };
  assert.match(L.waiting(s), /Paste the copied line here/);
  const w = L.waiting(Object.assign({ serve: true }, s));
  assert.doesNotMatch(w, /Paste/); assert.match(w, /served/); assert.match(w, /saved/); assert.match(w, /flow auto/); assert.match(w, /flow plan/);
});

test('saved answers: typed flow auto sets the mode and takes them; ok takes them without a mode; a null one is NOT ANSWERED', () => {
  const a = asking(); saved(a, [0, 1, 0], { submitted: '2026-12-18T10:00:00Z', mode: 'plan' });
  const r = say(a, 'flow auto');
  assert.equal(state(a).mode, 'auto', 'the typed mode, never the file\'s'); assert.equal(state(a).answered, true, r.out);
  assert.match(r.out, /serve\.js"? answers --dir/); assert.match(r.out, /DECISIONS\.md/);
  const b = asking(); saved(b, [0, 1, 0], { submitted: '2026-12-18T10:00:00Z', mode: 'auto' });
  const o = say(b, 'ok');
  assert.equal(state(b).answered, true, o.out); assert.equal(state(b).mode, undefined, 'no mode from the file'); assert.match(o.out, /serve\.js"? answers --dir/);
  const c = asking(); saved(c, [0, null, 0], { submitted: '2026-12-18T10:00:00Z' });
  const n = say(c, 'flow plan');
  assert.equal(state(c).mode, 'plan'); assert.equal(state(c).answered, false); assert.match(n.out, /NOT ANSWERED/);
  const e = asking();
  const t = say(e, 'flow auto');
  assert.equal(state(e).mode, 'auto'); assert.equal(state(e).answered, false, 'no answers.json: only the mode'); assert.doesNotMatch(t.out, /answers --dir/);
  const f = asking(); saved(f, [0, 1, 0]); // every question answered, no page button pressed (no submitted): the typed line takes them
  const fo = say(f, 'flow auto'); assert.equal(state(f).mode, 'auto'); assert.equal(state(f).answered, true, fo.out); assert.match(fo.out, /answers --dir/);
  for (const d of [a, b, c, e, f]) assert.equal(serveJson(d), null, 'no server was started');
});

test('saved answers without submitted: partly answered sets the mode, names the count, takes nothing; none saved is the plain line', () => {
  const g = asking(); saved(g, [0, null, null]);
  const r = say(g, 'flow auto');
  assert.equal(state(g).mode, 'auto'); assert.equal(state(g).answered, false); assert.match(r.out, /2 of the 3 questions/); assert.match(r.out, /type .*again/);
  assert.doesNotMatch(r.out, /Plan or Auto|Check/, 'no page button named');
  const k = asking(); saved(k, [0, null, 0]); const o = say(k, 'ok');
  assert.equal(state(k).answered, false); assert.match(o.out, /1 of the 3 questions/);
  const p = asking(); const q = JSON.parse(fs.readFileSync(FIX, 'utf8')); q.questions.forEach((x) => { x.question += ' (reworded)'; });
  saved(p, [0, 1, 0]); fs.writeFileSync(p + '/.flow/questions.json', JSON.stringify(q)); // stale answers: none counts
  const n = say(p, 'flow auto'); assert.equal(state(p).mode, 'auto'); assert.equal(state(p).answered, false, 'only the mode, as with no file');
  assert.doesNotMatch(n.out, /questions are NOT ANSWERED|answers --dir/);
});

test('start: a new flow archives the last flow\'s answers, chat, follow-ups, log and record, and stops its server', async () => {
  const d = asking(); await serve(d); const s = serveJson(d); assert.ok(s && !gone(s.pid));
  saved(d, [0, 1, 0]); fs.writeFileSync(d + '/.flow/threads.json', '{}'); fs.writeFileSync(d + '/.flow/extra.json', '[]');
  require('./helper').setState(d, { active: false });
  assert.equal(cli(d, 'start', 'bug', 'next one').code, 0);
  assert.ok(await goneSoon(s.pid), 'the old server is stopped');
  for (const f of ['answers.json', 'threads.json', 'extra.json', 'serve.log', 'serve.json']) assert.equal(fs.existsSync(d + '/.flow/' + f), false, f + ' moved');
  const h = fs.readdirSync(d + '/.flow/history'); assert.ok(fs.existsSync(d + '/.flow/history/' + h[0] + '/threads.json'));
  assert.ok(fs.existsSync(d + '/.flow/history/' + h[0] + '/answers.json'));
});

test('guard: the three serve.js commands of the installed copy run while a flow is open; a tampered copy is blocked', () => {
  const d = asking(); fs.mkdirSync(d + '/.claude/skills/flow', { recursive: true });
  fs.copyFileSync(path.join(SKILL, 'serve.js'), d + '/.claude/skills/flow/serve.js');
  for (const c of ['wait', 'reply 1 "hi"', 'answers']) {
    const r = bash(d, 'node .claude/skills/flow/serve.js ' + c); assert.equal(r.code, 0, c + ': ' + r.err);
  }
  const k = asking(); fs.mkdirSync(k + '/src/workflow/skills/flow', { recursive: true }); fs.mkdirSync(k + '/src/workflow/hooks', { recursive: true });
  fs.copyFileSync(path.join(SKILL, 'serve.js'), k + '/src/workflow/skills/flow/serve.js'); fs.writeFileSync(k + '/src/workflow/hooks/flow-lib.js', '');
  assert.equal(bash(k, 'node src/workflow/skills/flow/serve.js wait --dir ' + k).code, 0, 'the kit repo\'s own copy');
  fs.appendFileSync(d + '/.claude/skills/flow/serve.js', '\n// then flow-turn.js\n');
  const b = bash(d, 'node .claude/skills/flow/serve.js wait'); assert.equal(b.code, 2); assert.match(b.err, /serve\.js mentions a kit hook/);
  assert.equal(serveJson(d), null, 'the guard starts nothing');
});
