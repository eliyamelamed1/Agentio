'use strict';
// A project file the guard keeps out of scope is never left as a follow-up (owner's rule, 17 Dec): the guard keeps it as a file to
// add, the result stop lists the exact `/flow add <file>` lines, and the ok is refused until each one is added or dropped.
// Several `/flow add` lines may come in one message.
const test = require('node:test'); const assert = require('node:assert');
const { project, state, say, at, edit, TASKS, fs } = require('./helper');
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
  // added is not done: the ok waits until the file changed after its add
  assert.match(say(d, '/flow ok').out, /docs\/a\.md was added but has not changed since/);
  fs.mkdirSync(d + '/docs', { recursive: true }); fs.writeFileSync(d + '/docs/a.md', 'done');
  const t = new Date(Date.now() + 2000); fs.utimesSync(d + '/docs/a.md', t, t);
  assert.doesNotMatch(say(d, '/flow ok').out, /docs\/a\.md was added/);
});

test('strict way: a file kept in build and added at the result stop is open there until the ok; a file that joined a task another way is not waiting', () => {
  const { setState } = require('./helper');
  const d = project(); say(d, 'flow strict'); at(d, 'build', RAN);
  edit(d, 'src/other.js'); edit(d, 'src/more.js'); assert.deepEqual(state(d).needAdd, ['src/other.js', 'src/more.js']);
  fs.writeFileSync(d + '/.flow/explain.html', '<html>'); setState(d, { phase: 'explain' });
  say(d, '/flow add src/other.js');
  assert.equal(edit(d, 'src/other.js').code, 0, 'open to finish it, the strict way too');
  assert.notEqual(edit(d, 'src/login.js').code, 0, 'the rest of the plan stays closed in explain, the strict way');
  assert.ok((state(d).loosened || []).some((x) => x.kind === 'after-review' && x.what === 'src/other.js'), 'the edit is recorded as not reviewed');
  assert.equal(state(d).verified, false, 'the full run repeats');
  const s = state(d); s.tasks[1].files = s.tasks[1].files.concat('src/more.js'); setState(d, { tasks: s.tasks }); // joined T2 (STATE extra)
  assert.match(say(d, '/flow ok').out, /src\/other\.js was added but has not changed since/);
  assert.doesNotMatch(say(d, 'status?').out, /\/flow add src\/more\.js/);
});

test('the home\'s own flow: a kit source in no task is kept to add; the installed copy never is', () => {
  const { homeRepo, hedit } = require('./helper'); const path = require('path');
  const w = homeRepo(); const h = w.home;
  for (const f of ['src/workflow/hooks/flow-guard.js', 'src/workflow/hooks/flow-lib.js', '.claude/hooks/flow-guard.js', '.claude/settings.json']) { fs.mkdirSync(path.dirname(h + '/' + f), { recursive: true }); fs.writeFileSync(h + '/' + f, ''); }
  at(h, 'build', { tasks: [{ id: 'T1', title: 'kit', files: ['src/workflow/hooks/flow-lib.js'], tests: ['src/workflow/hooks/test/lib.test.js'], redSeen: true }], current: 'T1' });
  const r = hedit(h, h, h + '/src/workflow/hooks/flow-guard.js', 'Write');
  assert.notEqual(r.code, 0); assert.match(r.err + r.out, /kept as a file to add/);
  assert.deepEqual(state(h).needAdd, ['src/workflow/hooks/flow-guard.js']);
  hedit(h, h, h + '/.claude/hooks/flow-guard.js', 'Write'); assert.deepEqual(state(h).needAdd, ['src/workflow/hooks/flow-guard.js']);
});

test('never kept to add: the safety list, names the user cannot type as one word, and more than 10 files', () => {
  const d = project(); say(d, 'flow strict'); at(d, 'build', RAN);
  for (const f of ['.github/workflows/ci.yml', '.git/hooks/pre-commit', 'install.js', '.env.local', 'docs/my file.md']) {
    const r = edit(d, f); assert.doesNotMatch(r.out + r.err, /kept as a file to add/, f);
  }
  assert.deepEqual(state(d).needAdd || [], []);
  for (let i = 0; i < 12; i++) edit(d, 'src/x' + i + '.js');
  assert.equal(state(d).needAdd.length, 10);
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
