#!/usr/bin/env node
'use strict';
// The one way to open a flow and to move between phases. Not a Claude Code event: the agent calls it.
//   start <type> "<task>" | asked | next | task <id> | red | verify | status | need "<text>"
const fs = require('fs');
const L = require('./flow-lib');
const dir = L.projectDir({ cwd: process.cwd() });
const F = L.flowDir(dir);
const [verb, ...rest] = process.argv.slice(2);
let state = L.readState(dir);
if (state && state.corrupt) { process.stderr.write('[flow-state] .flow/state.json is damaged. Ask the user to fix or delete it.\n'); process.exit(1); }
const fail = (msg) => { process.stderr.write('[flow-state] ' + msg + '\n'); process.exit(1); };
const done = (msg) => { L.writeState(dir, state); process.stdout.write((msg ? msg + '\n' : '') + L.stepList(state) + '\n'); process.exit(0); };
const exists = (f) => fs.existsSync(F + '/' + f);
const read = (f) => { try { return fs.readFileSync(F + '/' + f, 'utf8'); } catch (e) { return ''; } };
const isCode = () => state.type !== 'research';

function loadTasks() {
  const tasks = L.readJson(F + '/tasks.json', null);
  if (!Array.isArray(tasks) || tasks.length === 0) fail('.flow/tasks.json is missing or empty. It must be a list of tasks: [{ "id": "T1", "title": "...", "files": ["src/a.ts"], "tests": ["src/_tests/a.test.ts"] }]');
  for (const t of tasks) {
    if (!t.id || !t.title) fail('every task in .flow/tasks.json needs an id and a title.');
    if (isCode() && (!Array.isArray(t.files) || !t.files.length || !Array.isArray(t.tests) || !t.tests.length)) fail('task ' + t.id + ' needs "files" and "tests" (lists of paths or globs). The guard hook allows edits only to these.');
  }
  const plan = L.readJson(F + '/plan.json', null);
  if (plan && Array.isArray(plan.tasks)) {
    // The guard enforces tasks.json; the user approved plan.json. They must say the same thing.
    for (const t of tasks) {
      const p = plan.tasks.find((x) => x.id === t.id);
      if (!p) fail('task ' + t.id + ' is in tasks.json but not on the plan page.');
      const n = (f) => L.norm(f).replace(/^\.\//, '');
      const shown = (p.files || []).map(n);
      const hidden = (t.files || []).concat(t.tests || []).filter((f) => !shown.includes(n(f)));
      if (hidden.length) fail('task ' + t.id + ': ' + hidden.join(', ') + ' is in tasks.json but not in the "files" the plan page shows. List every file and test the task touches in plan.json too.');
    }
  } else if (state.phases.includes('plan')) fail('.flow/plan.json is missing.');
  state.tasks = tasks.map((t) => Object.assign({ redSeen: false, locked: false }, t));
  state.current = state.tasks[0].id;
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
  const checks = L.runChecks(dir);
  L.writeVerify(dir, checks);
  state.verified = checks.green; state.verifiedTree = checks.green ? L.treeHash(dir) : null;
  return checks;
}
function isVerified() {
  if (!state.verified || !/^RESULT: GREEN$/m.test(read('VERIFY.md'))) return false;
  const now = L.treeHash(dir);
  return !(now && state.verifiedTree && now !== state.verifiedTree);
}
const GATES = {
  questions: () => (state.asked && !state.answered ? 'the questions page waits for the user. Stop until they answer.' : null),
  reproduce: () => { loadTasks(); return null; },
  plan: () => {
    if (!state.approvals.plan) return 'the plan is not approved. Build the plan page, show it, and wait. Only the user can approve it (/flow ok).';
    if (state.approvedPlan !== L.planHash(dir)) { state.approvals.plan = false; L.writeState(dir, state); return 'plan.json or tasks.json changed after the user approved them. Rebuild the page and ask again.'; }
    loadTasks();
    if (!exists('plan.html')) return '.flow/plan.html is missing. Build it with build-page.js plan.';
    return null;
  },
  tests: () => (L.currentTask(state) && L.currentTask(state).redSeen ? null : 'the test of ' + state.current + ' has not run red. Write it, then run: flow-state.js red'),
  build: () => { const t = state.tasks.find((x) => !x.redSeen); return t ? 'task ' + t.id + ' never went red, so it was not built test-first. Run: flow-state.js task ' + t.id : null; },
  work: () => null,
  verify: () => (isVerified() ? null : 'not verified. Run: flow-state.js verify (tests, typecheck and lint must be green on the current files).'),
  simplify: () => (isVerified() ? null : 'the simplify pass changed files. Run: flow-state.js verify'),
  review: () => {
    if (isCode() && !isVerified()) return 'files changed since the last green run. Run: flow-state.js verify';
    const text = read('REVIEW.md'); const m = /^RESULT: (PASS|FAIL)\s*$/m.exec(text);
    if (!m) return '.flow/REVIEW.md needs one line that is exactly "RESULT: PASS" or "RESULT: FAIL", written by the review agent.';
    if (m[1] === 'FAIL') return 'FAIL';
    const skipped = (/^## Skipped[ \t]*$([\s\S]*?)(?=^## )/m.exec(text + '\n## ') || [, ''])[1].split(/\r?\n/).filter((l) => /^\s*[-*] /.test(l));
    const bare = skipped.filter((l) => !/reason:/i.test(l));
    return bare.length ? 'every skipped finding needs a reason ("- finding — reason: ..."). Missing on ' + bare.length + ' line(s).' : null;
  },
  retro: () => (exists('RETRO.md') ? null : '.flow/RETRO.md is missing. Write up to 3 lessons.'),
  explain: () => (exists('explain.html') ? 'the explain page is built. The flow now waits for the user (/flow ok). Do not continue.' : '.flow/explain.html is missing. Build it with build-page.js explain.'),
};

if (verb === 'start') {
  const [type, ...words] = rest;
  if (!L.isType(type)) fail('unknown type "' + type + '". Use: ' + Object.keys(L.TYPES).join(', '));
  if (!words.join(' ').trim()) fail('give the task in one line: start ' + type + ' "<task>"');
  if (state && state.active) fail('a flow is already open: "' + state.task + '" (phase ' + state.phase + '). Finish it, or ask the user.');
  fs.mkdirSync(F, { recursive: true });
  // The last task's files move to .flow/history/<time>/ so nothing (decisions, later list) is lost.
  const old = ['VERIFY.md', 'REVIEW.md', 'RETRO.md', 'DECISIONS.md', 'LATER.md', 'plan.html', 'explain.html', 'questions.html', 'tasks.json', 'plan.json', 'explain.json', 'questions.json'].filter((f) => fs.existsSync(F + '/' + f)).concat(fs.existsSync(F) ? fs.readdirSync(F).filter((f) => /^REVIEW-\d+\.md$/.test(f)) : []);
  if (old.length) { const h = F + '/history/' + new Date().toISOString().replace(/[:.]/g, '-'); fs.mkdirSync(h, { recursive: true }); for (const f of old) fs.renameSync(F + '/' + f, h + '/' + f); }
  state = { active: true, paused: false, type, task: words.join(' ').trim(), phases: L.TYPES[type], phase: L.TYPES[type][0], approvals: { plan: false, explain: false }, tasks: [], current: null, proofRounds: 0, reviewRounds: 0, verified: false, started: new Date().toISOString() };
  done('Flow opened. Type: ' + type + '.');
}
if (!state || !state.active) fail('no flow is open. Run: start <type> "<task>"');
if (verb === 'status') done();
if (verb === 'asked') {
  if (state.phase !== 'questions') fail('asked is for the questions phase only.');
  if (!exists('questions.html')) fail('.flow/questions.html is missing. Build it first.');
  state.asked = true; state.answered = false; done('The questions page is shown. Stop and wait for the answers.');
}
if (verb === 'need') { state.needYou = rest.join(' ').trim() || null; state.needBy = 'agent'; state.redNoted = false; done(); }
if (verb === 'task') {
  if (!state.tasks.some((t) => t.id === rest[0])) fail('no task "' + rest[0] + '". Tasks: ' + state.tasks.map((t) => t.id).join(', '));
  state.current = rest[0]; done('Current task: ' + rest[0]);
}
if (verb === 'red') {
  const task = L.currentTask(state);
  if (!task) fail('no current task.');
  if (!['tests', 'build'].includes(state.phase)) fail('red is recorded in the tests and build phases only.');
  const files = testFiles(task);
  if (!files.length) fail('no test file of ' + task.id + ' exists yet (' + task.tests.join(', ') + ').');
  const cfg = L.readConfig(dir);
  const cmd = cfg.testFile ? cfg.testFile.replace('{files}', () => files.map((f) => '"' + f + '"').join(' ')) : cfg.test;
  if (!cmd) fail('no test command. Set "test" in .flow/config.json');
  const r = L.run(cmd, dir, cfg.timeoutSec);
  if (r.ok) fail('the tests pass. A new test must fail before the code is written. Output:\n' + L.tail(r.out, 15));
  task.redSeen = true; task.locked = true;
  done('Red recorded for ' + task.id + '. Its tests are now locked. Last lines:\n' + L.tail(r.out, 8));
}
if (verb === 'verify') {
  const checks = verify(); L.writeState(dir, state);
  const lines = checks.results.map((r) => r.key + ': ' + (r.ok ? 'pass' : 'FAIL')).concat(checks.notRun.map((k) => k + ': not run'));
  process.stdout.write(lines.join('\n') + '\nSee .flow/VERIFY.md\n');
  if (!checks.green) { for (const r of checks.results.filter((x) => !x.ok)) process.stderr.write('--- ' + r.key + ' ---\n' + L.tail(r.out, 25) + '\n'); process.exit(1); }
  process.exit(0);
}
if (verb === 'next') {
  const why = GATES[state.phase]();
  if (state.phase === 'review' && why === 'FAIL') {
    if (state.reviewRounds >= L.MAX_ROUNDS) { state.needBy = 'hook'; state.needKind = 'review'; state.needYou = 'the review still fails after ' + L.MAX_ROUNDS + ' fix rounds. See .flow/REVIEW.md and decide.'; L.writeState(dir, state); fail(state.needYou + ' Stop and ask the user.'); }
    state.reviewRounds += 1; state.phase = isCode() ? 'build' : 'work'; state.verified = false; fs.renameSync(F + '/REVIEW.md', F + '/REVIEW-' + state.reviewRounds + '.md');
    done('Review failed. Back to ' + state.phase + ', round ' + state.reviewRounds + ' of ' + L.MAX_ROUNDS + '. Fix the findings under "## Fix" in .flow/REVIEW-' + state.reviewRounds + '.md. New tests go in new test files. Then verify, go forward, and spawn new reviewers.');
  }
  if (why) fail('Cannot leave "' + state.phase + '": ' + why);
  state.phase = state.phases[state.phases.indexOf(state.phase) + 1]; state.needYou = null; state.proofRounds = 0;
  done('Now in: ' + L.LABEL[state.phase]);
}
fail('usage: start <type> "<task>" | next | task <id> | red | verify | status | need "<text>"');
