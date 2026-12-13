'use strict';
// The ADHD check on every reply (skills/flow/vendor/ayghri/i-have-adhd/SKILL.md), run by the Stop hook (flow-proof.js), flow open or
// not. Mechanical rules only, on the reply's prose: fenced code, tables and the flow's step list are removed first. A reply that breaks
// one is sent back (exit 2) at most MAX_BACK times per user turn; then it goes out and the next prompt (flow-turn.js) names what broke.
// A prompt that asks for length ("in full") skips the check for its turn. The count lives per session under the flow-state home.
// Fails open: no transcript, no reply in it (or the turn ends on a tool call), a line that does not parse: no check, never a block.
const fs = require('fs'); const crypto = require('crypto');
const L = require('./flow-lib');

const MAX_LINES = 12; const MAX_CHARS = 220; const MAX_BACK = 2; const TAIL = 512 * 1024; const KEEP_DAYS = 30;
const RULES = 'Rules: next action first, numbered steps, at most ' + MAX_LINES + ' lines.';
const OPENER = /^(great question|good question|great|sure|certainly|of course|absolutely|alright|okay so|let me|let's|i'll (?:start|begin) by|i will (?:start|begin) by|i'm going to|here's|here is|looking at|to answer your question)\b/i;
const CLOSER = /\b(let me know|hope (?:this|that|it) helps|feel free|happy to|would you like me to|do you want me to|anything else\?|don't hesitate)/i;
const STEP = /^(first(ly)?|second(ly)?|third(ly)?|then|next|after that|afterwards|finally|lastly)\b|\bthen\b/i;
const NUMBERED = /^\d+[.)]\s/;
const STEP_LIST = new RegExp('^\\d+\\.?\\s+(' + Object.values(L.LABEL).join('|') + ')( ✅| \\(Current\\))?$'); // the flow's own step list
const TABLE_RULE = /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/;
// The user asked for length: these English phrases, and the project's own words in agentio.config.json "style": { "longWords": [..] }
// (any language; a project in a home without its own list uses the home's).
const LONG = /\b(in full|full details?|in detail|long version|full version|show everything|walk me through)\b/i;
const asksLength = (prompt, dir) => LONG.test(prompt) || [].concat(L.setting(dir, 'style.longWords') || []).some((w) => w.trim() && prompt.toLowerCase().includes(w.trim().toLowerCase()));

/** The reply's prose lines (trimmed, non-empty): fenced code blocks, markdown tables and the flow's step list removed. */
function prose(text) {
  const out = []; let fence = null; let table = false; let lastAt = -2;
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  lines.forEach((line, i) => {
    const t = line.trim(); const f = /^(`{3,}|~{3,})/.exec(t);
    if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null; return; }
    if (f) { fence = f[1]; return; }
    if (TABLE_RULE.test(t)) { if (lastAt === i - 1 && out.length && out[out.length - 1].includes('|')) out.pop(); table = true; return; }
    if (table && t.includes('|')) return;
    table = false;
    if (!t || t.startsWith('|') || STEP_LIST.test(t.replace(/\*\*/g, ''))) return;
    out.push(t); lastAt = i;
  });
  return out;
}
/** Mostly letters of another script (Hebrew ...): checked by line count and line length only. */
function foreign(lines) {
  const letters = lines.join(' ').match(/\p{L}/gu) || [];
  return letters.filter((c) => !/\p{Script=Latin}/u.test(c)).length > letters.length * 0.3;
}
/** What breaks the ADHD rules in one reply, one short line each; [] when it is fine. Pure. */
function problems(text) {
  const lines = prose(text); const out = [];
  if (lines.length > MAX_LINES) out.push(lines.length + ' lines of prose (at most ' + MAX_LINES + ')');
  const wide = lines.reduce((n, l) => Math.max(n, l.length), 0);
  if (wide > MAX_CHARS) out.push('a line of ' + wide + ' characters (at most ' + MAX_CHARS + '): break it up');
  if (!lines.length || foreign(lines)) return out;
  const bare = (l) => l.replace(/^[\s>#*_+•-]+/, '');
  const open = OPENER.exec(bare(lines[0])); if (open) out.push('filler opener "' + open[1] + '": start with the next action');
  const close = lines.slice(-2).map((l) => CLOSER.exec(l)).find(Boolean); if (close) out.push('filler closer "' + close[1] + '"');
  let run = 0;
  for (const l of lines) { run = !NUMBERED.test(l) && STEP.test(bare(l)) ? run + 1 : 0; if (run >= 3) { out.push('number the steps'); break; } }
  return out;
}
/** The text of the agent's last reply in a Claude Code transcript (JSONL; read from its end), or null when there is none to check. */
function lastReply(transcriptPath) {
  if (typeof transcriptPath !== 'string' || !transcriptPath) return null;
  let raw;
  try {
    const fd = fs.openSync(transcriptPath, 'r');
    try { const size = fs.fstatSync(fd).size; const n = Math.min(size, TAIL); const buf = Buffer.alloc(n); fs.readSync(fd, buf, 0, n, size - n); raw = buf.toString('utf8'); if (n < size) raw = raw.slice(raw.indexOf('\n') + 1); } finally { fs.closeSync(fd); }
  } catch (e) { return null; }
  const lines = raw.split('\n'); const texts = []; let id; let seen = false;
  for (let i = lines.length - 1; i >= 0; i--) {
    let e; try { e = JSON.parse(lines[i]); } catch (x) { continue; }
    if (!e || typeof e !== 'object' || e.isSidechain) continue;
    if (e.type === 'user') break; // the user (or a tool result) spoke last: no reply yet
    if (e.type !== 'assistant' || !e.message) continue;
    if (seen && (!id || e.message.id !== id)) break; // one reply: the entries of the last assistant message
    seen = true; id = e.message.id; const c = e.message.content;
    if (Array.isArray(c) && c.some((b) => b && b.type === 'tool_use')) return null; // the turn ends on a tool call, not a reply
    const t = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n') : '';
    if (t) texts.unshift(t);
  }
  return texts.length ? texts.join('\n') : null;
}

// ---- the per-session record: { sent, long, note } ----
const fileOf = (input) => L.stateHome() + '/style-' + crypto.createHash('sha1').update(String((input && input.session_id) || 'none')).digest('hex').slice(0, 16) + '.json';
function save(file, rec, was) {
  if (JSON.stringify(rec) === was) return;
  try {
    fs.mkdirSync(L.stateHome(), { recursive: true });
    if (!fs.existsSync(file)) prune();
    fs.writeFileSync(file, JSON.stringify(rec));
  } catch (e) { /* the count is a limit, not a record: a write that fails sends nothing back twice at most */ }
}
/** Records of sessions not seen for KEEP_DAYS days go. */
function prune() {
  const dir = L.stateHome(); const old = Date.now() - KEEP_DAYS * 864e5;
  for (const f of fs.readdirSync(dir)) if (/^style-\w+\.json$/.test(f)) try { if (fs.statSync(dir + '/' + f).mtimeMs < old) fs.rmSync(dir + '/' + f); } catch (e) { /* gone already */ }
}

/** A prompt: a new user turn. Starts the count again, notes whether the user asked for length, and returns the line about the last
 *  reply that went out unfixed (once), or null. flow-turn.js calls it. */
function onPrompt(input) {
  if (!input || input.hook_event_name !== 'UserPromptSubmit') return null;
  const file = fileOf(input); const rec = L.readJson(file, null) || {}; const was = JSON.stringify(rec);
  const note = rec.note; const next = {};
  if (asksLength(String(input.prompt || ''), L.projectDir(input))) next.long = true;
  save(file, next, was);
  return note ? '[style] The last reply broke the ADHD rules: ' + note : null;
}
/** A stop: { code: 0 | 2, err }. flow-proof.js calls it only when its own checks let the stop through. */
function onStop(input) {
  const ok = { code: 0, err: '' }; if (!input || typeof input !== 'object') return ok;
  const file = fileOf(input); const rec = L.readJson(file, null) || {}; const was = JSON.stringify(rec);
  if (!input.stop_hook_active && rec.sent) rec.sent = 0; // the first stop of a turn (no hook blocked it yet)
  const reply = rec.long ? null : lastReply(input.transcript_path);
  const p = reply == null ? [] : problems(reply);
  let res = ok;
  if (p.length && (rec.sent || 0) < MAX_BACK) { rec.sent = (rec.sent || 0) + 1; res = { code: 2, err: '[style] Rewrite before the user sees it: ' + p.join('; ') + '. ' + RULES + '\n' }; }
  else if (p.length) rec.note = p.join('; ');
  save(file, rec, was);
  return res;
}
module.exports = { problems, lastReply, prose, onPrompt, onStop, MAX_LINES, MAX_CHARS, MAX_BACK };
