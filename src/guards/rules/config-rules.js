'use strict';
// The rule switches in agentio.config.json ("rules": { "<id>": false }) are the user's. Flow or no flow, an agent write that turns a
// rule off, or takes away a "true" (one switched on), is blocked. Edit, Write and MultiEdit are judged by the file they would leave;
// a shell command that names that file cannot be judged, so it is blocked too. Other keys stay editable (with no flow open). No key
// can skip the user's check of the result: there is no auto-pass (docs/decisions/0011), so no other key needs guarding here.
// This block gives the helpful reason; it cannot read every shell spelling. The real protection checks the result: a switch-off
// counts only once the user says "rules ok" (guards/rules-off.js).
// locked: this rule cannot be switched off itself (guards/launch.js).
const fs = require('fs'); const path = require('path');
const C = require('../cmd'); const { engine, EDITS, fileAfter, readOr } = require('../common');
const M = engine('flow-match');
const NAME = 'agentio.config.json';
const WHY = 'a rule can be switched off only by the user editing the file';
const parse = (t) => { try { const c = JSON.parse(String(t || '').replace(/^﻿/, '')); return c && typeof c === 'object' && !Array.isArray(c) ? c : {}; } catch (e) { return {}; } };
const rulesOf = (c) => (c.rules && typeof c.rules === 'object' && !Array.isArray(c.rules) ? c.rules : {});
/** The ids a change turns off or whose "true" it takes away. */
function lost(before, after, rules) {
  const b = rulesOf(before); const a = rulesOf(after); const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const off = (o, r) => (has(o, r.id) ? o[r.id] === false : !r.defaultOn);
  return rules.filter((r) => (!off(b, r) && off(a, r)) || (b[r.id] === true && a[r.id] !== true)).map((r) => r.id);
}
module.exports = {
  id: 'config-rules',
  covers: ['docs/decisions/0004-rule-switch-off-needs-rules-ok.md'],
  event: 'PreToolUse', applies: 'any task', defaultOn: true, locked: true,
  what: 'An agent write that switches a rule off in agentio.config.json (only the user may)',
  run(input, ctx) {
    const tool = input.tool_name; const ti = input.tool_input || {};
    const rules = ctx.rules().filter(ctx.switchable);
    if (EDITS.includes(tool)) {
      const file = String(ti.file_path || ti.notebook_path || ''); if (path.basename(file) !== NAME) return null;
      const after = fileAfter(tool, ti); if (after === null) return null; // the edit itself fails: nothing changes
      const before = parse(readOr(file, '{}')); const now = parse(after); const ids = lost(before, now, rules);
      // The owner's switches for the supervisor, its unlock and the helper pause (flow-supervisor.js, flow-unlock.js, flow-helpers.js):
      // on unless the owner wrote false. An agent write changes none of them, either way (on gives up a check, off takes the owner's choice).
      // flow.localTests is the owner's too (flow-own.js): it decides whether a local run is the full suite or the flow's own tests.
      const flowOf = (c) => (c.flow && typeof c.flow === 'object' && !Array.isArray(c.flow) ? c.flow : {});
      const on = ['agentUnlock', 'helperPause', 'supervisor', 'localTests'].filter((k) => flowOf(now)[k] !== flowOf(before)[k]);
      if (on.length) return { block: 'this changes flow.' + on.join(' and flow.') + ' in ' + NAME + ': only the owner switches that on or off (it decides what the supervisor may settle in the user\'s place, or which tests run on this machine). Keep the setting as it is and go on under it; if you think it should change, note why in .flow/LATER.md for the user.' };
      return ids.length ? { block: 'this switches off ' + ids.join(', ') + ' in ' + NAME + ': ' + WHY + '. Keep the rule on and do what it asks instead; if you think it should be off, note why in .flow/LATER.md for the user.' } : null;
    }
    if (tool !== 'Bash' && tool !== 'PowerShell') return null;
    // Judged by the parsed paths, not the raw text: agentio.config\.json, agentio.conf""ig.json and agentio.confi?.json are that file.
    const cmd = String(ti.command || ''); const W = engine('flow-walk'); const L = ctx.L; let items;
    const cwd = L.real(L.clean(path.resolve(ctx.root, L.norm(input.cwd || ctx.root))));
    try { items = W.walk(C.withoutHeredocs(cmd), cwd, L.real(L.home())); } catch (e) { items = [{ kind: 'unsure' }]; }
    // A write the guard cannot read counts when the text names the file (an unreadable write elsewhere is not this rule's): its name,
    // whole or as a glob or a variable may finish it (agentio.config.json, agentio.c*, agentio.$X, $D.config.json), not a folder
    // that happens to be called Agentio (cd /home/me/Agentio && cat $F).
    const names = /agentio(?=[.*?[{$])|\$\{?\w*\}?\.?config\.json/i.test(cmd.replace(/["'\\]/g, ''));
    const configs = [L.real(ctx.root) + '/' + NAME, cwd + '/' + NAME].filter((c) => fs.existsSync(c)); // a delete counts only where the file is
    // A folder write counts only when it can delete or replace the file itself: rm -r / git rm -r of a folder that holds it, or a glob
    // whose last name matches it. Writes into the folder (cp x ., tar -x, git restore ., prettier --write .) leave its keys to the
    // result check (guards/rules-off.js).
    const holds = (it) => configs.some((c) => W.reaches(it, c)) || (!it.glob && fs.existsSync(it.abs + '/' + NAME));
    const deletes = (it) => it.rm || it.gitSub === 'rm';
    const globHit = (it) => it.glob && [L.real(ctx.root) + '/' + NAME, cwd + '/' + NAME].some((c) => W.reaches(it, c)) && M.segMatch(it.glob[it.glob.length - 1], NAME, L.nocase());
    const hit = items.some((it) => (it.kind === 'unsure' && names) || (it.kind === 'path' && (L.lower(path.basename(it.abs || '')) === NAME
      || (it.folder && (globHit(it) || (deletes(it) && holds(it)))))));
    return hit ? { block: 'this shell command may write ' + NAME + ', and the guard cannot tell whether it switches a rule off (' + WHY + '). Change other keys with the Edit tool.' } : null;
  },
};
