'use strict';
// Regression tests for the second review round.
const test = require('node:test'); const assert = require('node:assert');
const { project, hook, cli, state, setState, say, edit, bash, at, page, L, fs } = require('./helper');
const H = require('./helper');
const red = (d) => { const s = state(d); s.tasks.forEach((t) => { t.redSeen = true; t.locked = true; }); setState(d, { tasks: s.tasks }); };
const stop = (d) => hook('flow-proof.js', { hook_event_name: 'Stop' }).code;

test('writing the repo copy of the state cannot approve anything', () => {
  const d = project(); at(d, 'plan');
  const fake = Object.assign(state(d), { approvals: { plan: true, explain: false }, approvedPlan: L.planHash(d) });
  fs.writeFileSync(d + '/.flow/state.json', JSON.stringify(fake)); // what a `cd src && echo ... > ../.flow/state.json` would do
  assert.notEqual(cli(d, 'next').code, 0); assert.equal(state(d).approvals.plan, false);
});
test('relative paths follow cd and the shell cwd', () => {
  const d = project(); at(d, 'plan'); fs.mkdirSync(d + '/src');
  assert.equal(bash(d, 'cd src && echo x > ../.flow/state.json').code, 2);
  assert.equal(bash(d, 'cd src && echo x > login.js').code, 2);
  assert.equal(hook('flow-guard.js', d, { cwd: d + '/src', tool_name: 'Bash', tool_input: { command: 'echo x > ../.flow/tasks.json' } }).code, 0, 'tasks.json may change before approval');
  assert.equal(bash(d, 'cd /tmp && echo x > y.txt').code, 0);
});
test('the state folder, hooks and page builder are protected', () => {
  const d = project(); at(d, 'build');
  const H = L.home() + '/.claude';
  for (const f of [L.statePath(d), H + '/skills/flow/build-page.js', H + '/skills/flow/parts/index.js', H + '/skills/flow/parts/look.css', H + '/hooks/flow-lib.js'])
    assert.equal(edit(d, f, 'Write').code, 2, f);
  assert.equal(edit(d, H + '/skills/flow/SKILL.md', 'Edit').code, 0, 'retro may improve the skill text');
  assert.equal(bash(d, 'rm -rf ~/.claude/flow-state').code, 2);
});
test('nested shells, xargs and find are checked too', () => {
  const d = project(); at(d, 'plan');
  for (const c of ['bash -c "echo x > src/a.js"', "sh -c 'rm src/a.js'", 'cmd /c "echo x > src\\a.js"', 'powershell -c "Set-Content src/a.js x"', 'eval "rm src/a.js"',
    'ls src | xargs rm', 'find src -delete', 'find src -name "*.js" -exec rm {} ;', 'sudo rm src/a.js', 'node -e "$X"', 'node -e "require(\'fs\').symlinkSync(\'/etc\',\'src/l\')"', 'powershell -EncodedCommand abc'])
    assert.equal(bash(d, c).code, 2, c);
  for (const c of ['bash -c "npm test"', 'sh -c "cat src/a.js | grep x"', 'find src -name "*.js"', 'npx tsc --noEmit', 'timeout 60 npm test'])
    assert.equal(bash(d, c).code, 0, c + ': ' + bash(d, c).err);
});
test('git with paths is checked like an edit', () => {
  const d = project(); at(d, 'build'); red(d);
  for (const c of ['git checkout HEAD -- .flow/tasks.json', 'git checkout -- src/_tests/login.test.js', 'git checkout -- src/other.js', 'git restore src/other.js'])
    assert.equal(bash(d, c).code, 2, c);
  assert.equal(bash(d, 'git checkout -- src/login.js').code, 0);
  assert.equal(bash(d, 'git stash').code, 0, 'stash in build: allowed now, the seal catches a locked test it changes');
});
test('npm pkg cannot rewrite the test command, test configs are not test files', () => {
  const d = project(); at(d, 'build'); red(d);
  assert.equal(bash(d, 'npm pkg set scripts.test=true').code, 2);
  assert.equal(edit(d, 'vitest.config.ts', 'Write').code, 2); assert.equal(edit(d, 'jest.config.js', 'Write').code, 2);
});
test('Windows stream names and trailing dots do not hide a protected file', () => {
  const d = project(); at(d, 'build');
  for (const f of ['.flow/state.json::$DATA', '.flow/VERIFY.md.', '.flow/config.json ', '.flow/tasks.json:x']) assert.equal(edit(d, f, 'Write').code, 2, f);
});
test('a "need" the agent sets itself does not let red checks through silently', () => {
  const d = project(); at(d, 'build'); red(d);
  cli(d, 'need', 'which color?');
  const r = hook('flow-proof.js', d, { hook_event_name: 'Stop' }); assert.equal(r.code, 2); assert.match(r.err, /must also say/);
  assert.equal(hook('flow-proof.js', d, { hook_event_name: 'Stop' }).code, 0);
});
test('approval needs the page to show the current plan', () => {
  const d = project(); at(d, 'plan');
  fs.writeFileSync(d + '/.flow/tasks.json', JSON.stringify([{ id: 'T1', title: 'x', files: ['**'], tests: ['t.test.js'] }]));
  assert.match(say(d, '/flow ok').out, /changed after the page was built/); assert.equal(state(d).approvals.plan, false);
  page(d); H.critic(d); say(d, '/flow ok'); assert.equal(state(d).approvals.plan, true); // a changed plan gets a fresh critic (team/INDEPENDENCE.md)
});
test('after the review limit, the flow goes on without asking the user', () => {
  const d = project(); at(d, 'review', { reviewRounds: 3 }); fs.writeFileSync(d + '/green', ''); cli(d, 'verify'); H.signedReview(d, 'RESULT: FAIL\n');
  assert.equal(cli(d, 'next').code, 0); assert.equal(state(d).phase, 'retro'); assert.ok(!state(d).needYou);
  assert.equal(state(d).reviewRounds, 4); assert.equal(state(d).reviewOpen, true);
});
test('./ in tasks.json matches the plan page', () => {
  const d = project(); at(d, 'plan');
  fs.writeFileSync(d + '/.flow/tasks.json', JSON.stringify([{ id: 'T1', title: 'x', files: ['./src/login.js'], tests: ['./src/_tests/login.test.js'] }, { id: 'T2', title: 'y', files: ['src/logout.js'], tests: ['src/_tests/logout.test.js'] }]));
  page(d); H.critic(d); say(d, '/flow ok'); assert.equal(cli(d, 'next').code, 0, cli(d, 'status').err);
});
test('changes to a new, untracked file count as changes', () => {
  const d = project(); for (const a of [['init', '-q'], ['add', '-A'], ['-c', 'user.email=a@b', '-c', 'user.name=t', 'commit', '-qm', 'i']]) if (require('child_process').spawnSync('git', a, { cwd: d }).status !== 0) break;
  fs.writeFileSync(d + '/new.js', 'a'); const a = L.treeHash(d); fs.writeFileSync(d + '/new.js', 'abc'); assert.notEqual(L.treeHash(d), a);
});
