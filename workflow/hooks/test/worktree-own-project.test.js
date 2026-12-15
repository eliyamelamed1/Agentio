'use strict';
// Each worktree is its own project (docs/decisions/0021), also for a worktree INSIDE the main checkout (.claude/worktrees/<name>, where
// Claude Code puts them): Claude Code still names the main checkout as the project folder, so the hooks read the worktree from the cwd.
// Its files are its own, not the main flow's; it keeps its own flow state; the main checkout's own files stay guarded as before.
const test = require('node:test'); const assert = require('node:assert');
const cp = require('child_process');
const { project, hook, cli, at, state, setState, fs, L, TRANSCRIPT } = require('./helper');
const S = require('../flow-seal');
const git = (d, ...a) => { const r = cp.spawnSync('git', ['-c', 'user.email=a@b', '-c', 'user.name=t', '-c', 'init.defaultBranch=main'].concat(a), { cwd: d, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r; };

/** A main checkout with a worktree inside it and a flow open in build in the main one (T1 red). */
function setup() {
  const d = project(); fs.mkdirSync(d + '/src'); fs.writeFileSync(d + '/src/login.js', ''); fs.writeFileSync(d + '/src/other.js', ''); fs.writeFileSync(d + '/.gitignore', '.flow/\n');
  git(d, 'init', '-q'); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'base');
  const wt = d + '/.claude/worktrees/side'; git(d, 'worktree', 'add', '-q', wt, '-b', 'side');
  at(d, 'build'); setState(d, { tasks: state(d).tasks.map((t) => Object.assign({}, t, { redSeen: true })) });
  // The hooks as Claude Code runs them for a session in the worktree: the project folder is the main checkout, the cwd is the worktree.
  const edit = (file, cwd) => hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: file }, cwd: cwd || wt });
  const bash = (command, cwd) => hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: cwd || wt });
  const say = (prompt, cwd) => hook('flow-turn.js', d, { hook_event_name: 'UserPromptSubmit', session_id: 'test-session', transcript_path: TRANSCRIPT, prompt, cwd: cwd || wt });
  return { d, wt, edit, bash, say };
}
/** L.projectDir as a hook reads it: CLAUDE_PROJECT_DIR is the main checkout. */
function projectDir(top, cwd) {
  const was = process.env.CLAUDE_PROJECT_DIR; process.env.CLAUDE_PROJECT_DIR = top;
  try { return L.projectDir({ cwd }); } finally { if (was === undefined) delete process.env.CLAUDE_PROJECT_DIR; else process.env.CLAUDE_PROJECT_DIR = was; }
}

test('the project of a cwd inside a worktree is the worktree; a forged .git file changes nothing', () => {
  const { d, wt } = setup(); fs.mkdirSync(wt + '/src/deep', { recursive: true });
  assert.equal(projectDir(d, wt), wt); assert.equal(projectDir(d, wt + '/src/deep'), wt);
  assert.equal(projectDir(d, d), d); assert.equal(projectDir(d, d + '/src'), d);
  const fake = d + '/.claude/worktrees/fake'; fs.mkdirSync(fake); fs.writeFileSync(fake + '/.git', fs.readFileSync(wt + '/.git', 'utf8'));
  assert.equal(projectDir(d, fake), d, 'the repository does not name it as its worktree');
  const own = d + '/nested'; fs.mkdirSync(own); git(own, 'init', '-q');
  assert.equal(projectDir(d, own), d, 'a repository of its own inside is not a worktree');
});
test('the main flow does not own the worktree\'s files: an edit there passes, in build and at the plan stop', () => {
  const { d, wt, edit, bash } = setup();
  assert.equal(edit(wt + '/src/other.js').code, 0, 'not in task T1 of the main flow, and not its file: ' + edit(wt + '/src/other.js').err);
  assert.equal(bash('echo x > src/other.js').code, 0, 'a shell write in the worktree');
  assert.equal(edit(wt + '/src/other.js', d).code, 0, 'whatever folder the call comes from');
  setState(d, { phase: 'plan', approvals: { plan: false, explain: false } });
  assert.equal(edit(wt + '/src/login.js').code, 0, 'the main flow waits at its plan stop; the worktree goes on');
  assert.equal(bash('git checkout -- src/other.js').code, 0, 'git in the worktree moves the worktree\'s files');
  assert.equal(bash('git checkout -- src/other.js', d).code, 2, 'git in the main checkout is still held at the plan stop');
});
test('the main checkout\'s own files stay guarded, also from a session whose cwd is the worktree', () => {
  const { d, wt, edit, bash } = setup();
  const r = edit(d + '/src/other.js'); assert.equal(r.code, 2); assert.match(r.err, /src\/other\.js is not in task T1/);
  assert.equal(edit(d + '/src/login.js').code, 0, 'the task\'s own file');
  assert.equal(bash('echo x > ../../../src/other.js').code, 2, 'a shell write that steps out of the worktree');
  assert.equal(edit(d + '/.flow/state.json').code, 2, 'the main flow\'s state');
  assert.equal(bash('rm -rf "' + d + '/src"').code, 2, 'a folder of the main checkout');
  setState(d, { phase: 'plan', approvals: { plan: false, explain: false } });
  assert.equal(edit(d + '/src/login.js').code, 2, 'the plan stop holds for the main checkout');
  assert.equal(edit(wt + '/../../../src/login.js').code, 2, 'a path through the worktree back into the main checkout');
});
test('a prompt in the worktree is not the main flow\'s turn: no step list of it, and its approval words change nothing there', () => {
  const { d, say } = setup(); setState(d, { phase: 'plan', approvals: { plan: false, explain: false } });
  assert.match(say('hello', d).out, /add login/, 'in the main checkout the flow speaks');
  const r = say('/flow ok'); assert.doesNotMatch(r.out, /add login|Tests first|\(Current\)/, r.out);
  assert.equal(state(d).approvals.plan, false, 'a prompt in the worktree approves nothing in the main flow');
});
test('the worktree keeps its own flow state, and its own flow guards its own files', () => {
  const { d, wt, edit } = setup();
  const r = cp.spawnSync(process.execPath, [require('path').join(__dirname, '..', 'flow-state.js'), 'start', 'feature', 'side task'], { cwd: wt, encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }) });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(L.readState(wt).task, 'side task'); assert.equal(state(d).task, 'add login', 'the main flow is untouched');
  assert.ok(fs.existsSync(wt + '/.flow/state.json'), 'its .flow/ is in the worktree');
  const e = edit(wt + '/src/other.js'); assert.equal(e.code, 2, 'its own flow is at the questions step: no project file changes'); assert.match(e.err, /plan is not approved yet/);
  assert.equal(edit(d + '/src/login.js').code, 0, 'the main flow\'s task file is still open');
  assert.equal(cli(d, 'status').code, 0);
});
test('the main flow\'s seals and tree fingerprint leave the worktree\'s files out', () => {
  const { d, wt } = setup();
  assert.deepEqual(Array.from(S.check(d, state(d))), []); const before = L.treeHash(d);
  fs.writeFileSync(wt + '/src/other.js', 'changed in the worktree\n'); fs.writeFileSync(wt + '/src/new.js', 'new in the worktree\n');
  assert.deepEqual(Array.from(S.check(d, state(d))), [], 'no CHANGED OUTSIDE THE TASK for another project\'s files');
  assert.equal(L.treeHash(d), before, 'the verified tree of the main checkout does not move');
  assert.ok(!S.treeFiles(d).some((f) => f.startsWith('.claude/worktrees/')), 'the tree seal lists none of them');
  fs.writeFileSync(d + '/src/other.js', 'changed in the main checkout\n');
  assert.deepEqual(Array.from(S.check(d, state(d))), ['src/other.js'], 'the main checkout\'s own files still count');
  assert.notEqual(L.treeHash(d), before);
});
