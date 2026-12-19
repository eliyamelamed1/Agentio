#!/usr/bin/env node
'use strict';
// The interview page of a project's .flow/, served on this machine so answers and chat are saved as they happen (issue 102).
// The page is built per request from .flow/questions.json; local-db.js, put before the page's own script, sends its database calls
// here. Stored in .flow/: answers.json (by question key and fingerprint, local-store.js), threads.json, extra.json (follow-ups).
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { interviewPage, MAX_FOLLOW_UPS } = require('./parts/interview.js');
const { showOrder, GROUPS } = require('./parts/interview-view.js');
const S = require('./local-store.js');
const { adapterScript } = require('./local-db.js');

const START_PORT = 47100;
const IDLE_MS = 2 * 60 * 60 * 1000; // no answer or chat saved for this long: the server stops (FLOW_SERVE_IDLE_MS overrides)
const MAX_BODY = 256 * 1024;
const POLL_MS = 3000;
const HELP = `usage:
  node serve.js [--dir <project>] [--port <first port>]   serve the interview page; prints its URL (with the token) on one line
                [--record]                                also keep { pid, url, started } in .flow/serve.json; it runs while that names it
  node serve.js reply <q> "<text>" [--dir <project>]      add Claude's answer to the chat of question <q>
  node serve.js answers [--dir <project>]                 print the saved answers
  node serve.js wait [--dir <project>]                    wait for a chat message of the owner that has no answer yet; print it
<q> is the question number shown on the page ("Question 2 of 5" is 2), or c for the check screen.
The server stops by itself when .flow or .flow/serve.json is removed, or after 2 hours with nothing saved.
`;
const WAIT_MS = 500;

const flowFile = (dir, f) => path.join(dir, '.flow', f);
function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; } }
const OWNER_ONLY = 0o600; // the saved answers, the chat and the record (it holds the token): no other local account reads them
function writeJson(file, x) { fs.writeFileSync(file + '.tmp', JSON.stringify(x, null, 2) + '\n', { mode: OWNER_ONLY }); fs.renameSync(file + '.tmp', file); }
const questionsData = (dir) => JSON.parse(fs.readFileSync(flowFile(dir, 'questions.json'), 'utf8'));
// the questions at the page's positions: questions, then the follow-ups it shows
const questionList = (data) => (data.questions || []).concat((data.followUps || []).slice(0, MAX_FOLLOW_UPS));
// positions in the order the page numbers them (by group)
const pageOrder = (list) => showOrder(list.map((q) => ({ sec: q.group || GROUPS[0] })));

function readAnswers(dir, list) {
  const f = readJson(flowFile(dir, 'answers.json'), null);
  if (!f) return { exists: false };
  const data = { ans: S.fromStored(list, f.answers) };
  if (f.submitted !== undefined) data.submitted = f.submitted;
  if (f.mode !== undefined) data.mode = f.mode; // only recorded, never read back as the choice
  return { exists: true, data };
}
function saveAnswers(dir, list, data) {
  const out = { answers: S.toStored(list, Array.isArray(data.ans) ? data.ans : []) };
  if (data.submitted !== undefined) out.submitted = data.submitted;
  if (data.mode !== undefined) out.mode = data.mode;
  writeJson(flowFile(dir, 'answers.json'), out);
}

// threads.json = { c: {msgs} for the check screen, q: { <question key>: {msgs} } }; the page's id is q<position> or qc
const threadKey = (list, id) => (id === 'c' ? 'c' : /^\d+$/.test(id) && list[+id] && list[+id].key != null ? String(list[+id].key) : null);
const threadOf = (f, key) => (key === 'c' ? f.c : f.q && Object.prototype.hasOwnProperty.call(f.q, key) ? f.q[key] : null);
function readThreads(dir, list) {
  const f = readJson(flowFile(dir, 'threads.json'), {});
  const docs = [];
  list.forEach((q, k) => { const t = q.key != null && threadOf(f, String(q.key)); if (t) docs.push({ id: 'q' + k, data: t }); });
  if (f.c) docs.push({ id: 'qc', data: f.c });
  return docs;
}
function saveThread(dir, key, msgs) {
  const f = readJson(flowFile(dir, 'threads.json'), {});
  if (key === 'c') f.c = { msgs };
  else (f.q = f.q || {})[key] = { msgs };
  writeJson(flowFile(dir, 'threads.json'), f);
}

function addExtra(dir, data) {
  const list = readJson(flowFile(dir, 'extra.json'), []);
  const id = 'x' + crypto.randomBytes(6).toString('hex');
  list.push({ id, data });
  writeJson(flowFile(dir, 'extra.json'), list);
  return id;
}

function pageHtml(ctx) {
  const data = questionsData(ctx.dir);
  const cfg = { token: ctx.token, print: S.questionsPrint(questionList(data)), title: data.title || 'Interview', poll: POLL_MS };
  const html = interviewPage(data);
  return html.replace('</main></div><script>', () => '</main></div><script>' + adapterScript(cfg) + '</script><script>');
}
function stateOf(dir) {
  const list = questionList(questionsData(dir));
  return { answers: readAnswers(dir, list), threads: readThreads(dir, list), extra: readJson(flowFile(dir, 'extra.json'), []) };
}
// true when the page that posts body was built from the current questions (it sends their fingerprint; positions mean nothing else)
const samePrint = (dir, body) => !!body && typeof body.print === 'string' && body.print === S.questionsPrint(questionList(questionsData(dir)));

// a page post that lacks messages stored since its last poll (Claude's reply) keeps them where they were, the new posted ones after
const sameMsg = (a, b) => !!a && !!b && a.who === b.who && a.text === b.text && a.t === b.t;
function mergeMsgs(stored, posted) {
  const out = [];
  let next = 0; // the first posted message not yet in out
  for (const m of stored) {
    const at = posted.findIndex((p, j) => j >= next && sameMsg(p, m));
    if (at >= 0) { out.push(...posted.slice(next, at + 1)); next = at + 1; } else if (!posted.some((p) => sameMsg(p, m))) out.push(m);
  }
  return out.concat(posted.slice(next));
}
function postThread(dir, key, msgs) {
  const stored = (threadOf(readJson(flowFile(dir, 'threads.json'), {}), key) || {}).msgs;
  saveThread(dir, key, mergeMsgs(Array.isArray(stored) ? stored : [], msgs));
}

// a POST body: { path: "answers/main" | "threads/q<k>" | "threads/qc", data, print } or { collection: "extra", data, print }; false when
// refused
function applyWrite(ctx, route, body) {
  const data = body && body.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  if (route === '/api/add') return body.collection === 'extra' ? { id: addExtra(ctx.dir, data) } : false;
  const list = questionList(questionsData(ctx.dir));
  if (body.path === 'answers/main') { saveAnswers(ctx.dir, list, data); return { ok: true }; }
  const m = /^threads\/q(\d+|c)$/.exec(body.path || '');
  const key = m && threadKey(list, m[1]);
  if (!key) return false;
  postThread(ctx.dir, key, Array.isArray(data.msgs) ? data.msgs : []);
  return { ok: true };
}

const send = (res, status, body, type) => {
  res.writeHead(status, { 'content-type': type || 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(type ? body : JSON.stringify(body));
};
// the whole body as text, or null when it is over MAX_BODY (read to the end, kept no further)
const readBody = (req) => new Promise((resolve, reject) => {
  const parts = [];
  let size = 0;
  req.on('data', (b) => { size += b.length; if (size <= MAX_BODY) parts.push(b); });
  req.on('end', () => resolve(size > MAX_BODY ? null : Buffer.concat(parts).toString('utf8')));
  req.on('error', reject);
});
const allowed = (ctx, req, url) => ['127.0.0.1:' + ctx.port, 'localhost:' + ctx.port].includes(req.headers.host)
  && (url.searchParams.get('t') || req.headers['x-flow-token']) === ctx.token;

async function handlePost(ctx, req, res, route) {
  if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'JSON only' });
  const text = await readBody(req);
  if (text === null) return send(res, 413, { error: 'too large' });
  let body;
  try { body = JSON.parse(text); } catch (e) { return send(res, 400, { error: 'not JSON' }); }
  if (!samePrint(ctx.dir, body)) return send(res, 409, { error: 'the questions changed: reload the page' });
  const out = applyWrite(ctx, route, body);
  if (!out) return send(res, 400, { error: 'unknown document' });
  ctx.lastSave = Date.now();
  send(res, 200, out);
}
async function handle(ctx, req, res) {
  try {
    let url;
    try { url = new URL(req.url, 'http://127.0.0.1'); } catch (e) { return send(res, 400, { error: 'bad path' }); }
    if (!allowed(ctx, req, url)) return send(res, 403, { error: 'forbidden' });
    if (req.method === 'GET' && url.pathname === '/') return send(res, 200, pageHtml(ctx), 'text/html; charset=utf-8');
    if (req.method === 'GET' && url.pathname === '/api/state') return send(res, 200, stateOf(ctx.dir));
    if (req.method === 'POST' && ['/api/doc', '/api/add'].includes(url.pathname)) return await handlePost(ctx, req, res, url.pathname);
    send(res, 404, { error: 'not found' });
  } catch (e) { send(res, 500, { error: String(e.message) }); }
}

// true when the server now listens on port; a taken port gives false
const listenOn = (server) => (port) => new Promise((resolve) => {
  const fail = () => resolve(false);
  server.once('error', fail);
  server.listen(port, '127.0.0.1', () => { server.removeListener('error', fail); resolve(true); });
});
// .flow/serve.json names the server started for the flow (--record writes it before the URL is printed): its removal (the flow
// stopped or left the questions) or another pid in it ends this server. A server started by hand, with no record, runs on.
function released(ctx) {
  const s = readJson(flowFile(ctx.dir, 'serve.json'), null);
  return ctx.recorded && !(s && s.pid === process.pid);
}
function record(ctx, url) {
  writeJson(flowFile(ctx.dir, 'serve.json'), { pid: process.pid, url, started: new Date().toISOString() });
  ctx.recorded = true;
}
// a recorded server removes its own serve.json when it stops, so nothing names a dead (or reused) pid
function forget(ctx) {
  if (!ctx.recorded) return;
  const s = readJson(flowFile(ctx.dir, 'serve.json'), null);
  if (s && s.pid === process.pid) fs.rmSync(flowFile(ctx.dir, 'serve.json'), { force: true });
}
function watch(ctx, server, idleMs) {
  const stop = (why, code) => {
    process.stderr.write('serve.js: stopped: ' + why + '\n');
    try { forget(ctx); } catch (e) { /* the exit goes on */ }
    server.close();
    process.exit(code || 0);
  };
  setInterval(() => {
    if (!fs.existsSync(path.join(ctx.dir, '.flow'))) stop('.flow is gone');
    else if (released(ctx)) stop('.flow/serve.json no longer names this server');
    else if (Date.now() - ctx.lastSave > idleMs) stop('nothing saved for ' + idleMs + ' ms');
  }, Math.min(1000, idleMs));
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => stop(sig));
  process.on('uncaughtException', (e) => stop('error: ' + e.message, 1));
  process.on('unhandledRejection', (e) => stop('error: ' + (e && e.message), 1));
}
async function serve(dir, startPort, recorded) {
  const ctx = { dir, token: crypto.randomBytes(24).toString('hex'), port: 0, lastSave: Date.now() };
  const server = http.createServer((req, res) => { handle(ctx, req, res); });
  try { ctx.port = await S.pickPort(startPort, listenOn(server)); } catch (e) { process.stderr.write('serve.js: ' + e.message + '\n'); process.exit(1); }
  const url = 'http://127.0.0.1:' + ctx.port + '/?t=' + ctx.token;
  if (recorded) record(ctx, url);
  watch(ctx, server, Number(process.env.FLOW_SERVE_IDLE_MS) || IDLE_MS);
  process.stdout.write(url + '\n');
}

function reply(dir, q, text) {
  const list = questionList(questionsData(dir));
  const order = pageOrder(list), n = Number(q);
  const id = q === 'c' ? 'c' : Number.isInteger(n) && n >= 1 && n <= order.length ? String(order[n - 1]) : null;
  const key = id && threadKey(list, id);
  if (!key || !text) throw new Error('reply needs a question number from 1 to ' + order.length + ' (or c) that has a key, and a text');
  const f = readJson(flowFile(dir, 'threads.json'), {});
  const msgs = ((threadOf(f, key) || {}).msgs || []).concat([{ who: 'Claude', text, t: new Date().toTimeString().slice(0, 5) }]);
  saveThread(dir, key, msgs);
  return 'Added to the chat of ' + (key === 'c' ? 'the check screen' : 'question ' + q) + '.';
}
function answerText(q, v) {
  if (typeof v === 'string') return 'own words: ' + v;
  return typeof v === 'number' && q.options && q.options[v] ? q.options[v].title : 'NOT ANSWERED';
}
function answersText(dir) {
  const data = questionsData(dir), list = questionList(data);
  const a = readAnswers(dir, list), ans = a.exists ? a.data.ans : [];
  const lines = [data.title || 'Interview'];
  pageOrder(list).forEach((k, p) => {
    const q = list[k];
    lines.push((p + 1) + '. ' + (q.label ? q.label + ': ' : '') + q.question, '   ' + answerText(q, ans[k] === undefined ? null : ans[k]));
  });
  lines.push(a.exists && a.data.submitted ? 'Submitted: ' + a.data.submitted : 'Not submitted yet.');
  return lines.join('\n') + '\n';
}
/** The saved answers of the current questions (stale ones do not count): { open, total } (open: questions with no answer), or null
 *  when there is no answers.json or it holds no answer at all. Submitted or not: the owner's typed line is the choice. */
function saved(dir) {
  const list = questionList(questionsData(dir));
  const a = readAnswers(dir, list);
  if (!a.exists) return null;
  const open = list.filter((q, k) => answerText(q, a.data.ans[k] === undefined ? null : a.data.ans[k]) === 'NOT ANSWERED').length;
  return open === list.length ? null : { open, total: list.length };
}

// The owner's chat messages that no Claude message answers yet (the last message of a thread is the owner's), one line each
function unanswered(dir) {
  const list = questionList(questionsData(dir));
  const order = pageOrder(list);
  const f = readJson(flowFile(dir, 'threads.json'), {});
  const owner = (t) => { const m = (t && t.msgs) || []; return m.length && m[m.length - 1].who === 'You' ? m[m.length - 1].text : null; };
  const lines = [];
  if (owner(f.c)) lines.push('The owner wrote in the chat of the check screen (c): ' + owner(f.c));
  order.forEach((k, p) => {
    const text = list[k].key != null && owner(threadOf(f, String(list[k].key)));
    if (text) lines.push('The owner wrote in the chat of question ' + (p + 1) + ': ' + text);
  });
  return lines;
}
// false when pid names no running process (EPERM: it runs, under another user)
function running(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}
// Ends (exit 0, one line why) on an unanswered owner message, already there or new, or when the server stopped
function wait(dir) {
  const reply = 'node "' + __filename.replace(/\\/g, '/') + '" reply <q> "<text>" --dir "' + dir.replace(/\\/g, '/') + '"';
  const end = (text) => { process.stdout.write(text + '\n'); process.exit(0); };
  const tick = () => {
    let got = [];
    try { got = unanswered(dir); } catch (e) { /* no questions.json now: nothing to answer */ }
    if (got.length) return end(got.join('\n') + '\nAnswer each with: ' + reply + ', then run wait again.');
    if (!fs.existsSync(path.join(dir, '.flow'))) return end('.flow is gone: the flow is closed, nothing to wait for.');
    const s = readJson(flowFile(dir, 'serve.json'), null);
    if (!s) return end('The server stopped (.flow/serve.json is gone): nothing to wait for.');
    if (!running(s.pid)) return end('The server stopped (the process .flow/serve.json names is gone): nothing to wait for.');
    setTimeout(tick, WAIT_MS);
  };
  tick();
}

function parseArgs(argv) {
  const o = { rest: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dir') o.dir = argv[++i];
    else if (argv[i] === '--port') o.port = Number(argv[++i]);
    else if (argv[i] === '--record') o.record = true;
    else o.rest.push(argv[i]);
  }
  o.dir = path.resolve(o.dir || process.env.CLAUDE_PROJECT_DIR || process.cwd());
  return o;
}
function main() {
  const o = parseArgs(process.argv.slice(2));
  const [cmd, q, text] = o.rest;
  if (cmd === 'help' || cmd === '--help') return process.stdout.write(HELP);
  try {
    if (cmd === 'reply') return process.stdout.write(reply(o.dir, q, text) + '\n');
    if (cmd === 'answers') return process.stdout.write(answersText(o.dir));
    if (cmd === 'wait') return wait(o.dir);
    if (cmd !== undefined) throw new Error('unknown command "' + cmd + '"\n' + HELP);
    questionsData(o.dir); // refuse to start without a readable questions.json
  } catch (e) { process.stderr.write('serve.js: ' + e.message + '\n');
  process.exit(1); }
  serve(o.dir, Number.isInteger(o.port) && o.port > 0 ? o.port : START_PORT, !!o.record);
}

if (require.main === module) main();
module.exports = { questionList, pageOrder, answersText, saved, reply };
