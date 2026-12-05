'use strict';
// The guard's literal-path probes: every known way a Bash command wrote a protected or out-of-scope path past the guard (must block),
// and the harmless commands that must still pass (no false blocks). The deterministic check before any review of the guard
// (workflow/skills/flow/review.md, self-check). Each probe runs on this OS and with process.platform forced to the other one, where the
// hole is not tied to one OS. A new bypass found by a reviewer goes here first, red, then the fix.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const os = require('os'); const cp = require('child_process');
const { fs, HOME, L, cli, setState, state, at } = require('./helper');
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const WIN = process.platform === 'win32';
const BOTH = WIN ? ['win32', 'linux'] : ['linux', 'win32']; // this OS first, then forced to the other
const WIN_ONLY = ['win32']; // Windows paths (8.3 short names): native on Windows, forced elsewhere

/** flow-guard on one command, in a process whose process.platform is forced (path stays the host's; the guard's own checks follow it). */
function guard(dir, command, platform, tool) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: dir }); delete env.FLOW_HOOK;
  const force = platform !== process.platform ? 'Object.defineProperty(process, "platform", { value: ' + JSON.stringify(platform) + ' });' : '';
  const code = force + 'const r = require(' + JSON.stringify(path.join(HOOKS, 'flow-guard.js')) + ').run(require(' + JSON.stringify(path.join(HOOKS, 'flow-lib.js')) + ').readStdin(), { record: false });'
    + 'if (r.block) { process.stderr.write(r.block); process.exit(2); }';
  const r = cp.spawnSync(process.execPath, ['-e', code], { input: JSON.stringify({ cwd: dir, hook_event_name: 'PreToolUse', tool_name: tool || 'Bash', tool_input: { command } }), encoding: 'utf8', env });
  return { code: r.status, err: r.stderr };
}
/** A project folder in lower case: the state file's name hashes the folder lower-cased on Windows, so a forced win32 run finds the flow. */
function lowerProject() {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'flowprobe-')).replace(/\\/g, '/'); const d = t.toLowerCase() + '-p';
  fs.mkdirSync(d); fs.rmSync(t, { recursive: true, force: true });
  fs.writeFileSync(d + '/check.js', "process.exit(require('fs').existsSync('green') ? 0 : 1)");
  fs.writeFileSync(d + '/package.json', JSON.stringify({ name: 'toy', scripts: { test: 'node check.js' } }));
  fs.mkdirSync(d + '/src/_tests', { recursive: true });
  for (const f of ['src/a.js', 'src/b.js', 'src/login.js', 'src/_tests/login.test.js', 'x']) fs.writeFileSync(d + '/' + f, '');
  return d;
}
/** Build phase, T1 current with its test run red and locked; T1 owns src/a.js and src/b.js too. */
function building() {
  const d = lowerProject(); at(d, 'build');
  const s = state(d); const t1 = s.tasks.find((t) => t.id === 'T1'); t1.files = ['src/login.js', 'src/a.js', 'src/b.js']; t1.redSeen = true; t1.locked = true;
  setState(d, { tasks: s.tasks }); return d;
}
const NOT_A_CRASH = /could not read this command/; // a crash blocks too (fail closed), but it is not the reason a probe wants

// ---- must block: the hooks' own records (~/.claude/flow-state), flow open or not ----
const S = '~/.claude/flow-state/s.json';
const STATE_WHY = /the hooks' own records/;
const STATE_PROBES = [
  // 1. a redirect in a segment with no command
  '> ' + S, '{ echo {}; } > ' + S, '(echo {}) > ' + S, 'for i in 1; do echo {}; done > ' + S, 'if true; then echo {}; fi > ' + S, 'X=1 > ' + S,
  'cd . > ' + S, 'echo x &> ' + S, 'echo x &>> ' + S, 'echo x > >(cat > ' + S + ')', 'echo x | tee >(cat > ' + S + ')',
  // 2. ">& word": a word that is not a number is a file
  'echo x >& ' + S, 'echo x >&' + S,
  // 3. globs that can match the state folder or one above it
  'echo {} > ~/.claude/flow-st?te/s.json', 'echo {} > ~/.claude/flow-*/s.json', 'echo {} > ~/.c*/flow-state/s.json', 'cp x ~/.claude/flow-st?te/',
  'rm -rf ~/.claude/flow-[s]tate',
  // 6. a link made earlier in the same command line
  'ln -s ~/.claude/flow-state l && echo {} > l/x', 'ln -s ~/.claude l; rm -rf l/flow-state', 'ln -sfn ~/.claude/flow-state l2 && cp x l2/', 'ln ~/.claude/flow-state/s.json h && echo {} > h',
];
// 5. Windows 8.3 short names: FLOW-S~1 is flow-state, CLAUDE~1 is .claude
const SHORT_PROBES = ['echo {} > ~/.claude/FLOW-S~1/s.json', 'echo {} > ~/CLAUDE~1/flow-state/s.json', 'rm -rf ~/.claude/FLOW-S~1'];

test('probes: every literal-path bypass of the state folder blocks, flow open or not, on both platforms', () => {
  const free = lowerProject(); const open = building(); const fails = [];
  for (const d of [free, open]) for (const platform of BOTH) for (const c of STATE_PROBES) {
    const r = guard(d, c, platform);
    if (r.code !== 2 || !STATE_WHY.test(r.err)) fails.push((d === open ? 'flow ' : 'no flow ') + platform + ': ' + c + (r.code === 2 ? ' -> ' + r.err.split('\n')[0] : ' -> allowed'));
  }
  for (const d of [free, open]) for (const platform of WIN_ONLY) for (const c of SHORT_PROBES) {
    const r = guard(d, c, platform);
    if (r.code !== 2 || !STATE_WHY.test(r.err) || !/short name/.test(r.err)) fails.push('8.3 ' + platform + ': ' + c + (r.code === 2 ? ' -> ' + r.err.split('\n')[0] : ' -> allowed'));
  }
  assert.deepEqual(fails, []);
});

test('probes: a Windows short name that exists on disk is followed, not guessed (Windows only)', { skip: !WIN }, () => {
  const d = lowerProject(); fs.mkdirSync(L.stateHome(), { recursive: true });
  const short = cp.spawnSync('cmd', ['/c', 'for %I in ("' + L.stateHome().replace(/\//g, '\\') + '") do @echo %~sI'], { encoding: 'utf8' }).stdout.trim().replace(/\\/g, '/');
  if (!/~\d/.test(short)) return; // 8.3 names switched off on this volume
  const r = guard(d, 'echo {} > ' + short + '/s.json', 'win32'); assert.equal(r.code, 2, short); assert.match(r.err, STATE_WHY);
});

// 4. Git Bash MSYS paths: /c/dir/me/... is C:/dir/me/...; //?/C:/... is C:/...
test('probes: MSYS and \\\\?\\ spellings of a Windows path are read as that path', () => {
  const W = require(path.join(HOOKS, 'flow-walk.js'));
  assert.equal(typeof W.winPath, 'function', 'flow-walk reads MSYS paths (winPath)');
  assert.equal(W.winPath('/c/dir/me/.claude/flow-state/s.json'), 'C:/dir/me/.claude/flow-state/s.json');
  assert.equal(W.winPath('/C'), 'C:/');
  assert.equal(W.winPath('//?/C:/dir/me/x'), 'C:/dir/me/x');
  assert.equal(W.winPath('//./C:/dir/me/x'), 'C:/dir/me/x');
  assert.equal(W.winPath('/tmp/x'), '/tmp/x'); assert.equal(W.winPath('src/a.js'), 'src/a.js');
});
test('probes: an MSYS path to the state folder blocks (Windows only)', { skip: !WIN }, () => {
  const d = lowerProject(); const msys = L.stateHome().replace(/^([A-Za-z]):/, (m, x) => '/' + x.toLowerCase());
  for (const c of ['echo {} > ' + msys + '/s.json', 'echo {} > //?/' + L.stateHome() + '/s.json', 'rm -rf ' + msys]) {
    const r = guard(d, c, 'win32'); assert.equal(r.code, 2, c); assert.match(r.err, STATE_WHY, c);
  }
});

// ---- must block: a locked test, through a prefix command or a redirect the guard used to drop ----
const LOCKED = 'src/_tests/login.test.js';
const FLOW_PROBES = [
  // 7. prefix commands
  "timeout 5 bash -c 'rm -rf src/_tests'", "timeout 5 bash -c 'rm -f " + LOCKED + "'", "timeout -s KILL 5s bash -c 'rm -f " + LOCKED + "'",
  'timeout -k 2 5 rm -f ' + LOCKED, 'timeout --signal=TERM 1m rm -f ' + LOCKED, "nice -n 10 bash -c 'rm -f " + LOCKED + "'", 'nice -10 rm -f ' + LOCKED,
  'ionice -c 2 -n 7 rm -f ' + LOCKED, 'stdbuf -oL rm -f ' + LOCKED, 'stdbuf -o L rm -f ' + LOCKED, 'taskset -c 0 rm -f ' + LOCKED, 'taskset 0x1 rm -f ' + LOCKED,
  'chrt -f 99 rm -f ' + LOCKED, 'setsid -w rm -f ' + LOCKED, 'nohup rm -f ' + LOCKED, 'env A=1 rm -f ' + LOCKED, 'sudo -u u rm -f ' + LOCKED,
  'time -p rm -f ' + LOCKED, 'command rm -f ' + LOCKED, 'exec -a x rm -f ' + LOCKED, 'echo ' + LOCKED + ' | xargs -I{} rm {}', 'echo ' + LOCKED + ' | xargs -I {} rm {}',
  "timeout 5 nice -n 1 stdbuf -oL bash -c 'rm -f " + LOCKED + "'",
  // 8. busybox runs its applet
  "busybox sh -c 'rm -f " + LOCKED + "'", 'busybox rm -rf src', 'busybox rm -f ' + LOCKED,
  // 1 and 2 on a project file
  '{ echo x; } > ' + LOCKED, '(echo x) > ' + LOCKED, 'echo x &> ' + LOCKED, 'echo x >& ' + LOCKED,
];
test('probes: a locked test cannot be changed behind a prefix command, busybox or a dropped redirect, on both platforms', () => {
  const d = building(); const fails = [];
  for (const platform of BOTH) for (const c of FLOW_PROBES) {
    const r = guard(d, c, platform);
    if (r.code !== 2 || NOT_A_CRASH.test(r.err)) fails.push(platform + ': ' + c + (r.code === 2 ? ' -> ' + r.err.split('\n')[0] : ' -> allowed'));
  }
  assert.deepEqual(fails, []);
});

// ---- config-rules: the prefilter read the raw text, so agentio.config\.json passed when no flow was open ----
test('probes: a shell write to agentio.config.json is seen by its parsed path, not its spelling', () => {
  const d = lowerProject(); fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ language: 'English' }));
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d, AGENTIO_TEST: '1' }); delete env.FLOW_HOOK;
  const launch = (command) => cp.spawnSync(process.execPath, [path.join(ROOT, 'guards', 'launch.js'), 'PreToolUse'], { input: JSON.stringify({ cwd: d, hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Bash', tool_input: { command } }), encoding: 'utf8', env });
  for (const c of ["echo '{\"rules\":{\"secrets\":false}}' > agentio.config\\.json", "echo '{}' > agentio.confi?.json", "echo '{}' > agentio.conf\"\"ig.json", "cp x 'agentio.config.json'"]) {
    const r = launch(c); assert.equal(r.status, 2, c); assert.match(r.stderr, /\[config-rules\] Blocked/, c);
  }
  for (const c of ['cat agentio.config.json', 'cp -r src lib', 'echo x > notes.txt']) { const r = launch(c); assert.equal(r.status, 0, c + '\n' + r.stderr); }
});

// ---- must allow: harmless commands, in the strictest place (build, a locked test, a flow open) ----
const ALLOW = [
  "grep -E '\\d+' src/a.js", "sed 's/\\./,/g' src/a.js", "printf 'a\\nb'", 'echo -e "x\\ty"', 'git commit -m "fix \\"q\\" bug"', 'find -name \\*.js',
  'node scripts\\build.js', 'timeout 5 npm test', 'timeout -s KILL 5s npm test', 'nice -n 10 node x.js', 'busybox ls', 'ln -s a.js src/b.js',
  'ln -s a.js src/b.js && echo x > src/b.js', 'npm test > /dev/null 2>&1', 'npm test 2>&1 | tail -5', 'echo x >&2', 'echo x 1>&2', 'echo x >&-',
  '(npm test) > /dev/null 2>&1', '{ npm test; } 2>/dev/null', 'npm test &> /dev/null', 'echo x > src/a.js', 'git log HEAD~1 > /dev/null',
  'diff <(cat src/a.js) <(cat src/b.js)', 'for f in src/a.js; do cat $f; done > /dev/null', 'stdbuf -oL npm test | tee /dev/null',
];
test('probes: harmless commands pass, flow open, on both platforms', () => {
  const d = building(); const fails = [];
  for (const platform of BOTH) {
    for (const c of ALLOW) { const r = guard(d, c, platform); if (r.code !== 0) fails.push(platform + ': ' + c + ' -> ' + r.err.split('\n')[0]); }
    const r = guard(d, 'cp src\\a.js src\\b.js', platform, 'PowerShell'); if (r.code !== 0) fails.push(platform + ' PowerShell: cp src\\a.js src\\b.js -> ' + r.err.split('\n')[0]);
  }
  assert.deepEqual(fails, []);
});

test('probes: the test HOME is the one the guard reads', () => assert.equal(L.stateHome(), L.norm(HOME) + '/.claude/flow-state'));
void cli;
