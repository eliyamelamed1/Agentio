'use strict';
// What backs a supervisor's verdict beyond its line in the authors log (flow-supervisor.js; guards/independence.js signer), and what
// backs a message kept as the user's own (a supervisor's plan change answers one):
//  - the run ledger: SubagentStart of that codebase-owner before the verdict's write and SubagentStop after it, in the same Claude
//    Code session, the role unchanged at both ends, and its own transcript (named by SubagentStop) holding a Write of exactly that text;
//  - the Claude Code process: every hook line names the claude process it ran under (Linux /proc), and a verdict written under
//    another one than the user's plan approval is refused (a nested or resumed session shares the session id, not the process);
//  - a kept message: a user entry of its transcript, with no scheduled or meta marker, in a session that scheduled no prompt (the
//    guard blocks the prompt-scheduling tools while a flow is open and remembers any use of them).
// Honest limit: these are records too, and a script of the agent's own can write files the guard never sees on a command line. Each
// record a forger must also write is one more step, and the result page says for every verdict whether the hooks saw its run.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const L = require('./flow-lib');

const uniq = (a) => Array.from(new Set(a));
const IND = () => L.guard('independence');
let pidMemo;
/** The Claude Code process this hook runs under: the nearest ancestor named claude (Linux /proc). null when none, or not readable. */
function claudePid() {
  if (pidMemo !== undefined) return pidMemo; pidMemo = null;
  try {
    for (let p = process.ppid, i = 0; i < 16 && p > 1; i++) {
      const comm = fs.readFileSync('/proc/' + p + '/comm', 'utf8').trim(); let argv0 = '';
      try { argv0 = fs.readFileSync('/proc/' + p + '/cmdline', 'utf8').split('\0')[0]; } catch (e) { /* gone */ }
      if (/^claude\b/i.test(comm) || /(^|\/)claude$/i.test(argv0)) { pidMemo = p; break; }
      const st = fs.readFileSync('/proc/' + p + '/stat', 'utf8'); p = Number(st.slice(st.lastIndexOf(')') + 2).split(' ')[1]);
    }
  } catch (e) { pidMemo = null; }
  return pidMemo;
}
const projectsDir = () => L.norm(process.env.CLAUDE_CONFIG_DIR || L.home() + '/.claude') + '/projects';
/** Is our SubagentStop hook wired in a settings file this project's Claude Code reads? Then every supervisor run leaves its ledger. */
function wired(dir) {
  const U = require('./agentio-user-hooks'); const root = L.projectDir({ cwd: dir }); const ds = [dir, root];
  if (path.basename(path.dirname(path.resolve(dir))) === 'projects') ds.push(path.resolve(dir, '..', '..'));
  const files = uniq(ds.map((d) => L.norm(d)).flatMap((d) => [d + '/.claude/settings.json', d + '/.claude/settings.local.json'])).concat(L.norm(process.env.CLAUDE_CONFIG_DIR || L.home() + '/.claude') + '/settings.json');
  return files.some((f) => { const r = U.readSettings(f); return !r.error && ((r.s.hooks || {}).SubagentStop || []).some((g) => (g.hooks || []).some((h) => h && U.OURS.test(h.command || ''))); });
}
/** The process ids on the flow's receipts (the user's own approvals: the plan, the result). */
const pids = (state) => uniq(Object.values((state && state.receipts) || {}).map((r) => r && r.pid).filter((p) => Number.isInteger(p)));
function pidProblem(state, rel, rec) {
  const own = pids(state); if (!own.length || (rec && own.includes(rec.pid))) return null;
  return rel + ' was written under Claude Code process ' + ((rec && rec.pid) || '(unknown)') + ', not the one the user approved the plan in (' + own.join(', ') + '): a nested or resumed session shares this flow\'s session id, not its process. After a restart of Claude Code the point waits for the user.';
}
/** Objects with a string file_path and content anywhere in a transcript line (a Write tool call, in whatever shape it is logged). */
function writesIn(o, depth, acc) {
  if (!o || typeof o !== 'object' || depth > 8) return acc;
  if (typeof o.file_path === 'string' && typeof o.content === 'string') acc.push(o);
  for (const v of Object.values(o)) if (v && typeof v === 'object') writesIn(v, depth + 1, acc);
  return acc;
}
/** A transcript path Claude Code named, under its own projects folder (the guard blocks agent writes there), or null. */
function transcript(p) {
  const f = L.norm(String(p || '')).replace(/^~(?=\/)/, L.home()); if (!f) return null;
  return L.rel(L.real(projectsDir()), L.real(f)) ? f : null;
}
function transcriptProblem(tx, rec, rel) {
  const f = transcript(tx); if (!f) return rel + ': the transcript Claude Code named for the run of agent ' + rec.who + ' (' + tx + ') is not under its projects folder.';
  let text = ''; try { text = fs.readFileSync(f, 'utf8'); } catch (e) { return rel + ': the transcript of the run of agent ' + rec.who + ' cannot be read (' + f + ').'; }
  const H = IND().textHash; const end = '/' + L.lower(L.norm(rel));
  for (const line of text.split('\n')) {
    if (!line.includes('file_path')) continue; let j; try { j = JSON.parse(line); } catch (e) { continue; }
    if (writesIn(j, 0, []).some((w) => H(w.content) === rec.hash && L.lower(L.norm(w.file_path)).endsWith(end))) return null;
  }
  return rel + ': the transcript of the run of agent ' + rec.who + ' holds no Write of this text: the record on disk is not what the supervisor wrote.';
}
/** The run of agent `who` around a write at `at`: { start, stop } (either may be undefined). */
function runOf(log, who, at) {
  const mine = log.filter((r) => r.run && r.run === who);
  return { start: mine.filter((r) => r.ev === 'start' && r.at <= at).pop(), stop: mine.find((r) => r.ev === 'stop' && r.at >= at) };
}
/** Why the verdict's write (rec: its authors-log line) has no supervisor run the hooks saw around it, or null. No check when the flow has
 *  no run ledger at all and no settings file wires our SubagentStop (an older install): the result page says the run was not seen. */
function runProblem(dir, rel, rec, state) {
  const pid = pidProblem(state, rel, rec); if (pid) return pid;
  const log = IND().readLog(dir); if (!log.some((r) => r.run) && !wired(dir)) return null;
  const { start, stop } = runOf(log, rec.who, rec.at); const who = 'agent ' + rec.who;
  if (!start) return rel + ': the hooks saw no supervisor run of ' + who + ' start before its write (SubagentStart): a verdict counts only from a codebase-owner run the hooks saw. Spawn the supervisor with the Agent tool in this session.';
  if (!stop) return rel + ': the run of ' + who + ' has not ended (no SubagentStop after its write): run STATE once the supervisor has handed back.';
  if (start.sid !== rec.sid || stop.sid !== rec.sid) return rel + ': the run of ' + who + ' and its write are not in one Claude Code session.';
  if ((start.pid || rec.pid) && (start.pid !== rec.pid || stop.pid !== rec.pid)) return rel + ': the run of ' + who + ' and its write are not in one Claude Code process.';
  if (start.role || stop.role) return rel + ': when the run of ' + who + ' started or ended, ' + (start.role || stop.role);
  if (!stop.tx) return rel + ': Claude Code named no transcript for the run of ' + who + ' (SubagentStop), so the hooks cannot read the Write it made.';
  return transcriptProblem(stop.tx, rec, rel);
}
/** For the result page and STATE status: was a run of this verdict's writer seen around its write? */
const seen = (log, rec) => { const r = runOf(log, rec.who, rec.at); return !!(r.start && r.stop); };

// ---- prompts the agent may have started itself ----
const SCHEDULE = /^(CronCreate|ScheduleWakeup|RemoteTrigger)$|^mcp__.*(send_later|trigger)/i;
const schedFile = (session) => L.stateHome() + '/scheduled-' + crypto.createHash('sha1').update(String(session)).digest('hex').slice(0, 16) + '.json';
/** flow-guard: a prompt-scheduling tool ran in this session (no flow was open): remembered, out of the repo. */
function markScheduled(input) {
  try { fs.mkdirSync(L.stateHome(), { recursive: true }); fs.appendFileSync(schedFile((input && input.session_id) || 'none'), JSON.stringify({ tool: input.tool_name, at: new Date().toISOString() }) + '\n'); } catch (e) { /* the check below refuses on doubt anyway */ }
}
const scheduled = (session) => fs.existsSync(schedFile(session || 'none'));
const MARK = /sched|cron|wakeup|trigger/i;
/** The text of a user entry of a transcript, or null (not a user entry, or one Claude Code marks as its own). */
function userText(e) {
  if (!e || e.type !== 'user' || !e.message || e.isMeta || e.isCompactSummary || e.isVisibleInTranscriptOnly || Object.keys(e).some((k) => MARK.test(k) && e[k])) return null;
  const c = e.message.content; return typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n') : null;
}
/** Why a kept message (STATE replan --supervisor answers it) may not be the user's own typed words, or null. */
function askProblem(state, ask, clean) {
  if (!ask.session || !ask.tx) return 'the hooks kept this message with no session or transcript, so they cannot tell it from a prompt Claude Code started itself';
  const own = require('./flow-supervisor').sessions(state); if (own.length && !own.includes(ask.session)) return 'this message came in another Claude Code session than the user\'s plan approval';
  const sch = uniq([ask.session].concat(own)).find(scheduled); if (sch) return 'session ' + sch + ' scheduled a prompt (CronCreate, ScheduleWakeup, a trigger or send-later tool): a scheduled prompt cannot be told from the user\'s own message';
  const f = transcript(ask.tx); let text = ''; try { text = f ? fs.readFileSync(f, 'utf8') : ''; } catch (e) { text = ''; }
  for (const line of text.split('\n')) { let j; try { j = JSON.parse(line); } catch (e) { continue; } const t = userText(j); if (t !== null && clean(t) === ask.text) return null; }
  return 'the transcript of this session (' + (f || ask.tx) + ') holds no plain user entry with these words, so the hooks cannot confirm the user typed them';
}
module.exports = { claudePid, wired, pids, pidProblem, runOf, runProblem, seen, transcriptProblem, SCHEDULE, markScheduled, scheduled, userText, askProblem };
