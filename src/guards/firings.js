'use strict';
// The guards' own log: one JSON line each time a rule answers (blocks, adds text, or fails), so later tools (the evals) can count
// which rules fire. Kept out of the repo, beside the flow state: ~/.claude/flow-state/<project id>.firings.jsonl, where <project id>
// is the same hash the flow state file uses. Line format (all fields always present):
//   { "at": ISO time, "session": session_id or null, "event": "PreToolUse" | "UserPromptSubmit" | "Stop",
//     "tool": tool_name or null, "rule": rule id, "outcome": "blocked" | "context" | "dropped" | "error", "reason": text, at most
//     300 characters }   ("dropped": text the per-turn cap left out of the prompt; "context": text the agent saw)
// Secrets are removed from the reason before it is cut and written. The file is capped: past MAX_BYTES it keeps the newest half.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto'); const os = require('os');
const { redact } = require('./secrets');
const REASON_MAX = 300;
const MAX_BYTES = 512 * 1024;
const norm = (p) => String(p).replace(/\\/g, '/');
const lower = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
const stateHome = () => norm(os.homedir()) + '/.claude/flow-state';
/** Same key as the flow state of that project (flow-lib statePath). */
const filePath = (dir) => stateHome() + '/' + crypto.createHash('sha1').update(lower(norm(path.resolve(dir)))).digest('hex').slice(0, 16) + '.firings.jsonl';
/** One line for one answer of one rule. */
function line(input, rule, outcome, reason) {
  return { at: new Date().toISOString(), session: (input && input.session_id) || null, event: (input && input.hook_event_name) || null, tool: (input && input.tool_name) || null, rule, outcome, reason: redact(String(reason || '')).slice(0, REASON_MAX) };
}
/** Appends a line; never throws (a log must not stop a tool or a reply). max: the cap in bytes (tests pass a small one). */
function record(dir, entry, max) {
  try {
    const f = filePath(dir); const text = JSON.stringify(entry) + '\n'; const cap = max || MAX_BYTES;
    fs.mkdirSync(path.dirname(f), { recursive: true });
    let size = 0; try { size = fs.statSync(f).size; } catch (e) { /* new */ }
    if (size + text.length > cap) {
      const old = fs.readFileSync(f, 'utf8'); let keep = old.slice(old.length - Math.floor(cap / 2)); keep = keep.slice(keep.indexOf('\n') + 1);
      const tmp = f + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, keep + text); fs.renameSync(tmp, f);
    } else fs.appendFileSync(f, text);
    return true;
  } catch (e) { return false; }
}
// What a REAL Claude Code session fired, per home or repo (not per project): ~/.claude/flow-state/<root id>.seen.json, read by
// node install.js --doctor. Real: the payload carries transcript_path (Claude Code always sends it) and AGENTIO_TEST is not set (the
// kit's own tests set it). { events: { <event>: { count, last } }, agents: { count, last, type }, recent: [<= SEEN_MAX firings] }.
const SEEN_MAX = 20;
const seenPath = (root) => filePath(root).replace(/\.firings\.jsonl$/, '.seen.json');
// Claude Code's transcript of the session: a file under ~/.claude/projects (or $CLAUDE_CONFIG_DIR/projects), written to during the
// session, so its time is recent. A payload that names any other path, or an old file, is not Claude Code's. This makes a forged firing
// harder, not impossible: an agent with shell access can write the seen file itself (the doctor says so).
const TRANSCRIPT_FRESH_MS = 2 * 60 * 60 * 1000;
function isReal(input) {
  if (process.env.AGENTIO_TEST === '1' || !input || typeof input.transcript_path !== 'string' || !input.transcript_path) return false;
  const raw = norm(process.env.CLAUDE_CONFIG_DIR || norm(os.homedir()) + '/.claude') + '/projects';
  let base; try { base = norm(fs.realpathSync(raw)) + '/'; } catch (e) { return false; } // real on both sides (Windows short names, symlinks)
  let real; try { real = norm(fs.realpathSync(input.transcript_path)); } catch (e) { return false; }
  if (!lower(real).startsWith(lower(base))) return false;
  try { return Date.now() - fs.statSync(real).mtimeMs < TRANSCRIPT_FRESH_MS; } catch (e) { return false; }
}
/** Records one firing when it is real; never throws. */
function seen(root, event, input) {
  if (!isReal(input)) return false;
  try {
    const f = seenPath(root); let s = {}; try { s = JSON.parse(fs.readFileSync(f, 'utf8')) || {}; } catch (e) { s = {}; }
    // An agent id counts only from a tool call (PreToolUse): SubagentStart and SubagentStop carry the helper's id whatever mode the
    // session is in, so counting them would make "strong independence mode is available" look true when it is not.
    const at = new Date().toISOString(); const agent = input.agent_id && event === 'PreToolUse' ? String(input.agent_id).slice(0, 80) : null;
    s.events = s.events || {}; const e = s.events[event] = s.events[event] || { count: 0 }; e.count += 1; e.last = at;
    if (agent) s.agents = { count: ((s.agents && s.agents.count) || 0) + 1, last: at, type: input.agent_type ? String(input.agent_type).slice(0, 60) : null };
    s.recent = (s.recent || []).concat({ at, event, session: input.session_id ? String(input.session_id).slice(0, 80) : null, transcript: true, hookEventName: input.hook_event_name === event, agent: !!agent }).slice(-SEEN_MAX);
    fs.mkdirSync(path.dirname(f), { recursive: true }); const tmp = f + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(s)); fs.renameSync(tmp, f);
    return true;
  } catch (e) { return false; }
}
module.exports = { filePath, line, record, seen, seenPath, isReal, MAX_BYTES, REASON_MAX, SEEN_MAX };
