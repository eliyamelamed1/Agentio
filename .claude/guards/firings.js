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
module.exports = { filePath, line, record, MAX_BYTES, REASON_MAX };
