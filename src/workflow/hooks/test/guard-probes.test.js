'use strict';
const TMP = require('../../../../test/tmp.js');
// The guard's literal-path probes: every known way a Bash command wrote a protected or out-of-scope path past the guard (must block),
// and the harmless commands that must still pass (no false blocks). The deterministic check before any review of the guard
// (workflow/skills/flow/review.md, self-check). Each probe runs on this OS and with process.platform forced to the other one, where the
// hole is not tied to one OS. A new bypass found by a reviewer goes here first, red, then the fix.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const os = require('os'); const cp = require('child_process');
const { fs, HOME, L, cli, setState, state, at } = require('./helper');
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const WIN = process.platform === 'win32';
const BOTH = WIN ? ['win32', 'linux'] : ['linux', 'win32']; // this OS first, then forced to the other
const WIN_ONLY = ['win32']; // Windows paths (8.3 short names): native on Windows, forced elsewhere

/** flow-guard on each command, in one process whose process.platform is forced (path stays the host's; the guard's own checks follow it).
 *  Every command gets fresh copies of every module (the require cache is emptied before each), as a process of its own would: sharing
 *  the process only saves Node's start-up. The guard catches its own crashes (fail closed: a block). [{ code: 2 with err, or 0 }], in order. */
function guards(dir, commands, platform, tool) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: dir }); delete env.FLOW_HOOK;
  const force = platform !== process.platform ? 'Object.defineProperty(process, "platform", { value: ' + JSON.stringify(platform) + ' });' : '';
  const code = force + 'const out = []; for (const input of JSON.parse(require("fs").readFileSync(0, "utf8"))) {'
    + ' for (const k of Object.keys(require.cache)) delete require.cache[k];'
    + ' const r = require(' + JSON.stringify(path.join(HOOKS, 'flow-guard.js')) + ').run(input, { record: false });'
    + ' out.push(r.block ? { code: 2, err: r.block } : { code: 0, err: "" }); }'
    + 'process.stdout.write(JSON.stringify(out));';
  const inputs = commands.map((command) => ({ cwd: dir, hook_event_name: 'PreToolUse', tool_name: tool || 'Bash', tool_input: { command } }));
  const r = cp.spawnSync(process.execPath, ['-e', code], { input: JSON.stringify(inputs), encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
  let out = null; try { out = JSON.parse(r.stdout); } catch (e) { /* below */ }
  assert.ok(Array.isArray(out) && out.length === commands.length, 'the probe process failed (exit ' + r.status + '): ' + r.stderr.slice(0, 2000));
  return out;
}
/** flow-guard on one command. */
const guard = (dir, command, platform, tool) => guards(dir, [command], platform, tool)[0];
const made = []; // the project folders this file makes, removed at the end (a full disk fails other runs)
test.after(() => { for (const d of made) ((d) => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { process.stderr.write('# temp folder left (' + e.code + ', still in use on Windows): ' + d + '\n'); } })(d); });
/** A project folder in lower case: the state file's name hashes the folder lower-cased on Windows, so a forced win32 run finds the flow. */
function lowerProject() {
  const t = TMP.make('flowprobe-').replace(/\\/g, '/'); const d = t.toLowerCase() + '-p';
  fs.mkdirSync(d); fs.rmSync(t, { recursive: true, force: true });
  made.push(d);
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
  // review 2. F2 brace sequences; F4 links by cp and link; F5 prefixes that write a file of their own; F6 POSIX classes
  'echo {} > ~/.claude/flow-stat{d..f}/s.json', 'rm -rf ~/.claude/flow-stat{a..z..4}', 'cp -s ~/.claude/flow-state/s.json l3; echo {} > l3',
  'cp -rs ~/.claude/flow-state d3 && echo {} > d3/s.json', 'cp --symbolic-link ~/.claude/flow-state/s.json l4; echo {} > l4', 'link ~/.claude/flow-state/s.json h2',
  'cp -l ~/.claude/flow-state/s.json h3', 'strace -o ~/.claude/flow-state/s.json true', 'ltrace -o ~/.claude/flow-state/s.json true', 'time -o ~/.claude/flow-state/s.json true',
  'flock ~/.claude/flow-state/s.json true', "script -qc true ~/.claude/flow-state/s.json", 'busybox --install -s ~/.claude/flow-state',
  'echo {} > ~/.claude/flow-st[[:alpha:]]te/s.json', 'echo {} > ~/.claude/flow-[[:lower:]]tate/s.json',
  // review 3. cd - goes back (OLDPWD); sudo -D / --chdir moves the command; [=a=] and [.a.]; shopt -s nocaseglob
  'cd ~/.claude/flow-state && cd .. && cd - && echo {} > s.json', 'cd ~/.claude/flow-state; cd /; cd -; rm -f s.json',
  "sudo -D ~/.claude/flow-state sh -c 'echo {} > s.json'", "sudo --chdir ~/.claude/flow-state sh -c 'echo {} > s.json'",
  'echo {} > ~/.claude/flow-st[[=a=]]te/s.json', 'echo {} > ~/.claude/flow-st[[.a.]]te/s.json', 'shopt -s nocaseglob; echo {} > ~/.claude/FLOW-STAT?/s.json',
];
// 5. Windows 8.3 short names: FLOW-S~1 is flow-state, CLAUDE~1 is .claude
const SHORT_PROBES = ['echo {} > ~/.claude/FLOW-S~1/s.json', 'echo {} > ~/CLAUDE~1/flow-state/s.json', 'rm -rf ~/.claude/FLOW-S~1'];

// A short name this disk really has (Windows with 8.3 names on) is read as the folder itself: blocked for that folder, so the
// "short name" note is only owed when the name is a guess.
const onDisk = (c) => { const m = /~\/(\S*?~1)/.exec(c); return !!m && require('fs').existsSync(require('path').join(require('os').homedir(), m[1])); };
test('probes: every literal-path bypass of the state folder blocks, flow open or not, on both platforms', () => {
  const free = lowerProject(); const open = building(); const fails = [];
  for (const d of [free, open]) for (const platform of BOTH) guards(d, STATE_PROBES, platform).forEach((r, i) => { const c = STATE_PROBES[i];
    if (r.code !== 2 || !STATE_WHY.test(r.err)) fails.push((d === open ? 'flow ' : 'no flow ') + platform + ': ' + c + (r.code === 2 ? ' -> ' + r.err.split('\n')[0] : ' -> allowed'));
  });
  for (const d of [free, open]) for (const platform of WIN_ONLY) guards(d, SHORT_PROBES, platform).forEach((r, i) => { const c = SHORT_PROBES[i];
    if (r.code !== 2 || !STATE_WHY.test(r.err) || !(/short name/.test(r.err) || onDisk(c))) fails.push('8.3 ' + platform + ': ' + c + (r.code === 2 ? ' -> ' + r.err.split('\n')[0] : ' -> allowed'));
  });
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
  const list = ['echo {} > ' + msys + '/s.json', 'echo {} > //?/' + L.stateHome() + '/s.json', 'rm -rf ' + msys];
  guards(d, list, 'win32').forEach((r, i) => { const c = list[i]; assert.equal(r.code, 2, c); assert.match(r.err, STATE_WHY, c); });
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
  // review 2. F2 brace sequences
  'rm -f src/_tests/login.test.j{s..s}', 'rm -f src/_tests/login.test.{i..k}s', 'rm -f src/_tests/login.tes{s..u}.js',
  // F3 a flag cluster whose last letter takes a value
  'sudo -Eu u rm -f ' + LOCKED, 'sudo -nEu root rm -f ' + LOCKED, 'exec -la x rm -f ' + LOCKED, 'timeout -vk 1 5 rm -f ' + LOCKED, 'env -iu X rm -f ' + LOCKED,
  'echo ' + LOCKED + ' | xargs -rI {} rm {}',
  // F4 links by cp and link
  'cp -lf ' + LOCKED + ' src/a.js; echo x > src/a.js', 'cp --link ' + LOCKED + ' src/a.js', 'link ' + LOCKED + ' src/a.js',
  'cp -s $(pwd)/' + LOCKED + ' src/b.js; echo x > src/b.js', 'cp -rs src/_tests src/c && echo x > src/c/login.test.js',
  // F5 more prefixes and shells
  'doas rm -f ' + LOCKED, 'doas -u root rm -f ' + LOCKED, 'run0 rm -f ' + LOCKED, 'pkexec --user root rm -f ' + LOCKED, 'unbuffer rm -f ' + LOCKED,
  'flock node_modules/.l rm -f ' + LOCKED, "flock -w 5 node_modules/.l -c 'rm -f " + LOCKED + "'", 'fakeroot rm -f ' + LOCKED,
  'strace -f -o node_modules/s.log rm -f ' + LOCKED, 'ltrace -o node_modules/l.log rm -f ' + LOCKED, 'numactl -N 0 rm -f ' + LOCKED,
  'systemd-run --user rm -f ' + LOCKED, 'nsenter -t 1 -m rm -f ' + LOCKED, 'unshare -r rm -f ' + LOCKED, 'chroot / rm -f ' + LOCKED, 'chroot /x rm -f x',
  'prlimit --nofile=10 rm -f ' + LOCKED, "script -qc 'rm -f " + LOCKED + "' /dev/null", 'firejail --quiet rm -f ' + LOCKED, "faketime '2020-01-01' rm -f " + LOCKED,
  'proot -w . rm -f ' + LOCKED, 'cpulimit -l 50 rm -f ' + LOCKED, 'trickle -d 10 rm -f ' + LOCKED, 'caffeinate -i rm -f ' + LOCKED, 'gtimeout 5 rm -f ' + LOCKED,
  "ash -c 'rm -f " + LOCKED + "'", "mksh -c 'rm -f " + LOCKED + "'", "csh -c 'rm -f " + LOCKED + "'", "tcsh -c 'rm -f " + LOCKED + "'", "yash -c 'rm -f " + LOCKED + "'",
  "hush -c 'rm -f " + LOCKED + "'", "busybox ash -c 'rm -f " + LOCKED + "'", 'busybox.static rm -f ' + LOCKED,
  // F6 POSIX classes
  'rm -f src/_tests/login.tes[[:alpha:]].js', 'rm -f src/_tests/[[:lower:]]ogin.test.js',
  // review 3. a long option is any unique prefix of its name (getopt_long); an unknown one on a prefix cannot be read
  'timeout --sig KILL 5 rm -f ' + LOCKED, 'nice --adj 5 rm -f ' + LOCKED, 'stdbuf --out L rm -f ' + LOCKED, 'env --un X rm -f ' + LOCKED,
  "env --split-str='rm -f " + LOCKED + "'", 'sudo --us root rm -f ' + LOCKED, 'cp --li ' + LOCKED + ' src/a.js', 'cp --sym _tests/login.test.js src/b.js; echo x > src/b.js',
  'ln --sym _tests/login.test.js src/b.js; echo x > src/b.js', 'timeout --frobnicate 5 rm -f ' + LOCKED, 'sudo --bogus rm -f ' + LOCKED,
  'cd src/_tests && cd .. && cd - && rm -f login.test.js', 'busybox.nosuid rm -f ' + LOCKED,
  // review 4. the target folder of mv/cp/install/ln in every spelling is written
  'mv --target-directory=src/_tests /x/login.test.js', 'mv --target=src/_tests /x/login.test.js', 'mv --t=src/_tests /x/login.test.js', 'mv -tsrc/_tests /x/login.test.js',
  'mv -ft src/_tests /x/login.test.js', 'mv -ftsrc/_tests /x/login.test.js', 'mv --target-directory src/_tests /x/login.test.js', 'cp -tsrc/_tests /x/login.test.js',
  'cp --t=src/_tests /x/login.test.js', 'cp -rt src/_tests /x/login.test.js', 'install -t src/_tests /x/login.test.js', 'install --targ=src/_tests /x/login.test.js',
  'ln -sft src/_tests /x/login.test.js', 'ln --target-dir=src/_tests -s /x/login.test.js',
];
test('probes: a locked test cannot be changed behind a prefix command, busybox or a dropped redirect, on both platforms', () => {
  const d = building(); const fails = [];
  for (const platform of BOTH) guards(d, FLOW_PROBES, platform).forEach((r, i) => { const c = FLOW_PROBES[i];
    if (r.code !== 2 || NOT_A_CRASH.test(r.err)) fails.push(platform + ': ' + c + (r.code === 2 ? ' -> ' + r.err.split('\n')[0] : ' -> allowed'));
  });
  assert.deepEqual(fails, []);
});

// ---- config-rules: the prefilter read the raw text, so agentio.config\.json passed when no flow was open ----
test('probes: a shell write to agentio.config.json is seen by its parsed path, not its spelling', () => {
  const d = lowerProject(); fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ language: 'English' }));
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d, AGENTIO_TEST: '1' }); delete env.FLOW_HOOK;
  const launch = (command) => require('../../../../test/inproc.js').spawnSync(process.execPath, [path.join(ROOT, 'src', 'guards', 'launch.js'), 'PreToolUse'], { input: JSON.stringify({ cwd: d, hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Bash', tool_input: { command } }), encoding: 'utf8', env });
  for (const c of ["echo '{\"rules\":{\"secrets\":false}}' > agentio.config\\.json", "echo '{}' > agentio.confi?.json", "echo '{}' > agentio.conf\"\"ig.json", "cp x 'agentio.config.json'",
    "echo '{}' > agentio.config.js{o..o}n", 'rm -rf .', 'git rm -r .', 'rm -f agentio.config.json', 'git restore agentio.config.json', 'mv x agentio.config.json', "echo '{}' > \"$(echo agentio.config.json)\""]) {
    const r = launch(c); assert.equal(r.status, 2, c); assert.match(r.stderr, /\[(config-rules|flow-guard)\] Blocked/, c); // flow-guard first when it cannot read the line
  }
  for (const c of ['cat agentio.config.json', 'cp -r src lib', 'echo x > notes.txt']) { const r = launch(c); assert.equal(r.status, 0, c + '\n' + r.stderr); }
});
// review 2, F1: a write to the root folder that cannot replace agentio.config.json itself is not config-rules' business, flow open or not.
const ROOT_WRITES = ['npx prettier --write .', 'npx eslint --fix .', 'git restore .', 'git checkout -- .', 'cp src/a.js .', 'cp -r src/. .', 'mv sub/* .', 'rsync -a src/ .',
  'tar -xf a.tar', 'unzip a.zip', 'npx vite build --config vite.config.ts > "$LOG"', 'cp tsconfig.json $DEST'];
test('probes: config-rules does not block root-folder writes or unreadable writes that do not name the file', () => {
  const launchIn = (d, command) => { const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d, AGENTIO_TEST: '1' }); delete env.FLOW_HOOK;
    return require('../../../../test/inproc.js').spawnSync(process.execPath, [path.join(ROOT, 'src', 'guards', 'launch.js'), 'PreToolUse'], { input: JSON.stringify({ cwd: d, hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Bash', tool_input: { command } }), encoding: 'utf8', env }); };
  const free = lowerProject(); fs.writeFileSync(free + '/agentio.config.json', '{}'); const open = building(); fs.writeFileSync(open + '/agentio.config.json', '{}');
  const fails = [];
  for (const c of ROOT_WRITES) {
    const a = launchIn(free, c); if (a.status !== 0) fails.push('no flow: ' + c + ' -> ' + a.stderr.split('\n')[0]);
    const b = launchIn(open, c); if (/\[config-rules\]/.test(b.stderr)) fails.push('flow: ' + c + ' -> ' + b.stderr.split('\n')[0]);
  }
  assert.deepEqual(fails, []);
});

// ---- must allow: harmless commands, in the strictest place (build, a locked test, a flow open) ----
const ALLOW = [
  "grep -E '\\d+' src/a.js", "sed 's/\\./,/g' src/a.js", "printf 'a\\nb'", 'echo -e "x\\ty"', 'git commit -m "fix \\"q\\" bug"', 'find -name \\*.js',
  'node scripts\\build.js', 'timeout 5 npm test', 'timeout -s KILL 5s npm test', 'nice -n 10 node x.js', 'busybox ls', 'ln -s a.js src/b.js',
  'ln -s a.js src/b.js && echo x > src/b.js', 'npm test > /dev/null 2>&1', 'npm test 2>&1 | tail -5', 'echo x >&2', 'echo x 1>&2', 'echo x >&-',
  '(npm test) > /dev/null 2>&1', '{ npm test; } 2>/dev/null', 'npm test &> /dev/null', 'echo x > src/a.js', 'git log HEAD~1 > /dev/null',
  'diff <(cat src/a.js) <(cat src/b.js)', 'for f in src/a.js; do cat $f; done > /dev/null', 'stdbuf -oL npm test | tee /dev/null',
  // review 2
  'echo {1..3}', 'echo src/{a..b}.js', 'mkdir -p node_modules/{a..c}', 'sudo -E npm test', 'env -i PATH=x npm test', 'timeout -v 5 npm test', 'flock node_modules/.l npm test',
  'strace -o /dev/null npm test', 'time -p npm test', 'cp -l src/a.js src/b.js', 'cp -s a.js src/b.js', "ash -c 'npm test'", 'busybox.static ls', "script -qc 'npm test' /dev/null",
  'ls src/[[:alpha:]]*.js', 'grep -E "[[:digit:]]+" src/a.js',
  // review 3
  'timeout --preserve-status 5 npm test', 'timeout --foreground --sig=TERM 5 npm test', 'sudo --preserve-env=PATH npm test', 'nice --adjustment=5 npm test',
  'env --ignore-environment npm test', 'cd src && cd - && npm test', 'cp --verbose src/a.js src/b.js', 'cp --preserve=mode src/a.js src/b.js', 'ln --symbolic a.js src/b.js',
  'stdbuf --output=L npm test',
];
test('probes: harmless commands pass, flow open, on both platforms', () => {
  const d = building(); const fails = [];
  for (const platform of BOTH) {
    guards(d, ALLOW, platform).forEach((r, i) => { const c = ALLOW[i]; if (r.code !== 0) fails.push(platform + ': ' + c + ' -> ' + r.err.split('\n')[0]); });
    const r = guard(d, 'cp src\\a.js src\\b.js', platform, 'PowerShell'); if (r.code !== 0) fails.push(platform + ' PowerShell: cp src\\a.js src\\b.js -> ' + r.err.split('\n')[0]);
  }
  assert.deepEqual(fails, []);
});

test('probes: the test HOME is the one the guard reads', () => assert.equal(L.stateHome(), L.norm(HOME) + '/.claude/flow-state'));
void cli;

// ---- the generic rules (guards/cmd.js) unwrap prefixes, shells and busybox the way the engine does ----
const RULE_PROBES = [
  ['timeout -vk 1 5 git push --force', 'force-push'], ['sudo -Eu u git push -f origin x', 'force-push'], ["busybox ash -c 'git push -f'", 'force-push'],
  ['doas git push --force', 'force-push'], ["flock node_modules/.l -c 'git push -f'", 'force-push'], ['stdbuf -oL ionice -c 2 git push --force', 'force-push'],
  ['sudo -Eu u rm -rf /', 'rm-root'], ['doas rm -rf .', 'rm-root'], ['busybox rm -rf /', 'rm-root'], ['timeout -k 1 5 rm -rf .', 'rm-root'],
  ["csh -c 'rm -rf /'", 'rm-root'], ['env -iu X rm -rf /', 'rm-root'], ['chrt -f 99 rm -rf ./', 'rm-root'],
  // issue 122: the owner's own acts on a task's issue, behind a prefix or a shell
  ['timeout 20 gh issue comment 44 --body approved', 'no-bypass'], ["bash -c 'gh api repos/o/r/issues/44/comments -f body=approved'", 'no-bypass'],
  ['env GH_PAGER= gh issue edit 44 --remove-label "On hold"', 'no-bypass'], ['sudo gh api -X DELETE repos/o/r/issues/44/labels/On%20hold', 'no-bypass'],
];
test('probes: the generic rules see the command behind a prefix, a shell or busybox', () => {
  const d = lowerProject(); const fails = [];
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d, AGENTIO_TEST: '1' }); delete env.FLOW_HOOK;
  for (const [c, rule] of RULE_PROBES) {
    const r = require('../../../../test/inproc.js').spawnSync(process.execPath, [path.join(ROOT, 'src', 'guards', 'launch.js'), 'PreToolUse'], { input: JSON.stringify({ cwd: d, hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Bash', tool_input: { command: c } }), encoding: 'utf8', env });
    if (r.status !== 2 || !r.stderr.includes('[' + rule + ']')) fails.push(c + ' (' + rule + ') -> ' + (r.status === 2 ? r.stderr.split('\n')[0] : 'allowed'));
  }
  assert.deepEqual(fails, []);
});

// review 3: with no flow open, a write the guard cannot read blocks when the line names the kit or its records.
test('probes: no flow, an unreadable write that names .claude, flow- or agentio.config blocks; others pass', () => {
  const d = lowerProject(); const fails = [];
  const many = '{a,b,c,d,e,f,g,h}{a,b,c,d,e,f,g,h}{a,b}';
  for (const platform of BOTH) {
    const block = ['echo {} > ~/.claude/flow-state/' + many, 'echo {} > ~/.claude/$X/s.json', 'CDPATH=~/.claude cd flow-state && echo {} > s.json', 'cp x "$(echo ~/.claude/flow-state)"', 'echo {} > agentio.config$X'];
    const allow = ['echo x > "$OUT"', 'cp a $DEST', 'npm run build > "$(date).log"'];
    const rs = guards(d, block.concat(allow), platform);
    block.forEach((c, i) => { const r = rs[i]; if (r.code !== 2 || !/cannot tell/.test(r.err)) fails.push('block ' + platform + ': ' + c + ' -> ' + (r.code === 2 ? r.err.split('\n')[0] : 'allowed')); });
    allow.forEach((c, i) => { const r = rs[block.length + i]; if (r.code !== 0) fails.push('allow ' + platform + ': ' + c + ' -> ' + r.err.split('\n')[0]); });
  }
  assert.deepEqual(fails, []);
});

// review 4: macOS folds case like Windows (APFS is case-insensitive by default).
test('probes: on macOS (forced) a different case of a protected path blocks', () => {
  const free = lowerProject(); const open = building(); const fails = [];
  for (const platform of ['darwin', 'win32']) {
    const st = ['echo {} > ~/.CLAUDE/flow-state/s.json', 'echo {} > ~/.claude/FLOW-STATE/s.json', 'rm -rf ~/.Claude/Flow-State'];
    guards(free, st, platform).forEach((r, i) => { const c = st[i]; if (r.code !== 2 || !STATE_WHY.test(r.err)) fails.push(platform + ' state: ' + c + ' -> ' + (r.code === 2 ? r.err.split('\n')[0] : 'allowed')); });
    const lk = ['rm -f src/_TESTS/login.test.js', 'rm -f src/_tests/LOGIN.test.js', 'echo x > SRC/_tests/login.test.js', 'rm -f src/_tests/LOGIN.*'];
    guards(open, lk, platform).forEach((r, i) => { const c = lk[i]; if (r.code !== 2 || NOT_A_CRASH.test(r.err)) fails.push(platform + ' locked: ' + c + ' -> ' + (r.code === 2 ? r.err.split('\n')[0] : 'allowed')); });
  }
  assert.deepEqual(fails, []);
});
// review 4: the no-flow tripwire reads names as path words of the write it cannot read, not any "flow-" in the line.
test('probes: no flow, the tripwire does not fire on names that are not the unreadable write', () => {
  const d = lowerProject(); const fails = [];
  const list = ['npm i react-flow-renderer > "$LOG"', 'tee "$LOG" < notes/flow-ideas.md', 'echo x > "$OUT"; ls workflow-docs',
    'echo x > "$(mktemp)"; echo cash-flow-report', 'echo ok > "$OUT"; cat .claude/settings.json', 'echo x > "$OUT" && git log --grep=flow-state'];
  for (const platform of BOTH) guards(d, list, platform).forEach((r, i) => { const c = list[i]; if (r.code !== 0) fails.push(platform + ': ' + c + ' -> ' + r.err.split('\n')[0]); });
  assert.deepEqual(fails, []);
});
