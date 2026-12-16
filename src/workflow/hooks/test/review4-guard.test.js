'use strict';
const TMP = require('../../../../test/tmp.js');
// Fourth review, part 1: bypasses of the shell guard. Each test opens a flow in projects/a at build with T1 red, so editing
// src/login.js is allowed and only the rule under test can block. Every block is checked by its reason, not only its exit code.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const os = require('os');
const { fs, at, state, setState, homeRepo, hcli, hbash, hhook } = require('./helper');

/** A home that holds the kit sources (so the installer is real), with projects a (build, T1 red) and b (plan). */
function world() {
  const w = homeRepo(); const h = w.home;
  for (const f of ['install.js', 'src/workflow/hooks/agentio-user-hooks.js', 'src/workflow/hooks/flow-guard.js', '.claude/hooks/flow-guard.js', '.claude/settings.json']) {
    fs.mkdirSync(path.dirname(h + '/' + f), { recursive: true }); fs.writeFileSync(h + '/' + f, '');
  }
  at(w.a, 'build'); const s = state(w.a); s.tasks[0].redSeen = true; s.tasks[0].locked = true; setState(w.a, { tasks: s.tasks });
  at(w.b, 'plan');
  fs.mkdirSync(w.a + '/src', { recursive: true }); fs.writeFileSync(w.a + '/src/other.js', ''); fs.writeFileSync(w.a + '/src/login.js', '');
  return w;
}
const UNSURE = /cannot tell which files this command changes/;
const blocked = (r, why, c) => { assert.equal(r.code, 2, c + ': expected a block\n' + r.err); assert.match(r.err, why, c); };
const allowed = (r, c) => assert.equal(r.code, 0, c + ': expected allowed\n' + r.err);

test('A1: patch, git apply and git am let the diff pick the files: unsure; "<" input is never a write target', () => {
  const w = world();
  for (const c of ['patch -p1 < p.diff', 'patch -i p.diff', 'patch -p0 --input=p.diff', 'git apply p.diff', 'git apply < p.diff', 'git am < m.mbox', 'git am m.mbox', 'cat p.diff | patch -p1'])
    blocked(hbash(w.home, w.a, c), UNSURE, c);
  for (const c of ['patch --dry-run -p1 < p.diff', 'git apply --check p.diff', 'git apply --stat p.diff']) allowed(hbash(w.home, w.a, c), c);
  allowed(hbash(w.home, w.a, 'tee log.txt < src/other.js'), 'input file is a read');
  allowed(hbash(w.home, w.a, 'wc -l < src/other.js > /tmp/n.txt'), 'input file is a read');
  allowed(hbash(w.home, w.a, 'cat <<EOF > src/login.js\nx\nEOF'), 'heredoc word is not a file');
});

test('A2: every spelling of the kit installer is blocked from anywhere while a flow is open; --check alone and --print pass', () => {
  const w = world(); const h = w.home;
  const copy = TMP.make('kitcopy-').replace(/\\/g, '/');
  fs.mkdirSync(copy + '/src/workflow/hooks', { recursive: true }); fs.writeFileSync(copy + '/install.js', ''); fs.writeFileSync(copy + '/src/workflow/hooks/agentio-user-hooks.js', '');
  const INSTALL = /installer|install\.js/;
  for (const c of ['node install --remove .', 'node ./install --home', 'node install.cjs --home', 'node install.mjs --cloud x', 'npm exec -- node install.js --home', 'npx node install.js --home',
    'node ' + copy + '/install.js --home ' + h, 'node ' + copy + '/install --remove ' + h, 'node install.js --check --remove .', 'node install.js --home --check --cloud', './install.js --home', 'node setup/install-kit.js --remove x'])
    blocked(hbash(h, h, c), INSTALL, 'from home: ' + c);
  blocked(hbash(h, w.b, 'node ../../install --home'), INSTALL, 'from b');
  for (const c of ['node install.js --home --check', 'node install.js --check', 'node install.js --print', 'node install.js --help', 'node install.js', 'install -m 644 /tmp/a /tmp/b'])
    allowed(hbash(h, h, c), c);
});

test('A4: the guard fails closed: an exception blocks with a short reason', () => {
  const w = world(); setState(w.a, { tasks: [{ id: 'T1', title: 'x', files: 5, tests: 5, redSeen: true }] });
  const r = hbash(w.home, w.a, 'echo x > src/login.js');
  blocked(r, /guard could not read this command/, 'malformed task list');
});

test('A4: input work is capped: a 50k-char command and 32 globs each finish in under a second', () => {
  const w = world(); const long = 'a'.repeat(30); const p = w.home + '/projects/' + long;
  fs.mkdirSync(p + '/src', { recursive: true }); fs.writeFileSync(p + '/package.json', '{}'); assert.equal(hcli(w.home, p, 'start', 'research', 'r').code, 0);
  // Each call starts a hook process; on a loaded machine that alone can take a second. The cap is on the work: 1 s over a trivial call.
  let t = Date.now(); hbash(w.home, w.a, 'echo x'); const CAP = Date.now() - t + 1000;
  t = Date.now(); let r = hbash(w.home, w.a, 'echo ' + 'x'.repeat(50000));
  blocked(r, UNSURE, 'long command'); assert.match(r.err, /too long/); assert.ok(Date.now() - t < CAP, 'long command took ' + (Date.now() - t) + 'ms');
  t = Date.now(); r = hbash(w.home, w.home, 'rm -rf projects/' + 'a*'.repeat(32) + 'b/x');
  assert.ok(Date.now() - t < CAP, 'glob took ' + (Date.now() - t) + 'ms'); allowed(r, 'glob matches nothing open');
  t = Date.now(); r = hbash(w.home, w.a, 'echo > src/{a,b,c,d}{a,b,c,d}{a,b,c,d}{a,b,c,d}.js');
  blocked(r, UNSURE, 'brace bomb'); assert.match(r.err, /too many/); assert.ok(Date.now() - t < CAP);
  t = Date.now(); r = hbash(w.home, w.a, Array(400).fill('cd src && cd ..').join(' && ') + ' && echo x > src/login.js');
  allowed(r, 'long cd chain'); assert.ok(Date.now() - t < CAP, 'cd chain took ' + (Date.now() - t) + 'ms');
});

test('A5 (changed in T5): source and "." run a script like any script file; the folder after them is unknown, so a relative write is unreadable', () => {
  const w = world(); fs.writeFileSync(w.a + '/s.sh', 'echo hi\n');
  for (const c of ['source s.sh', '. s.sh', '. ./s.sh && npm test']) assert.equal(hbash(w.home, w.a, c).code, 0, c);
  blocked(hbash(w.home, w.a, 'source s.sh && echo x > src/login.js'), UNSURE, 'after source');
});
test('A5: npx / npm exec / pnpm dlx / yarn dlx with a path outside the project: that path is a write target', () => {
  const w = world(); const PLAN = /plan is not approved/;
  for (const c of ['npx prettier --write ../b/src/x.js', 'npm exec -- prettier --write ../b/src/x.js', 'pnpm dlx prettier --write ../b/src/x.js', 'yarn dlx eslint --fix ../b/src'])
    blocked(hbash(w.home, w.a, c), PLAN, c);
  for (const c of ['npx prettier --check src/login.js', 'npx vitest run', 'pnpm dlx create-vite /tmp/newapp']) allowed(hbash(w.home, w.a, c), c);
});
test('A5: git clone and git worktree add write their target folder', () => {
  const w = world();
  blocked(hbash(w.home, w.a, 'git clone https://x/r.git ../b'), /plan is not approved|holds/, 'clone into locked b');
  blocked(hbash(w.home, w.a, 'git worktree add ../b/wt main'), /plan is not approved/, 'worktree into locked b');
  allowed(hbash(w.home, w.a, 'git clone https://x/r.git ../c'), 'clone into a new folder');
  allowed(hbash(w.home, w.a, 'git worktree add /tmp/wt-x main'), 'worktree outside');
});
test('A5: gzip, sort -o, mkdir, touch, install and ln write only their real targets', () => {
  const w = world(); const NOT_TASK = /src\/other\.js is not in task T1/;
  for (const c of ['gzip src/other.js', 'gunzip src/other.js.gz', 'sort -o src/other.js x', 'touch src/other.js', 'install -m 644 /tmp/x src/other.js', 'ln -s /tmp/x src/other.js'])
    blocked(hbash(w.home, w.a, c), /src\/other\.js(\.gz)? is not in task T1/, c);
  blocked(hbash(w.home, w.a, 'gzip src/other.js'), NOT_TASK, 'gzip names the file');
  blocked(hbash(w.home, w.a, 'mkdir .flow/state.json'), /written by the hooks only/, 'mkdir over the state copy');
  for (const c of ['gzip -c src/other.js > /tmp/o.gz', 'sort src/other.js', 'install -m 644 src/other.js /tmp/y', 'ln -s src/other.js /tmp/l', 'mkdir -p src/x']) allowed(hbash(w.home, w.a, c), c);
});
test('A5: PowerShell .NET and cmdlet writes name their path; unreadable ones are unsure', () => {
  const w = world(); const NOT_TASK = /src\/other\.js is not in task T1/;
  const ps = (c) => hhook('flow-guard.js', w.home, w.a, { hook_event_name: 'PreToolUse', tool_name: 'PowerShell', tool_input: { command: c } });
  for (const c of ["[IO.File]::WriteAllText('src/other.js','x')", '[System.IO.File]::AppendAllText("src/other.js", "x")', "Set-Content -Path src/other.js -Value x", "New-Item src/other.js",
    "Copy-Item /tmp/x -Destination src/other.js", "Move-Item src/other.js /tmp/x", "Remove-Item src/other.js", "Rename-Item src/other.js b.js", "Add-Content -LiteralPath 'src/other.js' x", "'x' | Out-File -FilePath src/other.js"])
    blocked(ps(c), NOT_TASK, c);
  blocked(hbash(w.home, w.a, 'powershell -c "[IO.File]::WriteAllText(\'src/other.js\',\'x\')"'), NOT_TASK, 'nested');
  for (const c of ['[IO.File]::WriteAllText($p, "x")', '[System.IO.File]::Delete($f)']) blocked(ps(c), UNSURE, c);
  for (const c of ['Set-Content -Path /tmp/x.txt -Value src/other.js', 'Copy-Item src/other.js /tmp/x', "[IO.File]::ReadAllText('src/other.js')", 'Get-Content src/other.js']) allowed(ps(c), c);
});
