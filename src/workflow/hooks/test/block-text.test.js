'use strict';
// A guard block names the way out (the Edit or Write tool, a STATE command, .flow/LATER.md) instead of sending the agent to the user:
// the user is called at the interview, the plan approval and the final approval only. Nothing is unblocked here; only the words change.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path');
const { fs, at, project, edit, bash, setState, homeRepo, hedit, hbash, hcli } = require('./helper');
const SRC = path.resolve(__dirname, '..');

const WAY_OUT = /Edit or Write tool|Edit tool|STATE|flow-state\.js|LATER\.md/;
const TO_USER = /tell the user|ask the user/i;
const USER_CMD = /\/flow (off|add)\b/;
/** A real block of one kind: exit 2, a way out named, no hand-off to the user, plus the words this kind must say. */
function wayOut(r, kind, own) {
  assert.equal(r.code, 2, kind + ': expected a block\n' + r.err);
  assert.match(r.err, WAY_OUT, kind + ': names a way out\n' + r.err);
  assert.doesNotMatch(r.err, TO_USER, kind + ': sends the agent to the user\n' + r.err);
  assert.doesNotMatch(r.err, USER_CMD, kind + ': advertises a user command\n' + r.err);
  if (own) assert.match(r.err, own, kind + ': its own route\n' + r.err);
}
/** A plain repo in build, task T1 (src/login.js) current and red seen; a live .claude/ copy of the kit. */
function buildRepo(patch) {
  const d = project(); fs.mkdirSync(d + '/.claude/hooks', { recursive: true }); fs.writeFileSync(d + '/.claude/hooks/flow-guard.js', '');
  fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/src/login.js', ''); fs.writeFileSync(d + '/src/_tests/login.test.js', '');
  at(d, 'build'); setState(d, Object.assign({ tasks: require('./helper').TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0 })), current: 'T1' }, patch || {}));
  return d;
}
/** A home like Agentio itself: kit sources, the installer, the live .claude/ copy; project a has a bug flow open. */
function kitHome() {
  const w = homeRepo(); const h = w.home;
  for (const f of ['src/workflow/hooks/flow-guard.js', 'src/workflow/hooks/flow-lib.js', 'install.js', '.claude/hooks/flow-guard.js', '.claude/settings.json']) {
    fs.mkdirSync(path.dirname(h + '/' + f), { recursive: true }); fs.writeFileSync(h + '/' + f, '');
  }
  return w;
}

test('every kind of guard block in a plain repo names the way out, never the user', () => {
  const d = buildRepo();
  wayOut(bash(d, 'echo x > $X'), 'shell blind write', /Write each path out/);
  wayOut(edit(d, 'src/other.js'), 'file outside the task', /not in the current task's files: work without it and note it in \.flow\/LATER\.md/);
  wayOut(bash(d, 'npm install left-pad'), 'new package', /package\.json is not in task T1.*work without it/s);
  wayOut(edit(d, 'src/logout.js'), 'file of another task', /STATE|flow-state\.js.* task T2/);
  wayOut(edit(d, '.flow/state.json', 'Write'), '.flow/state.json write', /written by the hooks only/);
  wayOut(edit(d, '.flow/plan.json', 'Write'), 'frozen plan', /frozen.*LATER\.md/s);
  wayOut(edit(d, '.claude/hooks/flow-guard.js', 'Write'), 'kit file', /kit cannot be changed.*No kit file is open now/s);
  wayOut(bash(d, 'rm -rf src'), 'folder the guard cannot name', /Name the files directly/);
  wayOut(bash(d, 'git clean -fd'), 'git discard', /Delete files by name/);
  const t = buildRepo(); setState(t, { phase: 'tests' });
  wayOut(edit(t, 'src/login.js'), 'tests phase, not a test file', /not a test file/);
  const l = buildRepo(); setState(l, { tasks: require('./helper').TASKS.map((x, i) => Object.assign({}, x, { redSeen: i === 0, locked: i === 0 })) });
  wayOut(edit(l, 'src/_tests/login.test.js'), 'locked test', /is locked.*fix the code, not the test; if the test itself is wrong, note it in \.flow\/LATER\.md/is);
  wayOut(bash(l, 'echo x > src\\_tests\\login.test.js'), 'locked test, backslash reading', /is locked.*fix the code, not the test/is);
});
test('kit hooks and scripts that reach them: the block names STATE and the tools, not the user', () => {
  const d = buildRepo(); fs.copyFileSync(SRC + '/flow-turn.js', d + '/.claude/hooks/flow-turn.js');
  wayOut(bash(d, 'node .claude/hooks/flow-turn.js'), 'kit hook run by hand', /runs a kit hook by hand.*STATE/s);
  fs.writeFileSync(d + '/evil.sh', 'node .claude/hooks/flow-turn.js\n');
  wayOut(bash(d, 'bash evil.sh'), 'script that reaches the kit', /evil\.sh mentions a kit hook.*Edit or Write tool/s);
});
test('in a home: the installer and home-wide git name what is open now, not /flow off', () => {
  const w = kitHome(); const h = w.home; assert.equal(hcli(h, w.a, 'start', 'bug', 'fix a').code, 0);
  wayOut(hbash(h, h, 'node install.js --home'), 'install.js', /cannot run while a flow is open \(a\): run it yourself after the flow closes/);
  wayOut(hbash(h, h, 'git stash'), 'home-wide git', /would change the kit.*No kit file is open now/s);
  wayOut(hedit(h, h, h + '/src/workflow/hooks/flow-guard.js', 'Write'), 'kit source', /kit cannot be changed.*No kit file is open now/s);
});
test('the home\'s own flow in build: a kit block names the current task\'s files as the ones open now', () => {
  const w = kitHome(); const h = w.home;
  at(h, 'build', { tasks: [{ id: 'T1', title: 'kit', files: ['src/workflow/hooks/flow-lib.js'], tests: ['src/workflow/hooks/test/lib.test.js'], redSeen: true }], current: 'T1' });
  assert.equal(hedit(h, h, h + '/src/workflow/hooks/flow-lib.js', 'Write').code, 0, 'the task\'s kit source stays open');
  wayOut(hedit(h, h, h + '/src/workflow/hooks/flow-guard.js', 'Write'), 'kit source outside the task', /Open now: the kit sources of task T1 \(src\/workflow\/hooks\/flow-lib\.js, src\/workflow\/hooks\/test\/lib\.test\.js\)/);
  wayOut(hbash(h, h, 'git stash'), 'home-wide git', /Open now: the kit sources of task T1/);
  wayOut(hedit(h, h, h + '/install.js', 'Write'), 'the installer', /Open now: the kit sources of task T1/);
});
test('no string in flow-guard.js sends the agent to the user', () => {
  const src = fs.readFileSync(SRC + '/flow-guard.js', 'utf8');
  assert.doesNotMatch(src, TO_USER); assert.doesNotMatch(src, USER_CMD);
});
test('the flow skill: a block that looks wrong is noted in .flow/LATER.md, not taken to the user', () => {
  const skill = fs.readFileSync(path.resolve(SRC, '../skills/flow/SKILL.md'), 'utf8');
  const rule = (/^- \*\*Blocked by a hook\.\*\*.*$/m.exec(skill) || [''])[0];
  assert.ok(rule, 'the rule is there');
  assert.doesNotMatch(rule, TO_USER); assert.doesNotMatch(rule, USER_CMD);
  assert.match(rule, /LATER\.md/); assert.match(rule, /go on/);
});
