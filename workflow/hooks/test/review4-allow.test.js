'use strict';
// Fourth review, part 2: false blocks. The kit must stay usable day to day. Flow open in projects/a at build with T1 red,
// cwd projects/a, unless the test says otherwise. A wrong block is checked by its reason too.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path');
const { fs, at, state, setState, homeRepo, hbash } = require('./helper');

function world() {
  const w = homeRepo(); const h = w.home;
  for (const f of ['install.js', 'workflow/hooks/agentio-user-hooks.js', '.claude/hooks/flow-guard.js', '.claude/settings.json']) {
    fs.mkdirSync(path.dirname(h + '/' + f), { recursive: true }); fs.writeFileSync(h + '/' + f, '');
  }
  at(w.a, 'build'); const s = state(w.a); s.tasks[0].redSeen = true; s.tasks[0].locked = true; setState(w.a, { tasks: s.tasks });
  for (const d of ['src', 'node_modules/x', 'dist', 'build', '.cache', 'coverage', 'tmpdata']) fs.mkdirSync(w.a + '/' + d, { recursive: true });
  fs.writeFileSync(w.a + '/.env.example', 'A=1'); fs.writeFileSync(w.a + '/.gitignore', 'tmpdata/\n*.local\n');
  return w;
}
const allowed = (r, c) => assert.equal(r.code, 0, c + ': expected allowed\n' + r.err);
const blocked = (r, why, c) => { assert.equal(r.code, 2, c + ': expected a block\n' + r.err); assert.match(r.err, why, c); };

test('B: everyday commands stay allowed in the build phase', () => {
  const w = world();
  const everyday = ['git push', 'git push origin HEAD', 'git fetch', 'git pull', 'git pull --rebase', 'git merge x', 'git checkout main', 'git switch x', 'cp .env.example .env',
    'rm -rf node_modules', 'rm -rf dist', 'rm -rf build', 'rm -rf .cache', 'rm -rf coverage', 'rm -rf tmpdata', 'rm -f settings.local', 'npm ci', 'npm install', 'npm i', 'pnpm install', 'yarn install', 'yarn',
    'npm test | tee log.txt', 'npm test > log.txt', 'npm test', 'npx vitest', 'npx vitest run', 'node -e "console.log(1)"', 'python -c "print(1)"', 'git status', 'git add -A', 'git commit -m x',
    'git checkout -b feat/x', 'mkdir -p src/x', 'export X=1 && echo $X', 'OUT=dist; mkdir $OUT', 'make', 'make test', 'docker compose up', 'docker compose up -d', 'echo x > src/login.js'];
  for (const c of everyday) allowed(hbash(w.home, w.a, c), c);
});
test('B: a new package still goes through the task rules for package.json; sources of cp are reads', () => {
  const w = world();
  blocked(hbash(w.home, w.a, 'npm install left-pad'), /package\.json is not in task T1/, 'new package');
  blocked(hbash(w.home, w.a, 'cp .env.example src/other.js'), /src\/other\.js is not in task T1/, 'cp target');
  allowed(hbash(w.home, w.a, 'cp src/other.js /tmp/copy.js'), 'cp source is a read');
  const out = fs.mkdtempSync(require('os').tmpdir() + '/cpout-'); allowed(hbash(w.home, w.a, 'cp -t ' + out + ' src/other.js'), 'cp -t');
  blocked(hbash(w.home, w.a, 'rm -rf src'), /folder/, 'src holds task files');
  blocked(hbash(w.home, w.a, 'npm test | tee src/other.js'), /src\/other\.js is not in task T1/, 'tee like >');
});
test('B: git in a locked phase blocks only what changes tracked files, and says so; push and fetch always pass', () => {
  const w = world(); at(w.b, 'plan');
  for (const c of ['git push', 'git fetch --all', 'git checkout -b x', 'git status']) allowed(hbash(w.home, w.b, c), 'b at plan: ' + c);
  for (const c of ['git pull', 'git merge x', 'git checkout main', 'git switch x', 'git stash pop', 'git reset --hard', 'git restore .']) {
    const r = hbash(w.home, w.b, c); blocked(r, /tracked files|plan is not approved/, 'b at plan: ' + c); assert.doesNotMatch(r.err, /\bkit\b/, 'project block must not talk about the kit: ' + c);
  }
  const s = state(w.a); setState(w.a, { phase: 'tests', tasks: s.tasks });
  blocked(hbash(w.home, w.a, 'git pull'), /tracked files/, 'tests phase');
  allowed(hbash(w.home, w.a, 'git push'), 'tests phase push');
});
test('B: from the home, git acts on the home repo: kit-changing git is blocked with a clear reason, the rest passes', () => {
  const w = world(); const h = w.home;
  for (const c of ['git push', 'git fetch', 'git status', 'git checkout -b x', 'git clone https://x/c.git projects/c', 'git add -A && git commit -m x']) allowed(hbash(h, h, c), 'home: ' + c);
  for (const c of ['git pull', 'git merge x', 'git checkout main', 'git reset --hard', 'git restore .', 'git stash', 'git clean -fdx'])
    blocked(hbash(h, h, c), /would change the kit while a flow is open.*finish or `\/flow off` first/, 'home: ' + c);
  blocked(hbash(h, h, 'git clone https://x/a.git projects/a'), /holds|folder|not in task/, 'clone over the open project a');
});

// A backslash has two readings (flow-walk): the shell's own one is the command, the other only reaches what is protected.
// Scope (is it in the task?) follows the platform's reading; both platforms are pinned here by forcing the reading in-process.
test('backslash readings: scope follows the platform\'s shell, protection holds for either reading', () => {
  const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
  const G = require(path.join(HOOKS, 'flow-guard.js')); const W = require(path.join(HOOKS, 'flow-walk.js'));
  const w = world(); const was = W.platform.windows; const env = process.env.CLAUDE_PROJECT_DIR;
  const run = (windows, command) => { W.platform.windows = windows; process.env.CLAUDE_PROJECT_DIR = w.home;
    try { return G.run({ cwd: w.a, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } }, { record: false }); } finally { W.platform.windows = was; if (env === undefined) delete process.env.CLAUDE_PROJECT_DIR; else process.env.CLAUDE_PROJECT_DIR = env; } };
  const out = fs.mkdtempSync(require('os').tmpdir() + '/cpout-').replace(/\//g, '\\');
  // Windows: cp -t D:\a\_temp\...\cpout-X is that folder; bash would read a project file "D:a_temp...", which is no write there.
  assert.equal(run(true, 'cp -t ' + out + ' src/other.js').block, undefined, 'windows: a backslash folder outside the project');
  assert.equal(run(true, 'echo x > src\\login.js').block, undefined, 'windows: src\\login.js is src/login.js, in T1');
  // bash: src\login.js is the file srclogin.js, which no task holds (requiring "out of scope in both" would let it through).
  assert.match(run(false, 'echo x > src\\login.js').block || '', /srclogin\.js is not in task T1/, 'bash: the escape is dropped');
  // Protection, from the reading the shell does not use: the state folder (bash reading on Windows), a locked test (Windows reading on bash).
  assert.match(run(true, 'echo {} > ~/.claude/flow-st\\ate/x.json').block || 'allowed', /are written by the hooks only/, 'windows: bash reading reaches the state');
  assert.match(run(false, 'echo x > src\\_tests\\login.test.js').block || '', /is locked: it already ran red for T1/, 'bash: windows reading reaches a locked test');
});
