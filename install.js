#!/usr/bin/env node
'use strict';
// Agentio installer. Offline, no dependencies, Node 18+. Safe to run again. The work is split by concern in scripts/install/:
// copy.js (the kit's files, guides, roles), settings.js (the hook), check.js (--check), doctor.js (--doctor).
//   node install.js <repo>          kit into <repo>/.claude/ and the core hook into <repo>/.claude/settings.json
//   node install.js --home [dir]    a home repo: kit + hook in <dir> (default: this kit's own folder), projects/ beside it
//   node install.js --home --check  exit 1 when the committed .claude/ copy differs from the sources (so it never drifts)
//   node install.js --check <repo>  the same for a repo install (both also print the always-loaded total vs its budget)
//   node install.js --remove <repo> take our hook out of the repo's settings.json (files stay)
//   node install.js --print         print the hooks block
//   node install.js --doctor [dir]  one line per check (installed, wired, same as the sources, runs here)
const fs = require('fs'); const path = require('path');
const { fwd, die } = require('./src/scripts/install/util');
const C = require('./src/scripts/install/copy'); const S = require('./src/scripts/install/settings');
const USAGE = `Agentio installer

  node install.js <repo>            install the kit into <repo>/.claude/ and its hook (core/hook.js) into <repo>/.claude/settings.json
  node install.js --home [dir]      a home repo: open Claude Code there, projects live in <dir>/projects/<name>/ (dir: this kit's folder by default)
  node install.js --home --check [dir]  exit 1 and list the files when <dir>/.claude/ differs from the kit sources
  node install.js --check <repo>    the same for a repo install; both print the always-loaded total against its budget
  node install.js --remove <repo>   take our hook out of <repo>/.claude/settings.json (files stay)
  node install.js --print           print the hooks block
  node install.js --doctor [dir]    check the install in 5 seconds: one line per check with its fix (dir: this kit's folder by default)
  node install.js --help            this text

The guides in guides/ are installed as skills in <target>/.claude/skills/<guide>/, the roles in team/roles/ as agents in <target>/.claude/agents/:\na repo gets them filled in with its agentio.config.json, a home keeps the {{config.*}} values in. Your own skills and agents with the same name are kept.
Other people's skills (vendor/, see vendor/README.md) install as <target>/.claude/skills/<name>/ when agentio.config.json lists them: "vendor": ["task-observer", "grill-me"].
Safe to run again: your own hooks and settings stay, the config file is never overwritten.`;

function repoArg(p) {
  if (!p) die('Give the path of the repo.\n\n' + USAGE);
  const repo = path.resolve(p);
  if (!fs.existsSync(repo) || !fs.statSync(repo).isDirectory()) die('Not a folder: ' + repo + '. Nothing was installed.');
  return repo;
}
function installRepo(repo, home) {
  const rs = S.readRepoSettings(repo); // checked before anything is copied
  if (home) C.readConfig(repo); // so is the home's config
  const outs = C.managedOutputs(repo, home); // and the guides and roles: a bad config or a bad token stops the install before the first copy
  const madeConfig = C.copyKit(repo);
  const { kept, removed, retired } = C.writeManaged(repo, outs);
  if (home) C.markHome(repo);
  const count = (set) => Array.from(new Set(Object.keys(outs[set]).map(C.SETS[set].name))).length - kept[set].length;
  const lines = kept.guides.map(C.SETS.guides.kept).concat(kept.vendor.map(C.SETS.vendor.kept), kept.agents.map(C.SETS.agents.kept), C.removedLines(removed), C.retiredLines(retired), ['Installed into ' + fwd(repo) + '/.claude/ (core hook, flow skill, ' + count('guides') + ' guides as skills, ' + count('agents') + ' roles as agents' + (count('vendor') ? ', ' + count('vendor') + ' vendored skill' + (count('vendor') === 1 ? '' : 's') + ' you asked for' : '') + ').', madeConfig ? 'Created agentio.config.json: fill in your commands.' : 'Kept your agentio.config.json.']);
  if (home) lines.push('Home repo: open Claude Code in ' + fwd(repo) + ' and put projects in projects/<name>/ (git clone <url> projects/<name>).');
  lines.push(...S.wire(repo, rs), 'Commit .claude/ and agentio.config.json with your code. Restart Claude Code.');
  const budget = require('./src/scripts/install/check').budgetLine(repo); if (/^Warning/.test(budget)) lines.push(budget); // over budget: said at the end, where it is read
  console.log(lines.join('\n'));
}
function check(home, pos) {
  const K = require('./src/scripts/install/check');
  const dir = repoArg(home ? pos[0] || __dirname : pos[0]); const notes = [];
  // The wrong mode says so in one line instead of listing every file that differs.
  const mode = K.modeMismatch(dir, home); if (mode) die(mode);
  const problems = K.checkHome(dir, notes, home);
  console.log(K.budgetLine(dir)); // a warning at most, never the reason for exit 1
  // Each line says its own fix: --home repairs files, hooks, matchers and timeouts; a disableAllHooks is the user's to remove by hand.
  const byHand = problems.every((p) => /^disable/.test(p));
  const fix = 'node install.js ' + (home ? '--home' + (pos[0] ? ' ' + pos[0] : '') : pos[0]);
  if (problems.length) die((byHand ? 'The hooks are switched off in ' + fwd(dir) + '/.claude/ (' + fix + ' does not change that):' : 'The kit in ' + fwd(dir) + '/.claude/ is not as installed. Run: ' + fix + ' (fixes everything below except a disableAllHooks):') + '\n  ' + problems.join('\n  '));
  console.log(notes.concat('The kit copy in ' + fwd(dir) + '/.claude/ matches the sources.').join('\n'));
}

const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--')); const pos = args.filter((a) => !a.startsWith('--'));
const known = ['--remove', '--print', '--help', '--home', '--check', '--doctor'];
if (flags.some((f) => !known.includes(f))) die('Unknown option: ' + flags.find((f) => !known.includes(f)) + '\n\n' + USAGE);
// One mode per run. A mixed line (--check --remove) would run the first mode the code tests, which may not be the one meant.
const modes = flags.filter((f) => ['--remove', '--print', '--check', '--help', '--doctor'].includes(f)); const target = flags.filter((f) => f === '--home');
if (modes.length > 1 || (modes.length && target.length && !(modes[0] === '--check' && target.length === 1)))
  die('These options cannot be combined: ' + flags.join(' ') + '. Nothing was changed.\n\n' + USAGE);
if (!args.length || flags.includes('--help')) console.log(USAGE);
else if (flags.includes('--print')) console.log(S.printBlock());
else if (flags.includes('--doctor')) { const lines = require('./src/scripts/install/doctor').run(repoArg(pos[0] || __dirname)); console.log(lines.join('\n')); process.exitCode = lines.some((l) => l.startsWith('✗')) ? 1 : 0; }
else if (flags.includes('--remove')) S.removeRepo(repoArg(pos[0]));
else if (flags.includes('--check')) check(flags.includes('--home'), pos);
else if (flags.includes('--home')) installRepo(repoArg(pos[0] || __dirname), true);
else installRepo(repoArg(pos[0]), false);
