#!/usr/bin/env node
'use strict';
// Agentio installer. Offline, no dependencies, Node 18+. Safe to run again. The work is split by concern in scripts/install/:
// copy.js (the kit's files, guides, roles), settings.js (hooks, cloud script, git hook), check.js (--check), chat.js (--chat).
//   node install.js <repo>          kit into <repo>/.claude/ and one launcher per event into <repo>/.claude/settings.json
//   node install.js --cloud <repo>  same files, hooks go to the USER settings through a setup script (cloud sessions ignore a repo's hooks)
//   node install.js --chat <dir>    chat pack for Claude app conversations (no hooks there)
//   node install.js --home [dir]    a home repo: kit + hooks in <dir> (default: this kit's own folder), projects/ beside it
//   node install.js --home --check  exit 1 when the committed .claude/ copy differs from the sources (so it never drifts)
//   node install.js --check <repo>  the same for a repo install (both also print the always-loaded total vs its budget)
//   node install.js --remove <repo> take our hooks out of the repo's settings.json (files stay); a home's project packs go too
//   (a home also gets each project's pack: copies of its skills and agents, its hooks in settings.local.json; workflow/hooks/agentio-packs.js)
//   node install.js --git-hook <repo>  a real git pre-push hook that runs the pre-push gate (guards/prepush.js)
//   node install.js --print         print the hooks block
//   node install.js --doctor [dir]  one line per check (installed, wired, same as the sources, runs here, seen in a real session)
const fs = require('fs'); const path = require('path');
const { fwd, die } = require('./src/scripts/install/util');
const C = require('./src/scripts/install/copy'); const S = require('./src/scripts/install/settings');
const P = require('./src/workflow/hooks/agentio-packs.js'); // project packs: projects/<name>/.claude skills, agents and hooks (decision 0017)
const USAGE = `Agentio installer

  node install.js <repo>            install the kit into <repo>/.claude/ and its launcher (one command per event) into <repo>/.claude/settings.json
  node install.js --cloud <repo>    same files, but no hooks in the repo; writes .claude/agentio-cloud-setup.sh for the cloud environment's setup step
  node install.js --home [dir]      a home repo: open Claude Code there, projects live in <dir>/projects/<name>/ (dir: this kit's folder by default; add --cloud for cloud sessions)
                                    each project's skills and agents are copied in as <name>-<skill>, its hooks go to .claude/settings.local.json (workflow/INSTALL.md, Project packs)
  node install.js --home --check [dir]  exit 1 and list the files when <dir>/.claude/ differs from the kit sources
  node install.js --check <repo>    the same for a repo install; both print the always-loaded total against its budget
  node install.js --chat <out-dir>  build flow-chat.skill and PROJECT-RULES.template.md for Claude app chats
  node install.js --remove <repo>   take our hooks out of <repo>/.claude/settings.json (files stay)
  node install.js --git-hook <repo> add a git pre-push hook that runs the project's checks before a push (an existing hook is never overwritten)
  node install.js --print           print the hooks block
  node install.js --doctor [dir]    check the install in 5 seconds: one line per check with its fix (dir: this kit's folder by default)
  node install.js --help            this text

The guides in guides/ are installed as skills in <target>/.claude/skills/<guide>/, the roles in team/roles/ as agents in <target>/.claude/agents/:\na repo gets them filled in with its agentio.config.json, a home keeps the {{config.*}} values in. Your own skills and agents with the same name are kept.
Other people's skills (vendor/, see vendor/README.md) come only as the flow calls them; any other installs as <target>/.claude/skills/<name>/ when agentio.config.json lists it: "vendor": ["task-observer", "grill-me"].
Safe to run again: your own hooks and settings stay, the config file and LESSONS.md are never overwritten.`;

function repoArg(p) {
  if (!p) die('Give the path of the repo.\n\n' + USAGE);
  const repo = path.resolve(p);
  if (!fs.existsSync(repo) || !fs.statSync(repo).isDirectory()) die('Not a folder: ' + repo + '. Nothing was installed.');
  return repo;
}
function installRepo(repo, cloud, home) {
  const rs = cloud ? null : S.readRepoSettings(repo); // checked before anything is copied
  if (home) C.readConfig(repo); // so is the home's config
  const local = home && !cloud ? path.join(repo, '.claude', 'settings.local.json') : null; // where a home's project hooks go
  const projects = home && cloud ? S.cloudProjects(repo) : []; // and the projects the cloud setup clones
  if (local) { const v = P.validate(local); if (v.error) die(v.error + ' Nothing was changed. Fix it first.'); }
  const outs = C.managedOutputs(repo, home); // and the guides and roles: a bad config or a bad token stops the install before the first copy
  const madeConfig = C.copyKit(repo);
  const { kept, removed, retired } = C.writeManaged(repo, outs);
  if (home) C.markHome(repo);
  // The review depth the kit came with (checklist ids per reviewer file), out of the repo: a flow may not close with fewer (flow-pace.js).
  require('./src/workflow/hooks/flow-pace.js').writeBaseline(require('./src/workflow/hooks/flow-lib.js'), fwd(repo));
  const count = (set) => Array.from(new Set(Object.keys(outs[set]).map(C.SETS[set].name))).length - kept[set].length;
  const lines = kept.guides.map(C.SETS.guides.kept).concat(kept.vendor.map(C.SETS.vendor.kept), kept.agents.map(C.SETS.agents.kept), C.removedLines(removed), C.retiredLines(retired), ['Installed into ' + fwd(repo) + '/.claude/ (hooks, guards, skill, vendor, ' + count('guides') + ' guides as skills, ' + count('agents') + ' roles as agents' + (count('vendor') ? ', ' + count('vendor') + ' vendored skill' + (count('vendor') === 1 ? '' : 's') + ' you asked for' : '') + ').', madeConfig ? 'Created agentio.config.json: fill in your commands.' : 'Kept your agentio.config.json.']);
  if (home) lines.push('Home repo: open Claude Code in ' + fwd(repo) + ' and put projects in projects/<name>/ (git clone <url> projects/<name>).', ...P.install(repo, local), 'A project\'s rules always on: add the line @projects/<name>/AGENTS.md to the home\'s CLAUDE.md (optional; it loads on every turn).');
  if (cloud) lines.push(...S.cloudScript(repo, projects));
  else lines.push(...S.wire(repo, rs), 'Commit .claude/ and agentio.config.json with your code. Restart Claude Code.');
  const budget = require('./src/scripts/install/check').budgetLine(repo); if (/^Warning/.test(budget)) lines.push(budget); // over budget: said at the end, where it is read
  if (home) lines.push(...require('./src/scripts/install/check').packLines(repo).filter((l) => /^Warning/.test(l))); // kit + project packs over it too
  console.log(lines.join('\n'));
}
function check(home, pos) {
  const K = require('./src/scripts/install/check');
  const dir = repoArg(home ? pos[0] || __dirname : pos[0]); const notes = [];
  // The wrong mode says so in one line instead of listing every file that differs.
  const mode = K.modeMismatch(dir, home); if (mode) die(mode);
  const problems = K.checkHome(dir, notes, home);
  console.log([K.budgetLine(dir)].concat(home ? K.packLines(dir) : [], K.contextLines(dir)).join('\n')); // a warning at most, never the reason for exit 1
  // Each line says its own fix: --home repairs files, hooks, matchers and timeouts; a disableAllHooks is the user's to remove by hand.
  const byHand = problems.every((p) => /^disable/.test(p));
  const fix = 'node install.js ' + (home ? '--home' + (pos[0] ? ' ' + pos[0] : '') : pos[0]);
  if (problems.length) die((byHand ? 'The hooks are switched off in ' + fwd(dir) + '/.claude/ (' + fix + ' does not change that):' : 'The kit in ' + fwd(dir) + '/.claude/ is not as installed. Run: ' + fix + ' (fixes everything below except a disableAllHooks):') + '\n  ' + problems.join('\n  '));
  console.log(notes.concat('The kit copy in ' + fwd(dir) + '/.claude/ matches the sources.').join('\n'));
}

const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--')); const pos = args.filter((a) => !a.startsWith('--'));
const known = ['--cloud', '--chat', '--remove', '--print', '--help', '--home', '--check', '--git-hook', '--doctor'];
if (flags.some((f) => !known.includes(f))) die('Unknown option: ' + flags.find((f) => !known.includes(f)) + '\n\n' + USAGE);
// One mode per run. A mixed line (--check --remove) would run the first mode the code tests, which may not be the one meant.
const modes = flags.filter((f) => ['--remove', '--print', '--chat', '--check', '--help', '--git-hook', '--doctor'].includes(f)); const target = flags.filter((f) => f === '--home' || f === '--cloud');
if (modes.length > 1 || (modes.length && target.length && !(modes[0] === '--check' && target.length === 1 && target[0] === '--home')))
  die('These options cannot be combined: ' + flags.join(' ') + '. Nothing was changed.\n\n' + USAGE);
if (!args.length || flags.includes('--help')) console.log(USAGE);
else if (flags.includes('--print')) console.log(S.printBlock());
else if (flags.includes('--doctor')) { const lines = require('./src/scripts/install/doctor').run(repoArg(pos[0] || __dirname)); console.log(lines.join('\n')); process.exitCode = lines.some((l) => l.startsWith('✗')) ? 1 : 0; }
else if (flags.includes('--chat')) require('./src/scripts/install/chat').buildChat(pos[0], USAGE);
else if (flags.includes('--remove')) S.removeRepo(repoArg(pos[0]));
else if (flags.includes('--git-hook')) S.gitHook(repoArg(pos[0]));
else if (flags.includes('--check')) check(flags.includes('--home'), pos);
else if (flags.includes('--home')) installRepo(repoArg(pos[0] || __dirname), flags.includes('--cloud'), true);
else installRepo(repoArg(pos[0]), flags.includes('--cloud'));
