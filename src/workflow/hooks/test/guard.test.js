'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { project, cli, state, setState, edit, bash, at, fs } = require('./helper');
const red = (dir, id) => { const s = state(dir); s.tasks.find((t) => t.id === id).redSeen = true; s.tasks.find((t) => t.id === id).locked = true; setState(dir, { tasks: s.tasks }); };

test('no flow open: every edit is allowed', () => { assert.equal(edit(project(), 'src/a.js').code, 0); });
test('paused flow: every edit is allowed', () => { const d = project(); at(d, 'plan', { paused: true }); assert.equal(edit(d, 'src/login.js').code, 0); });
test('edit before approval: plan not approved and the agent edits a source file → blocked with the reason', () => {
  const d = project(); at(d, 'plan'); const r = edit(d, 'src/login.js');
  assert.equal(r.code, 2); assert.match(r.err, /plan is not approved/i);
});
test('the flow\'s own files are always allowed, the state file never', () => {
  const d = project(); at(d, 'plan');
  assert.equal(edit(d, '.flow/plan.json', 'Write').code, 0); assert.equal(edit(d, '.flow/DECISIONS.md', 'Write').code, 0);
  assert.equal(edit(d, '.flow/state.json', 'Write').code, 2); assert.equal(edit(d, '.flow/VERIFY.md', 'Write').code, 2);
});
test('tests phase: a test file is allowed, source is blocked', () => {
  const d = project(); at(d, 'tests');
  assert.equal(edit(d, 'src/_tests/login.test.js', 'Write').code, 0);
  const r = edit(d, 'src/login.js'); assert.equal(r.code, 2); assert.match(r.err, /test/i);
});
test('build: source of the current task is blocked until its test ran red', () => {
  const d = project(); at(d, 'build');
  const r = edit(d, 'src/login.js'); assert.equal(r.code, 2); assert.match(r.err, /flow-state\.js"? red/);
  red(d, 'T1'); assert.equal(edit(d, 'src/login.js').code, 0);
});
test('build: a file outside the task is blocked', () => {
  const d = project(); at(d, 'build'); red(d, 'T1');
  const r = edit(d, 'src/other.js'); assert.equal(r.code, 2); assert.match(r.err, /not in task T1/i);
  assert.equal(edit(d, 'src/logout.js').code, 2);
});
test('build: a test that already ran red is locked', () => {
  const d = project(); at(d, 'build'); red(d, 'T1');
  const r = edit(d, 'src/_tests/login.test.js'); assert.equal(r.code, 2); assert.match(r.err, /locked/i);
});
test('review phase: any task file may be fixed, tests stay locked', () => {
  const d = project(); at(d, 'review'); red(d, 'T1'); red(d, 'T2');
  assert.equal(edit(d, 'src/logout.js').code, 0); assert.equal(edit(d, 'src/_tests/logout.test.js').code, 2);
});
test('retro and explain: source is blocked', () => { const d = project(); at(d, 'explain'); assert.equal(edit(d, 'src/login.js').code, 2); });
test('Windows paths with backslashes are understood', () => {
  const d = project(); at(d, 'plan');
  const { hook } = require('./helper');
  const r = hook('flow-guard.js', d, { tool_name: 'Edit', tool_input: { file_path: (d + '/src/login.js').replace(/\//g, '\\') } });
  assert.equal(r.code, 2);
});
test('files outside the project are allowed, the hooks themselves are not', () => {
  const d = project(); at(d, 'plan'); const { hook } = require('./helper'); const home = require('os').homedir();
  assert.equal(hook('flow-guard.js', d, { tool_name: 'Write', tool_input: { file_path: require('os').tmpdir() + '/x.txt' } }).code, 0);
  assert.equal(hook('flow-guard.js', d, { tool_name: 'Edit', tool_input: { file_path: home + '/.claude/hooks/flow-guard.js' } }).code, 2);
  assert.equal(hook('flow-guard.js', d, { tool_name: 'Edit', tool_input: { file_path: home + '/.claude/settings.json' } }).code, 2);
});
test('shell: a write before approval is blocked, a read is not', () => {
  const d = project(); at(d, 'plan');
  assert.equal(bash(d, 'cat src/login.js').code, 0); assert.equal(bash(d, 'git status').code, 0);
  assert.equal(bash(d, 'echo x > src/login.js').code, 2); assert.equal(bash(d, "sed -i 's/a/b/' src/login.js").code, 2);
  assert.equal(bash(d, 'echo "{}" > .flow/plan.json').code, 0);
});
test('shell: touching the state file or VERIFY.md is blocked in every phase', () => {
  const d = project(); at(d, 'build'); red(d, 'T1');
  assert.equal(bash(d, 'echo {} > .flow/state.json').code, 2); assert.equal(bash(d, 'rm .flow/VERIFY.md').code, 2);
  assert.equal(bash(d, 'node -e "require(\'fs\').writeFileSync(\'.flow/state.json\',\'{}\')"').code, 2);
  assert.equal(bash(d, 'cat .flow/state.json').code, 0);
});
test('research type: the work phase allows edits', () => {
  const d = project(); cli(d, 'start', 'research', 'compare queues'); setState(d, { phase: 'work', approvals: { plan: true, explain: false } });
  assert.equal(edit(d, 'notes/report.md', 'Write').code, 0);
});
test('.flow/config.json is the user\'s: the agent cannot write it', () => {
  const d = project(); at(d, 'build');
  assert.equal(edit(d, '.flow/config.json', 'Write').code, 2); assert.equal(bash(d, 'echo {"test":"exit 0"} > .flow/config.json').code, 2);
});
