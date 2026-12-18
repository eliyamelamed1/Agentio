#!/usr/bin/env node
'use strict';
// The one command Claude Code runs for each event (UserPromptSubmit, PreToolUse, Stop, SubagentStart, SubagentStop, PreCompact,
// SessionStart):
//   node .claude/guards/launch.js <Event>      (hook JSON on stdin)
// It runs the rules in guards/rules/ in a fixed order, in this one process: (1) the workflow engine (flow-turn, flow-guard,
// flow-proof), (2) the independence guard, (3) the generic rules, light ones by name, heavy ones (the pre-push gate) last.
// One answer per event: the first block wins (exit 2, one reason on stderr, prefixed with the rule's id); text from several rules
// is joined and capped by contextBudget.perTurnChars, by priority (cap() below). A rule that throws blocks a tool call (fail closed)
// and is skipped with one line on a prompt or a stop (fail open). A rule never uses anything up while it evaluates (a consent, a
// record): it returns commit(), which the launcher runs only when NO rule blocked the event, so a refused call costs the user nothing.
// agentio.config.json "rules": { "<id>": false } switches a generic rule off once the user accepts it by prompt ("rules ok",
// guards/rules-off.js; until then it stays on and each prompt says what waits); an agent write to the switches is also blocked
// (rules/config-rules.js); the engine's rules cannot be switched off. Each answer is logged by firings.js, each REAL firing (Claude
// Code's payload, not a test's) is counted for node install.js --doctor (firings.js seen), and an open flow's timeline gets the
// user's waiting time and the sub-agents seen (flow-timeline.js).
const fs = require('fs'); const path = require('path');
const { engine } = require('./common');
const L = engine('flow-lib'); const H = engine('flow-home'); const T = engine('flow-timeline');
const F = require('./firings'); const RO = require('./rules-off');
// SubagentStart/SubagentStop: the helper ledger only (flow-proof's rule, flow-helpers.js); never blocked, nothing printed.
// PreCompact/SessionStart (ADD_ONLY): text only (flow-compact's rule): never blocked, the text capped at COMPACT_MAX and logged.
// PostToolUse (the comments and notifications tools only): a page press read from the tool's output (flow-press.js); never blocked.
const EVENTS = ['UserPromptSubmit', 'PreToolUse', 'Stop', 'SubagentStart', 'SubagentStop', 'PreCompact', 'SessionStart', 'PostToolUse'];
const ADD_ONLY = ['PreCompact', 'SessionStart'];
const COMPACT_MAX = 10000; // Claude Code's cap on the text of either event (documented)
const ENGINE = ['flow-turn', 'flow-guard', 'flow-proof', 'independence']; // the engine's safety: never switched off, always first
// A rule with locked: true (config-rules) cannot be switched off either: it is what keeps the switches the user's.
const switchable = (r) => !ENGINE.includes(r.id) && !r.locked;
// The priority of a text on a prompt: 1 the answer to the user's own approval-type action, 2 alarms, 3 the flow's phase text and
// one-line notices, 4 everything else. 1 and 2 are never dropped.
const ANSWER = 1; const ALARM = 2; const PHASE = 3; const OTHER = 4;
const RULES_OFF_MAX = 70; // the one line naming the rules switched off

// Run order after the engine: light rules by name, then the late ones (flow-first: a secret or a skip in the same call is named by
// its own rule first), then the heavy ones (the pre-push gate, skipped once something blocked).
const order = (r) => (r.heavy ? 2 : r.late ? 1 : 0);
/** Every rule in guards/rules/, in run order. A file that does not load is a rule that throws. */
function listRules() {
  const dir = path.join(__dirname, 'rules'); const all = [];
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.js')).sort()) {
    try { all.push(require(path.join(dir, f))); } catch (e) { const msg = String(e.message || e).split('\n')[0]; all.push({ id: f.replace(/\.js$/, ''), event: EVENTS, applies: 'any task', defaultOn: true, run() { throw new Error('the rule file does not load: ' + msg); } }); }
  }
  const first = ENGINE.map((id) => all.find((r) => r.id === id)).filter(Boolean);
  return first.concat(all.filter((r) => !ENGINE.includes(r.id)).sort((a, b) => order(a) - order(b) || (a.id < b.id ? -1 : 1)));
}
/** The settings that apply: the home's agentio.config.json, then the project's own on top (one level deep for its sections). */
function configOf(root, dir) {
  const read = (d) => { const c = L.readJson(d + '/agentio.config.json', null); return c && typeof c === 'object' && !Array.isArray(c) ? c : {}; };
  const base = read(root); const own = dir && !H.same(dir, root) ? read(dir) : {}; const out = Object.assign({}, base, own);
  for (const k of ['rules', 'contextBudget', 'branches']) out[k] = Object.assign({}, base[k], own[k]);
  return out;
}
/** One short line naming the rules switched off for this project (default-on rules set to false and accepted), or null. */
function rulesOffLine(on) {
  const off = listRules().filter((r) => switchable(r) && r.defaultOn && !on(r)).map((r) => r.id); if (!off.length) return null;
  const head = '[guards] Rules off here: '; let names = off.join(', ');
  for (let k = off.length - 1; head.length + names.length > RULES_OFF_MAX && k > 0; k--) names = off.slice(0, k).join(', ') + ' +' + (off.length - k);
  return (head + names).slice(0, RULES_OFF_MAX);
}
/** A rule's context as [{ text, priority }]: a string is priority OTHER (PHASE for the engine), or the rule gives a list. */
const partsOf = (ctx, engineRule) => (Array.isArray(ctx) ? ctx : [{ text: ctx, priority: engineRule ? PHASE : OTHER }]).map((p) => ({ text: textOf(p.text), priority: p.priority || OTHER })).filter((p) => p.text);
const textOf = (x) => String(x || '').replace(/\n+$/, '');

/** Runs one event. Returns { code, stdout, stderr }; never throws. */
function launch(event, input) {
  input = input && typeof input === 'object' ? input : {};
  if (event === 'PostToolUse') { // fail open: a press it cannot read stays unread, the tool's result is never held back
    try { F.seen(L.projectDir(input), event, input); return { code: 0, stdout: engine('flow-press').run(Object.assign({}, input, { hook_event_name: event })), stderr: '' }; } catch (e) { return { code: 0, stdout: '', stderr: '[guards] flow-press: ' + String(e.message || e).split('\n')[0] + '\n' }; }
  }
  // Only the person's own words are a prompt (flow-said): a wake envelope, a system notice or a relay never answers or approves.
  if (event === 'UserPromptSubmit' && 'prompt' in input) input = Object.assign({}, input, { prompt: engine('flow-said').said(input.prompt) });
  const root = L.projectDir(input); const home = H.isHome(root) ? root : null;
  F.seen(root, event, input);
  // A prompt and a compaction are about the session's project (the one named, or the one flow open); a tool call about its file.
  const dir = home ? (event === 'UserPromptSubmit' || ADD_ONLY.includes(event) ? H.activeProject(home, input.cwd) : H.projectOf(home, input.cwd || root)) || home : root;
  const cfg = configOf(root, dir); const state = L.readState(dir);
  const ctx = { event, input, root, home, dir, config: cfg, state, type: L.isOn(state) ? state.type : null, engine, L, H, rules: listRules, switchable };
  const log = (rule, outcome, reason) => F.record(dir, F.line(Object.assign({ hook_event_name: event }, input), rule, outcome, reason));
  const texts = []; const notes = []; const commits = []; let block = null;
  if (event === 'UserPromptSubmit') T.onEvent(dir, state, event, input, false); // the user's time ends when the prompt arrives, before any rule
  // A rule the config switches off counts only once the user accepted it (rules-off.js); "rules ok" is taken before any rule runs.
  const sw = listRules().filter(switchable);
  const said = event === 'UserPromptSubmit' ? RO.answer({ L, H, root, home, dir, input, configOf, rules: sw }) : null;
  for (const t of said || []) texts.push({ id: 'guards', priority: ANSWER, text: t });
  const acc = RO.current(L, dir, cfg, sw); const on = (r) => RO.isOn(r, cfg, acc, switchable);
  for (const r of listRules().filter((x) => [].concat(x.event).includes(event))) {
    if (!on(r) || (r.applies === 'code only' && ctx.type === 'research') || (r.heavy && block)) continue;
    let res;
    try { res = r.run(input, ctx) || null; } catch (e) {
      const msg = String((e && e.message) || e).split('\n')[0].slice(0, 160); log(r.id, 'error', msg);
      if (event === 'PreToolUse') { if (!block) block = '[' + r.id + '] Blocked: the rule failed (' + msg + '), so the call is blocked. Go on alone: retry once, or reach the same result another way (the Edit or Write tool instead of a shell write, paths written out); if it keeps failing, note the rule and the error in .flow/LATER.md and go on with the rest' + (switchable(r) ? ' (the user can switch it off in agentio.config.json "rules")' : '') + '.\n'; }
      else notes.push('[guards] Rule ' + r.id + ' failed (' + msg + '); it was skipped.');
      continue;
    }
    if (!res) continue;
    if (res.block && !ADD_ONLY.includes(event)) {
      const t = textOf(res.block); log(r.id, 'blocked', t);
      if (!block) block = (/^\[[\w -]+[\]:]/.test(t) ? t : '[' + r.id + '] Blocked: ' + t) + '\n';
    }
    if (res.context) for (const p of partsOf(res.context, !switchable(r))) texts.push(Object.assign({ id: r.id, logged: switchable(r) }, p));
    if (res.commit) commits.push(res.commit);
  }
  const out = { code: 0, stdout: '', stderr: '' };
  if (block && (event === 'PreToolUse' || event === 'Stop' || event === 'UserPromptSubmit')) { out.code = 2; out.stderr = block; }
  else for (const f of commits) { try { f(); } catch (e) { notes.push('[guards] ' + String(e.message || e).slice(0, 160)); } }
  if (event !== 'UserPromptSubmit') T.onEvent(dir, L.readState(dir), event, input, !!block); // a Stop that was refused is not idle time
  if (event === 'UserPromptSubmit') {
    const bad = ENGINE.filter((id) => Object.prototype.hasOwnProperty.call(cfg.rules, id));
    if (bad.length) texts.push({ id: 'guards', priority: PHASE, text: '[guards] agentio.config.json: "rules" cannot switch off ' + bad.join(', ') + ' (engine safety); the keys are ignored.' });
    const off = rulesOffLine(on); if (off) texts.push({ id: 'guards', priority: PHASE, text: off });
    const wait = RO.pending(cfg, sw, acc); if (wait.length) texts.push({ id: 'guards', priority: ALARM, text: RO.line(wait, home && !H.same(dir, home) ? 'rules ok ' + H.nameOf(home, dir) : 'rules ok') });
    for (const n of notes) texts.push({ id: 'guards', priority: ALARM, text: n }); // a rule that failed: never dropped
    const c = cap(texts, cfg.contextBudget.perTurnChars);
    for (const x of c.kept) if (x.logged) log(x.id, 'context', x.text);
    for (const x of c.dropped) if (x.logged) log(x.id, 'dropped', x.text);
    out.stdout = c.text;
  } else if (event === 'PreToolUse' && !out.code && (texts.length || notes.length)) {
    for (const x of texts) if (x.logged) log(x.id, 'context', x.text);
    out.stdout = JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: texts.map((x) => x.text).concat(notes).join('\n') } });
  } else if (event === 'Stop' && !out.code) {
    if (notes.length) out.stderr += notes.join('\n') + '\n'; // fail open: a note in the log, the stop goes through
    if (texts.length) out.stdout = JSON.stringify({ systemMessage: texts.map((x) => x.text).join('\n') }); // shown to the user (a damaged state)
  } else if (ADD_ONLY.includes(event)) {
    if (notes.length) out.stderr += notes.join('\n') + '\n'; // fail open, as on a stop
    if (texts.length) {
      const c = cap(texts, COMPACT_MAX); const text = c.text.replace(/\n$/, '').slice(0, COMPACT_MAX);
      for (const x of c.kept) if (x.logged) log(x.id, 'context', x.text);
      for (const x of c.dropped) if (x.logged) log(x.id, 'dropped', x.text);
      // PreCompact: plain stdout, the instructions for the summary; SessionStart: added to the agent's context.
      out.stdout = event === 'PreCompact' ? text + '\n' : JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } });
    }
  }
  return out;
}
/** The text of one prompt, by priority. ANSWER and ALARM texts are always kept, even past the cap (the cap yields). Then PHASE, then
 *  OTHER, in rule order, while they fit perTurnChars; a text that does not fit whole is cut to its first lines that fit (when at
 *  least SHORTEN_MIN characters are left), else dropped. One line names what was shortened or dropped. Output order: by priority. */
const SHORTEN_MIN = 120;
function cap(texts, limit) {
  const max = Number.isInteger(limit) && limit > 0 ? limit : Infinity;
  const must = texts.filter((x) => x.priority <= ALARM); let used = must.reduce((n, x) => n + x.text.length + 1, 0);
  const kept = must.slice(); const dropped = []; const cut = [];
  const NOTE_ROOM = 160; // the note line itself
  for (const x of texts.filter((t) => t.priority > ALARM).sort((a, b) => a.priority - b.priority)) {
    if (used + x.text.length + 1 <= max) { kept.push(x); used += x.text.length + 1; continue; }
    const room = max - used - NOTE_ROOM;
    if (room >= SHORTEN_MIN) {
      const lines = []; let n = 0; for (const l of x.text.split('\n')) { if (n + l.length + 1 > room) break; lines.push(l); n += l.length + 1; }
      if (lines.length) { kept.push(Object.assign({}, x, { text: lines.join('\n') })); used += n; cut.push(x.id); continue; }
    }
    dropped.push(x);
  }
  kept.sort((a, b) => a.priority - b.priority);
  const lines = kept.map((x) => x.text);
  const named = Array.from(new Set(cut.concat(dropped.map((x) => x.id))));
  if (named.length) lines.push('[guards] ' + (cut.length ? cut.length + ' text' + (cut.length > 1 ? 's' : '') + ' shortened' : '') + (cut.length && dropped.length ? ', ' : '') + (dropped.length ? dropped.length + ' text' + (dropped.length > 1 ? 's' : '') + ' dropped' : '') + ' (' + named.join(', ') + '): this turn\'s text was over contextBudget.perTurnChars (' + max + ').');
  return { text: lines.filter(Boolean).join('\n') + '\n', kept, dropped };
}
module.exports = { launch, listRules, switchable, configOf, cap, ENGINE, EVENTS, ANSWER, ALARM, PHASE, OTHER };

if (require.main === module) {
  const event = EVENTS.includes(process.argv[2]) ? process.argv[2] : null;
  const input = L.readStdin();
  const r = event ? launch(event, input) : { code: 0, stdout: '', stderr: '[guards] launch.js needs the event name (' + EVENTS.join(', ') + ').\n' };
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  process.exitCode = r.code;
}
