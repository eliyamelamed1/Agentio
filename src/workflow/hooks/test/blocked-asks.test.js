'use strict';
// A project file the guard keeps out of scope is never left as a follow-up (owner's rule, 17 Dec): the guard keeps it as a file to
// add, the result stop lists the exact `/flow add <file>` lines, and the ok is refused until each one is added or dropped.
// Several `/flow add` lines may come in one message.
const test = require('node:test'); const assert = require('node:assert');
const { project, state, say, at, edit, TASKS } = require('./helper');
const RAN = { tasks: TASKS.map((t) => Object.assign({ redSeen: true, locked: false }, t)) }; // the tasks' tests ran red (a flow past build)

test('loose way, explain: an edit to a file in no task is blocked, kept as a file to add, and named as a /flow add line', () => {
  const d = project(); say(d, 'flow trust'); at(d, 'explain');
  const r = edit(d, 'docs/guide.md');
  assert.notEqual(r.code, 0, 'still blocked: the plan does not name it'); assert.match(r.out + r.err, /kept as a file to add/);
  assert.deepEqual(state(d).needAdd, ['docs/guide.md']);
  edit(d, 'docs/guide.md'); assert.deepEqual(state(d).needAdd, ['docs/guide.md'], 'kept once');
  const turn = say(d, 'status?').out; assert.match(turn, /\/flow add docs\/guide\.md/);
});

test('the result ok is refused while a file waits to be added; /flow add or /flow drop settles it', () => {
  const d = project(); say(d, 'flow trust'); at(d, 'explain', RAN); edit(d, 'docs/a.md'); edit(d, 'docs/b.md');
  const r = say(d, '/flow ok'); assert.match(r.out, /Nothing was approved/); assert.match(r.out, /\/flow add docs\/a\.md/);
  assert.equal(state(d).approvals.explain, false);
  say(d, '/flow add docs/a.md');
  assert.deepEqual(state(d).needAdd, ['docs/b.md']); assert.ok(state(d).tasks.find((t) => t.id === 'T1').files.includes('docs/a.md'));
  const drop = say(d, '/flow drop docs/b.md'); assert.match(drop.out, /dropped docs\/b\.md/i); assert.deepEqual(state(d).needAdd, []);
  assert.ok(!state(d).tasks.find((t) => t.id === 'T1').files.includes('docs/b.md'));
  assert.equal(edit(d, 'docs/a.md').code, 0, 'an added file is open in explain the loose way');
});

test('several /flow add lines in one message add every file', () => {
  const d = project(); at(d, 'build');
  const r = say(d, '/flow add src/a.js\n/flow add src/b.js\n\n/flow add src/c.js');
  assert.match(r.out, /src\/a\.js/); assert.match(r.out, /src\/c\.js/);
  const files = state(d).tasks.find((t) => t.id === 'T1').files; for (const f of ['src/a.js', 'src/b.js', 'src/c.js']) assert.ok(files.includes(f), f);
  // a line that is not a /flow add makes the message plain words: nothing is added
  const d2 = project(); at(d2, 'build'); say(d2, '/flow add src/a.js\nand fix it');
  assert.ok(!state(d2).tasks.find((t) => t.id === 'T1').files.includes('src/a.js'));
});

test('strict way, build: a file outside the task is blocked and kept to add', () => {
  const d = project(); say(d, 'flow strict'); at(d, 'build', { tasks: [{ id: 'T1', title: 'login', files: ['src/login.js'], tests: ['src/_tests/login.test.js'], redSeen: true, locked: true }] });
  const r = edit(d, 'src/other.js'); assert.notEqual(r.code, 0); assert.match(r.out + r.err, /kept as a file to add/);
  assert.deepEqual(state(d).needAdd, ['src/other.js']);
  say(d, '/flow add src/other.js'); assert.deepEqual(state(d).needAdd, []); assert.equal(edit(d, 'src/other.js').code, 0);
});
