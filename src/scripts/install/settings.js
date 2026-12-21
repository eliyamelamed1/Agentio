'use strict';
// The installer's settings work: the core hook into <repo>/.claude/settings.json (an older layout's handlers are replaced in place),
// and taking it out again.
const path = require('path');
const { ROOT, U, fwd, REPO_CLAUDE, hookDir, die } = require('./util');

function readRepoSettings(repo) {
  const file = path.join(repo, '.claude', 'settings.json');
  const r = U.readSettings(file);
  if (r.error) die(r.error + ' Nothing was changed. Fix it first, or add the block from "node install.js --print" by hand.');
  return Object.assign({ file }, r);
}
/** The hooks into the repo's settings (rs read before anything was copied). Returns the lines to print. */
function wire(repo, rs) {
  const lines = [];
  U.put(rs.s, U.wanted(hookDir(repo)));
  const kitItself = path.resolve(repo) === ROOT; // its settings.json is in git: no backup beside it
  lines.push(U.save(rs.file, rs.s, rs.raw, kitItself) ? 'Hook added to .claude/settings.json: core/hook.js on the prompt and on tool calls' + (kitItself ? '' : ' (first original kept as settings.json.before-agentio)') + '.' : 'Hook already in .claude/settings.json.');
  for (const f of ['settings.json', 'settings.local.json']) {
    const r = U.readSettings(path.join(repo, '.claude', f));
    if (!r.error && r.s.disableAllHooks === true) lines.push('NOT FIXED: .claude/' + f + ' has "disableAllHooks": true, so no hook runs. You set it; delete that line by hand to turn the hook on.');
  }
  return lines;
}
function removeRepo(repo) {
  const r = readRepoSettings(repo);
  if (r.raw === null) console.log('No .claude/settings.json in ' + fwd(repo) + ': no hooks to remove.');
  else {
    const n = U.strip(r.s, (cmd) => U.OURS.test(cmd));
    U.save(r.file, r.s, r.raw);
    console.log('Removed ' + n + ' Agentio hook(s) from .claude/settings.json. Files were left in place.');
  }
}
const printBlock = (repo) => JSON.stringify({ hooks: Object.fromEntries(Object.entries(U.wanted(repo ? hookDir(repo) : REPO_CLAUDE + '/core')).map(([k, v]) => [k, [v]])) }, null, 2);
module.exports = { readRepoSettings, wire, removeRepo, printBlock };
