#!/usr/bin/env node
'use strict';
// PreToolUse hook for Edit, Write, MultiEdit, NotebookEdit, Bash and PowerShell.
// Exit 2 blocks the tool call; the text on stderr is shown to the agent as the reason.
// flow-walk.js turns a command into the paths it may write. Two passes then run:
//  1. once, while any flow is open: the kit (hooks, settings, state, the installer and its sources) and writes the guard cannot read.
//     Those reach every project, so they are blocked from anywhere.
//  2. per project with an open flow (in a home: each one, seeing only its own files): that project's phase and task rules.
const fs = require('fs');
const path = require('path');
const L = require('./flow-lib');
const H = require('./flow-home');
const W = require('./flow-walk');
const M = require('./flow-match');
const S = require('./flow-seal'); const U = require('./flow-unlock'); // a locked test opens for one signed fix (STATE unlock)
const PK = require('./agentio-packs-lib'); // a home's project packs: their manifest, copies, hooks and hook scripts are locked like the kit
const RL = require('./flow-roles'); const WIT = require('./flow-witness'); // where agents load from; prompt-scheduling tools
const LG = require('./flow-loose-guard'); // the loose way: past a rule that only slows the work, the call goes through and is recorded
class Blocked { constructor(text) { this.text = text; } }
const block = (why) => { throw new Blocked('[flow-guard] Blocked: ' + why + '\nWay on: the Edit or Write tool on a file of the current task, or a STATE command. If this block looks wrong, note it in .flow/LATER.md and go on; the final approval shows it.\n'); };
/** Who wrote what, for "who wrote it does not review it" (guards/independence.js). */
const record = (written, input) => { if (written && written.length) L.guard('independence').record(written, input); };
// The evals' scripts and baseline are locked like them: the retro gate and the scores must not be edited to pass; the cases stay editable.
// The kit's sources in a home: install.js copies them over the live hooks, so they are as live as the hooks (the independence guard and the model table too; the role .md files stay editable). guides/lib.js is loaded by install.js; the facts scan and its allowlist decide what may ship, so they are locked too; the guides' own .md text stays editable.
const KIT_SOURCE = /^(src\/(workflow\/.+|vendor\/.+|factory\/(.+\.js|templates\/.+)|evals\/([^/]+\.js|baseline\.json)|scripts\/install\/.+\.js|scripts\/guide(-html)?\.js|guides\/lib\.js|scripts\/facts-(scan\.js|allow\.json)|guards\/.+\.js|team\/(lib\.js|models\.json|roles\.json))|install\.js|run-tests\.js)$/;
/** One PreToolUse call: { block: text } or { written } (the writes the independence guard records). Run alone, the file records them at
 *  once; the launcher (guards/launch.js) passes record: false and records them only after every rule let the call through.
 *  Fail closed: a guard that crashes blocks (Claude Code lets a call through on any exit but 2). */
function run(input, opts) {
  LG.take(); // the loose way's records (flow-loose-guard.js): saved only when nothing blocks the call, by the launcher's commit or here
  try { const written = main(input || {}); const loose = LG.take(); if (!opts || opts.record !== false) { record(written, input); LG.commit(loose); } return { written, loose }; } catch (e) {
    LG.take(); if (e instanceof Blocked) return { block: e.text };
    try { block('the guard could not read this command (' + String((e && e.message) || e).slice(0, 120) + '), so it does not run while a flow is open.'); } catch (b) { return { block: b.text }; }
  }
}
module.exports = { run, record, KIT_SOURCE };
if (require.main === module) { const r = run(L.readStdin()); if (r.block) { process.stderr.write(r.block); process.exit(2); } }

function main(input) {
const root = L.topDir(input); // the folder Claude Code opened, not the worktree a cwd is in (L.projectDir): its flows guard its own files from any folder
const homeRepo = H.isHome(root) ? root : null;
const tool = input.tool_name || '';
const ti = input.tool_input || {};
const home = L.real(L.home());
// The repo (or home) whose hooks are running: <kit>/.claude/hooks or <kit>/workflow/hooks. Its scripts are trusted and, while a flow is open, locked.
const RUNNING_KIT = L.real(L.norm(L.kitRoot(__dirname)));
const startDir = L.real(L.clean(path.resolve(root, L.norm(input.cwd || root))));
// The kit inside a project (.claude/ and agentio.config.json). The agent never edits it while that project's flow is open.
const KIT_IN_PROJECT = /^(\.claude\/hooks\/(flow-[^/]*\.js|agentio-(user-hooks|packs(-run|-lib)?)\.js|independence\.js)|\.claude\/guards\/.+\.js|\.claude\/factory\/.+|\.claude\/team\/(lib\.js|models\.json|roles\.json)|\.claude\/settings(\.local)?\.json|\.claude\/skills\/flow\/(build-page\.js|modules-svg\.js|overview-template\.html|parts\/.+)|agentio\.config\.json|\.claude\/agentio-cloud-setup\.sh|\.claude\/agents\/[^/]+\.md|\.claude\/agentio-installed\.json)$/; // agents: the supervisor's role (flow-supervisor.js)
// KIT_SOURCE (the kit's sources in a home) is at the top of this file: flow-home.js reads it too.
// The skill's own text (SKILL.md, LESSONS.md ...) stays editable in every phase: the retro improves it. Its source too.
const SKILL_TEXT = /^(\.claude|src\/workflow)\/skills\/flow\/[^/]+\.md$/i;
// The real state is outside the repo; the message names it, and the one command only the user can type (flow-turn handles it).
const CORRUPT = (dir, name) => L.damaged(dir, name, !!homeRepo);

// ---- which flows are open ----
const flows = [];
if (!homeRepo) {
  const state = L.readState(root);
  if (state && state.corrupt) block(CORRUPT(root, path.basename(root)));
  if (L.isOn(state)) flows.push({ dir: root, state });
} else {
  for (const dir of H.projects(homeRepo)) {
    const state = L.readState(dir);
    // A damaged state locks only its own project: it is checked as a flow where no project file may change.
    if (state && state.corrupt) flows.push({ dir, corrupt: CORRUPT(dir, H.nameOf(homeRepo, dir)), state: { active: true, type: 'feature', phase: 'questions', approvals: {}, tasks: [] } });
    else if (L.isOn(state)) flows.push({ dir, state });
  }
}
// A worktree is its own project (decisions/0021): its own open flow guards its files; read for the one the call comes from and each it writes into.
const seenWt = new Set(); const worktreeFlows = (abs) => flows.push(...H.worktreeFlows(root, abs, seenWt)); worktreeFlows(startDir);
// A prompt scheduled into the session (CronCreate, ScheduleWakeup, a trigger or send-later tool) arrives as a prompt with no mark of its
// own: while a flow is open it could pass for the user's message. Blocked then; any other use is remembered (flow-witness.js).
if (WIT.SCHEDULE.test(tool)) { if (flows.length) block('this schedules a prompt into Claude Code (' + tool + '), and while a flow is open (' + flows.map((f) => path.basename(f.dir)).join(', ') + ') a scheduled prompt could pass for the user\'s own message. Instead, run the work in this session in the background (run_in_background, or Monitor), or note the schedule in .flow/LATER.md for after the flow.'); WIT.markScheduled(input); return []; }
// ---- what this call writes ----
// A command under a missing or unknown tool name is still read as a shell command (both readings in full): fail closed, never skipped.
const shell = tool === 'Bash' || tool === 'PowerShell' || (typeof ti.command === 'string' && !ti.file_path && !ti.notebook_path);
W.hookDirs.push(root + '/.claude/hooks', root + '/src/workflow/hooks', root + '/.claude/guards', root + '/src/guards');
// A script file the guard reads before it runs (flow-walk scriptRun): the kit's own scripts are trusted, the rest are read.
// Trusted where they live: under the project root, and under the kit these hooks run from. The session can start above the kit repo
// (CLAUDE_PROJECT_DIR one folder above it), or in another repo with no kit of its own: the flow hook still prints this kit's flow-state.js.
const kitTrust = (base, abs) => { const r = L.rel(L.real(base), abs); return r !== null && (KIT_IN_PROJECT.test(r) || (H.isHome(base) || fs.existsSync(base + '/src/workflow/hooks/flow-lib.js')) && KIT_SOURCE.test(r) && require('./flow-script').kitSourceOk(base, abs, r)); }; // a changed source that reaches the records is read
W.trusted.push((abs) => kitTrust(root, abs) || kitTrust(RUNNING_KIT, abs));
W.trusted.push((abs) => require('./flow-script').worktreeKitScript(root, abs, (r) => KIT_IN_PROJECT.test(r) || KIT_SOURCE.test(r)), (abs, args) => require('./flow-script').kitScript(root, abs, args), (abs, args) => require('./flow-script').kitCloneScript(root, abs, args));
let items;
try {
  items = shell ? W.walkFor(tool, ti.command, startDir, home) : ti.file_path || ti.notebook_path ? [W.fileTarget(ti.file_path || ti.notebook_path, startDir, home)] : [];
} catch (e) { if (!flows.length) return []; throw e; }
for (const it of items) if (it.kind === 'path' && it.abs) worktreeFlows(it.abs);
// Always, flow open or not: a kit hook run by hand reads a fake prompt, so it could approve, "kit ok", "seal ok" or reset.
const hookRun = items.find((it) => it.kind === 'hookrun'); const scriptRun = items.find((it) => it.kind === 'scriptrun');
if (scriptRun && scriptRun.why.endsWith(require('./flow-script').ONCE_COMMITTED)) block('this runs a script that reaches the kit (' + scriptRun.why + '). As committed, the kit trusts it: commit it with the task\'s other changes.');
if (scriptRun) block('this runs a script that reaches the kit (' + scriptRun.why + '). Hooks are run by Claude Code only: a script that feeds them a made-up prompt, or changes their state or settings, would pass for the user. Run STATE (flow-state.js) for phase changes; in the kit, run one test file with: node run-tests.js --only <file>; make the rest with the Edit or Write tool, or run its commands one by one.');
// Always: Claude's own transcripts are the user's record of what was said; the agent never rewrites them.
const projectsDir = L.real(L.norm(process.env.CLAUDE_CONFIG_DIR || home + '/.claude') + '/projects');
const transcriptHit = items.find((it) => it.kind === 'path' && (isTranscript(projectsDir, it.abs) || (it.folder && W.reaches(it, projectsDir))));
if (transcriptHit) block('Claude\'s own transcripts (' + projectsDir + ') cannot be changed: they are the user\'s record of what was said.');
// Always: the out-of-repo records (flow state, approval receipts, push consent, the pre-push gate's green record) are the hooks' own.
const stateDir = L.real(L.stateHome());
// A folder write reaches it when the state folder is the folder, under it, or what its glob can match (flow-st?te, .c*/flow-state).
const stateHit = items.find((it) => it.kind === 'path' && (L.rel(stateDir, it.abs) !== null || (it.folder && W.reaches(it, stateDir))));
if (stateHit) block('the hooks\' own records (' + stateDir + ': flow state, approval receipts, push consent, green runs) are written by the hooks only.' + shortWhy(stateHit));
// Always: each project's flow stats records (flow-stats.js) are the engine's, derived from the timeline; an agent never edits them.
const statsDirs = (homeRepo ? H.projects(homeRepo).concat([homeRepo]) : [root]).map((d) => L.real(d) + '/' + require('./flow-stats').relDir(d));
// The folder itself or a file in it; a wider write (git restore ., rm -r docs) is left to the hash check at close (flow-stats tampered).
const statsHit = items.find((it) => it.kind === 'path' && statsDirs.some((sd) => L.rel(sd, it.abs) !== null));
if (statsHit) block('the flow stats records (' + statsDirs.find((sd) => L.rel(sd, statsHit.abs) !== null) + ') are written by the engine from the timeline only; their numbers are never typed or edited. flow-state.js stats --rewrite rebuilds the current one.');
if (hookRun) block('this runs a kit hook by hand (' + hookRun.why + '). Hooks are run by Claude Code only: fed a made-up prompt, they would take it as the user\'s (an approval, "kit ok", "seal ok", /flow reset). Use STATE (flow-state.js) for phase changes; approvals come only from the user\'s own messages at the plan and final approval.');
// No flow open: a write the guard cannot read is let through, unless the line names the kit or its records (more names than the braces
// expansion reads, nocaseglob, a variable or substitution in the path ...): then it blocks, flow or not.
// Only the words the unreadable write came from count, and only as path names: .claude, flow-state, agentio.config (not "react-flow-x",
// and not a .claude path another command of the line only reads).
const KIT_WORD = /(^|[^A-Za-z0-9_.-])(\.claude|flow-state)($|[^A-Za-z0-9_-])|(^|[^A-Za-z0-9_-])agentio\.config/i;
const blind = items.find((it) => it.kind === 'unsure' && (it.words || [String(ti.command || '')]).some((w) => KIT_WORD.test(w)));
if (!flows.length && blind && shell)
  block('the guard cannot tell which files this command changes (' + blind.why + '), and it names the kit or its records (.claude, flow-state, agentio.config). Write each path out, or use the Edit tool.');
if (!flows.length) return [];
const openNames = flows.map((f) => (f.wt ? f.name : homeRepo ? H.nameOf(homeRepo, f.dir) : path.basename(f.dir))).join(', ');

// A tool run by npx and friends: its path arguments count only outside the project it runs in (inside, the tool is the user's own).
const startProject = homeRepo ? H.projectOf(homeRepo, startDir) : root;
items = items.filter((it) => !(it.viaTool && startProject && L.rel(L.real(startProject), it.abs) !== null));

// ---- pass 1: once for all flows ----
// The loose way runs it and names what it changed after, but in a kit home for a project's flow (the kit's sources are live there).
// The loose way lets it through only when it can carry nothing of the safety list (flow-loose-guard.js unsafe): else its reason.
const blindOk = (it) => LG.blind(homeRepo && fs.existsSync(homeRepo + '/src/workflow/hooks/flow-lib.js') && flows.some((f) => !H.same(L.real(f.dir), L.real(homeRepo))) ? [] : flows, it, ti.command, startDir);
for (const it of items) {
  const b = it.kind === 'unsure' ? blindOk(it) : true;
  if (b !== true) block('the guard cannot tell which files this command changes (' + it.why + '), and ' + (b || 'files cannot be changed blind while a flow is open (' + openNames + ')') + '. Write each path out (no variables, globs or inline scripts), or use the Edit tool.');
  if (it.kind === 'claude') block('this starts a nested Claude Code session (claude ' + it.why + '), and its agents (--agents) are its own: a supervisor defined there is no hook-checked role, a resumed one (-c, --resume) writes under this flow\'s session id, and its work is not this flow\'s (' + openNames + '). Spawn agents with the Agent tool in this session; a nested claude waits until the flow closes.');
  if (it.kind === 'reach') block('this runs a script that reaches Claude Code or the hooks\' records (' + it.why + '): while a flow is open (' + openNames + ') a script could start a nested Claude Code session or write the hooks\' records, which would pass for the supervisor or the user. Spawn agents with the Agent tool; run it after the flow closes.');
  if (it.kind === 'install') block('install.js rewrites the live flow hooks and Claude settings, so it cannot run while a flow is open (' + openNames + '): run it yourself after the flow closes. install.js --check runs now.');
}
const realHome = homeRepo ? L.real(homeRepo) : null;
const kitRoots = [...new Set(flows.map((f) => L.real(f.dir)).concat(realHome ? [realHome] : [], [RUNNING_KIT]))];
const packs = realHome ? PK.locked(realHome) : null; // decision 0017
function isKitFile(abs) {
  const a = L.lower(abs), h = L.lower(home) + '/.claude';
  if (a.startsWith(h + '/hooks/flow-') || a.startsWith(h + '/flow-state/') || a === h + '/flow-state' || a === h + '/settings.json' || a === h + '/settings.local.json' || L.PAGE_FILES.some((f) => a === h + '/skills/flow/' + f) || RL.agentLock(abs)) return true; // agents: any .claude/agents, manifest, config dir (flow-roles.js)
  if (kitRoots.some((k) => { const r = L.rel(k, abs); return r !== null && KIT_IN_PROJECT.test(L.lower(r)); })) return true;
  // The running kit's sources (workflow/, install.js ...) when it is a kit repo: as live as its hooks, though no flow is open in it.
  const rk = fs.existsSync(RUNNING_KIT + '/src/workflow/hooks/flow-lib.js') ? L.rel(RUNNING_KIT, abs) : null;
  if (rk !== null && KIT_SOURCE.test(rk) && !SKILL_TEXT.test(rk)) return true;
  const rs = realHome ? L.rel(realHome, abs) : null;
  if (rs !== null && packs && (packs.files.some((x) => L.lower(x) === L.lower(rs)) || packs.dirs.some((d) => L.lower(rs) === L.lower(d) || L.lower(rs).startsWith(L.lower(d) + '/')))) return true;
  return rs !== null && KIT_SOURCE.test(rs) && !SKILL_TEXT.test(rs);
}
// One file in each kit folder: a write whose folder holds one of these (rm -rf .claude, git restore ., cp -r x ~/.claude) reaches the kit.
const anchors = [home + '/.claude/hooks/flow-guard.js', home + '/.claude/flow-state', home + '/.claude/settings.json', home + '/.claude/skills/flow/build-page.js'].concat(RL.agentAnchors(kitRoots, home))
  // A project's own kit counts where it has one: a project without .claude/ is not "the kit" (that wording would mislead).
  .concat(...kitRoots.map((k) => (fs.existsSync(k + '/.claude') ? [k + '/.claude/hooks/flow-guard.js', k + '/.claude/guards/launch.js', k + '/.claude/settings.json', k + '/.claude/skills/flow/build-page.js', k + '/.claude/factory/lib.js'] : []).concat(fs.existsSync(k + '/agentio.config.json') ? [k + '/agentio.config.json'] : [])))
  .concat(realHome ? ['src/workflow/hooks/flow-guard.js', 'src/workflow/skills/flow/build-page.js', 'src/vendor', 'install.js', 'src/scripts/install/copy.js', 'run-tests.js', 'src/guides/lib.js', 'src/scripts/facts-scan.js', 'src/guards/independence.js', 'src/guards/launch.js', 'src/team/lib.js', 'src/factory/lib.js'].map((f) => realHome + '/' + f) : [])
  .concat(packs ? packs.files.concat(packs.dirs.map((d) => d + '/x')).map((x) => realHome + '/' + x) : []);
// A glob that can match a kit folder (.claude/hoo?s/x) writes into it; a project's or the home's own root is no kit folder.
const kitFolders = [...new Set(anchors.map((a) => L.norm(path.dirname(a))))].filter((k) => !kitRoots.some((r) => H.same(r, k)) && k !== home);
// The home's own flow may change a kit source its approved plan names, by phase (H.homePlanFile, in flow-home.js); a kit block names them.
const homeFlow = realHome ? flows.find((f) => !f.corrupt && H.same(L.real(f.dir), realHome)) : null;
const hs = homeFlow && homeFlow.state && homeFlow.state.approvals && homeFlow.state.approvals.plan ? homeFlow.state : null; const hcur = hs && ['tests', 'build'].includes(hs.phase) && L.currentTask(hs);
const KIT_OPEN = hcur ? ' Open now: the kit sources of task ' + hcur.id + ' (' + [].concat(hcur.files || [], hcur.tests || []).filter((g) => !H.staysLocked(g)).join(', ') + '), with the Edit or Write tool.' : hs && (['verify', 'simplify'].includes(hs.phase) || H.lateOpen(hs)) ? ' Open now: the kit sources the plan\'s tasks name, with the Edit or Write tool.' : ' No kit file is open now: work on the task\'s own files.';
const KIT_GIT = (sub) => 'git ' + sub + ' runs on the home repo, and this would change the kit while a flow is open (' + openNames + '): change files one by one instead.' + KIT_OPEN + ' git push, fetch, status, add and commit are fine.';
for (const it of items) {
  // git in the home moves the home's tracked files, the kit among them. In a project the tamper check (flow-kit.js) is the net.
  if (it.kind === 'git' && realHome && H.same(it.abs, realHome) && anchors.some((a) => fs.existsSync(a))) block(KIT_GIT(it.sub));
  if (it.kind === 'path' && !H.homePlanFile(realHome, homeFlow && homeFlow.state, it) && !H.homePlanFileLate(realHome, homeFlow && homeFlow.state, it) && (isKitFile(it.abs) || (it.folder && anchors.some((a) => W.reaches(it, a))) || (it.glob && kitFolders.some((k) => W.reaches(it, k)))))
    block(it.gitSub && realHome && L.rel(realHome, it.abs) !== null ? KIT_GIT(it.gitSub) : 'the flow hooks, their state, Claude settings and the kit cannot be changed while a flow is open (' + openNames + ').' + KIT_OPEN + shortWhy(it) + kitKept(it));
}
/** In the home's own flow, a kit source in no task of its approved plan is a scope block too: kept to add (flow-lib askAdd), never a
 *  follow-up. The installed copy (.claude/) and the safety list are never kept. */
function kitKept(it) {
  const rel = hs && !it.folder && !it.glob && !it.gitSub ? L.rel(realHome, it.abs) : null;
  if (!rel || !/^src\//.test(rel) || L.taskOf(hs, rel) || !L.askAdd(homeFlow.dir, rel)) return '';
  return ' It is kept as a file to add, not a follow-up: go on with the rest; the result stop lists it, and its ok waits until it is added or dropped.';
}

// ---- pass 2: each open project's own rules ----
function guardProject(f) {
  const dir = f.dir; const state = f.state; const rdir = L.real(dir);
  const STATE_CLI = (f.wt ? 'cd "' + f.wt + '" && ' : '') + 'node "' + L.norm(__dirname) + '/flow-state.js"' + (f.wt ? (H.same(dir, f.wt) ? '' : ' --project ' + path.basename(dir)) : homeRepo ? ' --project ' + H.nameOf(homeRepo, dir) : ''); // a worktree's flow: STATE runs in the worktree
  const myHome = f.wt ? (H.isHome(f.wt) ? L.real(f.wt) : null) : realHome;
  const isHomeFlow = !!myHome && H.same(rdir, myHome);
  const code = state.type !== 'research';
  const NO_EDIT = code ? ['questions', 'plan', 'reproduce', 'retro', 'explain'] : ['questions', 'plan']; // research has a plan stop too: nothing changes before it is approved
  const replanWait = require('./flow-replan').waiting(state); // a replan is open: the plan is not approved (flow-replan.js)
  const noEdit = NO_EDIT.includes(state.phase) || replanWait;
  const whyNoEdit = f.corrupt ? f.corrupt : replanWait ? 'a replan is open, so the plan is not approved until the user\'s ok (/flow ok). Only files under .flow/ may change now.' : state.phase === 'plan' || state.phase === 'questions' ? 'the plan is not approved yet (phase: ' + state.phase + '). Only files under .flow/ may change now.' : 'no project file may change in the ' + state.phase + ' phase. Only files under .flow/ may change now.';
  /** Path inside this project; '' when the write's folder holds the project; null when it is not this project's.
   *  The home's flow does not own the files of its projects. */
  const relOf = (it) => {
    const r = L.rel(rdir, it.abs);
    if (r !== null && L.worktreeOf(rdir, it.abs + '/x')) return null; // a worktree of this repository inside it: its own project (decision 0021)
    if (r !== null) return isHomeFlow && !H.same(H.projectOf(myHome, it.abs), myHome) ? null : r;
    return W.reaches(it, rdir) ? '' : null;
  };
  // Files the agent never writes. The plan files freeze once the user approved them.
  function protectedWhy(r) {
    if (/^\.flow\/(state\.json|VERIFY\.md|mutate-backup\.json)$/i.test(r) || /^\.flow\/state\.json\./i.test(r)) return r + ' is written by the hooks only.';
    if (/^\.flow\/[^/]+\.html$/i.test(r)) return r + ' is built by build-page.js only (run PAGE).';
    if (/^\.flow\/config\.json$/i.test(r)) return r + ' is set by the user only (it holds the test commands).';
    // A change the user asks for in tests, build, simplify or verify is a replan (flow-replan.js): STATE replan --start un-freezes the plan files.
    if (state.approvals && state.approvals.plan && /^\.flow\/(plan|tasks)\.json$/i.test(r)) return r + ' is frozen: the user approved this plan. A change the plan needs goes to .flow/LATER.md.' + (require('./flow-replan').PHASES.includes(state.phase) ? ' A change the user asked for: run ' + STATE_CLI + ' replan --start first.' : '');
    return null;
  }
  /** A blocked project file is never left as a follow-up (owner's rule): kept to add (flow-lib askAdd); the result stop lists it as a
   *  line to add and the ok waits for it. The text tells the agent to go on; the stop puts the lines to the person. */
  function askAdd(r) {
    if (!r || f.corrupt || !L.askAdd(dir, r)) return '';
    return ' It is kept as a file to add, not a follow-up: go on with the rest; the result stop lists it, and its ok waits until it is added or dropped.';
  }
  /** After the review in the loose way, a file in no task that the user's add command would open (flow-loose-guard late). */
  const lateAddable = (r, it) => !!(r && it && !it.folder && !it.glob && !it.alt && require('./flow-loose').loose() && state.approvals && state.approvals.plan && state.type !== 'research' && ['retro', 'explain'].includes(state.phase) && !L.taskOf(state, r));
  const PROTECTED = ['.flow/state.json', '.flow/VERIFY.md', '.flow/mutate-backup.json','.flow/config.json', '.flow/plan.html', '.flow/plan.json', '.flow/tasks.json'];
  function taskRules(r, it) {
    const owners = (state.tasks || []).filter((t) => L.matchAny(t.tests, r)); const owner = owners.find((t) => t.locked) || owners[0]; // any lock holds
    if (owner || L.isTestFile(r)) {
      const open = owner && owner.locked && U.allows(dir, state, r, tool, ti, it.abs);
      const own = owner && owner.locked && open !== true ? LG.ownTest(dir, state, r, owner, tool, ti, it.abs, input.agent_id) : true; // the loose way: my own fix
      if (owner && owner.locked && open !== true && own !== true) block(own || open || r + ' is locked: it already ran red for ' + owner.id + '. A test is not changed to make it pass. New tests go in a new test file. The test is locked since its red run: fix the code, not the test; if the test itself is wrong, note it in .flow/LATER.md' + U.hint(dir, owner.id, STATE_CLI, r));
      return;
    }
    const held = (kind, detail) => LG.file(dir, state, r, kind, detail) !== true; // the loose way: recorded and let through
    if (state.phase === 'tests' && held('tests-first', 'written in the tests phase, before the tests ran red')) block('tests first. In the tests phase only test files may change. ' + r + ' is not a test file: write the test now; the code follows in build (' + STATE_CLI + ' next).');
    if (state.phase === 'build') {
      const cur = L.currentTask(state);
      if (!cur) block('no current task. Run: ' + STATE_CLI + ' task <id>');
      if (!L.matchAny(cur.files, r) && held('outside-task', 'not in task ' + cur.id + (it && it.pkg ? ' (a package added)' : ''))) {
        const other = (state.tasks || []).find((t) => L.matchAny(t.files, r));
        const how = other ? ' It belongs to ' + other.id + ': run ' + STATE_CLI + ' task ' + other.id
          : (it && it.pkg ? ' Adding a package changes ' + r + ', and that file is not in the current task\'s files: work without it (the new package) and note it in .flow/LATER.md.'
            : ' It is not in the current task\'s files: work without it and note it in .flow/LATER.md, or record it with ' + STATE_CLI + ' extra ' + r + ' "<why>" and go on.');
        block(r + ' is not in task ' + cur.id + ' (its files: ' + cur.files.join(', ') + ').' + how + (other || (it && it.pkg) ? '' : askAdd(r)));
      }
      if (!L.testFirst(cur) && held('tests-first', cur.id + ': written before its test ran red')) block('the test of ' + cur.id + ' has not run red yet. Write the test, then run: ' + STATE_CLI + ' red');
    } else {
      const owner2 = (state.tasks || []).find((t) => L.matchAny(t.files, r));
      if (!owner2 && held('outside-task', 'in no task of the plan')) block(r + ' is not in any task of the approved plan: leave it and note it in .flow/LATER.md, or record it with ' + STATE_CLI + ' extra ' + r + ' "<why>" and go on.' + askAdd(r));
      if (owner2 && !L.testFirst(owner2) && held('tests-first', owner2.id + ': its test never ran red')) block('the test of ' + owner2.id + ' never ran red.');
    }
  }
  /** The extra reading of a backslash: a locked test, named or inside a folder it reaches, and a folder in a code flow. */
  function altRules(r, it) {
    for (const t of (state.tasks || []).filter((x) => x.locked)) {
      const hit = it.folder ? (t.tests || []).find((g) => W.reaches(it, rdir + '/' + L.norm(g).replace(/^\.\//, '').split(/[*?{[]/)[0].replace(/\/+$/, ''))) : L.matchAny(t.tests, r) ? r : null;
      if (hit) block((it.folder ? 'this command changes ' + (r ? r + '/' : 'the whole project folder') + ', which holds ' + hit + '. It' : r) + ' is locked: it already ran red for ' + t.id + '. A test is not changed to make it pass: fix the code, not the test; if the test itself is wrong, note it in .flow/LATER.md.');
    }
    if (code && it.folder) block('this command changes files the guard cannot name (' + (it.raw || r) + ' is a folder). Name the files directly.');
  }
  const globs = (state.tasks || []).flatMap((t) => [].concat(t.files || [], t.tests || [])).map((g) => L.norm(g).replace(/^\.\//, ''));
  /** Build output, local files and what .gitignore ignores are no part of the change, unless a task or flow file is under them. */
  const localOnly = (r, folder) => !!r && M.localOnly(rdir, r) && !L.isTestFile(r) && !L.matchAny(globs, r) && r !== '.flow' && !r.startsWith('.flow/')
    && !(folder && globs.some((g) => { const pre = g.split(/[*?{[]/)[0].replace(/\/+$/, ''); return !pre || pre === r || pre.startsWith(r + '/'); }));
  let newList = null; const newOnes = (d, st) => (newList = newList || S.newFiles(d, st));
  const locked = noEdit || state.phase === 'tests';
  const modulesRel = L.modulesRel(dir); // describes the repo like the skill text; the pages refuse a stale one, so it is editable in every phase
  for (const it of items) {
    if (it.kind === 'git') {
      // git on this project's work tree. push and fetch never get here (they change no working file).
      if (L.rel(rdir, it.abs) === null || (isHomeFlow && !H.same(it.abs, rdir)) || L.worktreeOf(rdir, it.abs + '/x')) continue; // git in a worktree moves the worktree's files
      if (it.discard) block('git ' + it.sub + ' deletes untracked files the guard cannot name (new tests among them). Delete files by name.');
      if (locked) block('git ' + it.sub + ' can change tracked files, and ' + (f.corrupt ? f.corrupt : ['plan', 'questions'].includes(state.phase) ? 'the plan is not approved yet' : 'project files are locked in the ' + state.phase + ' phase') + '. git push and git fetch are fine.');
      continue;
    }
    if (it.kind === 'unsure') continue; // let through in pass 1 (the loose way): it names no path
    const r = relOf(it);
    if (r === null) continue;
    const p = protectedWhy(r); if (p) block(p + (shell ? ' To change phase run: ' + STATE_CLI + ' next' : ''));
    if (it.folder) {
      const hit = PROTECTED.find((x) => protectedWhy(x) && W.reaches(it, rdir + '/' + x));
      if (hit) block((it.gitSub ? 'git ' + it.gitSub + ' can change tracked files in ' + (r || 'the whole project') : 'this command changes ' + (r ? r + '/' : 'the whole project folder')) + ', which holds ' + hit + '. ' + protectedWhy(hit).replace(/^./, (x) => x.toUpperCase()) + ' Change or delete files by name instead.');
    }
    if (it.mkdir) continue; // a new empty folder changes no file
    // A review record's content is hashed here, at PreToolUse, from the tool input (guards/independence.js). A shell write has no
    // content to read beforehand, and a notebook edit is no way to write a markdown record.
    if (!f.corrupt && !it.rm && (shell || tool === 'NotebookEdit')) {
      const IND = L.guard('independence');
      const rec = IND.RECORDS[IND.classify(r)] || IND.classify(r) === 'unlock' ? r : null;
      const folderHit = !rec && it.folder && Object.values(IND.RECORDS).map((x) => '.flow/' + x).find((x) => W.reaches(it, rdir + '/' + x));
      if (rec || folderHit) block((tool === 'NotebookEdit' ? 'a review record is not a notebook: ' : '') + 'write the review record with the Write tool, so the hooks can record exactly what the reviewer wrote (' + (rec || folderHit) + '; ' + IND.RULE + ').');
    }
    if (r.startsWith('.flow/') && !it.alt) written.push({ dir, rel: r });
    if (r.startsWith('.flow/') || r === '.flow' || (!it.folder && (SKILL_TEXT.test(r) || L.lower(r) === modulesRel))) continue;
    // The factory's cards are its working records (L.cardsDir): edited in every phase, like .flow/; out of the seals too.
    const cards = L.cardsDir(dir); if (cards && (r === cards || r.startsWith(cards + '/'))) continue;
    if (localOnly(r, it.folder)) continue;
    if (it.redirect && /\.(log|txt|out)$/i.test(r) && !fs.existsSync(it.abs)) continue; // new scratch output file
    if (!it.alt) written.push({ dir, rel: r }); // a change to the work itself; blocked below, or allowed and then recorded
    // In a phase sealed as a whole tree, a file the seal reports as new may be deleted (the advice of the seal line): that file only.
    if (noEdit && it.rm && !it.folder && !f.corrupt && newOnes(dir, state).some((n) => n === r || (L.nocase() && n.toLowerCase() === r.toLowerCase()))) continue;
    // A file the user added from the kept list stays open until the result ok, the strict way too: the ok waits for it (flow-turn).
    const finishing = !!r && !it.folder && !it.glob && !it.alt && state.approvals && state.approvals.plan && ['retro', 'explain'].includes(state.phase) && L.toFinish(state).some((x) => x.file === r);
    if (noEdit && LG.late(dir, state, r, it) !== true && !(finishing && LG.finishing(dir, state, r))) block(whyNoEdit + (shell ? ' This command changes ' + (r || 'files') + '.' : '') + (lateAddable(r, it) ? askAdd(r) : '')); // the loose way: the plan's files after the review, recorded
    // The reading of a backslash the tool's shell does not use (flow-walk): it can reach what is protected (above: the kit, the state,
    // the plan files, a locked phase), a locked test or a folder the guard cannot name; the task's scope is the shell's own reading.
    if (it.alt) { altRules(r, it); continue; }
    if (!code) continue;
    if (it.folder) { if (LG.folder(dir, rdir, state, it, r, W) !== true) block('this command changes files the guard cannot name (' + (it.raw || r) + ' is a folder). Name the files directly.'); continue; } // the loose way: run, named after
    taskRules(r, it);
  }
}
// Who wrote what, for 'who wrote it does not review it' (guards/independence.js): recorded only when nothing above blocked the call.
const written = [];
for (const f of flows) guardProject(f);
return written;
}
/** Why a Windows short name blocked: it may stand for the protected folder (walk reads one it cannot find as every name it fits). */
function shortWhy(it) { return it && it.short ? ' (' + it.short + ' is a Windows short name: it may stand for that folder, so it counts as one. Write the long name.)' : ''; }
/** A write that lands on a transcript: a .jsonl under projects/, a sub-agent's transcript, or a whole project folder of them. Claude's
 *  own memory files beside them (projects/<p>/memory/) stay writable. */
function isTranscript(projectsDir, abs) {
  const r = L.rel(projectsDir, abs); if (r === null) return false;
  return r === '' || !r.includes('/') || /\.jsonl$/i.test(r) || r.split('/').includes('subagents');
}
