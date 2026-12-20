#!/usr/bin/env node
'use strict';
// The one way to open a flow and to move between phases. Not a Claude Code event: the agent calls it.
// start <type> "<task>" | asked | serve (flow-serve.js) | next | task <id> | red | verify | status | hash | plan-diff | test-changes |
// waves | need "<text>" | replan [--start|--cancel] (flow-replan.js)
//   auto-ok: in Auto mode only, the agent approves the plan a fresh critic signed (flow-approve.js)
//   extra <file> "<why>": a file the plan missed, opened for the current task with its reason (flow-extra.js)
//   unlock <test file>: a wrong locked test opens for the one fix the supervisor signed in .flow/UNLOCK-<task>.md (flow-unlock.js)
//   park "<what>" --why "<why>" [--task <id>]: an open point waits for the final approval; go on (flow-park.js). settle: the supervisor's
//   verdict (.flow/SETTLE.md) on an open point, within the approved plan (flow-supervisor.js). need "<text>" only when no task can move.
// In a home (flow-home.js) also: use <name> | projects, and --project <name> anywhere to pick the project.
// decision [--none "<reason>"]: the flow's one decision record (flow-decisions.js). start ... --card <id>: a factory card (factory/lib.js).
// timeline [--json | --history]: the flow's times (flow-timeline.js). pace --none "<reason>": no pace record for a trivial flow.
// stats --value [--json]: the weekly value report (lens proposals; never applied).
// stats [--json]: the project's flow stats, aggregated (flow-stats.js); works with no flow open.
// mutate <file>: the planted bug (flow-mutate.js): killed or survived, one line; works with no flow open.
// ship: after the final approval, the push, the pull request and GitHub's auto-merge, in one command (flow-ship.js); no flow is open then.
// report [send]: reporting's state and what waits; send retries the last closed flow's copy (flow-report.js); works with no flow open.
const fs = require('fs');
const L = require('./flow-lib');
const H = require('./flow-home');
const K = require('./flow-kit');
const S = require('./flow-seal');
const IND = L.guard('independence'); // who wrote it does not review it (team/INDEPENDENCE.md)
class Exit { constructor(code) { this.code = code; } }
/** One command, as a function. argv: the words after the file name. io: { cwd, out(text), err(text) }. Returns the exit code.
 *  Run as a command, io is the process's own; the tests also call it inside their own process (test/inproc.js). */
function main(argv, io) { try { command(argv.slice(), io); } catch (e) { if (e instanceof Exit) return e.code; throw e; } }
module.exports = { main };
if (require.main === module) process.exit(main(process.argv.slice(2), { cwd: process.cwd(), out: (t) => process.stdout.write(t), err: (t) => process.stderr.write(t) }));

function command(argv, io) {
// No verb here approves, accepts a kit ("kit ok"), re-seals ("seal ok") or resets: those come only from the user's prompt (flow-turn).
// The one exception: auto-ok approves the plan in Auto mode, because the user's own receipted pick of Auto mode (flow-mode.js, set
// only by flow-turn from their typed words) stands in for their plan ok; it still needs this plan's page and a fresh critic's signature.
const exit = (code) => { throw new Exit(code); };
const fail = (msg) => { io.err('[flow-state] ' + msg + '\n'); exit(1); };
const pi = argv.indexOf('--project'); const pick = pi >= 0 ? argv.splice(pi, 2)[1] : null;
const ci = argv.indexOf('--card');
const cardId = ci >= 0 ? argv.splice(ci, 2)[1] || '' : null;
const ii = argv.indexOf('--issue');
const issueArg = ii >= 0 ? String(argv.splice(ii, 2)[1] || '') : null; // "#5" or "5"; anything else would open a new public issue
if (issueArg !== null && !/^#?[1-9]\d*$/.test(issueArg.trim())) fail('--issue takes the issue number, like --issue 108 or --issue "#108" (got "' + issueArg.slice(0, 40) + '").');
const issueNo = issueArg === null ? null : Number(issueArg.trim().replace(/^#/, ''));
const DEC = require('./flow-decisions');
const T = require('./flow-timeline'); const P = require('./flow-pace'); const ST = require('./flow-stats'); const LO = require('./flow-loose'); const LC = require('./flow-loose-checks'); const LR = require('./flow-loose-review'); // the loose way: its records; checks at the gates, the time limit; the review loop
LC.stateCommand(); // a run's time limit counts from this command's start (flow-loose-checks.js left)
const SCR = require('./flow-screens'); // UI work: a desktop and a phone screenshot after the last UI edit (docs/decisions/0019)
const root = L.projectDir({ cwd: io.cwd });
const homeRepo = H.isHome(root) ? root : null;
const [verb, ...rest] = argv;
if (!homeRepo && (pick !== null || verb === 'use' || verb === 'projects')) fail('--project, use and projects work only in a home (agentio.config.json with "home": true).');
// A folder named like the home alias is never a project; say so wherever a project is picked.
const note = () => { const n = homeRepo && H.reservedNote(homeRepo); if (n) io.err('[flow-state] ' + n + '\n'); };
if (homeRepo && pick === null && verb !== 'use' && verb !== 'projects' && H.inReserved(homeRepo, io.cwd)) fail('this folder is under projects/' + H.inReserved(homeRepo, io.cwd) + ', which is not a project: the name is reserved for the home itself. Rename the folder, or add --project <name>.');
if (homeRepo && verb === 'projects') {
  note();
  const active = H.activeProject(homeRepo, io.cwd);
  io.out(H.projects(homeRepo).map((p) => { const s = L.readState(p); return H.nameOf(homeRepo, p) + '  ' + (s && s.corrupt ? 'state damaged' : L.isOn(s) ? 'open: ' + s.type + ' "' + s.task + '" (phase ' + s.phase + ')' : 'no flow') + (active && H.same(active, p) ? '  <- active' : ''); }).join('\n') + '\n');
  exit(0);
}
if (homeRepo && verb === 'use') {
  const to = H.byName(homeRepo, rest[0]);
  if (!to) fail('no project "' + rest[0] + '". Projects: ' + ['home'].concat(H.names(homeRepo)).join(', '));
  note();
  H.writePointer(homeRepo, H.same(to, homeRepo) ? '.' : H.nameOf(homeRepo, to));
  io.out('Active project: ' + H.nameOf(homeRepo, to) + ' (' + to + ')\n'); exit(0);
}
let dir = root;
if (homeRepo) {
  dir = pick !== null ? H.byName(homeRepo, pick) : H.activeProject(homeRepo, io.cwd);
  if (pick !== null && H.same(dir || '', homeRepo)) note();
  if (pick !== null && !dir) fail('no project "' + pick + '". Projects: ' + ['home'].concat(H.names(homeRepo)).join(', '));
  if (!dir) fail('flows are open in ' + H.openProjects(homeRepo).map((p) => H.nameOf(homeRepo, p)).join(', ') + '. Pick one: use <name>, or add --project <name>.');
}
const F = L.flowDir(dir); { const back = require('./flow-mutate').recover(dir); if (back) io.err('[flow-state] ' + back + '\n'); } // a mutate run killed hard
let state = L.readState(dir);
const projName = homeRepo ? H.nameOf(homeRepo, dir) : require('path').basename(dir);
if (state && state.corrupt) fail(L.damaged(dir, projName, !!homeRepo));
/** A broken seal stops every command that moves the flow on or records red or verify. */
function sealGate(what) {
  const broken = S.check(dir, state);
  if (!broken.length) return;
  T.add(dir, { k: 'seal' });
  if (state.verified) { state.verified = false; save(); }
  fail(S.loudLine(projName, broken) + ' ' + what + ' Tell the user this line as it is if you cannot restore it.');
}
// In a home every answer names its project, so the agent sees which one it changed.
const where = homeRepo ? 'Project: ' + H.nameOf(homeRepo, dir) + '\n' : '';
// The engine's invariant: a state that would close the flow without the user's explain approval receipt is never written (flow-lib).
const save = () => { try { L.writeState(dir, state); } catch (e) { fail(String(e.message || e)); } };
const done = (msg) => { const cl = require('./flow-issue').before(dir, state); if (cl.refuse) fail(cl.refuse); if (cl.line) io.err(cl.line + '\n'); save(); if (state && state.issue) require('./flow-issue').write(dir, state); io.out(where + (msg ? msg + '\n' : '') + L.stepList(state) + '\n'); exit(0); };
const exists = (f) => fs.existsSync(F + '/' + f);
const read = (f) => { try { return fs.readFileSync(F + '/' + f, 'utf8'); } catch (e) { return ''; } };
const isCode = () => state.type !== 'research';

const RP = require('./flow-replan'); // tasks.json read and checked; the replan inside the same flow
function loadTasks() {
  const got = RP.read(dir, state); if (got.error) fail(got.error);
  const plan = got.plan; state.tasks = got.tasks;
  state.current = state.tasks[0].id; state.estimateTotal = plan && typeof plan.estimate === 'number' ? plan.estimate : undefined; T.add(dir, { k: 'task', id: state.current });
}
function walk(base, relDir, acc) {
  let entries = []; try { entries = fs.readdirSync(base + '/' + relDir, { withFileTypes: true }); } catch (e) { return acc; }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name === '.git' || e.name === '.flow' || e.name === 'dist') continue;
    const r = relDir ? relDir + '/' + e.name : e.name;
    if (e.isDirectory()) walk(base, r, acc); else acc.push(r);
  }
  return acc;
}
function testFiles(task) {
  const plain = task.tests.filter((g) => !/[*?]/.test(g)).filter((g) => fs.existsSync(dir + '/' + g));
  const globs = task.tests.filter((g) => /[*?]/.test(g));
  return plain.concat(globs.length ? walk(dir, '', []).filter((r) => L.matchAny(globs, r)) : []);
}
function verify() {
  const formatted = require('./flow-format').format(dir, state); // new code formatted before the checks (docs/decisions/0030)
  if (state.phase === 'retro' && state.decision) ST.syncPace(dir, root, state, S.accept, io.err); const checks = L.runChecks(dir, { own: state }); // the stats record's pace made true before the run
  for (const r of checks.results) T.run(dir, 'verify ' + r.key, r.cmd, r.ms, r.ok, T.cause(r));
  // Notes on readable new code, never a failure (flow-readable.js, docs/decisions/0030).
  if (state.openedAt) checks.readable = require('./flow-readable').check(dir, state.openedAt);
  checks.formatted = formatted;
  L.writeVerify(dir, checks);
  state.verified = checks.green; state.verifiedTree = checks.green ? L.treeHash(dir) : null; state.verifiedOutside = checks.green ? H.outsideHash(dir) : null; LC.mark(dir, state, checks.green); OWN.mark(dir, state, checks); // flow-home installLine
  checks.said = LC.gate(dir, state, checks); return checks; // the loose way: red runs counted at the gates, kept for the end at the limit
}
const isVerified = () => !!state.verified && /^RESULT: GREEN$/m.test(read('VERIFY.md')) && LC.sameTree(dir, state); // green, on the code as it is
const OWN = require('./flow-own'); // the owner's switch flow.localTests "own": a flow's local runs are its own tests
const ran = () => isVerified() || LC.redOk(dir, state) || OWN.noneOk(dir, state); // also a flow with no test file of its own, said and recorded; the loose way: also a red run kept for the end, of the code as it is
let modeSaid = ''; // the independence mode, said once in the answer of the `next` that records a review
// The factory add-on, loaded only for a flow that carries a card (factory/lib.js; off unless agentio.config.json enables it).
const FAC = () => L.factory() || fail('this flow has a card, but this kit has no factory (factory/lib.js). Reinstall the kit.');
const STATE_CMD = 'node "' + L.norm(__dirname) + '/flow-state.js"' + (homeRepo ? ' --project ' + projName : '');
// The evals gate (src/evals/gate.js, docs/decisions/0013): only in a repo that has it, i.e. the kit itself. When the flow enters retro
// the skill text is snapshot out of the repo; retro cannot be left while the gate finds that a retro rule made a Level 1 case worse
// (the gate has then already put the skill text back and kept the rejected rule in .flow/rejected-rule.md).
const GATE = dir + '/src/evals/gate.js';
const retroBase = () => L.statePath(dir).replace(/\.json$/, '.retro-base.json');
const gate = (args) => require('child_process').spawnSync(process.execPath, [GATE].concat(args), { cwd: dir, encoding: 'utf8', timeout: 280000 });
function evalsGate() {
  if (!fs.existsSync(GATE)) return null;
  if (!fs.existsSync(retroBase())) gate(['--snapshot', retroBase()]); // a flow that entered retro before the gate existed
  const r = gate(['--since', 'HEAD', '--base', retroBase(), '--flow', F]); const said = ((r.stdout || '') + (r.stderr || '')).trim();
  const files = (/(?:changed|Rolled back to the text [^:]*): (.+)$/m.exec(said) || [null, ''])[1].split(/,\s*/).filter((x) => /\.md\b/.test(x)).length;
  if (r.status === 0 || r.status === 1) T.add(dir, { k: 'retro', kept: r.status === 0 ? files : 0, rolledBack: r.status === 1 ? files : 0 });
  if (r.status === 0) return null;
  return (r.status === 1 ? "the evals gate rolled the retro's rule change back:\n" : 'the evals gate could not run (exit ' + r.status + '):\n') + said.split('\n').slice(-12).join('\n');
}
const NO_DECISION = 'no decision record yet. Write .flow/decision.json and run: ' + STATE_CMD + ' decision, or: ' + STATE_CMD + ' decision --none "<reason>" when nothing was decided.';
/** The review records of this round: the code (or result) review, and a factory card's lens records. */
const reviewRecords = () => [['code', read('REVIEW.md')]].concat(['security', 'second', 'page'].map((l) => [l, read('REVIEW-' + l + '.md')])).filter((x) => x[1]);
/** A card taken from Approved (task) has no interview stop: the agent decides from docs/README.md and the issue and writes each choice
 *  with its why as "- " lines under "## Choices" in .flow/DECISIONS.md; they are kept in the state for the pull request (flow-ship). */
function approvedChoices() {
  const sec = /^## Choices[ \t]*\r?\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(read('DECISIONS.md') || '');
  const lines = sec ? sec[1].split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('- ')).slice(0, 20) : [];
  if (!lines.length) return 'this card was approved on the board (Approved (task)), so there is no interview stop. Decide from docs/README.md and the issue, write each choice and its why as "- <choice> — why: <why>" lines under "## Choices" in .flow/DECISIONS.md, then run next again.';
  state.choices = lines;
  return null; // no mode stop here either: with no pick the flow runs as Plan, so the plan stop waits for the owner's own press, pick or ok
}
const GATES = {
  questions: () => (state.approvedCard ? approvedChoices() : !state.asked ? 'every flow starts by interviewing the user: write .flow/questions.json (readBack and at least one question; each option gives and costs, your pick marked, nothing pre-selected), build the page, run: flow-state.js asked, and wait for the user.' : !state.answered ? 'the questions page waits for the user. Stop until they answer every question.' : require('./flow-mode').why(state) || (state.card ? FAC().leaveQuestions(dir, state) : null)), // a mode is picked every task (flow-mode.js)
  reproduce: () => { loadTasks(); return null; },
  plan: () => {
    if (!state.approvals.plan) return require('./flow-mode').mode(state) === 'auto' ? 'the plan is not approved. Build the plan page, have a fresh critic sign it, then run STATE auto-ok (auto mode: the user\'s pick; only that or the user\'s /flow ok approves it).' : 'the plan is not approved. Build the plan page, show it, and wait. Only the user can approve it (/flow ok).';
    if (state.approvedPlan !== L.planHash(dir)) { state.approvals.plan = false; save(); return 'plan.json or tasks.json changed after the user approved them. Rebuild the page and ask again.'; }
    loadTasks();
    if (!exists('plan.html')) return '.flow/plan.html is missing. Build it with build-page.js plan.';
    return null;
  },
  tests: () => (L.testFirst(L.currentTask(state)) ? null : LO.pass(dir, state, { kind: 'tests-first', what: 'task ' + state.current, detail: 'the tests phase was left before its test ran red' }) ? null : 'the test of ' + state.current + ' has not run red. Write it, then run: flow-state.js red'),
  build: () => { const t = state.tasks.find((x) => !L.testFirst(x) && !LO.pass(dir, state, { kind: 'tests-first', what: 'task ' + x.id, detail: 'built without its test running red first' })); return t ? 'task ' + t.id + ' never went red, so it was not built test-first. Run: flow-state.js task ' + t.id : null; },
  work: () => null,
  verify: () => (ran() ? SCR.why(L, dir, state) : 'not verified. Run: flow-state.js verify (tests, typecheck and lint must be green on the current files).'),
  simplify: () => (L.quick(state) ? !LO.loose() && require('./flow-proof').quickGate(dir, state) : !ran() ? 'the simplify pass changed files. Run: flow-state.js verify' : null) || SCR.why(L, dir, state), // before verify: changed-files checks (L.quick), none in the loose way
  review: () => {
    if (isCode() && !ran()) return 'files changed since the last green run. Run: flow-state.js verify';
    const shots = SCR.why(L, dir, state); if (shots) return shots;
    const text = read('REVIEW.md'); const m = /^RESULT: (PASS|FAIL)\s*$/m.exec(text);
    if (!m) return '.flow/REVIEW.md needs one line that is exactly "RESULT: PASS" or "RESULT: FAIL", written by the review agent.';
    const ind = IND.check(dir, state, 'review'); if (!ind.ok) return ind.why; // a FAIL from the author counts no more than a PASS
    modeSaid = IND.modeLine(ind.mode);
    state.reviewMode = ind.mode;
    state.reviewPassAt = new Date().toISOString(); // auto-ok at the result reads it: retro's records change the code hash after
    state.reviewed = require('./flow-approve').reviewed(dir); // the project as reviewed: auto-ok refuses any change since but the engine's records
    if (state.card) { const f = FAC().reviewWhy(dir, state, IND); if (f) return f; } // every lens the card's risk tier names (FAIL included)
    else { const v = LR.gate(dir, state, IND, m[1]); if (v) return v; } // FAIL; the loose way: a security re-read after a security fix
    const skipped = (/^## Skipped[ \t]*$([\s\S]*?)(?=^## )/m.exec(text + '\n## ') || [, ''])[1].split(/\r?\n/).filter((l) => /^\s*[-*] /.test(l));
    const bare = skipped.filter((l) => !/reason:/i.test(l));
    if (bare.length) return 'every skipped finding needs a reason ("- finding — reason: ..."). Missing on ' + bare.length + ' line(s).';
    return null;
  },
  // The flow's records (decision, stats, the kit's guide page) land in the repo in retro: a full run must pass after the last of them.
  retro: () => (!exists('RETRO.md') ? '.flow/RETRO.md is missing. Write up to 3 lessons.' : Object.keys(ST.blocks(dir, state.started)).length && !ST.hookVerdicts(dir) ? '.flow/HOOKS.json is missing: this flow had hook blocks (' + STATE_CMD + ' stats lists them). Judge each rule\'s blocks as in the flow skill\'s retro.md step 7, write { "<rule>": { "helped": n, "friction": n, "deadEnd": n } }, then run next again.' : !state.decision ? NO_DECISION : P.retroWhy(dir, root, state, IND, STATE_CMD) || (ST.syncPace(dir, root, state, S.accept, io.err) && save(), null) || evalsGate()
    || (isCode() && !ran() ? 'no green full run after the flow\'s records (or a later change). Run: ' + STATE_CMD + ' verify' : null) || LR.lateSec(dir, state, true)), // a security fix after the review: read again
  explain: () => {
    const sec = LR.lateSec(dir, state, true); if (sec) return sec + '.'; save(); // a late security re-read that fails: marked, the page leads with it
    if (!exists('explain.html')) return '.flow/explain.html is missing. Build it with build-page.js explain.'; const old = require('./flow-stamp').stale(dir, state); if (old) return old + '.';
    if (L.autoStop(state)) return 'the explain page is built. ' + L.autoStop(state); // auto mode: the agent's auto-ok (or auto-stop), the user's pick
    return 'the explain page is built. The flow now waits for the user (/flow ok). Do not continue.'; // always: no setting skips this stop
  },
};

// The task tier from fixed rules (flow-tier.js): prints it and the reason for the agent to quote; needs no flow.
const yesNo = (v) => (/^(yes|true|high|medium|clear)$/i.test(v || '') ? true : /^(no|false|low|none|unclear)$/i.test(v || '') ? false : null); // risk: yes|high|medium or no|low; clear: yes|clear or no|unclear
if (verb === 'tier') {
  const files = /^\d+$/.test(rest[0] || '') ? Number(rest[0]) : null;
  const risk = yesNo(rest[1]);
  const clear = yesNo(rest[2]);
  const steps = rest[3] === undefined ? 1 : /^[1-9]\d*$/.test(rest[3]) ? Number(rest[3]) : null;
  if (files === null || risk === null || clear === null || steps === null) fail('usage: tier <files> <risk yes|no> <clear yes|no> [steps]  (risk: a high or medium card, or security, migration, permissions, a public API)');
  const t = require('./flow-tier').tierFor({ files, risk, clear, steps });
  io.out('Task tier ' + t.tier + ': ' + t.why + '\n');
  exit(0);
}
if (verb === 'start') {
  // --tier N --why "<text>": read only here, so park's own --why is left alone. Both leave the task words.
  const takeFlag = (name) => { const i = rest.indexOf(name); if (i < 0) return null; const v = rest[i + 1]; rest.splice(i, 2); return v === undefined ? '' : String(v); };
  const tierArg = takeFlag('--tier');
  const whyArg = takeFlag('--why');
  if (tierArg !== null && !/^[012]$/.test(tierArg)) fail('--tier takes 0, 1 or 2 (got "' + tierArg.slice(0, 20) + '"); run: tier <files> <risk> <clear> [steps]');
  if (whyArg !== null && tierArg === null) fail('--why goes with --tier: start <type> "<task>" --tier <N> --why "<reason>"');
  const [type, ...words] = rest;
  if (!L.isType(type)) fail('unknown type "' + type + '". Use: ' + Object.keys(L.TYPES).join(', '));
  if (!words.join(' ').trim() && cardId === null) fail('give the task in one line: start ' + type + ' "<task>"');
  if (state && state.active) fail('a flow is already open: "' + state.task + '" (phase ' + state.phase + '). Finish it, or ask the user.');
  let prev = null;
  let approvedCard = false;
  if (issueNo) { const cl = require('./flow-issue').claimCheck(dir, issueNo); if (cl.refuse) fail(cl.refuse); if (cl.line) io.err(cl.line + '\n'); prev = cl.body; approvedCard = !!cl.approved; } // another agent's fresh claim: not opened; an old Flow state: kept for RESUME.md
  let card = null; // a factory card: checked before anything moves, so a refused card leaves no trace
  let warn = [];
  if (cardId !== null) { const Fx = L.factory(); const got = Fx ? Fx.prepareStart(dir, cardId, L.TYPES[type]) : { error: 'this kit has no factory (factory/lib.js).' }; if (got.error) io.err('[factory] ' + got.error + '\n'), exit(1); card = got.card; warn = got.warn || []; }
  // The last task's files move to .flow/history/<time>/ so nothing (decisions, later list) is lost; the served page's files too (answers,
  // chat, follow-ups, log), after its server, if one still runs, is stopped: a new flow never inherits them.
  require('./flow-serve').stop(dir);
  const old = ['VERIFY.md', 'REVIEW.md', 'PLAN-CRITIC.md', 'RETRO.md', 'PACE.md', 'DECISIONS.md', 'LATER.md', 'plan.html', 'explain.html', 'explain-kept.html', 'questions.html', 'tasks.json', 'plan.json', 'explain.json', 'questions.json', 'RESUME.md', 'answers.json', 'threads.json', 'extra.json', 'serve.log', 'serve.json'].filter((f) => fs.existsSync(F + '/' + f)).concat(fs.existsSync(F) ? fs.readdirSync(F).filter((f) => /^REVIEW-(?:(?:security|second|page)(?:-\d+)?|\d+)\.md$/.test(f)) : []);
  if (old.length) { const h = F + '/history/' + new Date().toISOString().replace(/[:.]/g, '-'); fs.mkdirSync(h, { recursive: true }); for (const f of old) fs.renameSync(F + '/' + f, h + '/' + f); } if (prev) require('./flow-issue').resume(dir, prev);
  state = { active: true, paused: false, type, task: words.join(' ').trim() || (card && card.title) || '', phases: L.TYPES[type], phase: L.TYPES[type][0], approvals: { plan: false, explain: false }, tasks: [], current: null, proofRounds: 0, reviewRounds: 0, verified: false, started: new Date().toISOString() };
  if (issueNo) state.issue = issueNo;
  else state.issueWanted = true;
  if (tierArg !== null) { state.taskTier = Number(tierArg); if (whyArg) state.taskTierWhy = whyArg.slice(0, 200); } // the task tier (flow-tier.js); not the factory card's tier
  if (approvedCard) state.approvedCard = true; // taken from Approved (task): no interview stop, the agent writes its choices (questions gate) // the GitHub issue the Flow state comment mirrors into; none given: the flow opens one (flow-issue.js)
  state.kitBase = K.snapshot(root); state.switches = L.switchesAt(dir); // the tamper check compares against the kit as it is when the flow opens; an owner's switch false now stays false (flow-lib switchFloor)
  { const g = require('child_process').spawnSync('git', ['rev-parse', '--verify', '-q', 'HEAD'], { cwd: dir, encoding: 'utf8' }); if (g.status === 0 && /^[0-9a-f]{40,64}$/.test(g.stdout.trim())) state.openedAt = g.stdout.trim(); } // install.js --check compares the live copy with it (scripts/install/waiting.js)
  if (card) { state.card = card; L.factory().onStart(dir, state); }
  S.drop(dir); IND.drop(dir); S.sync(dir, state, true); fs.rmSync(retroBase(), { force: true }); T.begin(dir, state); state.depth = P.depthStart(L, root); // the review depth at the start (and at install): it may grow, never shrink // the first phase changes no project file: seal the tree now
  // The guides this task uses (guards/context.js guidesForFlow): a research task is told to skip the code-only ones.
  let guides = ''; try { const g = L.guard('context').guidesForFlow(root, type); if (g.skip.length) guides = '\nGuides for a ' + type + ' task: ' + (g.use.join(', ') || 'none') + '. The ' + g.skip.length + ' code-only guides do not apply.'; } catch (e) { /* no guards installed */ }
  const decided = DEC.startLine(dir); // what is decided is not asked again (docs/decisions/0006)
  const depthNote = P.depthNote(L, root); if (depthNote) warn = warn.concat(depthNote);
  warn = warn.concat(require('./flow-ship').startLines(dir, root)); // what is red on GitHub, at most 5 lines; nothing when all is green
  const noFlow = LO.fromNoFlow(dir, state); if (noFlow) warn = warn.concat(noFlow + ' file' + (noFlow > 1 ? 's' : '') + ' edited with no flow open since the last flow: taken into this flow\'s record; its result page lists them.');
  done('Flow opened. Type: ' + type + '.' + (card ? ' Card ' + card.id + ', tier ' + card.tier + '.' : '') + guides + (decided ? '\n' + decided : '') + (warn.length ? '\n' + warn.join('\n') : ''));
}
// The project's flow stats, the last flows' timelines, the planted bug and reporting: read-only, with or without a flow open.
const REP = require('./flow-state-report'); const rep = { verb, rest, dir, root, state, where, fail, out: io.out, exit };
REP.run(rep); // returns unless the verb is one of them
// The way to the main branch: push, pull request, auto-merge (flow-ship.js). Only with no flow open; a GitHub failure is a line, not a stop.
if (verb === 'ship') { const r = require('./flow-ship').ship(dir, root, state, rest); if (r.code) fail(r.err); if (state && state.issue) require('./flow-issue').write(dir, state); io.out(where + r.out.join('\n') + '\n'); exit(0); }
if (!state || !state.active) fail('no flow is open. Run: start <type> "<task>"');
REP.open(rep); // timeline, hash, plan-diff: the read-only verbs of an open flow
if (verb === 'pace') {
  if (rest[0] !== '--none') fail('usage: pace --none "<reason>" (a trivial flow with nothing to learn about its pace). Otherwise a fresh agent writes .flow/PACE.md.');
  if (!['retro', 'explain'].includes(state.phase)) fail('pace --none is for the retro phase (now: ' + state.phase + ').');
  const why = rest.slice(1).join(' ').trim(); if (!why) fail('give the reason: pace --none "<reason>"');
  state.pace = { none: why.slice(0, 200) }; const sf = ST.syncPace(dir, root, state, S.accept, io.err); done('No pace record: ' + state.pace.none + '.' + (sf ? '\nStats: ' + sf + ' rewritten with it; run ' + STATE_CMD + ' verify before next.' : ''));
}
// The flow's approvals with their receipts (guards/receipts.js): what was accepted, when, by which message. A forged one shows here.
if (verb === 'status') { let got = []; try { const R = L.guard('receipts'); got = R.show(R.list(dir, state.started)); } catch (e) { /* no guards installed */ } done(require('./flow-mode').line(state) + '\nApprovals in this flow (receipts):\n' + (got.join('\n') || '- none yet') + '\n' + require('./flow-park').lines(state) + '\n' + require('./flow-extra').lines(state) + '\n' + require('./flow-unlock').lines(state) + '\n' + require('./flow-supervisor').lines(dir, state)); }
if (verb === 'asked') {
  if (state.phase !== 'questions') fail('asked is for the questions phase only.');
  if (!exists('questions.html')) fail('.flow/questions.html is missing. Build it first.');
  // The page's stamp and the time it was shown: a press read from the comments tool counts only for this page (flow-press.js).
  const stamp = /<meta name="flow-page" content="([0-9a-f]{8,64})">/.exec(fs.readFileSync(L.flowDir(dir) + '/questions.html', 'utf8'));
  state.asked = true;
  state.answered = false;
  state.pageStamp = stamp ? stamp[1] : null;
  state.askedAt = new Date().toISOString();
  done('The questions page is shown. Stop and wait for the answers.\nTo serve the page on this machine (answers and chat saved as they happen), run: ' + STATE_CMD + ' serve');
}
// The questions page served on this machine (flow-serve.js): nothing starts in a cloud session or with no free port; the paste way stays.
if (verb === 'serve') {
  if (state.phase !== 'questions' || !state.asked) fail('serve is for the questions phase, after STATE asked.');
  const r = require('./flow-serve').offer(dir);
  if (r.started) { state.serve = true; done(r.lines.join('\n')); }
  io.out(where + r.lines.join('\n') + '\n');
  exit(0);
}
// A file the approved plan missed: recorded with its reason, opened for the current task, shown first at the end (flow-extra.js).
if (verb === 'extra') { const r = require('./flow-extra').record(dir, state, rest); if (r.error) fail(r.error); if (r.changed) done(r.text); io.out(where + r.text + '\n'); exit(0); }
// A locked test that is itself wrong: opened for one fix whose exact text the supervisor signed in .flow/UNLOCK-<task>.md (flow-unlock.js).
if (verb === 'unlock') { const r = require('./flow-unlock').unlock(dir, state, rest, projName); if (r.error) fail(r.error); done(r.text); }
if (verb === 'park' || verb === 'settle') { const r = require(verb === 'park' ? './flow-park' : './flow-supervisor')[verb](dir, state, rest); if (r.error) fail(r.error); done(r.text); }
if (verb === 'need') { const kept = require('./flow-park').need(dir, state, rest.join(' ')); if (kept) done(kept); /* the loose way: kept for the end */ state.needYou = rest.join(' ').trim() || null; state.needBy = 'agent'; state.redNoted = false; done(); }
// The user asked for a change mid-flow: the plan changes in place and waits for their ok (flow-replan.js); nothing moves on meanwhile.
if (verb === 'replan') { const r = RP.open(dir, state, projName, rest[0]); if (r.error) fail(r.error); done(r.text); }
// Auto mode's plan approval (flow-approve.js, the same steps as the user's /flow ok): only on the user's own receipted pick of Auto mode
// (flow-mode.js), only at the plan stop, only with the page built from this plan and a fresh critic's signature of it, never unsigned.
// At the result stop the same: the user's checks of /flow ok, plus a GREEN run of the code as it is, a passed review and nothing parked
// that only the user can give (flow-approve.js result); the close is the user's ok's close, its receipt naming the user's pick.
if (verb === 'auto-ok') {
  const AP = require('./flow-approve');
  const pickd = state.receipts && state.receipts.mode;
  const atResult = AP.resultWaits(state);
  if (!AP.waits(state) && !atResult) fail('auto-ok is for the plan stop (the plan phase, or a changed plan that is ready, not yet approved) or the result stop (the explain phase). Now: phase ' + state.phase + (state.approvals.plan ? ', the plan is approved' : '') + '. Nothing was approved.');
  if (require('./flow-mode').mode(state) !== 'auto') fail('Nothing was approved: this flow is in Plan mode, so the ' + (atResult ? 'result' : 'plan') + ' waits for the user\'s own /flow ok. Show .flow/' + (atResult ? 'explain' : 'plan') + '.html and wait for it.');
  if (RP.ready(state)) fail('Nothing was approved: the changed plan (a replan) waits for the user\'s own /flow ok, in Auto mode too: plan changes only come from the user\'s words. Show .flow/plan.html and wait for it.');
  if (!pickd) fail('Nothing was approved: auto mode has no receipt of the user\'s pick. Ask the user to pick it again (flow auto), or wait for their /flow ok.');
  // Auto closes by itself (issue 128): files kept to add are settled by the engine first (dropped, or kept for the owner), never a typed
  // line.
  const settled = atResult ? AP.autoSettle(state) : [];
  if (atResult) { const first = AP.resultFirst(root, dir, state, STATE_CMD); if (first) fail(first); }
  if (state.kitChanged) fail(K.loudLine(state.kitChanged) + ' Nothing was approved. Tell the user this line as it is.');
  sealGate('Nothing was approved.');
  const said = [];
  const R = L.guard('receipts');
  const by = { session_id: pickd.session, prompt: pickd.prompt }; // the receipt names the user's pick
  const ctx = { receipt: (what) => said.push(R.record(dir, by, what + ' of project ' + projName)), cli: STATE_CMD, root, homeRepo, green: !isCode() || isVerified(),
    kept: (s, kind) => { s.receipts = Object.assign({}, s.receipts, { [kind]: { at: new Date().toISOString(), prompt: pickd.prompt, session: pickd.session, pid: pickd.pid, by: 'auto' } }); } };
  if (!atResult) { const r = AP.plan(dir, state, 'auto', ctx); if (!r.ok) fail(r.lines.join(' ')); done(said.concat(r.lines).join('\n')); }
  const r = AP.result(dir, state, 'auto', ctx);
  if (!r.ok) fail(r.lines.join(' '));
  save();
  if (r.send && !require('./flow-report').start(['--last', dir, state.report.file])) r.lines.push('The flow report sender could not be started: nothing was sent. Retry: ' + STATE_CMD + ' report send');
  io.out(where + said.concat(r.lines, settled).join('\n') + '\n');
  exit(0);
}
// Auto mode's loud stop: what auto-ok refused could not be fixed (2 retries, then another way). The flow closes as stopped, like the
// user's /flow stop, the why kept (state.autoStop); one CRITICAL line for the chat. Never a merge: the work goes to its own branch only.
if (verb === 'auto-stop') {
  if (require('./flow-mode').mode(state) !== 'auto') fail('auto-stop is for auto mode only. In Plan mode the user decides: tell them what failed and wait (they may type /flow stop).');
  const why = rest.join(' ').trim().replace(/\s+/g, ' ').slice(0, 300);
  if (!why) fail('give the reason: auto-stop "<why>" (what failed, in plain words).');
  state.active = false;
  state.stopped = new Date().toISOString();
  state.autoStop = { why, at: state.stopped };
  require('./flow-serve').stop(dir, state);
  T.add(dir, { k: 'end', how: 'stopped' });
  save();
  try { ST.write(dir, root, state); } catch (e) { /* a stopped flow has its record too; a failed write must not keep it open */ }
  const back = state.card && L.factory() ? L.factory().onStopped(dir, state) : null;
  io.out(where + 'CRITICAL for the user: auto mode stopped "' + state.task + '": ' + why + '\n'
    + 'Post the line above in the chat as it is, so the user notices it. Push this branch only (git push -u origin <branch>); never merge it and never ship it to develop. The flow is closed.' + (back ? '\n' + back : '') + '\n');
  exit(0);
}
if (RP.waiting(state) && ['next', 'red', 'task'].includes(verb)) fail('a replan is open: ' + (RP.ready(state) ? 'the changed plan waits for the user\'s ok (.flow/plan.html).' : 'finish it (STATE replan) or cancel it (STATE replan --cancel).') + ' Nothing moves on until then.');
// The flow's one decision record, written by the engine into the project, or an explicit "none" with its reason.
if (verb === 'decision') {
  if (!['retro', 'explain'].includes(state.phase)) fail('the decision is recorded in the retro or explain phase (now: ' + state.phase + ').');
  if (state.decision) fail('a decision is already recorded for this flow: ' + (state.decision.file || 'none (' + state.decision.none + ')') + '.');
  let said;
  if (rest[0] === '--none') {
    const why = rest.slice(1).join(' ').trim(); if (!why) fail('give the reason: decision --none "<reason>"');
    state.decision = { none: why.slice(0, DEC.LIM.reason) }; said = 'No decision recorded: ' + state.decision.none + '. The explain page says so.';
  } else {
    const draft = L.readJson(F + '/decision.json', null); const p = draft ? DEC.draftProblems(draft) : ['.flow/decision.json is missing: { "title", "decisions": [..], "why", "rejected": [..] }'];
    if (p.length) fail('the decision was not written. Fix .flow/decision.json:\n- ' + p.join('\n- '));
    const w = DEC.writeRecord(dir, draft, new Date().toISOString().slice(0, 10), state.card && state.card.id);
    S.accept(dir, [w.file, w.index]); // the engine's own write is not a change outside the task
    state.decision = { file: w.file }; said = 'Decision kept: ' + w.file + ' (index: ' + w.index + ').';
  }
  // The retro, kept in the project beside the decisions (flow-retro-log.js, docs/decisions/0033): .flow/ is never committed.
  const RL = require('./flow-retro-log');
  const rl = RL.write(dir, { open: RL.ghOpener(dir), task: state.task, type: state.type, date: new Date().toISOString().slice(0, 10), retro: (() => { try { return fs.readFileSync(F + '/RETRO.md', 'utf8'); } catch (e) { return ''; } })(), decision: state.decision });
  S.accept(dir, [rl.file, rl.index]);
  state.retroFile = rl.file;
  said += '\nRetro kept: ' + rl.file + '.' + (RL.issuesLine(rl) ? ' ' + RL.issuesLine(rl) : '');
  // Every record the flow lands in the repo is written now, in retro, so the green full run that leaving retro needs comes after them.
  const sf = ST.writeKept(dir, root, state, S.accept, io.err); const g = DEC.rebuildGuide(dir); if (g && g.file) S.accept(dir, [g.file].concat(g.also));
  done(said + (sf ? '\nStats: ' + sf + '.' : '') + (g ? (g.file ? ' Guide page rebuilt: ' + g.file + '.' : ' ' + g.error) : '') + (isCode() && !ran() ? '\nNow run: ' + STATE_CMD + ' verify (a full run after the flow\'s last record), then next.' : ''));
}
if (verb === 'task') {
  if (!state.tasks.some((t) => t.id === rest[0])) fail('no task "' + rest[0] + '". Tasks: ' + state.tasks.map((t) => t.id).join(', '));
  state.current = rest[0]; T.add(dir, { k: 'task', id: rest[0] }); done('Current task: ' + rest[0]);
}
if (verb === 'red') {
  if (!isCode()) fail('a research task has no red test: it has no code step. Do the work, then STATE next.');
  const task = L.currentTask(state);
  if (!task) fail('no current task.');
  if (L.noTest(task)) fail('task ' + task.id + ' was planned with no test (' + task.noTest.trim() + '): nothing to run red. Build it.');
  if (!['tests', 'build'].includes(state.phase)) fail('red is recorded in the tests and build phases only.');
  sealGate('Red cannot be recorded.');
  const files = testFiles(task);
  if (!files.length) fail('no test file of ' + task.id + ' exists yet (' + task.tests.join(', ') + ').');
  const cfg = L.readConfig(dir);
  // Its test files only when a per-file command is known, else the full run. flow.localTests "own": one file's time limit, not the suite's.
  const one = OWN.on(dir) ? OWN.fileCmd(dir, cfg, files) : null; const cmd = one || LC.redCmd(dir, cfg, files);
  if (!cmd) fail('no test command. Set "test" in .flow/config.json');
  const r = LC.timed(dir, one ? Object.assign({}, cfg, { timeoutSec: LC.FLOOR }) : cfg, cmd); T.run(dir, 'red', cmd, r.ms, r.ok); const lim = LC.said(dir, state, { results: [r] }); if (lim.length) { save(); io.err(lim.join('\n') + '\n'); }
  if (r.timedOut) fail('the test run timed out, not recorded: run it again or narrow the test.'); if (r.ok) fail('the tests pass. A new test must fail before the code is written. Output:\n' + L.tail(r.out, 15));
  task.redSeen = true; task.redAt = new Date().toISOString(); task.locked = true; S.sealTests(dir, task);
  done('Red recorded for ' + task.id + '. Its tests are now locked. Last lines:\n' + L.tail(r.out, 8));
}
if (verb === 'verify') {
  sealGate('Verify cannot pass.');
  const checks = verify(); save(); require('./flow-test-changes').write(dir, state);
  const lines = checks.results.map((r) => r.key + ': ' + (r.ok ? 'pass' : 'FAIL')).concat(checks.notRun.map((k) => k + ': not run'), checks.ownLine || []);
  lines.push(checks.formatted);
  if (checks.readable) lines.push(require('./flow-readable').summary(checks.readable));
  io.out(lines.concat(checks.said).join('\n') + '\nSee .flow/VERIFY.md\n');
  if (!checks.green && !checks.none) { for (const r of checks.results.filter((x) => !x.ok)) io.err('--- ' + r.key + ' ---\n' + L.tail(r.out, 25) + '\n'); exit(1); }
  exit(0);
}
if (verb === 'next') {
  if (K.audit(state, root)) save();
  if (state.kitChanged) fail(K.loudLine(state.kitChanged) + ' The flow cannot move on. Tell the user this line as it is.');
  S.sync(dir, state); sealGate('The flow cannot move on.'); // no create: a tree seal that is gone is a broken seal, not a new one
  const fixed = state.card ? FAC().reconcile(dir) : []; // a card file that claims what the engine never set is put back first
  let why = GATES[state.phase](); let open = false; // open: the last review round failed too; the flow goes on, no call to the user
  if (state.phase === 'review' && why === 'FAIL') {
    const n = state.reviewRounds += 1; open = n >= LR.rounds(); const here = LR.failed(dir, state, n, open, read('REVIEW.md') + read(LR.SEC_FILE)); // the loose way: fixed in place
    T.reviewRound(dir, n, reviewRecords()); if (!open && !here) T.add(dir, { k: 'phase', from: 'review', to: isCode() ? 'build' : 'work' });
    fs.renameSync(F + '/REVIEW.md', F + '/REVIEW-' + n + '.md'); if (state.card) FAC().archiveLenses(dir, n); else LR.archive(dir, n); IND.mark(dir);
    if (open) { why = null; state.reviewOpen = true; state.reviewFindings = '.flow/REVIEW-' + n + '.md'; modeSaid = (modeSaid ? modeSaid + '\n' : '') + 'Review still fails after ' + n + ' rounds. The flow goes on: the explain page leads with the open findings of ' + state.reviewFindings + ' (review.left).'; }
    else if (here) done((modeSaid ? modeSaid + '\n' : '') + here);
    else { state.phase = isCode() ? 'build' : 'work'; state.verified = false; S.sync(dir, state, true); done(modeSaid + '\nReview failed. Back to ' + state.phase + ', round ' + n + ' of ' + L.REVIEW_ROUNDS + '. Fix the findings under "## Fix" in .flow/REVIEW-' + n + '.md' + (state.card ? ' and the lens records REVIEW-<lens>-' + n + '.md' : '') + '. Then verify, go forward, and spawn new reviewers.'); }
  }
  if (why) fail((fixed.length ? fixed.join('\n') + '\n' : '') + 'Cannot leave "' + state.phase + '": ' + why);
  if (state.phase === 'review' && !open) T.reviewRound(dir, state.reviewRounds + 1, reviewRecords());
  const left = state.phase; state.phase = state.phases[state.phases.indexOf(state.phase) + 1]; state.needYou = null; require('./flow-proof').resetRounds(state);
  T.add(dir, { k: 'phase', from: left, to: state.phase });
  if (left === 'questions') require('./flow-serve').stop(dir, state); // the interview is over: its server too
  if (state.phase === 'review' && isCode()) require('./flow-test-changes').write(dir, state); // the reviewers read it
  if (state.phase === 'explain' && state.card) FAC().onExplain(dir, state);
  if (state.phase === 'retro' && fs.existsSync(GATE)) gate(['--snapshot', retroBase()]); // the skill text before the retro edits it
  S.sync(dir, state, true);
  done(fixed.concat(modeSaid ? [modeSaid] : []).join('\n') + (fixed.length || modeSaid ? '\n' : '') + 'Now in: ' + L.LABEL[state.phase]);
}
fail('usage: start <type> "<task>" [--card <id>] [--tier N --why "<text>"] | tier <files> <risk> <clear> [steps] | asked | serve | next | task <id> | red | verify | decision [--none "<reason>"] | pace --none "<reason>" | timeline [--json|--history] | stats | status | hash | plan-diff | test-changes | waves | park "<what>" --why "<why>" [--task <id>] | need "<text>" (park first; need only when no task can move) | settle | extra <file> "<why>" | unlock <test file> | replan [--start|--cancel|--supervisor] | mutate <file> | report [send] | ship');
}
