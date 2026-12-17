'use strict';
// A code task planned with no test: "noTest": "<why>" in place of "tests" (core plan, PR 5). The plan accepts it, the plan page shows the
// reason, and neither gate (red, test first) holds the task up, in either way, with no "past a rule" record.
const test = require('node:test'); const assert = require('node:assert');
const { fs, project, cli, state, edit, at, setState, L } = require('./helper');
const RP = require('../flow-replan');
const B = require('../../skills/flow/build-page.js'); const F = require('../../skills/flow/test/plan-fixture.js'); // T7: plan-page.js is gone; the page is built from the parts

const WHY = 'a log line nobody reads; nothing a real input reaches';
const NT = { id: 'T1', title: 'log line', files: ['src/login.js'], noTest: WHY };
const plan = (tasks) => ({ title: 'x', tasks: tasks.map((t) => Object.assign({ id: t.id, title: t.title, files: t.files.concat(t.tests || []) }, t.noTest !== undefined ? { noTest: t.noTest } : {})) });
const read = (tasks, p) => { const d = project(); fs.mkdirSync(d + '/.flow', { recursive: true }); fs.writeFileSync(d + '/.flow/tasks.json', JSON.stringify(tasks)); fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify(p || plan(tasks))); return RP.read(d, { type: 'feature', phases: ['plan'] }); };

test('the plan accepts a reason in place of tests; a blank reason, both at once, or a reason missing from plan.json is refused', () => {
  const ok = read([NT]); assert.ok(!ok.error, ok.error); assert.deepEqual(ok.tasks[0].tests, []);
  assert.match(read([Object.assign({}, NT, { noTest: ' ' })]).error, /"noTest" is the reason in words/);
  assert.match(read([Object.assign({}, NT, { tests: ['src/_tests/a.test.js'] })]).error, /both "tests" and "noTest"/);
  assert.match(read([NT], { title: 'x', tasks: [{ id: 'T1', files: ['src/login.js'] }] }).error, /same in plan\.json/);
  assert.match(read([{ id: 'T1', title: 'x', files: ['src/a.js'] }]).error, /or "noTest"/);
});

test('the plan page shows the reason', () => {
  // RED until parts/validate.js accepts a task's "noTest" and parts/plan.js draws it (the T7 report says what to change): the new plan page refuses the field today
  const html = B.render('plan', F.plan((d) => { d.tasks[0].noTest = WHY; delete d.tasks[0].tests; delete d.tasks[0].test; d.tasks[0].proof = ['a hand check']; }), { reply: 'ok' });
  assert.ok(html.includes('data-no-test="T1"') && html.includes('Not tested: ' + WHY), 'the reason is on the page');
});

test('no red step, no block: the tests phase is left, its file is edited in build, build is left, and nothing is recorded past a rule', () => {
  const d = project(); at(d, 'tests', { tasks: [Object.assign({ redSeen: false, locked: false, tests: [] }, NT)], current: 'T1' });
  const r = cli(d, 'red'); assert.notEqual(r.code, 0); assert.match(r.err, /planned with no test/);
  assert.equal(cli(d, 'next').code, 0); assert.equal(state(d).phase, 'build');
  assert.equal(edit(d, 'src/login.js', 'Write').code, 0, 'not "write the test first"');
  const n = cli(d, 'next'); assert.equal(n.code, 0, n.err); assert.equal(state(d).phase, 'simplify');
  assert.ok(!(state(d).loosened || []).some((x) => x.kind === 'tests-first'), 'no record past a rule');
  setState(d, { phase: 'build' }); assert.ok(L.testFirst(state(d).tasks[0]));
});
