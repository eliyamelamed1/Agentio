#!/usr/bin/env node
'use strict';
// Installs /flow into ~/.claude. Offline, no dependencies. Safe to run again.
//   node install.js            install or update
//   node install.js --remove   take the hooks out of settings.json (files stay)
const fs = require('fs'); const os = require('os'); const path = require('path');
const HERE = __dirname;
const CLAUDE = path.join(os.homedir(), '.claude');
const fwd = (p) => p.replace(/\\/g, '/');
const HOOKS = fwd(path.join(CLAUDE, 'hooks'));
const cmd = (file) => 'node "' + HOOKS + '/' + file + '"';
const WANT = {
  UserPromptSubmit: { hooks: [{ type: 'command', command: cmd('flow-turn.js'), timeout: 15 }] },
  PreToolUse: { matcher: 'Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell', hooks: [{ type: 'command', command: cmd('flow-guard.js'), timeout: 15 }] },
  Stop: { hooks: [{ type: 'command', command: cmd('flow-proof.js'), timeout: 900 }] },
};
function copyDir(from, to, skip) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (skip && skip(e.name)) continue;
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b, skip); else fs.copyFileSync(a, b);
  }
}
// Only our own three handlers are ours. Other handlers, even in the same group, are left alone.
const OURS = /[\\/]\.claude[\\/]hooks[\\/]flow-(turn|guard|proof)\.js/;
function readSettings(file) {
  if (!fs.existsSync(file)) return { s: {}, raw: null };
  const raw = fs.readFileSync(file, 'utf8');
  let s;
  try { s = JSON.parse(raw.replace(/^﻿/, '')); } catch (e) { return { error: 'settings.json is not valid JSON (' + e.message + ').' }; }
  if (s === null || typeof s !== 'object' || Array.isArray(s)) return { error: 'settings.json is not a JSON object.' };
  if (s.hooks !== undefined && (s.hooks === null || typeof s.hooks !== 'object' || Array.isArray(s.hooks))) return { error: '"hooks" in settings.json is not an object.' };
  for (const ev of Object.keys(WANT)) if (s.hooks && s.hooks[ev] !== undefined && !Array.isArray(s.hooks[ev])) return { error: '"hooks.' + ev + '" in settings.json is not a list.' };
  return { s, raw };
}
function settings(remove) {
  const file = path.join(CLAUDE, 'settings.json');
  const { s, raw, error } = readSettings(file);
  if (error) { console.error(error + ' Nothing was changed. Fix it, or add the block from settings-hooks.json by hand.'); process.exit(1); }
  if (raw !== null && !fs.existsSync(file + '.before-flow')) fs.writeFileSync(file + '.before-flow', raw); // keep the very first copy
  s.hooks = s.hooks || {};
  for (const event of Object.keys(WANT)) {
    const kept = (s.hooks[event] || []).map((g) => Object.assign({}, g, { hooks: (g.hooks || []).filter((h) => !OURS.test(h.command || '')) })).filter((g) => g.hooks.length);
    s.hooks[event] = remove ? kept : kept.concat([WANT[event]]);
    if (!s.hooks[event].length) delete s.hooks[event];
  }
  if (!Object.keys(s.hooks).length) delete s.hooks;
  fs.mkdirSync(CLAUDE, { recursive: true });
  const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(s, null, 2) + '\n'); fs.renameSync(tmp, file);
}
if (process.argv.includes('--print')) { console.log(JSON.stringify({ hooks: Object.fromEntries(Object.entries(WANT).map(([k, v]) => [k, [v]])) }, null, 2)); process.exit(0); }
if (process.argv.includes('--remove')) { settings(true); console.log('Flow hooks removed from settings.json. Files were left in place.'); process.exit(0); }
{ const pre = readSettings(path.join(CLAUDE, 'settings.json')); if (pre.error) { console.error(pre.error + ' Nothing was installed. Fix it first.'); process.exit(1); } }
const keepLessons = fs.existsSync(path.join(CLAUDE, 'skills', 'flow', 'LESSONS.md'));
copyDir(path.join(HERE, 'hooks'), path.join(CLAUDE, 'hooks'), (n) => n === 'test');
copyDir(path.join(HERE, 'skills', 'flow'), path.join(CLAUDE, 'skills', 'flow'), (n) => n === 'test' || (keepLessons && n === 'LESSONS.md'));
copyDir(path.join(HERE, 'vendor'), path.join(CLAUDE, 'skills', 'flow', 'vendor'));
settings(false);
console.log('Installed.\n  hooks  -> ' + HOOKS + '\n  skill  -> ' + fwd(path.join(CLAUDE, 'skills', 'flow')) + '\n  settings.json updated (old copy: settings.json.before-flow)\nRestart Claude Code, then describe a task.');
