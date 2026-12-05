'use strict';
// Receipts: the defence behind every approval. The hooks docs (https://code.claude.com/docs/en/hooks, checked 2026-12-05) give no
// field that tells a prompt the user typed from a turn Claude Code starts itself (a background agent's report, a message from another
// session, a scheduled task), and no token only a real hook process gets. So nothing here refuses a prompt. Instead:
//  - FORM: an approval word counts only when it is the whole message ("ok", "push ok a", "/flow reset"). A report that merely
//    contains "ok" approves nothing (flow-turn and push-main match the whole prompt).
//  - RECEIPT: every approval-type action that is accepted is written out of the repo with its time, the exact prompt (80 characters)
//    and the session, and the same turn's text says in one line what was approved. `flow-state.js status` lists the flow's receipts.
//    A forged approval (a process the agent started that pipes a prompt into a hook) is then visible to the user, not silent.
// File: ~/.claude/flow-state/<project id>.receipts.jsonl (the id is the flow state's), newest MAX_LINES kept.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto'); const os = require('os');
const PROMPT_MAX = 80;
const MAX_LINES = 200;
const norm = (p) => String(p).replace(/\\/g, '/');
const lower = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
const fileOf = (dir) => norm(os.homedir()) + '/.claude/flow-state/' + crypto.createHash('sha1').update(lower(norm(path.resolve(dir)))).digest('hex').slice(0, 16) + '.receipts.jsonl';
const trim = (t) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > PROMPT_MAX ? s.slice(0, PROMPT_MAX - 1) + '…' : s; };
/** The one line the agent sees in the same turn. */
const line = (what) => '[flow] Approved by the user\'s message: ' + what + '.';
/** Writes a receipt for project dir and returns the line to show. Never throws: a receipt that cannot be written still shows the line. */
function record(dir, input, what) {
  const entry = { at: new Date().toISOString(), session: (input && input.session_id) || null, what, prompt: trim(input && input.prompt) };
  try {
    const f = fileOf(dir); fs.mkdirSync(path.dirname(f), { recursive: true });
    let old = ''; try { old = fs.readFileSync(f, 'utf8'); } catch (e) { /* first one */ }
    const lines = old.split('\n').filter(Boolean).concat(JSON.stringify(entry)).slice(-MAX_LINES);
    const tmp = f + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, lines.join('\n') + '\n'); fs.renameSync(tmp, f);
  } catch (e) { /* the line still says it */ }
  return line(what);
}
/** The receipts of project dir, oldest first; since: an ISO time (the flow's start) to keep only the newer ones. */
function list(dir, since) {
  let text = ''; try { text = fs.readFileSync(fileOf(dir), 'utf8'); } catch (e) { return []; }
  return text.split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch (e) { return null; } }).filter((e) => e && (!since || e.at >= since));
}
/** Lines for a status: "- <time> <what> ("<prompt>", session <id>)". */
const show = (entries) => entries.map((e) => '- ' + e.at.replace('T', ' ').slice(0, 16) + ' ' + e.what + ' ("' + e.prompt + '", session ' + (e.session || '?') + ')');
module.exports = { record, list, show, line, fileOf, PROMPT_MAX };
