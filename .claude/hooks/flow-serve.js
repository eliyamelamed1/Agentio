'use strict';
// The local server of a flow's questions page (issue 102): skills/flow/serve.js serves the page and saves the answers and the chat as
// they happen. Here: start it detached for a project (it records .flow/serve.json { pid, url, started }), stop it when the flow leaves the
// questions or closes, and read the answers the owner submitted. Not in a Claude Code cloud session: the owner's browser cannot reach it.
const fs = require('fs');
const path = require('path');
const L = require('./flow-lib');

const SERVE = L.norm(path.resolve(__dirname, '..', 'skills', 'flow', 'serve.js'));
const START_MS = 10000; // the server prints its URL within this, or the start counts as failed
const file = (dir) => L.flowDir(dir) + '/serve.json';
const logFile = (dir) => L.flowDir(dir) + '/serve.log';
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const quote = (s) => '"' + L.norm(s) + '"';

/** The cloud rule, in one place: Claude Code marks its cloud sessions with CLAUDE_CODE_REMOTE=true. */
const cloud = () => process.env.CLAUDE_CODE_REMOTE === 'true';

/** Is pid still the serve.js process (not gone, not a zombie, not a reused pid)? Without /proc (Windows, macOS): only that it runs. */
function isServer(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); } catch (e) { return false; }
  try { return fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8').includes('serve.js'); } catch (e) { return !fs.existsSync('/proc/self'); }
}
/** serve.json of a server that still runs, else null. */
function alive(dir) {
  const s = L.readJson(file(dir), null);
  return s && isServer(s.pid) ? s : null;
}

/** The URL line or the error line of the log, waited for while the server starts: { url } or { error }. */
function firstLine(dir) {
  for (let t = 0; t < START_MS; t += 50) {
    const text = fs.existsSync(logFile(dir)) ? fs.readFileSync(logFile(dir), 'utf8') : '';
    const url = /^http:\/\/127\.0\.0\.1:\d+\/\?t=[0-9a-f]+$/m.exec(text);
    if (url) return { url: url[0] };
    const err = /^serve\.js: .*$/m.exec(text);
    if (err) return { error: err[0] };
    nap(50);
  }
  return { error: 'serve.js: no URL within ' + START_MS + ' ms' };
}
/** Starts serve.js detached for the project: { url } or { error }. With --record the server writes serve.json itself before it
 *  prints the URL, so it never runs unnamed there (and stops once that file is gone). FLOW_SERVE_PORT: the first port to try. */
function start(dir) {
  const args = [SERVE, '--dir', dir, '--record'].concat(/^\d+$/.test(process.env.FLOW_SERVE_PORT || '') ? ['--port', process.env.FLOW_SERVE_PORT] : []);
  fs.rmSync(file(dir), { force: true });
  fs.rmSync(logFile(dir), { force: true });
  const out = fs.openSync(logFile(dir), 'w', 0o600); // the log holds the link with its token: the owner's account only
  const child = require('child_process').spawn(process.execPath, args, { detached: true, stdio: ['ignore', out, out], windowsHide: true });
  fs.closeSync(out);
  child.unref();
  const got = firstLine(dir);
  const s = L.readJson(file(dir), null);
  if (!got.error && s && s.pid === child.pid && s.url === got.url) return got;
  try { process.kill(child.pid); } catch (e) { /* already gone */ }
  return got.error ? got : { error: 'serve.js: no record of the server in .flow/serve.json' };
}
/** Stops the project's server, if serve.json names one that still runs, and forgets it (state.serve too, when given). */
function stop(dir, state) {
  const s = alive(dir);
  if (s) { try { process.kill(s.pid, 'SIGTERM'); } catch (e) { /* already gone */ } }
  fs.rmSync(file(dir), { force: true });
  if (state) delete state.serve;
}

const answersCmd = (dir) => 'node ' + quote(SERVE) + ' answers --dir ' + quote(dir);
const waitCmd = (dir) => 'node ' + quote(SERVE) + ' wait --dir ' + quote(dir);
const FALLBACK = 'Nothing was started: the questions page (.flow/questions.html) and the pasted line stay the way.';
/** STATE serve: { started, lines }. In a cloud session, or with no free port, nothing starts and the paste way stays. */
function offer(dir) {
  if (cloud()) return { started: false, lines: ['This is a Claude Code cloud session: the owner\'s browser cannot reach a server here. ' + FALLBACK] };
  const s = alive(dir) || start(dir);
  if (s.error) return { started: false, lines: [s.error, FALLBACK] };
  return { started: true, lines: [
    'The questions page is served on this machine: ' + s.url,
    'Give the owner this link. Answers and chat are saved as they happen; once every question is answered there, the owner types flow auto or flow plan here.',
    'Run this in the background now (it ends when the owner writes in the chat):',
    waitCmd(dir),
    'Answer each chat message with: node ' + quote(SERVE) + ' reply <q> "<text>" --dir ' + quote(dir) + ', then start wait again.',
  ] };
}
/** The answers saved on the served page for the current questions: { open, total } (open: without an answer), or null when none is saved. */
function saved(dir) {
  try { return require(SERVE).saved(dir); } catch (e) { return null; }
}

module.exports = { SERVE, cloud, alive, start, stop, offer, saved, answersCmd };
