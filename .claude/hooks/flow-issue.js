'use strict';
// The flow's issue (issue 108): every flow that knows its GitHub issue keeps ONE comment there, "Flow state", edited in place,
// so any agent can continue the task from the issue alone, and the board's column follows the flow's step.
// This file builds the comment's text; the repo is public, so only the owner's answers and a short decisions list go in.
const L = require('./flow-lib');

const MARKER = '<!-- agentio-flow-state -->'; // the comment is found again by this line, never by a stored id
const DECISIONS_MAX = 15;
const LINE_MAX = 160;
const ANSWERS = /^#+\s*Owner answers\b/i;

// The repo may be public: a line that holds a secret or an email is left out, and "@name" is written "@ name" so nobody is notified.
const LEFT_OUT = '(a line left out: it held a secret or an email)';
const SECRET = L.guard('secrets').SECRET;
const risky = (l) => SECRET.test(l) || /\b(?:pass(?:word)?|passwd|pwd|secret|token|api[_-]?key)\s*[:=]\s*\S/i.test(l) || /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.test(l);
const clean = (l) => (risky(String(l)) ? LEFT_OUT : String(l).replace(/(^|[^\w.+-])@(?=[A-Za-z\d])/g, '$1@ '));
const when = (iso) => (iso ? String(iso).slice(0, 16).replace('T', ' ') + ' UTC' : '');
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** The decisions file split into the owner's answers (their section, as written) and the other list lines. */
function sections(text) {
  const answers = [];
  const other = [];
  let inAnswers = false;
  for (const raw of String(text || '').split(/\r?\n/)) {
    if (/^#+\s/.test(raw)) { inAnswers = ANSWERS.test(raw); continue; }
    const line = raw.trim();
    if (!/^(?:[-*]|\d+\.)\s+\S/.test(line)) continue;
    (inAnswers ? answers : other).push(cut(clean(line), LINE_MAX)); // scan first: a cut token is shorter than the scan's pattern
  }
  return { answers, other: other.slice(0, DECISIONS_MAX) };
}

function status(state) {
  if (state.stopped && !state.active) return 'Stopped ' + when(state.stopped);
  if (state.done && !state.active) return 'Finished ' + when(state.done);
  return 'Running';
}

function taskLines(state) {
  const tasks = state.tasks || [];
  if (!tasks.length) return ['_(no tasks yet)_'];
  return tasks.map((t) => '- [' + (t.doneAt ? 'x' : ' ') + '] ' + t.id + ' ' + clean(String(t.title || '').trim()) + (t.id === state.current && !t.doneAt ? ' (current)' : ''));
}

/** The comment text. info: { decisions (DECISIONS.md text), branch, pr (url), now (ISO) }. */
function render(state, info) {
  const o = info || {};
  const s = state || {};
  const phases = s.phases || [];
  const n = phases.indexOf(s.phase);
  const r = s.receipts || {};
  const { answers, other } = sections(o.decisions);
  const approvals = [['Answers', r.answers], ['Plan approved', r.plan], ['Result approved', r.explain]].filter((a) => a[1] && a[1].at).map((a) => '- ' + a[0] + ': ' + when(a[1].at));
  const out = [MARKER, '## Flow state · ' + status(s), ''];
  if (s.active && s.claim && s.claim.session) out.push('- **Claimed by:** ' + s.claim.session + ' since ' + when(s.claim.at));
  out.push('- **Step:** ' + (L.LABEL[s.phase] || s.phase || '?') + (n >= 0 ? ' (' + (n + 1) + ' of ' + phases.length + ')' : ''));
  out.push('- **Task:** ' + cut(clean(String(s.task || '')), LINE_MAX) + (s.type ? ' (' + s.type + ')' : ''));
  if (o.branch) out.push('- **Branch:** `' + o.branch + '`');
  if (o.pr) out.push('- **Pull request:** ' + o.pr);
  if (s.mode) out.push('- **Mode:** ' + s.mode.charAt(0).toUpperCase() + s.mode.slice(1));
  if (o.now) out.push('- **Last seen:** ' + when(o.now));
  out.push('', '### Tasks', ...taskLines(s));
  if (approvals.length) out.push('', '### Approvals', ...approvals);
  if (answers.length) out.push('', '### Owner answers', ...answers);
  if (other.length) out.push('', '### Key decisions', ...other);
  out.push('', '_Written by the flow. Edited in place; do not edit by hand._');
  return out.join('\n') + '\n';
}

// ---- writing it: the GitHub tool (gh api, REST only), one writer at a time, never a throw ----
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const COLUMNS = ['Todo', 'Task enrichment (interview + plan)', 'Approved (task)', 'In progress', 'Approved (Result)', 'Staging', 'Production'];
const PAGE_SIZE = 100;
const LIMIT_S = 20;
const LOCK_OLD_MS = 2 * 60000;

/** owner/name of a github.com origin, or null. The host is anchored: a mirror whose path holds "github.com/x/y" is not GitHub. */
function repoOf(dir) {
  const r = cp.spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: dir, encoding: 'utf8' });
  const m = /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(String(r.stdout || '').trim());
  return m ? m[1] : null;
}
/** The owner's off switch: AGENTIO_ISSUE_MIRROR=0, or "flow": { "issueMirror": false } in the project's agentio.config.json or,
 *  for a flow in one of its projects, the home's (docs/decisions/0009). Nothing then reaches GitHub. */
const mirrorOff = (c) => ((c || {}).flow || {}).issueMirror === false;
const homeOf = (dir) => { const p = path.resolve(dir); if (path.basename(path.dirname(p)) !== 'projects') return null; const c = L.readJson(path.resolve(p, '..', '..', 'agentio.config.json'), null); return c && c.home === true ? c : null; };
const off = (dir) => process.env.AGENTIO_ISSUE_MIRROR === '0' || mirrorOff(L.readJson(path.join(dir, 'agentio.config.json'), null)) || mirrorOff(homeOf(dir));
/** Where the flow may write: { ok, repo, login }; { skip, line } when off, not on GitHub, or this account cannot push to the repo
 *  (a clone of someone else's public project must never get the owner's task and answers); { ok: false, why } when GitHub fails. */
function target(dir, until) {
  if (off(dir)) return { skip: true };
  const repo = repoOf(dir);
  if (!repo) return { skip: true };
  const u = api(['user'], null, until);
  if (!u.ok) return u;
  const r = api([`repos/${repo}`], null, until);
  if (!r.ok) return r;
  if (r.json && r.json.permissions && r.json.permissions.push === false) return { skip: true, noPush: true, line: '[flow-issue] Nothing written to ' + repo + ': this GitHub account cannot push there (a clone of someone else\'s project?). This flow will not try again.' };
  return { ok: true, repo, login: u.json && u.json.login };
}
// Only the flow's own account writes the Flow state: on a public repo anyone can post a comment that starts with the marker. GitHub
// always names a comment's author; a stand-in with no author is read as the flow's own.
const own = (c, login) => !c.user || (!!login && c.user.login === login);
function api(args, input, until) {
  const r = require('./flow-report-send').gh(['api'].concat(args), input ? JSON.stringify(input) : '', until, { limit: LIMIT_S });
  if (!r.ok) return r;
  try { return { ok: true, json: JSON.parse(r.out || 'null') }; } catch (e) { return { ok: false, why: 'the GitHub tool gave no JSON' }; }
}
const fail = (why) => ({ ok: false, line: '[flow-issue] Flow state not written to the issue: ' + why + '. The next change writes it again.' });

/** The marked comment of the issue, paged 100 at a time: { ok, comment } (comment null when there is none). */
function findComment(repo, n, until, login) {
  for (let page = 1; ; page++) {
    const r = api([`repos/${repo}/issues/${n}/comments?per_page=${PAGE_SIZE}&page=${page}`], null, until);
    if (!r.ok) return r;
    const list = Array.isArray(r.json) ? r.json : [];
    const hit = list.find((c) => String(c.body || '').startsWith(MARKER) && own(c, login));
    if (hit) return { ok: true, comment: hit };
    if (list.length < PAGE_SIZE) return { ok: true, comment: null };
  }
}
/** Puts the one column label (and the one mode label, when picked) on the issue and takes the other column and mode labels off;
 *  other labels stay. */
function setColumn(repo, n, column, until, mode) {
  const r = api([`repos/${repo}/issues/${n}/labels`], null, until);
  if (!r.ok) return r;
  const have = (r.json || []).map((l) => l.name);
  const want = [column].concat(mode ? [mode] : []);
  const stale = have.filter((l) => !want.includes(l) && (COLUMNS.includes(l) || (mode && MODE_LABEL.test(l))));
  for (const old of stale) { const x = api(['-X', 'DELETE', `repos/${repo}/issues/${n}/labels/${encodeURIComponent(old)}`], null, until); if (!x.ok) return x; }
  const add = want.filter((l) => !have.includes(l));
  return add.length ? api(['-X', 'POST', `repos/${repo}/issues/${n}/labels`, '--input', '-'], { labels: add }, until) : { ok: true };
}

/** Assigns the issue to the GitHub account (hold) or takes it off. All agents may share one account: the Claimed by line says which session. */
function assign(repo, n, hold, until) {
  const u = api(['user'], null, until);
  if (!u.ok) return u;
  return api(['-X', hold ? 'POST' : 'DELETE', `repos/${repo}/issues/${n}/assignees`, '--input', '-'], { assignees: [u.json && u.json.login] }, until);
}
/** Writes the comment (and the column, when given) now. info: render's info plus column. { ok, line, id } or { skipped }. */
function sync(dir, state, info) {
  const o = info || {};
  const n = state && state.issue;
  if (!Number.isInteger(n) || n < 1) return { skipped: true };
  const until = Date.now() + LIMIT_S * 1000;
  const t = target(dir, until);
  if (t.skip) return { skipped: true, noPush: !!t.noPush, line: t.line || null };
  if (!t.ok) return fail(t.why);
  const repo = t.repo;
  const found = findComment(repo, n, until, t.login);
  if (!found.ok) return fail(found.why);
  const body = { body: render(state, o) };
  const w = found.comment ? api(['-X', 'PATCH', `repos/${repo}/issues/comments/${found.comment.id}`, '--input', '-'], body, until)
    : api(['-X', 'POST', `repos/${repo}/issues/${n}/comments`, '--input', '-'], body, until);
  if (!w.ok) return fail(w.why);
  if (o.column) { const c = setColumn(repo, n, o.column, until, o.mode); if (!c.ok) return fail(c.why); }
  if (state.claim) { const a = assign(repo, n, state.active, until); if (!a.ok) return fail(a.why); } // held while building; released at finish or stop
  return { ok: true, id: w.json && w.json.id, line: null };
}

// One writer per flow folder: .flow/issue.lock holds { pid, at }; a dead process's lock, or one over 2 minutes old, is taken over.
const lockFile = (dir) => path.join(dir, '.flow', 'issue.lock');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function lock(dir) {
  const f = lockFile(dir);
  const mine = JSON.stringify({ pid: process.pid, at: new Date().toISOString() });
  try { fs.writeFileSync(f, mine, { flag: 'wx' }); return true; } catch (e) { if (e.code !== 'EEXIST') return false; }
  let held = null;
  try { held = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { /* unreadable: taken over */ }
  const old = !held || !alive(held.pid) || Date.now() - Date.parse(held.at) > LOCK_OLD_MS;
  if (!old) return false;
  fs.writeFileSync(f, mine);
  return true;
}
function unlock(dir) { fs.rmSync(lockFile(dir), { force: true }); }

// The board column a step belongs to (BOARD.md). After the build the board Action moves the card when the pull request merges.
function columnFor(state) {
  const p = state && state.phase;
  if (!p || !state.active) return null;
  if (state.approvedCard) return 'In progress'; // taken from Approved (task): no interview, it is being built
  if (p === 'questions') return 'Task enrichment (interview + plan)';
  if (p === 'plan') return state.approvals && state.approvals.plan ? 'Approved (task)' : 'Task enrichment (interview + plan)';
  return 'In progress';
}
/** The card's mode label ("mode: auto" / "mode: implement" / "mode: plan"), or null before a pick; sync keeps one on the issue. */
const MODE_LABEL = /^mode: /;
const modeLabel = (state) => (state && require('./flow-mode').MODES.includes(state.mode) ? 'mode: ' + state.mode : null);
/** What sync needs beside the state, read from the flow folder and git. */
function infoOf(dir, state) {
  const read = (f) => { try { return fs.readFileSync(path.join(dir, '.flow', f), 'utf8'); } catch (e) { return ''; } };
  const b = cp.spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: dir, encoding: 'utf8' });
  const branch = String(b.stdout || '').trim() || null;
  const shipped = branch ? require('./flow-ship').records(dir)[branch] : null; // STATE ship keeps the pull request per branch
  return { decisions: read('DECISIONS.md'), branch, pr: state.pr || (shipped && shipped.url) || null, column: columnFor(state), mode: modeLabel(state), now: new Date().toISOString() };
}
const resultFile = (dir) => path.join(dir, '.flow', 'issue.json');
/** The writer's run: one at a time; a write asked for while one runs is done right after it, with the state as it is then. */
function run(dir) {
  const pending = path.join(dir, '.flow', 'issue.pending');
  if (!lock(dir)) { try { fs.writeFileSync(pending, ''); } catch (e) { /* the folder is gone */ } return; }
  try {
    do {
      fs.rmSync(pending, { force: true });
      const state = L.readState(dir);
      if (!state || !state.issue) break;
      const r = sync(dir, state, infoOf(dir, state));
      fs.writeFileSync(resultFile(dir), JSON.stringify({ at: new Date().toISOString(), ok: !!r.ok, line: r.line || null, id: r.id || null, noPush: !!r.noPush }));
    } while (fs.existsSync(pending));
  } finally { unlock(dir); }
}
/** Asks for a write without waiting: a detached child does it after the state is saved (hooks have a 15 s limit). */
function write(dir, state) {
  if (!state || !state.issue || off(dir)) return;
  try { if (JSON.parse(fs.readFileSync(resultFile(dir), 'utf8')).noPush) return; } catch (e) { /* no write yet */ } // this account cannot push there
  try { cp.spawn(process.execPath, [__filename, '--write', dir], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch (e) { /* a write that cannot start is retried at the next change */ }
}
/** The last write's failure line, once (the next turn says it), or null. */
function lastLine(dir) {
  let r = null;
  try { r = JSON.parse(fs.readFileSync(resultFile(dir), 'utf8')); } catch (e) { return null; }
  if (!r || r.ok || !r.line || r.said) return null;
  r.said = true;
  try { fs.writeFileSync(resultFile(dir), JSON.stringify(r)); } catch (e) { /* said again next turn */ }
  return r.line;
}

// The claim: one builder per task. Taken when building starts; another session's claim frees itself after 3 hours with no change.
const CLAIM_FREE_MS = 3 * 3600e3;
const CHECK_S = 10;
const BEFORE_BUILD = ['questions', 'plan', 'reproduce'];
const me = () => process.env.CLAUDE_CODE_SESSION_ID || process.env.AGENTIO_SESSION_ID || 'pid-' + process.ppid;
/** Another session's claim on issue n, changed under 3 hours ago: { refuse }. GitHub unreachable: { line } (the flow goes on). Else {}.
 *  approved: the issue sits in the column Approved (task), so the flow skips the interview stop (BOARD.md). */
function claimCheck(dir, n) {
  if (!(n >= 1)) return {};
  const until = Date.now() + CHECK_S * 1000;
  const t = target(dir, until);
  if (t.skip) return t.line ? { line: t.line } : {};
  const found = t.ok ? findComment(t.repo, n, until, t.login) : t;
  if (!found.ok) return { line: '[flow-issue] Could not read the claim on issue #' + n + ' (' + found.why + '). Going on.' };
  const body = found.comment ? String(found.comment.body || '') : undefined;
  const lab = api([`repos/${t.repo}/issues/${n}/labels`], null, until); // unreadable: not approved, the interview stays
  const approved = lab.ok && Array.isArray(lab.json) && lab.json.some((l) => l && l.name === COLUMNS[2]);
  const m = /\*\*Claimed by:\*\* (\S+)/.exec(body || '');
  if (!m || m[1] === me()) return { body, approved };
  const age = Date.now() - Date.parse(found.comment.updated_at || 0);
  if (!(age < CLAIM_FREE_MS)) return { body, approved };
  return { body, approved, refuse: 'Issue #' + n + ' is claimed by session ' + m[1] + ' (its Flow state changed ' + Math.round(age / 60000) + ' min ago): another agent is building it. Pick another task, or wait until its Flow state has had no change for 3 hours.' };
}
/** At the start of building (any step after the plan): checks, then claims the issue for this session. Changes state.claim only. */
function claim(dir, state) {
  if (!state || !state.issue || !state.active || state.claim || BEFORE_BUILD.includes(state.phase)) return {};
  const c = claimCheck(dir, state.issue);
  if (!c.refuse) state.claim = { session: me(), at: new Date().toISOString() };
  return c;
}
/** A flow started with no --issue opens its own: the task line as title, in the Task enrichment column. Changes state.issue and
 *  state.issueWanted only. GitHub down: one line, and the next change tries again. No GitHub origin: nothing, never tried again. */
function open(dir, state) {
  if (!state || !state.issueWanted || state.issue || process.env.AGENTIO_ISSUE_OPEN === '0') return {};
  const until = Date.now() + CHECK_S * 1000;
  const t = target(dir, until);
  if (t.skip) { state.issueWanted = false; return t.line ? { line: t.line } : {}; } // off, not on GitHub (a line on every start would be noise), or no push
  if (!t.ok) return { line: '[flow-issue] Could not open an issue for this flow (' + t.why + '). The next change tries again.' };
  const r = api(['-X', 'POST', `repos/${t.repo}/issues`, '--input', '-'], { title: cut(clean(String(state.task || 'Flow')), LINE_MAX), labels: [COLUMNS[1]], body: 'Opened by the flow for a task started with no issue. Its Flow state comment follows the work.' }, until);
  const n = r.ok && r.json && r.json.number;
  if (!(n >= 1)) return { line: '[flow-issue] Could not open an issue for this flow (' + (r.why || 'no issue number came back') + '). The next change tries again.' };
  state.issue = n;
  state.issueWanted = false;
  return { line: '[flow-issue] Opened issue #' + n + ' for this flow (Task enrichment column).' };
}
/** Before a state is saved: the flow's own issue when it has none yet, then the claim at the start of building. */
function before(dir, state) {
  const o = open(dir, state);
  const c = claim(dir, state);
  return { refuse: c.refuse, line: [o.line, c.line].filter(Boolean).join('\n') || null };
}
/** A new flow on an issue that had one: the old Flow state, for the new agent to read where it stopped (the comment is then reset). */
function resume(dir, body) {
  const head = '# Where the last flow on this issue stopped\n\nIts Flow state comment, as it was when this flow opened. Do not redo the done tasks; the comment now shows this flow.\n\n';
  try { fs.mkdirSync(path.join(dir, '.flow'), { recursive: true }); fs.writeFileSync(path.join(dir, '.flow', 'RESUME.md'), head + body.replace(MARKER, '').trim() + '\n'); } catch (e) { /* only a help */ }
}
// The hourly last seen: a long quiet build still writes, so its claim does not look dead. .flow/issue.beat marks a beat already asked.
const BEAT_MS = 3600e3;
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch (e) { return 0; } };
function beat(dir, state) {
  if (!state || !state.issue || !state.active || off(dir)) return;
  const f = path.join(dir, '.flow', 'issue.beat');
  let at = 0;
  try { at = Date.parse(JSON.parse(fs.readFileSync(resultFile(dir), 'utf8')).at) || 0; } catch (e) { /* never written */ }
  if (Date.now() - Math.max(at, mtime(f)) < BEAT_MS) return;
  try { fs.writeFileSync(f, ''); } catch (e) { return; }
  write(dir, state);
}

module.exports = { MARKER, COLUMNS, render, sections, sync, lock, unlock, repoOf, columnFor, modeLabel, infoOf, run, write, lastLine, claimCheck, claim, open, before, resume, beat };

if (require.main === module && process.argv[2] === '--write' && process.argv[3]) { try { run(path.resolve(process.argv[3])); } catch (e) { /* never a crash in the background */ } }
