#!/usr/bin/env node
'use strict';
// The one safe way to add or remove our three hooks in a Claude settings.json. Offline, no dependencies.
// Run on its own it adds the hooks to the USER settings (~/.claude/settings.json), pointing at this copy of the kit
// by an absolute path worked out now. That is what the cloud setup script does: cloud sessions ignore a repo's own hooks.
// install.js loads it as a module for the repo settings.
const fs = require('fs'); const os = require('os'); const path = require('path');
const fwd = (p) => String(p).replace(/\\/g, '/');
// Only our own three handlers are ours. Other handlers, even in the same group, are never touched.
const OURS = /[\\/]\.claude[\\/]hooks[\\/]flow-(turn|guard|proof)\.js/;
const EVENTS = ['UserPromptSubmit', 'PreToolUse', 'Stop'];
/** The hooks block. hooksDir is the folder the commands point at: "${CLAUDE_PROJECT_DIR}/.claude/hooks" or an absolute path. */
function wanted(hooksDir) {
  const cmd = (f) => 'node "' + hooksDir + '/' + f + '"';
  return {
    UserPromptSubmit: { hooks: [{ type: 'command', command: cmd('flow-turn.js'), timeout: 15 }] },
    PreToolUse: { matcher: 'Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell', hooks: [{ type: 'command', command: cmd('flow-guard.js'), timeout: 15 }] },
    Stop: { hooks: [{ type: 'command', command: cmd('flow-proof.js'), timeout: 900 }] },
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
  for (const ev of EVENTS) if (s.hooks && s.hooks[ev] !== undefined && !Array.isArray(s.hooks[ev])) return { error: '"hooks.' + ev + '" in ' + file + ' is not a list.' };
  for (const ev of EVENTS) for (const g of (s.hooks && s.hooks[ev]) || []) if (g === null || typeof g !== 'object' || (g.hooks !== undefined && !Array.isArray(g.hooks))) return { error: '"hooks.' + ev + '" in ' + file + ' holds an entry that is not a group with a "hooks" list.' };
  return { s, raw };
}
/** Drops every handler whose command matches isOurs; groups, events and "hooks" that end up empty go too. Returns how many handlers went. */
function strip(s, isOurs) {
  let n = 0;
  if (!s.hooks) return 0;
  for (const ev of EVENTS) {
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
/** Writes s to file only when it differs from raw. The very first original is kept once as <file>.before-agentio. Returns true when written. */
function save(file, s, raw) {
  const text = JSON.stringify(s, null, 2) + '\n';
  if (text === raw) return false;
  if (raw !== null && !fs.existsSync(file + '.before-agentio')) fs.writeFileSync(file + '.before-agentio', raw);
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
  }
  return out;
}
module.exports = { OURS, EVENTS, wanted, readSettings, strip, put, save, fwd, problems, covers };

if (require.main === module) {
  const file = path.join(os.homedir(), '.claude', 'settings.json');
  const r = readSettings(file);
  if (r.error) { console.error(r.error + ' Nothing was changed.'); process.exit(1); }
  put(r.s, wanted(fwd(__dirname)));
  const changed = save(file, r.s, r.raw);
  console.log(changed ? 'Agentio hooks added to ' + fwd(file) + ' (pointing at ' + fwd(__dirname) + ').' : 'Agentio hooks already in ' + fwd(file) + '.');
}
