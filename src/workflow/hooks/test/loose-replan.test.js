'use strict';
// T6, a change the user writes mid-work, in the loose way: the changed plan is shown at once, with no checker rounds before it, and
// waits for the user's one ok. And, in both ways, a plan page line over its length cap is cut with a mark instead of refusing the page.
// More cases (the strict way still needs the critic; the first plan approval needs it in both ways; the cut is recorded; missing
// parts still refuse): loose-replan-more.test.js.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const TMP = require('../../../../test/tmp.js');
const { fs, L, project, cli, state, setState, say, at, page, TASKS } = require('./helper');
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
const BUILD = path.join(HOOKS, '..', 'skills', 'flow', 'build-page.js');
const FX = path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures', 'plan.json');
const T3 = { id: 'T3', title: 'remember me', files: ['src/remember.js'], tests: ['src/_tests/remember.test.js'] };

test('the loose way: a changed plan is ready to show with no critic record, and waits for the user\'s one ok', () => {
  const d = project(); assert.match(say(d, 'flow trust').out, /the loose way/);
  at(d, 'build'); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0, locked: false })), current: 'T2' });
  assert.equal(cli(d, 'replan', '--start').code, 0);
  const tasks = TASKS.concat(T3); fs.writeFileSync(d + '/.flow/tasks.json', JSON.stringify(tasks));
  fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks: tasks.map((t) => ({ id: t.id, files: t.files.concat(t.tests) })) }));
  page(d); fs.rmSync(d + '/.flow/PLAN-CRITIC.md', { force: true }); // no checker signed this plan
  const r = cli(d, 'replan'); assert.equal(r.code, 0, r.err); assert.match(r.out, /added: T3/);
  const s = state(d); assert.equal(s.replan.ready, true); assert.equal(s.approvals.plan, false, 'it waits for the user');
  assert.match(L.waiting(s), /approve the changed plan/); assert.ok(s.loosened.some((x) => x.kind === 'plan-change'), 'recorded');
  const ok = say(d, 'ok'); assert.match(ok.out, /approved the changed plan/);
  assert.equal(state(d).approvals.plan, true); assert.deepEqual(state(d).tasks.map((t) => t.id), ['T1', 'T2', 'T3']);
});

test('a plan page line over its length cap is cut at the cap with "…", and the page builds', () => {
  const dir = TMP.make('cut-'); fs.mkdirSync(dir + '/.flow');
  const plan = JSON.parse(fs.readFileSync(FX, 'utf8')); plan.tasks[1].title = 'A'.repeat(99) + 'BBBBBBBBBB';
  fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify(plan));
  const r = cp.spawnSync(process.execPath, [BUILD, 'plan', '--dir', dir], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
  const html = fs.readFileSync(dir + '/.flow/plan.html', 'utf8');
  assert.ok(html.includes('A'.repeat(99) + '…'), 'cut at the cap with a mark'); assert.ok(!html.includes('ABBB'), 'the rest is not on the page');
  assert.ok(fs.readFileSync(dir + '/.flow/plan.json', 'utf8').includes('A'.repeat(99) + 'BBBBBBBBBB'), 'the full text stays in plan.json');
});
