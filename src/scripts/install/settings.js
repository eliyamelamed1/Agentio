'use strict';
// The installer's settings work: our hooks into <repo>/.claude/settings.json (one launcher per event; an older layout's three
// commands are replaced in place), the cloud setup script, taking our hooks out, old ~/.claude hooks, and a real git pre-push hook.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const { ROOT, KIT, U, fwd, REPO_CLAUDE, die } = require('./util');
const P = require(path.join(KIT, 'hooks', 'agentio-packs.js'));

function readRepoSettings(repo) {
  const file = path.join(repo, '.claude', 'settings.json');
  const r = U.readSettings(file);
  if (r.error) die(r.error + ' Nothing was changed. Fix it first, or add the block from "node install.js --print" by hand.');
  return Object.assign({ file }, r);
}
/** Old installs put the flow hooks in ~/.claude. Left there they would fire a second time, so only those handlers come out. */
function removeOldGlobal() {
  const file = path.join(os.homedir(), '.claude', 'settings.json');
  const r = U.readSettings(file);
  if (r.error) { console.log('Note: could not check ' + fwd(file) + ' for old flow hooks (' + r.error + ')'); return 0; }
  const old = fwd(path.join(os.homedir(), '.claude', 'hooks')).toLowerCase() + '/flow-';
  const n = U.strip(r.s, (cmd) => fwd(cmd).toLowerCase().includes(old) && U.OURS.test(cmd));
  if (n) U.save(file, r.s, r.raw);
  return n;
}
/** The hooks into the repo's settings (rs read before anything was copied). Returns the lines to print. */
function wire(repo, rs) {
  const lines = [];
  U.put(rs.s, U.wanted(REPO_CLAUDE));
  const kitItself = fwd(path.resolve(repo)).toLowerCase() === fwd(ROOT).toLowerCase(); // its settings.json is in git: no backup beside it
  lines.push(U.save(rs.file, rs.s, rs.raw, kitItself) ? 'Hooks added to .claude/settings.json: one launcher per event' + (kitItself ? '' : ' (first original kept as settings.json.before-agentio)') + '.' : 'Hooks already in .claude/settings.json.');
  for (const f of ['settings.json', 'settings.local.json']) {
    const r = U.readSettings(path.join(repo, '.claude', f));
    if (!r.error && r.s.disableAllHooks === true) lines.push('NOT FIXED: .claude/' + f + ' has "disableAllHooks": true, so no hook runs. You set it; delete that line by hand to turn the hooks on.');
  }
  const n = removeOldGlobal();
  if (n) lines.push('Removed ' + n + ' old flow hook(s) from ~/.claude/settings.json so nothing fires twice. Old files in ~/.claude were left in place.');
  const sl = statusLine(repo); if (sl) lines.push(sl);
  return lines;
}
/** The flow's phase list in the status line ("1 Interview ✅ · [2 Plan] ..."). It belongs in the USER settings (a status line is
 *  per user), which the installer never edits: one line says what to set, until a status line naming flow-statusline.js is there. */
function statusLineCommand(repo) { return 'node "' + fwd(path.join(repo, '.claude', 'hooks', 'flow-statusline.js')) + '"'; }
function statusLine(repo) {
  const r = U.readSettings(path.join(os.homedir(), '.claude', 'settings.json'));
  const have = !r.error && r.s.statusLine;
  if (have && typeof have.command === 'string' && have.command.includes('flow-statusline.js')) return null;
  return 'Status line (the flow phases, 1 Interview ✅ · [2 Plan] ...): in ~/.claude/settings.json set "statusLine": { "type": "command", "command": ' + JSON.stringify(statusLineCommand(repo) + (have ? ' --then "<your command>"' : '')) + ' }';
}
/* Project packs in a cloud home (decision 0017): which projects its setup script clones. */
/** "projects" in the home's agentio.config.json, checked: [{ name, repo, branch }] or { error }. Only https URLs and plain names and
 *  branches, so each goes into the cloud setup script as it is. No secrets: a token in a URL is refused. */
function configProjects(c) {
  const list_ = c && c.projects; if (list_ === undefined || list_ === null) return [];
  if (!Array.isArray(list_)) return { error: '"projects" in agentio.config.json is not a list' };
  const out = [];
  for (const x of list_) {
    if (!x || typeof x !== 'object') return { error: '"projects" in agentio.config.json holds an entry that is not an object' };
    if (typeof x.name !== 'string' || !P.NAME.test(x.name) || /^home$/.test(x.name)) return { error: '"projects": name ' + JSON.stringify(x.name) + ' is not lower-case letters, digits and single hyphens (or is "home")' };
    if (typeof x.repo !== 'string' || !/^https:\/\/[A-Za-z0-9.-]+(:\d+)?\/[A-Za-z0-9._~\/-]+$/.test(x.repo)) return { error: '"projects": repo of ' + x.name + ' must be a plain https URL (no user, token or query)' };
    if (x.branch !== undefined && x.branch !== null && (typeof x.branch !== 'string' || !/^[A-Za-z0-9._\/-]+$/.test(x.branch) || x.branch.startsWith('-'))) return { error: '"projects": branch of ' + x.name + ' is not a plain branch name' };
    out.push({ name: x.name, repo: x.repo, branch: x.branch || null });
  }
  return out;
}
/** The cloud setup script's lines that clone each listed project when it is missing (a failed clone is said, not fatal). */
const cloneLines = (projects) => projects.map((x) => '[ -e "$ROOT/projects/' + x.name + '" ] || git clone ' + (x.branch ? '--branch ' + x.branch + ' ' : '') + '"' + x.repo + '" "$ROOT/projects/' + x.name + '" || echo "Agentio: could not clone ' + x.name + ' (' + x.repo + '); its pack is skipped."');
/** The projects a cloud home clones ("projects" in its agentio.config.json), checked before anything is written. */
function cloudProjects(repo) {
  const r = U.readSettings(path.join(repo, 'agentio.config.json')); const list = configProjects(r.error ? {} : r.s);
  if (list.error) die(list.error + '. Nothing was changed.');
  return list;
}
/** Cloud sessions ignore a repo's hooks: a setup script adds them to the user settings, pointing at this repo copy. A home's script
 *  also clones the projects its config lists (when missing) and installs their packs, project hooks into the user settings too. */
function cloudScript(repo, projects) {
  const sh = path.join(repo, '.claude', 'agentio-cloud-setup.sh');
  const home = Array.isArray(projects);
  const tail = home ? ['ROOT="$(cd "$HERE/.." && pwd)"'].concat(cloneLines(projects), ['node "$HERE/hooks/agentio-user-hooks.js"', 'node "$HERE/hooks/agentio-packs.js" --user "$ROOT"']) : ['exec node "$HERE/hooks/agentio-user-hooks.js"'];
  fs.writeFileSync(sh, '#!/bin/sh\n# Agentio cloud setup. Cloud sessions ignore hooks in a repo\'s settings.json, so this adds them to the user settings,\n# pointing at this repo copy (.claude/guards/launch.js, one command per event). Run it from the cloud environment\'s setup step.\n' + (home ? '# A home: it also clones the projects agentio.config.json lists under "projects" and installs their packs (decision 0017).\n' : '') + '# Safe to run again.\nset -e\nHERE="$(cd "$(dirname "$0")" && pwd)"\n' + tail.join('\n') + '\n', { mode: 0o755 });
  fs.chmodSync(sh, 0o755);
  return ['No hooks were added to the repo settings.', 'Cloud setup: add this one line to the environment\'s setup script (run from the repo root):', '  sh .claude/agentio-cloud-setup.sh'];
}
function removeRepo(repo) {
  const r = readRepoSettings(repo);
  if (r.raw === null) console.log('No .claude/settings.json in ' + fwd(repo) + ': no hooks to remove.');
  else {
    const n = U.strip(r.s, (cmd) => U.OURS.test(cmd));
    U.save(r.file, r.s, r.raw);
    console.log('Removed ' + n + ' Agentio hook(s) from .claude/settings.json. Files were left in place.');
  }
  // A home's project packs are copies and merged hooks of ours: they go (decision 0017).
  const cfg = U.readSettings(path.join(repo, 'agentio.config.json'));
  if (!cfg.error && cfg.s.home === true) { const lines = P.remove(repo, path.join(repo, '.claude', 'settings.local.json')); if (lines.length) console.log(lines.join('\n')); }
}
const GIT_HOOK_MARK = '# agentio pre-push gate';
/** A real git pre-push hook that runs the same gate as the PreToolUse rule (guards/prepush.js). Never overwrites a hook that is not ours. */
function gitHook(repo) {
  const r = cp.spawnSync('git', ['rev-parse', '--git-path', 'hooks'], { cwd: repo, encoding: 'utf8' });
  if (r.status !== 0) die(fwd(repo) + ' is not a git repository. Nothing was changed.');
  const dir = path.resolve(repo, r.stdout.trim()); const file = path.join(dir, 'pre-push');
  const own = path.join(repo, '.claude', 'guards', 'prepush.js'); const gate = fwd(fs.existsSync(own) ? own : path.join(ROOT, 'src', 'guards', 'prepush.js'));
  const text = '#!/bin/sh\n' + GIT_HOOK_MARK + ' (node install.js --git-hook): the push waits for this project\'s test, typecheck and lint.\nexec node "' + gate + '" --git-hook "$@"\n';
  if (fs.existsSync(file) && !fs.readFileSync(file, 'utf8').includes(GIT_HOOK_MARK))
    die(fwd(file) + ' already has a pre-push hook that is not ours. Nothing was changed. To run the gate too, add this line to it:\n  node "' + gate + '" --git-hook || exit 1');
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, text); fs.chmodSync(file, 0o755);
  console.log('Installed the pre-push hook ' + fwd(file) + ': a push waits for the project\'s checks (' + gate + ').');
}
const printBlock = () => JSON.stringify({ hooks: Object.fromEntries(Object.entries(U.wanted(REPO_CLAUDE)).map(([k, v]) => [k, [v]])) }, null, 2);
module.exports = { readRepoSettings, wire, statusLine, statusLineCommand, cloudScript, cloudProjects, configProjects, cloneLines, removeRepo, gitHook, printBlock };
