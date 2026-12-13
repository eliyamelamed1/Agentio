'use strict';
// A replan inside the same flow (T11): the user asks for a change mid-flow; the plan is updated in place and approved again with
// one /flow ok. Never a new flow, never a new interview; a finished task is never rewritten.
const test = require('node:test'); const assert = require('node:assert');
const { project, cli, state, setState, say, at, fs, critic, page, TASKS, L, edit, hook } = require('./helper');
const S = require('../flow-seal'); const T = require('../flow-timeline');

const T3 = { id: 'T3', title: 'remember me', files: ['src/remember.js'], tests: ['src/_tests/remember.test.js'] };
const WORDS_LINE = /\[flow\] The user wrote during the work\. If it changes the task: update the plan in place/;
function writePlan(dir, tasks) {
  fs.writeFileSync(dir + '/.flow/tasks.json', JSON.stringify(tasks));
  fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks: tasks.map((t) => ({ id: t.id, files: t.files.concat(t.tests) })) }));
}
/** A feature flow in the given phase (build by default): T1 ran red (its test is locked), T2 is current. */
function building(phase, t2red) {
  const d = project(); at(d, phase || 'build');
  fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/src/_tests/login.test.js', 'red');
  const s = state(d); s.tasks[0].redSeen = true; s.tasks[0].locked = true; s.tasks[0].redAt = new Date().toISOString();
  if (t2red) { s.tasks[1].redSeen = true; s.tasks[1].redAt = new Date().toISOString(); }
  setState(d, { tasks: s.tasks, current: 'T2' });
  return d;
}
/** The agent's step 1: replan --start, the plan files changed, the page rebuilt, a fresh critic signed the new plan. */
function changePlan(d, tasks) { if (!state(d).replan) assert.equal(cli(d, 'replan', '--start').code, 0); writePlan(d, tasks); page(d); critic(d); }

test('replan: a task added in build un-approves the plan, asks the user for the ok and lists it; phase and task stay', () => {
  const d = building(); const old = state(d).approvedPlan; changePlan(d, TASKS.concat(T3));
  assert.doesNotMatch(say(d, 'hi').out, /NEED YOU/, 'the user is asked only once the changed plan is checked');
  const r = cli(d, 'replan'); assert.equal(r.code, 0, r.err);
  const s = state(d); assert.equal(s.approvals.plan, false); assert.equal(s.replan.from, old); assert.ok(s.replan.at); assert.equal(s.replan.ready, true);
  assert.equal(s.phase, 'build'); assert.equal(s.current, 'T2'); assert.equal(s.tasks.length, 2, 'the tasks change only with the user ok');
  assert.match(r.out, /added: T3/);
  assert.match(say(d, 'hi').out, /NEED YOU: approve the changed plan \(\.flow\/plan\.html\)/);
});
test('replan: the user ok approves the changed plan; T1 keeps its red and its lock, T3 starts fresh, T2 stays current', () => {
  const d = building(); changePlan(d, TASKS.concat(T3)); assert.equal(cli(d, 'replan').code, 0);
  const r = say(d, '/flow ok'); assert.match(r.out, /approved the changed plan/);
  const s = state(d); assert.equal(s.approvals.plan, true); assert.equal(s.approvedPlan, L.planHash(d)); assert.equal(s.replan, undefined);
  assert.equal(s.phase, 'build'); assert.equal(s.current, 'T2'); assert.equal(s.needYou || null, null);
  const t1 = s.tasks.find((t) => t.id === 'T1'); assert.equal(t1.redSeen, true); assert.equal(t1.locked, true); assert.ok(t1.redAt);
  const t3 = s.tasks.find((t) => t.id === 'T3'); assert.equal(t3.redSeen, false); assert.equal(t3.locked, false);
  assert.deepEqual(s.tasks.map((t) => t.id), ['T1', 'T2', 'T3']);
  assert.equal(T.read(d).filter((e) => e.k === 'replan').length, 1);
  assert.deepEqual(Array.from(S.check(d, s)), [], 'every seal holds for the new plan');
});
test('replan: a plain "ok" approves too; the locked test of T1 stays locked after the replan', () => {
  const d = building(); changePlan(d, TASKS.concat(T3)); cli(d, 'replan'); say(d, 'ok');
  assert.equal(state(d).approvals.plan, true);
  assert.equal(edit(d, 'src/_tests/login.test.js').code, 2, 'a kept task\'s locked test cannot be written');
  fs.writeFileSync(d + '/src/_tests/login.test.js', 'green now');
  assert.ok(S.check(d, state(d)).includes('src/_tests/login.test.js'), 'its seal is kept');
});
test('replan: a change to a finished task (T1 red) is refused and names it; so is dropping it', () => {
  const d = building();
  changePlan(d, [Object.assign({}, TASKS[0], { files: ['src/login.js', 'src/other.js'] }), TASKS[1], T3]);
  const r = cli(d, 'replan'); assert.notEqual(r.code, 0); assert.match(r.err, /T1/);
  assert.equal(state(d).replan.ready, false); say(d, '/flow ok'); assert.equal(state(d).approvals.plan, false, 'an unchecked replan is never approved');
  changePlan(d, [TASKS[1], T3]); const r2 = cli(d, 'replan'); assert.notEqual(r2.code, 0); assert.match(r2.err, /T1/);
});
test('replan: the user ok re-checks the finished tasks (a plan changed after STATE replan is not taken)', () => {
  const d = building(); changePlan(d, TASKS.concat(T3)); assert.equal(cli(d, 'replan').code, 0);
  changePlan(d, [TASKS[1], T3]); say(d, '/flow ok');
  assert.equal(state(d).approvals.plan, false); assert.deepEqual(state(d).tasks.map((t) => t.id), ['T1', 'T2']);
});
test('replan: the current task is finished once its red is recorded', () => {
  const d = building('build', true);
  changePlan(d, [TASKS[0], Object.assign({}, TASKS[1], { tests: ['src/_tests/logout2.test.js'] })]);
  const r = cli(d, 'replan'); assert.notEqual(r.code, 0); assert.match(r.err, /T2/);
});
test('replan: an unchanged plan is refused; --cancel gives the approval back only for the very plan the user approved', () => {
  const d = building(); assert.match(cli(d, 'replan').err, /no replan is open/);
  assert.equal(cli(d, 'replan', '--start').code, 0); const r = cli(d, 'replan'); assert.notEqual(r.code, 0); assert.match(r.err, /did not change/);
  writePlan(d, TASKS.concat(T3)); assert.notEqual(cli(d, 'replan', '--cancel').code, 0); assert.equal(state(d).approvals.plan, false);
  writePlan(d, TASKS); assert.equal(cli(d, 'replan', '--cancel').code, 0);
  assert.equal(state(d).approvals.plan, true); assert.equal(state(d).replan, undefined);
});
test('replan: refused in the plan and review phases', () => {
  for (const ph of ['plan', 'review']) {
    const d = project(); at(d, ph);
    for (const args of [['replan', '--start'], ['replan']]) {
      const r = cli(d, ...args); assert.notEqual(r.code, 0, ph); assert.match(r.err, /replan is for the tests, build, verify and simplify phases/, ph); assert.equal(state(d).replan, undefined, ph);
    }
  }
});
test('replan: refused without a fresh critic of the new plan', () => {
  const d = building(); changePlan(d, TASKS.concat(T3)); writePlan(d, TASKS.concat(T3, Object.assign({}, T3, { id: 'T4' }))); page(d);
  const r = cli(d, 'replan'); assert.notEqual(r.code, 0); assert.match(r.err, /PLAN-CRITIC/); assert.equal(state(d).replan.ready, false);
});
test('replan: the plan files open only with --start; then project files and the flow stand still', () => {
  const d = building('build', true);
  const frozen = edit(d, '.flow/tasks.json'); assert.equal(frozen.code, 2); assert.match(frozen.err, /frozen.*replan --start/s);
  assert.equal(edit(d, 'src/logout.js').code, 0);
  assert.equal(cli(d, 'replan', '--start').code, 0);
  assert.equal(edit(d, '.flow/tasks.json').code, 0, 'the agent edits the plan files (step 1)');
  assert.equal(edit(d, 'src/logout.js').code, 2, 'no project write without an approved plan');
  assert.notEqual(cli(d, 'next').code, 0); assert.notEqual(cli(d, 'red').code, 0);
  assert.equal(hook('flow-proof.js', d, { hook_event_name: 'Stop' }).code, 2, 'red checks still hold the agent while the replan is only started');
  changePlan(d, TASKS.concat(T3)); assert.equal(cli(d, 'replan').code, 0);
  assert.equal(edit(d, 'src/logout.js').code, 2); assert.doesNotMatch(say(d, 'go on').out, /Nothing waits for the user/);
  const d2 = project(); at(d2, 'review'); const r2 = edit(d2, '.flow/tasks.json'); assert.equal(r2.code, 2); assert.doesNotMatch(r2.err, /replan/, 'after simplify the plan stays frozen');
});
test('replan: a task added in verify sends the flow back to build at that task', () => {
  const d = building('verify', true); changePlan(d, TASKS.concat(T3)); assert.equal(cli(d, 'replan').code, 0);
  assert.equal(state(d).phase, 'verify'); say(d, '/flow ok');
  const s = state(d); assert.equal(s.approvals.plan, true); assert.equal(s.phase, 'build'); assert.equal(s.current, 'T3');
});
test('turn: user words in build get the replan line; "ok" and a short greeting do not', () => {
  const d = building();
  assert.match(say(d, 'please also add a remember me box to the login form').out, WORDS_LINE);
  assert.doesNotMatch(say(d, 'ok').out, WORDS_LINE);
  assert.doesNotMatch(say(d, 'hello there').out, WORDS_LINE);
  const p = project(); at(p, 'plan'); assert.doesNotMatch(say(p, 'please also add a remember me box to the login form').out, WORDS_LINE);
});
