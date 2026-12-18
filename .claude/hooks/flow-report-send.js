'use strict';
// ---- Sending: the user's own "flow report on|numbers|off|send", and the sender started at each final approval ----
// The switch is kept per machine, out of the repo (<state home>/report.json: the guard blocks every agent write there), and taken only
// from the user's typed message, never from a session that scheduled a prompt (flow-witness.js). None of the four is an approval, an
// answer or a reopen (flow-turn.js leaves them out of all three). The sender is this file run apart from the hook (start(): detached,
// a 20 s limit): one comment per flow in the user's own issue ("Flow reports") of the destination (the public Agentio repo, unless the user
// wrote a "repo" into report.json: never a project's agentio.config.json, which an agent may edit), with the GitHub tool (gh) and its own sign-in: Agentio stores no token. Sent marks live in
// <stats folder>/reported.json, never in a record (its hash check). Only records this machine wrote that pass their hash check are
// sent (flow-stats.js verified). The flow just closed may send its texts; every older record goes numbers only, all or none, on the
// user's "flow report send". A started mark out of the repo names, at the next prompt, a send that failed or never finished.
// Moved here from flow-report.js, which still exports these names; the copy itself stays there (copy, scrub).
const L = require('./flow-lib'); const T = require('./flow-timeline'); const { copy, obj, MODES, TEXTS, LINE_MAX } = require('./flow-report');
const PAGE_MARKS = T.MARKS;
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const REPO = 'eliyamelamed1/Agentio'; const TITLE = 'Flow reports'; const LIMIT_MS = 20000; const BODY_MAX = 65536; const ASK_MS = 120000;
const MARK_URL = /^https:\/\/github\.com\/[\w./#-]+$/; // a sent mark's link: a GitHub page, nothing else
const TYPED = /^\/?flow\s+report\s+(on|off|numbers|send|file)[\s.!]*$/i; // the whole message; its own pattern, so it never reaches the "off" that pauses a flow
// The user's mark of a page: "flow page [<project>] clear|long|unclear|missing[: words]". Any message of this form takes the path of the
// four above in flow-turn.js (never an approval, an answer, a reopen or a plan change), a bad one too: it is refused, never read as words.
const PAGE = /^\/?flow\s+page\b/i;
/** A typed page mark: { mark, project, words } (project: the name before the mark, in a home), or { mark: null, word } when no mark
 *  word is there. The words are the user's own, one line, capped at LINE_MAX; the copy scrubs them like every text. */
function markOf(text) {
  const take = (s) => { const m = /^\s*([^\s:;,]+)\s*([\s\S]*)$/.exec(s); return m ? [m[1].replace(/[.!?]+$/, ''), m[2]] : [null, '']; };
  const words = (s) => s.replace(/^[\s:;,.–—-]+/, '').replace(/\s+/g, ' ').trim().slice(0, LINE_MAX) || null;
  const [a, rest] = take(String(text || '').trim().replace(PAGE, '')); if (!a) return { mark: null, word: null };
  if (PAGE_MARKS.includes(a.toLowerCase())) return { mark: a.toLowerCase(), project: null, words: words(rest) };
  const [b, after] = take(rest);
  if (b && PAGE_MARKS.includes(b.toLowerCase())) return { mark: b.toLowerCase(), project: a, words: words(after) };
  return { mark: null, word: a.slice(0, 30) };
}
const HEAD = '<!-- agentio flow report v1 -->';
const ISSUE = 'Flow reports of one Agentio user: one comment per flow, posted by the kit after the user typed "flow report on". Numbers, and only texts the user saw on the final page before approving. Delete a comment to take it back.';
const settingFile = () => L.stateHome() + '/report.json';
const raw = () => obj(L.readJson(settingFile(), null)) || {};
/** The switch now: { mode: 'texts' | 'numbers' | 'off', at, older } (older: the user's last "flow report send", { at, dirs }). */
function setting() { const j = raw(); return { mode: MODES.includes(j.mode) ? j.mode : 'off', at: j.at || null, older: obj(j.older), dest: j.dest === 'file' ? 'file' : 'github' }; }
/** The folder a "flow report file" copy is saved in: out of the repo, beside the switch (issue 36). */
const filesDir = () => L.stateHome() + '/flow-reports';
function save(s) { fs.mkdirSync(L.stateHome(), { recursive: true }); const tmp = settingFile() + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(s)); fs.renameSync(tmp, settingFile()); }
const modeName = (m) => (m === 'off' ? 'off' : m === 'numbers' ? 'on, numbers only' : 'on (numbers and texts)');
const recsN = (n) => n + ' older unsent record' + (n === 1 ? '' : 's');
/** The destination: only the user's own switch file (report.json, in the state home) may name another, else the Agentio repo. A project's
 *  own agentio.config.json is tracked and an agent may edit it, so it never chooses where a copy goes. (dir: kept for the callers.) */
const repoOf = () => { const v = raw().repo; return typeof v === 'string' && /^[\w.-]+\/[\w.-]+$/.test(v.trim()) ? v.trim() : REPO; };
const marksRel = (dir) => require('./flow-stats').relDir(dir) + '/reported.json';
const marks = (dir) => obj(L.readJson(path.join(dir, marksRel(dir)), null)) || {};
/** The project's own names, refused in a text: its folder, its package name (a scoped "@acme/widget" also as "widget" and "acme"), the
 *  name in pyproject.toml, Cargo.toml and go.mod, and the repo name of the git remote, where each exists. */
function names(dir) {
  const out = [path.basename(dir)]; const read = (f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch (e) { return ''; } };
  const pkg = (obj(L.readJson(dir + '/package.json', null)) || {}).name; out.push(pkg); const sc = /^@([^/]+)\/(.+)$/.exec(String(pkg || '')); if (sc) out.push(sc[1], sc[2]);
  for (const f of ['pyproject.toml', 'Cargo.toml']) out.push((/^name\s*=\s*["']([^"']+)["']/m.exec(read(f)) || [])[1]);
  out.push(String((/^module\s+(\S+)/m.exec(read('go.mod')) || [, ''])[1]).split('/').pop());
  out.push((/^\s*url\s*=\s*.*?[/:]([^/:\s]+?)(?:\.git)?\s*$/m.exec(read('.git/config')) || [])[1]);
  return out.filter((x) => typeof x === 'string' && x);
}
/** What waits in one project: last (the flow just closed, its send started at the approval and not done), older (every other unsent
 *  finished record), skipped (not this machine's, or changed: never sent), sent (how many), recs (the verified records, oldest first). */
function pending(dir) {
  const v = require('./flow-stats').verified(dir); const m = marks(dir); const s = L.readState(dir) || {};
  const own = !s.active && obj(s.report) && typeof s.report.file === 'string' ? s.report.file : null;
  return { last: own && !m[own] && v.recs.some((r) => r.file === own) ? own : null, older: v.recs.filter((r) => r.closed !== 'open' && !m[r.file] && r.file !== own).map((r) => r.file),
    skipped: v.skipped, sent: Object.keys(m).length, recs: v.recs };
}
/** The comment for one copy: the numbers, then (texts mode) the texts, each a fenced JSON block, so an @name or #number in them links
 *  nowhere. Under BODY_MAX: text lines go from the end of the longest list until it fits; null when the numbers alone do not fit. */
function body(c) {
  const { texts, ...nums } = c; const t = obj(texts) ? JSON.parse(JSON.stringify(texts)) : null;
  const make = () => [HEAD, 'Numbers:', '```json', JSON.stringify(nums, null, 1), '```'].concat(t ? ['Texts (scrubbed; the user saw them on the final page before approving):', '```json', JSON.stringify({ texts: t }, null, 1), '```'] : []).join('\n') + '\n';
  let b = make();
  while (b.length >= BODY_MAX && t) { const k = TEXTS.filter((f) => Array.isArray(t[f]) && t[f].length).sort((x, y) => t[y].length - t[x].length)[0]; if (!k) break; t[k].pop(); b = make(); }
  return b.length < BODY_MAX ? b : null;
}
/** The GitHub tool on the PATH (gh.exe, gh.cmd on Windows), or null. */
function ghPath() {
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat'] : [''];
  for (const d of String(process.env.PATH || '').split(path.delimiter)) for (const e of d ? exts : []) { const f = path.join(d, 'gh' + e); try { if (fs.statSync(f).isFile()) return f; } catch (x) { /* not here */ } }
  return null;
}
const under = (f, d) => L.keyLower(L.norm(path.resolve(f))).startsWith(L.keyLower(L.norm(path.resolve(d))).replace(/\/$/, '') + '/');
/** One call of the GitHub tool, within the send's limit; input goes on stdin. { ok, out } or { ok: false, why }.
 *  o (flow-ship.js): cwd, the repo folder the call is about; limit, the caller's own limit in seconds, for the wording. */
function gh(args, input, until, o) {
  const LIMIT_MS = ((o && o.limit) || 20) * 1000;
  const f = ghPath(); if (!f) return { ok: false, why: 'the GitHub tool (gh) is not on the PATH: install it and sign in (gh auth login)' };
  if (process.env.AGENTIO_TEST === '1' && !under(f, require('os').tmpdir())) return { ok: false, why: 'a kit test runs only a stand-in GitHub tool, never the real one' };
  const ms = until - Date.now(); if (ms < 500) return { ok: false, why: 'the ' + LIMIT_MS / 1000 + ' s limit was reached' };
  const shell = /\.(cmd|bat)$/i.test(f); // a .cmd runs only through the shell; every argument here is the kit's own, quoted
  const r = cp.spawnSync(shell ? '"' + f + '"' : f, shell ? args.map((a) => '"' + a + '"') : args, { input: input || '', encoding: 'utf8', timeout: ms, windowsHide: true, shell, cwd: (o && o.cwd) || undefined, env: Object.assign({}, process.env, { GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1' }) });
  if (r.error || r.status !== 0) return { ok: false, why: r.error && r.error.code === 'ETIMEDOUT' ? 'the GitHub tool did not answer within the ' + LIMIT_MS / 1000 + ' s limit' : 'the GitHub tool said: ' + (String(r.stderr || '').trim().split('\n')[0] || (r.error ? r.error.message : 'exit ' + r.status)).slice(0, 200) };
  return { ok: true, out: String(r.stdout || '') };
}
/** The account the GitHub tool is signed in with: { login } or { why }. */
function account() { const r = gh(['api', 'user', '--jq', '.login'], '', Date.now() + 10000); const login = r.ok ? r.out.trim().split('\n')[0] : ''; return /^[\w-]+$/.test(login) ? { login } : { why: r.why || 'no account name' }; }
/** The sent mark of one record, beside the records; accepted by the seals of whatever flow is open at this moment. */
function mark(dir, file, mode, url, saved) {
  const rel = marksRel(dir); const p = path.join(dir, rel); const m = marks(dir);
  m[file] = Object.assign({ at: new Date().toISOString(), mode, url: MARK_URL.test(url) ? url : null }, saved ? { file: saved } : {});
  fs.mkdirSync(path.dirname(p), { recursive: true }); const tmp = p + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(m, null, 1) + '\n'); fs.renameSync(tmp, p);
  require('./flow-seal').accept(dir, [rel]);
}
/** Posts each item ({ file, copy }) as one comment in the user's own issue (made once), marking each one sent. { sent, error }. */
function post(dir, items, until) {
  if (setting().dest === 'file') return save2file(dir, items);
  const repo = repoOf(dir); const done = [];
  let r = gh(['issue', 'list', '--repo', repo, '--author', '@me', '--state', 'open', '--json', 'number,title', '--limit', '100'], '', until); if (!r.ok) return { sent: done, error: r.why };
  let n = (() => { try { const i = [].concat(JSON.parse(r.out)).find((x) => x && x.title === TITLE); return i && Number.isInteger(i.number) ? i.number : null; } catch (e) { return null; } })();
  if (!n) { r = gh(['issue', 'create', '--repo', repo, '--title', TITLE, '--body-file', '-'], ISSUE, until); if (!r.ok) return { sent: done, error: r.why }; n = (/\/issues\/(\d+)/.exec(r.out) || [])[1]; if (!n) return { sent: done, error: 'the GitHub tool gave no issue number' }; }
  for (const it of items) {
    const b = body(it.copy); if (!b) return { sent: done, error: 'a copy is over ' + BODY_MAX + ' characters' };
    r = gh(['issue', 'comment', String(n), '--repo', repo, '--body-file', '-'], b, until); if (!r.ok) return { sent: done, error: r.why };
    mark(dir, it.file, it.copy.texts ? 'texts' : 'numbers', r.out.trim().split('\n').pop()); done.push(it.file);
  }
  return { sent: done, error: null };
}
/** The user chose a local file ("flow report file"): each item's body, the same text a comment would hold, is written to
 *  <state home>/flow-reports/<record>.md (mode 0600, out of the repo) and the record is marked sent. No GitHub call. { sent, error }. */
function save2file(dir, items) {
  const done = []; fs.mkdirSync(filesDir(), { recursive: true });
  for (const it of items) {
    const b = body(it.copy); if (!b) return { sent: done, error: 'a copy is over ' + BODY_MAX + ' characters' };
    const name = path.basename(it.file).replace(/\.json$/, '') + '.md'; const f = path.join(filesDir(), name);
    try { fs.writeFileSync(f, b, { mode: 0o600 }); } catch (e) { return { sent: done, error: 'the file could not be written: ' + String(e.message || e).split('\n')[0].slice(0, 120) }; }
    mark(dir, it.file, it.copy.texts ? 'texts' : 'numbers', null, name); done.push(it.file);
  }
  return { sent: done, error: null };
}
/** The checked copy of one record of this project: the one call the sender and the final page's panel (panel) both make. */
const copyOf = (dir, rec, recs, mode) => copy(rec, { mode, records: recs, names: names(dir) });
/** What the user read: the final page carries a hash of its panel's texts (build-page.js, <meta name="flow-texts">; "none" when the
 *  panel showed no texts), the approval keeps it in state.report.texts, and the sender posts texts only when its own texts hash the same.
 *  The page marks are left out of it: a mark typed at the result stop is the one text the panel names as not shown. */
// The unclear notes too: the committed record keeps them as "sha256:<hex>" (flow-stats.js privateRecord), which the scrub never sends,
// while the page shows the words; the owner's typed words are never in a report, so they never decide whether it matches the page.
const textsHash = (t) => { if (!obj(t)) return 'none'; const { marks, unclear, ...rest } = t; return require('crypto').createHash('sha256').update(JSON.stringify(rest)).digest('hex'); };
const TEXTS_META = 'flow-texts';
const pageTexts = (dir) => { try { return (new RegExp('<meta name="' + TEXTS_META + '" content="([0-9a-f]{64}|none)">').exec(fs.readFileSync(L.flowDir(dir) + '/explain.html', 'utf8')) || [])[1] || null; } catch (e) { return null; } };
const CHANGED = 'Sent as numbers only: the texts are not the ones the final page showed (they changed after the page was built, or reporting went on after it).';
/** The mode the last flow's copy goes in: numbers when the switch was numbers at the close or is now, else texts. */
const sendMode = (s, st) => ((st.report && st.report.mode === 'numbers') || s.mode === 'numbers' ? 'numbers' : 'texts');
function sendNow(job, until) {
  const s = setting(); if (s.mode === 'off') return { sent: [], error: null }; // switched off since: nothing goes
  if (job.last) {
    const [dir, file] = job.last; const p = pending(dir); if (p.last !== file) return { sent: [], error: null }; // sent already
    const st = L.readState(dir) || {}; const rec = p.recs.find((r) => r.file === file); let c = copyOf(dir, rec, p.recs, sendMode(s, st)).copy; let note = null;
    const seen = st.report && st.report.texts; // the hash the page carried at the approval; none (a page without a panel): not judged, as the page stamp is not
    if (c.texts && seen && seen !== textsHash(c.texts)) { c = copyOf(dir, rec, p.recs, 'numbers').copy; note = CHANGED; }
    return Object.assign(post(dir, [{ file, copy: c }], until), { note });
  }
  // Older records: only on the user's own "flow report send", read from the switch file (out of the repo), used once.
  const ask = s.older; if (!ask || !(Date.now() - Date.parse(ask.at) < ASK_MS)) return { sent: [], error: 'no "flow report send" from the user in the last ' + ASK_MS / 60000 + ' minutes' };
  save(Object.assign(raw(), { older: null })); const all = [];
  for (const dir of [].concat(ask.dirs || []).filter((d) => typeof d === 'string')) {
    const p = pending(dir); if (!p.older.length) continue;
    const r = post(dir, p.older.map((f) => ({ file: f, copy: copyOf(dir, p.recs.find((x) => x.file === f), p.recs, 'numbers').copy })), until);
    all.push(...r.sent); if (r.error) return { sent: all, error: r.error };
  }
  return { sent: all, error: null };
}
const lastFile = (dir) => L.statePath(dir).replace(/\.json$/, '.report-last.json'); // the last flow's send outcome, out of the repo (like the stats ledger)
const lastResult = (dir) => obj(L.readJson(lastFile(dir), null));
const BUILD_MS = 6000; // the page rebuild stays inside the started mark's grace (LIMIT_MS + 10 s)
/** After a send of the last flow's copy: its outcome is kept (for the panel) and the final page is rebuilt with it, while .flow still holds
 *  that flow (STATE start moves old pages to history). A failed rebuild leaves the old page; the mark and the record are what count. */
function afterSend(dir, file, res) {
  try {
    const done = res.sent.includes(file) || !!marks(dir)[file];
    fs.mkdirSync(L.stateHome(), { recursive: true }); fs.writeFileSync(lastFile(dir), JSON.stringify({ file, at: new Date().toISOString(), error: res.error || (done ? null : 'nothing was posted: reporting was switched off since'), note: res.note || null }));
    const st = L.readState(dir) || {}; const fd = L.flowDir(dir); const bp = path.join(__dirname, '..', 'skills', 'flow', 'build-page.js');
    if (st.active || !st.report || st.report.file !== file || !fs.existsSync(fd + '/explain.json') || !fs.existsSync(fd + '/explain.html') || !fs.existsSync(bp)) return;
    cp.spawnSync(process.execPath, [bp, 'explain', '--dir', dir], { stdio: 'ignore', timeout: BUILD_MS, windowsHide: true });
  } catch (e) { /* the page keeps its panel as it was */ }
}
/** A started mark lands whole or not at all: the next prompt never reads half of one (it would name a running send "never finished"
 *  and drop the mark, so the real failure was never named). */
function writeMark(mf, m) {
  const t = mf + '.tmp'; fs.writeFileSync(t, JSON.stringify(m));
  try { fs.renameSync(t, mf); } catch (e) { fs.writeFileSync(mf, JSON.stringify(m)); fs.rmSync(t, { force: true }); }
}
/** One sender at a time on this machine: the detached sender and STATE report send both read what is unsent, so two at once would post
 *  one record twice. The lock file holds the sender's pid; a lock whose sender is gone, or older than the send limit, is taken over.
 *  Waits until `until` for a running sender; false when it is still running then. */
const LOCK = () => L.stateHome() + '/report-send.lock';
function lock(until) {
  for (;;) {
    try { fs.writeFileSync(LOCK(), String(process.pid), { flag: 'wx' }); return true; } catch (e) { if (e.code !== 'EEXIST') return true; } // no lock possible: send as before
    let pid = 0; let age = 0; try { pid = Number(fs.readFileSync(LOCK(), 'utf8')); age = Date.now() - fs.statSync(LOCK()).mtimeMs; } catch (e) { continue; }
    if (!pid || !alive(pid) || age > LIMIT_MS + 10000) { fs.rmSync(LOCK(), { force: true }); continue; }
    if (Date.now() >= until) return false;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
  }
}
/** One send: job.last = [dir, file] (the flow just closed) or job.older (the user's "flow report send"). Leaves a started mark out of
 *  the repo while it runs; a failure stays in the mark for the next prompt (unfinished). { sent, error }. */
function send(job) {
  const until = Date.now() + LIMIT_MS; const mf = L.stateHome() + '/report-started-' + process.pid + '.json';
  const m = { pid: process.pid, at: new Date().toISOString(), what: job.last ? 'the copy of the flow just closed' : 'the older records' };
  fs.mkdirSync(L.stateHome(), { recursive: true }); writeMark(mf, m);
  let res; const locked = lock(until);
  try { res = locked ? sendNow(job, until) : { sent: [], error: 'a send is already running' }; } catch (e) { res = { sent: [], error: String(e.message || e).split('\n')[0] }; } finally { if (locked) fs.rmSync(LOCK(), { force: true }); }
  if (job.last) afterSend(job.last[0], job.last[1], res); // the final page says what was sent, or why not
  if (res.error) writeMark(mf, Object.assign(m, { failed: res.error })); else fs.rmSync(mf, { force: true });
  return res;
}
/** Starts the sender apart from the hook: the hook does not wait, the sender outlives the prompt. */
function start(args) {
  try { const c = cp.spawn(process.execPath, [__filename, '--send'].concat(args), { detached: true, stdio: 'ignore', windowsHide: true, env: Object.assign({}, process.env, { GH_PROMPT_DISABLED: '1' }) }); c.unref(); return true; } catch (e) { return false; }
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** The sends that failed or never finished (their sender is gone or past its limit), each named once: lines for the next prompt. */
function unfinished() {
  let files = []; try { files = fs.readdirSync(L.stateHome()).filter((f) => /^report-started-\d+\.json$/.test(f)); } catch (e) { return []; }
  const out = [];
  for (const f of files) {
    const p = L.stateHome() + '/' + f; const read = obj(L.readJson(p, null)); const m = read || {};
    if (!read) { try { if (Date.now() - fs.statSync(p).mtimeMs < LIMIT_MS + 10000) continue; } catch (e) { continue; } } // unreadable right now (being written): not judged yet
    if (!m.failed && alive(m.pid) && Date.now() - Date.parse(m.at) < LIMIT_MS + 10000) continue; // still running
    fs.rmSync(p, { force: true });
    out.push('[flow] The flow report send of ' + (m.what || 'a copy') + ' (started ' + String(m.at || '?').slice(0, 16).replace('T', ' ') + ') ' + (m.failed ? 'failed: ' + m.failed : 'never finished') + '. Nothing unsent was marked sent; the records are kept. Retry: node "' + L.norm(__dirname) + '/flow-state.js" report send (the last flow\'s copy), or the user types "flow report send" (older records). Tell the user in one line.');
  }
  return out;
}
/** At the final approval (flow-turn.js, before it writes the state): which record to send, kept in the state. The turn's line, or null
 *  when reporting is off. After the state is written, flow-turn.js calls start(['--last', dir, state.report.file]). */
function onClose(state, dir) {
  const s = setting(); if (s.mode === 'off' || !state.statsFile) return null;
  state.report = { file: path.posix.basename(L.norm(state.statsFile)), mode: s.mode };
  const seen = dir ? pageTexts(dir) : null; if (seen) state.report.texts = seen; // what the page the user approved showed
  return 'Reporting is ' + modeName(s.mode) + ': a separate sender posts the copy the final page showed; the flow does not wait for it, and the page is rebuilt with the link or the reason.';
}
/** The user's own typed "flow report on|numbers|off|send" (flow-turn.js, after its check for a real prompt). dirs: the projects here
 *  (in a home, all of them). receipt(what): the turn's receipt. The line for this turn, or null when the message is not one of the four. */
function typed(input, text, dirs, receipt) {
  const m = TYPED.exec(String(text || '').trim()); if (!m) return null;
  const verb = m[1].toLowerCase(); const words = 'flow report ' + verb; const s = setting(); const repo = repoOf(dirs[0]);
  if (require('./flow-witness').scheduled(input && input.session_id)) return '[flow] Reporting was not changed and nothing was sent: this session scheduled a prompt, so "' + words + '" cannot be told from the user\'s own message. Reporting stays ' + modeName(s.mode) + '.';
  const older = dirs.map((d) => ({ d, n: pending(d).older.length })).filter((x) => x.n); const count = older.reduce((a, x) => a + x.n, 0);
  if (verb === 'send') {
    if (s.mode === 'off') return '[flow] Nothing was sent: reporting is off. The user turns it on first ("flow report on" or "flow report numbers"). Say so in one line.';
    if (!count) return '[flow] flow report send: no older unsent record. Nothing to send. Say so in one line.';
    save(Object.assign(raw(), { older: { at: new Date().toISOString(), dirs: older.map((x) => x.d) } })); receipt('sending the ' + recsN(count) + ', numbers only');
    return start(['--older']) ? '[flow] The user sends the ' + count + ' older record' + (count === 1 ? '' : 's') + ' to ' + repo + ': numbers only (nobody saw their texts on a final page), all of them, one comment each. A separate sender posts them; nothing waits for it. Say so in one line.'
      : '[flow] The sender could not be started: nothing was sent. Say so in one line.';
  }
  const mode = verb === 'on' || verb === 'file' ? 'texts' : verb;
  save(Object.assign({ mode, at: new Date().toISOString(), session: (input && input.session_id) || null, prompt: words }, raw().repo ? { repo: raw().repo } : {}, verb === 'file' ? { dest: 'file' } : {})); // a destination the user wrote here stays
  receipt('reporting ' + modeName(mode) + (verb === 'file' ? ', to a local file' : '') + ' (' + words + '), for every flow on this machine');
  if (mode === 'off') return '[flow] Reporting is off: nothing is sent from now on; the records stay in the project. Say so in one line.';
  if (verb === 'file') return '[flow] Reporting is on, to a local file, for every flow on this machine: after each final approval the same copy the final page shows (numbers and scrubbed texts) is saved to ' + L.norm(filesDir()) + '/, one file per flow, out of the repo. Nothing goes to GitHub. "flow report on" sends to GitHub again; "flow report off" stops both. Say this to the user in short lines.';
  return '[flow] Reporting is ' + modeName(mode) + ', for every flow on this machine. After each final approval a separate sender posts one comment to ' + repo + ' (the user\'s own issue "' + TITLE + '"), under the account the GitHub tool (gh) is signed in with: STATE report shows it; Agentio stores no token. Sent: the numbers (times, stops and waits, blocks per check, reviews and findings, the project\'s kind, languages and size, the kit and the tier, the system, the Claude Code version and the checks, the page marks)'
    + (mode === 'texts' ? ' and the texts shown on the final page (task, plan summary, agreed lines, decision, advice, lessons, pace changes, the words of the page marks and the interview\'s unclear notes), each line scrubbed' : '; no texts') + '. Never: code, file names, the project\'s name. '
    + recsN(count) + (count ? ': they go numbers only, all or none, when the user types "flow report send"' : '') + '. Say this to the user in short lines.';
}
/** STATE report: the switch, the account, what is sent and what waits. */
function status(dir) {
  const s = setting(); const p = pending(dir); const who = s.mode === 'off' || s.dest === 'file' ? null : account();
  return ['Reporting: ' + modeName(s.mode) + (s.at ? ' since ' + s.at.slice(0, 16).replace('T', ' ') : '') + ' (only the user switches it: flow report on, numbers, off, send)',
    s.mode !== 'off' && s.dest === 'file' ? 'Saves to: ' + L.norm(filesDir()) + '/ (a local file per flow; nothing goes to GitHub)' : null,
    s.mode !== 'off' && s.dest !== 'file' && who ? 'Posts as: ' + (who.login || 'unknown (' + who.why + ')') + ', the GitHub tool\'s own sign-in (Agentio stores no token) · to ' + repoOf(dir) + ', issue "' + TITLE + '", one comment per flow' : null,
    'Sent: ' + p.sent + ' · ' + (p.last ? 'the last flow\'s copy is not sent yet (retry: STATE report send) · ' : '') + recsN(p.older.length) + (p.older.length ? ' (numbers only, all or none: the user types "flow report send")' : ''),
    p.skipped.length ? 'Never sent (not written by this machine, or changed): ' + p.skipped.map((x) => x.file + ' (' + x.why + ')').join(', ') : null].filter(Boolean).join('\n');
}
/** STATE report send: the retry of the last closed flow's copy (with its texts in texts mode), in this process. { ok, line }. */
function retry(dir) {
  if (setting().mode === 'off') return { ok: false, line: 'Nothing was sent: reporting is off (only the user switches it on: flow report on).' };
  const p = pending(dir);
  if (!p.last) return { ok: true, line: 'Nothing to retry: the last closed flow\'s copy is sent, or no send was started for it. Older records go only on the user\'s "flow report send".' };
  const r = send({ last: [dir, p.last] });
  return r.error ? { ok: false, line: 'Not sent: ' + r.error + '. The record is kept; retry later.' } : { ok: true, line: r.sent.length ? 'Sent: the copy of ' + p.last + ' (one comment).' : 'Nothing was sent.' };
}
module.exports = { gh, body, TYPED, PAGE, markOf, typed, onClose, start, unfinished, status, retry,
  setting, modeName, repoOf, copyOf, marks, lastResult, MARK_URL, sendMode, BODY_MAX, REPO, textsHash, pageTexts, TEXTS_META, names };// the second line: for the panel (flow-report-panel.js)
if (require.main === module && process.argv[2] === '--send') { const a = process.argv.slice(3); send(a[0] === '--last' ? { last: [a[1], a[2]] } : { older: true }); }
