'use strict';
// The one safe way to add or remove our hooks in a Claude settings.json: the new core's hook (core/hook.js), one command per event.
// Offline, no dependencies. install.js loads it for the repo settings; an older layout's handlers (the launcher, the flow hooks) are replaced.
const fs = require('fs'); const path = require('path');
const fwd = (p) => String(p).replace(/\\/g, '/');
// Only our own handlers are ours: the core hook, and the handlers of the layout before it (replaced or removed on install).
// Other handlers, even in the same group, are never touched.
const OURS = /[\\/](core[\\/]hook\.js|\.claude[\\/](hooks[\\/]flow-(turn|guard|proof)\.js|guards[\\/]launch\.js))/;
const EVENTS = ['UserPromptSubmit', 'PreToolUse'];
// Events the old layout wired that are no longer ours: our handler there is taken out on install.
const OLD_EVENTS = ['Stop', 'SubagentStart', 'SubagentStop', 'PreCompact', 'SessionStart', 'PostToolUse'];
const HOOK_TIMEOUT = { UserPromptSubmit: 15, PreToolUse: 30 };
const MATCHER = 'Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell';
/** The hooks block. dir: the folder the commands point at, the one that holds hook.js ("${CLAUDE_PROJECT_DIR}/.claude/core", or
 *  ".../src/core" in the kit itself). PreToolUse has "onFailure": "block": a hook that crashes blocks the call. */
function wanted(dir) {
  const hook = (ev) => ({ type: 'command', command: 'node "' + String(dir).replace(/[\\/]$/, '') + '/hook.js" ' + ev, timeout: HOOK_TIMEOUT[ev] });
  return {
    UserPromptSubmit: { hooks: [hook('UserPromptSubmit')] },
    PreToolUse: { matcher: MATCHER, hooks: [Object.assign(hook('PreToolUse'), { onFailure: 'block' })] },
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
  for (const ev of EVENTS.concat(OLD_EVENTS)) for (const g of (s.hooks && s.hooks[ev]) || []) if (g === null || typeof g !== 'object' || (g.hooks !== undefined && !Array.isArray(g.hooks))) return { error: '"hooks.' + ev + '" in ' + file + ' holds an entry that is not a hook group.' };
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
/** A matcher that runs our hook on at least every tool ours names. Empty and "*" mean every tool. */
function covers(m, want) { return !m || m === '*' || m === '.*' || want.split('|').every((t) => String(m).split('|').includes(t)); }
/** Puts our handlers in. One we already have is replaced where it stands (a re-run changes nothing); a missing one is added as a group
 *  of its own. disableAllHooks is never touched (the user set it). */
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
/** Writes s to file only when it differs from raw. The very first original is kept once as <file>.before-agentio, unless noBackup
 *  (the kit's own folder: its settings.json is in git already). Returns true when written. */
function save(file, s, raw, noBackup) {
  const text = JSON.stringify(s, null, 2) + '\n';
  if (text === raw) return false;
  if (raw !== null && !noBackup && !fs.existsSync(file + '.before-agentio')) fs.writeFileSync(file + '.before-agentio', raw);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp'; fs.writeFileSync(tmp, text); fs.renameSync(tmp, file);
  return true;
}
const DEFAULT_TIMEOUT = 60; // Claude Code's default for a command hook
/** What makes our hooks in one parsed settings file weaker than the kit's: a missing handler, a narrower matcher, a shorter timeout,
 *  an old handler left on an event, disableAllHooks. hooks=false checks only disableAllHooks. */
function problems(s, label, want, hooks) {
  const out = [];
  if (s && s.disableAllHooks === true) out.push('disable  disableAllHooks is true in ' + label + ': no hook runs. Fix by hand: delete "disableAllHooks": true from ' + label + ' (install.js never changes it)');
  if (!hooks) return out;
  for (const ev of EVENTS) {
    const w = want[ev]; const cmd = w.hooks[0].command;
    const groups = (((s && s.hooks) || {})[ev] || []).filter((g) => (g.hooks || []).some((h) => h && h.command === cmd));
    const fix = '. Fix: node install.js restores it, or by hand in ' + label;
    if (!groups.length) { out.push('hook     ' + label + ' has no ' + ev + ' hook ' + cmd + fix); continue; }
    if (w.matcher && !groups.some((g) => covers(g.matcher, w.matcher)))
      out.push('matcher  ' + label + ' hooks.' + ev + ': the group with ' + cmd + ' has "matcher": "' + groups[0].matcher + '", narrower than "' + w.matcher + '"' + fix);
    const t = Math.max(...groups.map((g) => g.hooks.filter((h) => h && h.command === cmd).map((h) => Number(h.timeout) || DEFAULT_TIMEOUT)).flat());
    if (t < w.hooks[0].timeout) out.push('timeout  ' + label + ' hooks.' + ev + ': ' + cmd + ' has "timeout": ' + t + ' (seconds), below the kit\'s ' + w.hooks[0].timeout + fix);
  }
  for (const ev of OLD_EVENTS) for (const g of ((s && s.hooks) || {})[ev] || []) for (const h of g.hooks || []) if (h && OURS.test(h.command || '')) out.push('old      ' + label + ' hooks.' + ev + ' still runs ' + h.command + ', which the kit no longer uses. Fix: node install.js removes it');
  return out;
}
module.exports = { OURS, EVENTS, OLD_EVENTS, HOOK_TIMEOUT, MATCHER, wanted, readSettings, strip, put, save, fwd, problems, covers };
