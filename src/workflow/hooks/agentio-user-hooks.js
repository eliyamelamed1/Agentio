#!/usr/bin/env node
'use strict';
// The one safe way to add or remove our hooks in a Claude settings.json: one command per event, the launcher
// (.claude/guards/launch.js <Event>). Offline, no dependencies.
// Run on its own it adds the hooks to the USER settings (~/.claude/settings.json), pointing at this copy of the kit
// by an absolute path worked out now. That is what the cloud setup script does: cloud sessions ignore a repo's own hooks.
// install.js loads it as a module for the repo settings.
const fs = require('fs'); const os = require('os'); const path = require('path');
const fwd = (p) => String(p).replace(/\\/g, '/');
// Only our own handlers are ours: the launcher, and the three hooks of the layout before it (replaced on install, so an upgrade
// leaves nothing twice). Other handlers, even in the same group, are never touched.
const OURS = /[\\/]\.claude[\\/](hooks[\\/]flow-(turn|guard|proof)\.js|guards[\\/]launch\.js)/;
// SubagentStart / SubagentStop: the ledger of helper agents still at work (flow-helpers.js), so a stop while one fixes counts no red round.
// PreCompact / SessionStart (matcher "compact"): text only, never a block (flow-compact.js): what the summary keeps, and the flow's state
// given back after a compaction. Nothing here starts a compaction or changes when one happens.
const EVENTS = ['UserPromptSubmit', 'PreToolUse', 'Stop', 'SubagentStart', 'SubagentStop', 'PreCompact', 'SessionStart', 'PostToolUse'];
// Events an older layout wired that are no longer ours: our handler there is taken out on install. None today (SessionStart, which
// once fed the prompt check's busy/free record, is ours again for the state after a compaction: an older handler there is replaced).
const OLD_EVENTS = [];
// Seconds Claude Code waits for each hook (https://code.claude.com/docs/en/hooks). UserPromptSubmit reads state only (SubagentStart/Stop: one small record). Stop runs the
// flow's proof (test, typecheck, lint, each under the limit the system sets: flow-loose-checks.js) and a timed-out Stop hook does not
// block, so its checks share this timeout less a margin (flow-proof.js stopRoom); a run cut there counts as timed out. PreToolUse runs the pre-push gate, which accepts a recent green record at once and otherwise runs the checks with its own
// deadline of this minus 30 s (guards/prepush.js): 300 s covers one ordinary suite; a slower one is run by hand and remembered.
const HOOK_TIMEOUT = { UserPromptSubmit: 15, PreToolUse: 300, Stop: 900, SubagentStart: 15, SubagentStop: 15, PreCompact: 15, SessionStart: 15, PostToolUse: 15 };
// PostToolUse on the comments tool: a button pressed on a stop page is read there in a session that watches the page.
const PRESS_TOOLS = 'ArtifactComments'; // never the notifications tool: it relays other sessions' messages (flow-press.js)
const MATCHER = 'Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell|Agent|Task|CronCreate|ScheduleWakeup|RemoteTrigger|mcp__.*send_later.*|mcp__.*trigger.*';
/** The hooks block. dir is the .claude folder the commands point at: "${CLAUDE_PROJECT_DIR}/.claude" or an absolute path (a path
 *  to its hooks/ folder is read as that .claude folder). PreToolUse has "onFailure": "block" (Claude Code v2.1.295+): a guard that
 *  times out or crashes blocks the tool call instead of letting it through. */
function wanted(dir) {
  const base = String(dir).replace(/[\\/]hooks[\\/]?$/, '');
  const hook = (ev) => ({ type: 'command', command: 'node "' + base + '/guards/launch.js" ' + ev, timeout: HOOK_TIMEOUT[ev] });
  return {
    UserPromptSubmit: { hooks: [hook('UserPromptSubmit')] },
    // The prompt-scheduling tools too (CronCreate, ScheduleWakeup, RemoteTrigger, an MCP send-later or trigger tool): flow-guard blocks
    // them while a flow is open, since a scheduled prompt could pass for the user's own message (flow-witness.js).
    PreToolUse: { matcher: MATCHER, hooks: [Object.assign(hook('PreToolUse'), { onFailure: 'block' })] },
    Stop: { hooks: [hook('Stop')] },
    SubagentStart: { hooks: [hook('SubagentStart')] },
    SubagentStop: { hooks: [hook('SubagentStop')] },
    PreCompact: { hooks: [hook('PreCompact')] }, // a typed /compact and an automatic one
    SessionStart: { matcher: 'compact', hooks: [hook('SessionStart')] }, // only the session start that follows a compaction
    PostToolUse: { matcher: PRESS_TOOLS, hooks: [hook('PostToolUse')] }, // a page press read with the comments tool (flow-press.js)
  };
}
/** { s, raw } (raw is null when the file does not exist) or { error }. Nothing is changed here. */
function readSettings(file) {
  if (!fs.existsSync(file)) return { s: {}, raw: null };
  const raw = fs.readFileSync(file, 'utf8');
  let s;
  try { s = JSON.parse(raw.replace(/^﻿/, '')); } catch (e) { return { error: file + ' is not valid JSON (' + e.message + ').' }; }
  if (s === null || typeof s !== 'object' || Array.isArray(s)) return { error: file + ' is not a JSON object.' };
  if (s.hooks !== undefined && (s.hooks === null || typeof s.hooks !== 'object' || Array.isArray(s.hooks))) return { error: '"hooks" in ' + file + ' is not an object.' };
  for (const ev of EVENTS.concat(OLD_EVENTS)) if (s.hooks && s.hooks[ev] !== undefined && !Array.isArray(s.hooks[ev])) return { error: '"hooks.' + ev + '" in ' + file + ' is not a list.' };
  for (const ev of EVENTS.concat(OLD_EVENTS)) for (const g of (s.hooks && s.hooks[ev]) || []) if (g === null || typeof g !== 'object' || (g.hooks !== undefined && !Array.isArray(g.hooks))) return { error: '"hooks.' + ev + '" in ' + file + ' holds an entry that is not a group with a "hooks" list.' };
  return { s, raw };
}
/** Drops every handler whose command matches isOurs; groups, events and "hooks" that end up empty go too. Returns how many handlers went. */
function strip(s, isOurs) {
  let n = 0;
  if (!s.hooks) return 0;
  for (const ev of EVENTS.concat(OLD_EVENTS)) {
    if (!s.hooks[ev]) continue;
    s.hooks[ev] = s.hooks[ev].map((g) => {
      if (!Array.isArray(g.hooks)) return g;
      const hooks = g.hooks.filter((h) => !isOurs((h && h.command) || ''));
      n += g.hooks.length - hooks.length;
      return hooks.length === g.hooks.length ? g : Object.assign({}, g, { hooks });
    }).filter((g) => !Array.isArray(g.hooks) || g.hooks.length);
    if (!s.hooks[ev].length) delete s.hooks[ev];
  }
  if (!Object.keys(s.hooks).length) delete s.hooks;
  return n;
}
/** Puts our handlers in. One we already have is replaced where it stands (so a re-run changes nothing, and its timeout is ours again);
 *  a missing one is added as a group of its own. One that sits under a narrower matcher moves to a group of its own with our matcher:
 *  the user's other handlers in that group keep their matcher. disableAllHooks is never touched (the user set it). */
function put(s, want) {
  s.hooks = s.hooks || {};
  for (const ev of OLD_EVENTS) if (s.hooks[ev]) { const only = { hooks: { [ev]: s.hooks[ev] } }; strip(only, (cmd) => OURS.test(cmd)); if (only.hooks && only.hooks[ev]) s.hooks[ev] = only.hooks[ev]; else delete s.hooks[ev]; }
  for (const ev of EVENTS) {
    const groups = s.hooks[ev] = s.hooks[ev] || [];
    let done = false;
    for (const g of groups) {
      if (!Array.isArray(g.hooks)) continue;
      g.hooks = g.hooks.flatMap((h) => {
        if (!OURS.test((h && h.command) || '')) return [h];
        if (done || (want[ev].matcher && !covers(g.matcher, want[ev].matcher))) return [];
        done = true; return [want[ev].hooks[0]];
      });
    }
    s.hooks[ev] = groups.filter((g) => !Array.isArray(g.hooks) || g.hooks.length);
    if (!done) s.hooks[ev].push(want[ev]);
  }
}
/** Writes s to file only when it differs from raw. The very first original is kept once as <file>.before-agentio, unless
 *  noBackup (the kit's own folder: its settings.json is in git already). Returns true when written. */
function save(file, s, raw, noBackup) {
  const text = JSON.stringify(s, null, 2) + '\n';
  if (text === raw) return false;
  if (raw !== null && !noBackup && !fs.existsSync(file + '.before-agentio')) fs.writeFileSync(file + '.before-agentio', raw);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp'; fs.writeFileSync(tmp, text); fs.renameSync(tmp, file);
  return true;
}
/** A matcher that runs our guard on at least every tool ours names. Empty and "*" mean every tool. */
function covers(m, want) { return !m || m === '*' || m === '.*' || want.split('|').every((t) => String(m).split('|').includes(t)); }
const DEFAULT_TIMEOUT = 60; // Claude Code's default for a command hook
/** What makes our hooks in one parsed settings file weaker than the kit's: a missing handler, a narrower PreToolUse matcher,
 *  a shorter timeout, disableAllHooks. hooks=false checks only disableAllHooks (settings.local.json, or a cloud install). */
function problems(s, label, want, hooks) {
  const out = [];
  if (s && s.disableAllHooks === true) out.push('disable  disableAllHooks is true in ' + label + ': no hook runs. Fix by hand: delete "disableAllHooks": true from ' + label + ' (install.js never changes it)');
  if (!hooks) return out;
  for (const ev of EVENTS) {
    const w = want[ev]; const cmd = w.hooks[0].command;
    const groups = (((s && s.hooks) || {})[ev] || []).filter((g) => (g.hooks || []).some((h) => h && h.command === cmd));
    const fix = '. Fix: node install.js --home restores it, or by hand in ' + label;
    if (!groups.length) { out.push('hook     ' + label + ' has no ' + ev + ' hook ' + cmd + fix); continue; }
    if (w.matcher && !groups.some((g) => covers(g.matcher, w.matcher)))
      out.push('matcher  ' + label + ' hooks.' + ev + ': the group with ' + cmd + ' has "matcher": "' + groups[0].matcher + '", narrower than "' + w.matcher + '"' + fix);
    const t = Math.max(...groups.map((g) => g.hooks.filter((h) => h && h.command === cmd).map((h) => Number(h.timeout) || DEFAULT_TIMEOUT)).flat());
    if (t < w.hooks[0].timeout) out.push('timeout  ' + label + ' hooks.' + ev + ': ' + cmd + ' has "timeout": ' + t + ' (seconds), below the kit\'s ' + w.hooks[0].timeout + fix);
    // "onFailure": "block" may be there or not (an older Claude Code ignores it): both shapes are accepted.
  }
  for (const ev of OLD_EVENTS) for (const g of ((s && s.hooks) || {})[ev] || []) for (const h of g.hooks || []) if (h && OURS.test(h.command || '')) out.push('old      ' + label + ' hooks.' + ev + ' still runs ' + h.command + ', which the kit no longer uses. Fix: node install.js --home takes it out');
  return out;
}
module.exports = { OURS, EVENTS, OLD_EVENTS, HOOK_TIMEOUT, MATCHER, PRESS_TOOLS, wanted, readSettings, strip, put, save, fwd, problems, covers };

if (require.main === module) {
  const file = path.join(os.homedir(), '.claude', 'settings.json');
  const r = readSettings(file);
  if (r.error) { console.error(r.error + ' Nothing was changed.'); process.exit(1); }
  const kit = fwd(path.dirname(__dirname)); // .claude/ of the repo copy this file sits in
  put(r.s, wanted(kit));
  const changed = save(file, r.s, r.raw);
  console.log(changed ? 'Agentio hooks added to ' + fwd(file) + ' (pointing at ' + kit + '/guards/launch.js).' : 'Agentio hooks already in ' + fwd(file) + '.');
}
