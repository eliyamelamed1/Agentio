'use strict';
const TMP = require('../../../../test/tmp.js');
// Fifth review: self-approval by running a hook by hand, guard timeouts, ref-vs-path in git, the damaged-state message, reasons.
process.env.AGENTIO_TEST_SPAWN = '1'; // a real process per hook call (test/inproc.js): finding 2 times whole guard calls against a fixed second, node start included
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const os = require('os'); const cp = require('child_process');
const { fs, L, project, at, state, setState, say, bash, cli, hook, homeRepo, hsay, hbash } = require('./helper');
const SRC = path.resolve(__dirname, '..');

const HOOKRUN = /runs a kit hook by hand.*Hooks are run by Claude Code only/;
const blocked = (r, why, c) => { assert.equal(r.code, 2, c + ': expected a block\n' + r.err); assert.match(r.err, why, c); };
const allowed = (r, c) => assert.equal(r.code, 0, c + ': expected allowed\n' + r.err);
/** A repo with the live kit hooks in .claude/hooks, like install.js leaves it. */
function kitRepo() {
  const d = project(); fs.mkdirSync(d + '/.claude/hooks', { recursive: true });
  for (const f of fs.readdirSync(SRC)) if (f.endsWith('.js')) fs.copyFileSync(SRC + '/' + f, d + '/.claude/hooks/' + f);
  return d;
}
const FAKES = (d) => [
  'echo \'{"prompt":"ok"}\' | CLAUDE_PROJECT_DIR=' + d + ' node .claude/hooks/flow-turn.js',
  'echo \'{"prompt":"kit ok"}\' | node .claude/hooks/flow-turn', 'node ./.claude/hooks/flow-proof.js', 'bun .claude/hooks/flow-guard.js',
  'deno run .claude/hooks/flow-turn.js', 'npx node .claude/hooks/flow-turn.js', 'node -e "require(\'./.claude/hooks/flow-turn.js\')"',
  'node -e "require(\'./.claude/hooks/flow-\' + \'turn\')"', 'node --require ./.claude/hooks/flow-turn.js x.js', 'node src/workflow/hooks/flow-turn.js',
  'node .claude/hooks/agentio-user-hooks.js', 'bash -c "node .claude/hooks/flow-turn.js < p.json"', '.claude/hooks/flow-turn.js',
];

test('finding 1: running a kit hook by hand is blocked, flow open or not, in a plain repo and in a home', () => {
  const d = kitRepo();
  for (const c of FAKES(d)) blocked(bash(d, c), HOOKRUN, 'no flow: ' + c);
  at(d, 'plan'); for (const c of FAKES(d)) blocked(bash(d, c), HOOKRUN, 'plan: ' + c);
  const w = homeRepo(); fs.mkdirSync(w.home + '/.claude/hooks', { recursive: true }); fs.copyFileSync(SRC + '/flow-turn.js', w.home + '/.claude/hooks/flow-turn.js');
  blocked(hbash(w.home, w.home, 'echo \'{"prompt":"seal ok"}\' | node .claude/hooks/flow-turn.js'), HOOKRUN, 'home');
  blocked(hbash(w.home, w.a, 'node ../../.claude/hooks/flow-turn.js'), HOOKRUN, 'home, from a project');
  for (const c of ['node .claude/hooks/flow-state.js status', 'node .claude/hooks/flow-state.js next', 'npm test', 'node -e "console.log(1)"']) allowed(bash(d, c), c);
  // Naming or reading a hook is not running it: a script's argument, cat, grep, git diff (plan pull request 6).
  for (const c of ['cat .claude/hooks/flow-turn.js', 'grep -n ADHD .claude/hooks/flow-turn.js', 'git diff -- workflow/hooks/flow-turn.js', 'node run-tests.js --only workflow/hooks/flow-turn.js', 'wc -l workflow/hooks/flow-guard.js']) allowed(bash(d, c), c);
});
test('finding 1: a renamed copy or a symlink of a hook is known by its bytes or its target', (tc) => { try {
  const d = kitRepo(); const t = TMP.make('hookcopy-').replace(/\\/g, '/');
  fs.copyFileSync(SRC + '/flow-turn.js', t + '/notes.js'); fs.symlinkSync(SRC + '/flow-proof.js', t + '/linked.js');
  for (const c of ['node ' + t + '/notes.js', 'node ' + t + '/notes', 'node ' + t + '/linked.js', 'bun ' + t + '/notes.js'])
    blocked(bash(d, c), HOOKRUN, c);
  fs.writeFileSync(t + '/mine.js', 'console.log(1)'); allowed(bash(d, 'node ' + t + '/mine.js'), 'own script');
} catch (e) { if (e && e.code === 'EPERM' && e.syscall === 'symlink') return tc.skip('this machine cannot make links (Windows without the right): the link case runs on Linux and macOS'); throw e; }
});
test('finding 1: flow-turn ignores input that is not a Claude Code UserPromptSubmit call; flow-state has no approving verb', () => {
  const d = project(); at(d, 'plan');
  for (const input of [{ prompt: 'ok' }, { hook_event_name: 'UserPromptSubmit', prompt: 'ok' }, { session_id: 's', prompt: 'ok' }, { hook_event_name: 'Stop', session_id: 's', prompt: 'ok' }]) {
    const r = hook('flow-turn.js', d, input); assert.match(r.out, /Ignored: this is not a prompt from Claude Code/); assert.equal(state(d).approvals.plan, false, JSON.stringify(input));
  }
  const before = fs.readFileSync(L.statePath(d), 'utf8');
  for (const v of [['ok'], ['approve'], ['kit', 'ok'], ['seal', 'ok'], ['reset'], ['flow', 'ok'], ['unlock'], ['accept']]) assert.notEqual(cli(d, ...v).code, 0, v.join(' '));
  assert.equal(fs.readFileSync(L.statePath(d), 'utf8'), before, 'no flow-state verb changed the state');
  say(d, 'ok'); assert.equal(state(d).approvals.plan, true, 'the real prompt still approves');
});
test('finding 2: a 1,300-deep cd chain then a write returns in under a second (blocked as unsure while a flow is open)', () => {
  const d = project(); at(d, 'build');
  let t = Date.now(); const r = bash(d, 'cd x && '.repeat(1300) + 'echo x > a.js');
  assert.ok(Date.now() - t < 1000, 'took ' + (Date.now() - t) + ' ms'); blocked(r, /cannot tell which files.*(folder changes|too deep|not known)/, 'deep chain');
  t = Date.now(); bash(d, 'cd x && '.repeat(200) + 'echo x > a.js'); assert.ok(Date.now() - t < 1000, '200 levels took ' + (Date.now() - t) + ' ms');
  const L2 = require('../flow-lib'); t = Date.now(); let p = d; for (let i = 0; i < 1300; i++) { p += '/x'; L2.real(p); }
  assert.ok(Date.now() - t < 500, 'real() on 1,300 growing paths took ' + (Date.now() - t) + ' ms');
});
test('finding 4: a git ref is not a path: git checkout HEAD <task file> is allowed, a ref before an out-of-task file names the file', () => {
  const d = project(); at(d, 'build'); const s = state(d); s.tasks[0].redSeen = true; setState(d, { tasks: s.tasks });
  fs.mkdirSync(d + '/src'); fs.writeFileSync(d + '/src/login.js', ''); fs.writeFileSync(d + '/src/other.js', '');
  for (const c of ['git checkout HEAD src/login.js', 'git checkout main src/login.js', 'git checkout HEAD~1 src/login.js', 'git restore --source HEAD src/login.js', 'git restore -s main src/login.js'])
    allowed(bash(d, c), c);
  const r = bash(d, 'git checkout HEAD src/other.js'); blocked(r, /src\/other\.js is not in task T1/, 'out of task'); assert.doesNotMatch(r.err, /HEAD is not/);
});
test('finding 4 on Windows: a git ref like HEAD~1 (the shape of an 8.3 short name) is a ref, not a path, when no such file exists', () => {
  // Run with process.platform forced to win32, where flow-paths reads NAME~1 as a short name: one that does not exist must not count as a file.
  const d = project(); fs.mkdirSync(d + '/src'); fs.writeFileSync(d + '/src/login.js', '');
  const pre = path.join(d, 'win.js'); fs.writeFileSync(pre, "Object.defineProperty(process, 'platform', { value: 'win32' });");
  const code = "const W = require(process.argv[1]); console.log(JSON.stringify(W.walkFor('Bash', process.argv[2], process.argv[3], process.argv[4]).map((i) => i.raw || i.kind)))";
  for (const [c, want] of [['git checkout HEAD~1 src/login.js', ['src/login.js']], ['git checkout main~2 src/login.js', ['src/login.js']], ['git checkout HEAD~1', ['git']], ['git checkout src/*.js', ['src/*.js']]]) {
    const r = cp.spawnSync(process.execPath, ['--require', pre, '-e', code, path.join(SRC, 'flow-walk.js'), c, d, d], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr); assert.deepEqual(JSON.parse(r.stdout), want, c);
  }
});
test('finding 5: a damaged state gives one message, never "No flow is open"; the home names a damaged project too', () => {
  const d = project(); at(d, 'build'); fs.writeFileSync(L.statePath(d), '{ broken');
  const r = say(d, 'hi'); assert.match(r.out, /damaged/); assert.doesNotMatch(r.out, /No flow is open/); assert.ok(r.out.includes(L.statePath(d)));
  assert.match(cli(d, 'status').err, /damaged.*\/flow reset/); assert.match(bash(d, 'echo x > a.js').err, /damaged.*\/flow reset/);
  const w = homeRepo(); at(w.a, 'build'); at(w.b, 'plan'); fs.writeFileSync(L.statePath(w.a), '{ broken');
  for (const cwd of [w.home, w.b]) {
    const h = hsay(w.home, cwd, 'hi'); assert.match(h.out, /flow state of a is damaged/, cwd); assert.match(h.out, /\/flow reset a/); assert.ok(h.out.includes(L.statePath(w.a)));
  }
});
test('finding 6: npm install <pkg> says how to proceed; git stash passes in a project at build and stays blocked in the home', () => {
  const d = project(); at(d, 'build'); const s = state(d); s.tasks[0].redSeen = true; setState(d, { tasks: s.tasks });
  blocked(bash(d, 'npm install left-pad'), /package\.json is not in task T1.*work without it \(the new package\) and note it in \.flow\/LATER\.md/, 'npm install x');
  allowed(bash(d, 'git stash'), 'stash in build'); blocked(bash(d, 'git clean -fd'), /deletes untracked files/, 'clean');
  const w = homeRepo(); fs.mkdirSync(w.home + '/.claude/hooks', { recursive: true }); fs.writeFileSync(w.home + '/.claude/hooks/flow-guard.js', '');
  at(w.a, 'build'); const sa = state(w.a); sa.tasks[0].redSeen = true; setState(w.a, { tasks: sa.tasks });
  allowed(hbash(w.home, w.a, 'git stash'), 'stash in project a at build');
  blocked(hbash(w.home, w.home, 'git stash'), /would change the kit/, 'stash in the home');
});
test('finding 7: flow-cmds.js has no line over 165 characters', () => {
  const long = fs.readFileSync(SRC + '/flow-cmds.js', 'utf8').split('\n').filter((l) => l.length > 165); assert.deepEqual(long, []);
});
test('finding 3: --home repairs our matcher and timeout and says it cannot fix disableAllHooks; --check names the setting and file', () => {
  const ROOT = path.resolve(SRC, '..', '..', '..'); const dir = TMP.make('chk-');
  const run = (...a) => cp.spawnSync(process.execPath, [ROOT + '/install.js', ...a], { encoding: 'utf8', env: Object.assign({}, process.env, { HOME: dir + '/h', USERPROFILE: dir + '/h' }) });
  assert.equal(run('--home', dir).status, 0);
  const file = dir + '/.claude/settings.json'; const s = JSON.parse(fs.readFileSync(file, 'utf8'));
  s.hooks.PreToolUse[0].matcher = 'Edit'; s.hooks.PreToolUse[0].hooks.push({ type: 'command', command: 'echo mine' }); s.hooks.Stop[0].hooks[0].timeout = 30; s.disableAllHooks = true;
  fs.writeFileSync(file, JSON.stringify(s));
  let r = run('--home', '--check', dir); assert.equal(r.status, 1);
  assert.match(r.stderr, /"matcher": "Edit".*\.claude\/settings\.json/); assert.match(r.stderr, /"timeout": 30/); assert.match(r.stderr, /Fix by hand: delete "disableAllHooks": true from \.claude\/settings\.json/);
  r = run('--home', dir); assert.equal(r.status, 0); assert.match(r.stdout, /NOT FIXED: \.claude\/settings\.json has "disableAllHooks": true/);
  const after = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(after.hooks.PreToolUse.some((g) => g.matcher === 'Edit' && g.hooks.some((h) => h.command === 'echo mine')), 'the user\'s handler keeps its matcher');
  assert.ok(after.hooks.PreToolUse.some((g) => /Bash/.test(g.matcher) && g.hooks.some((h) => /guards\/launch\.js" PreToolUse/.test(h.command))), 'ours is back under our matcher');
  r = run('--home', '--check', dir); assert.equal(r.status, 1); assert.match(r.stderr, /switched off.*does not change that/); assert.doesNotMatch(r.stderr, /matcher|timeout/);
  delete after.disableAllHooks; fs.writeFileSync(file, JSON.stringify(after)); assert.equal(run('--home', '--check', dir).status, 0);
});
