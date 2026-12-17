'use strict';
// Home repo: Claude Code opens at the home (agentio.config.json has "home": true); projects live in <home>/projects/<name>/.
// Each project has its own flow state; the guard, the turn hook and the proof hook pick the project per file, cwd or pointer.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path');
const { L, fs, at, project, edit, state, setState, homeRepo, hhook, hcli, hedit, hbash, hsay, say, cli } = require('./helper');
const H = require('../flow-home');

/** A in a bug flow at reproduce: no project file may change there. B has no flow. */
function bugInA() {
  const w = homeRepo(); const r = hcli(w.home, w.a, 'start', 'bug', 'fix a');
  assert.equal(r.code, 0, r.err + r.out);
  assert.equal(fs.existsSync(L.statePath(w.home)), false, 'the flow belongs to a, not to the home');
  return w;
}

test('resolution: a path under projects/<name>/ belongs to that project; anything else under home to the home', () => {
  const w = homeRepo(); const h = w.home;
  assert.equal(H.projectOf(h, h + '/projects/a/src/x.js'), w.a);
  assert.equal(H.projectOf(h, h + '/projects/a'), w.a);
  assert.equal(H.projectOf(h, h + '/projects/a/../b/x.js'), w.b);
  assert.equal(H.projectOf(h, h + '\\projects\\a\\src\\x.js'), w.a);
  assert.equal(H.projectOf(h, h + '/projects/a./src/x.js'), w.a, 'Windows ignores trailing dots');
  assert.equal(H.projectOf(h, h + '/projects/a ./x'), w.a);
  assert.equal(H.projectOf(h, h + '/projects'), h, 'projects itself is the home');
  assert.equal(H.projectOf(h, h + '/projects/'), h);
  assert.equal(H.projectOf(h, h + '/projects/..'), h);
  assert.equal(H.projectOf(h, h + '/projects/.'), h);
  assert.equal(H.projectOf(h, h + '/README.md'), h);
  assert.equal(H.projectOf(h, h), h);
  assert.equal(H.projectOf(h, path.dirname(h) + '/elsewhere/x'), null);
  assert.equal(H.isHome(h), true); assert.equal(H.isHome(w.a), false);
});
test('resolution: drive-letter case does not change the project (Windows only)', { skip: process.platform !== 'win32' }, () => {
  const w = homeRepo(); const flip = (p) => p.replace(/^([A-Za-z]):/, (m, d) => (d === d.toUpperCase() ? d.toLowerCase() : d.toUpperCase()) + ':');
  assert.equal(L.lower(H.projectOf(w.home, flip(w.a) + '/x.js')), L.lower(w.a));
});

test('two projects: editing A follows A\'s flow, the same edit in B behaves as "no flow"', () => {
  const w = bugInA();
  assert.equal(hedit(w.home, w.home, w.a + '/src/x.js').code, 2);
  assert.equal(hedit(w.home, w.b, w.b + '/src/x.js').code, 0);
  assert.equal(hedit(w.home, w.home, w.home + '/README.md').code, 0, 'the home has no flow');
  assert.equal(hbash(w.home, w.b, 'echo x > src/x.js').code, 0);
  assert.equal(hbash(w.home, w.b, 'rm -rf src && git stash').code, 0);
  assert.equal(hbash(w.home, w.a, 'echo x > src/x.js').code, 2);
});
test('two projects: each has its own state; B starting a flow leaves A\'s state file untouched', () => {
  const w = bugInA();
  const before = fs.readFileSync(L.statePath(w.a), 'utf8');
  assert.equal(hcli(w.home, w.b, 'start', 'feature', 'feature b').code, 0);
  assert.equal(fs.readFileSync(L.statePath(w.a), 'utf8'), before);
  assert.equal(state(w.a).task, 'fix a'); assert.equal(state(w.b).task, 'feature b');
  assert.notEqual(L.statePath(w.a), L.statePath(w.b));
  assert.ok(fs.existsSync(w.a + '/.flow/state.json')); assert.ok(fs.existsSync(w.b + '/.flow/state.json'));
  assert.equal(fs.existsSync(w.home + '/.flow/state.json'), false, 'the home has no flow');
});
test('a build phase in A: only the current task\'s files of A, while B is free', () => {
  const w = homeRepo(); at(w.a, 'build'); const s = state(w.a); s.tasks[0].redSeen = true; setState(w.a, { tasks: s.tasks });
  assert.equal(hedit(w.home, w.home, w.a + '/src/login.js').code, 0);
  assert.equal(hedit(w.home, w.home, w.a + '/src/other.js').code, 2);
  assert.equal(hedit(w.home, w.b, w.b + '/src/other.js').code, 0);
});

test('bypass attempts on A from B\'s cwd and from the home cwd are blocked like from inside A', () => {
  const w = bugInA(); const A = w.a;
  const fromB = ['echo x > ../a/src/x.js', 'echo x > ' + A + '/src/x.js', 'cd .. && cd a && rm src/x.js', 'cd ../a; touch src/x.js', 'bash -c "rm ../a/src/x.js"',
    'sh -c \'cd .. && echo x > a/src/x.js\'', 'rm ../b/../a/src/x.js', 'cp x ../a./src/x.js', "sed -i 's/a/b/' ../a/src/x.js", 'rm -rf ..', 'rm -rf ../a', 'cd ../.. && rm -rf projects',
    'node -e "require(\'fs\').writeFileSync(\'../a/src/x.js\',\'x\')"', 'echo x | tee ../a/src/x.js'];
  for (const c of fromB) assert.equal(hbash(w.home, w.b, c).code, 2, 'from b: ' + c);
  const fromHome = ['cd projects/b && echo x > ../a/src/x.js', 'echo x > projects/a/src/x.js', 'rm projects/b/../a/src/x.js', 'rm -rf projects', 'rm -rf projects/a', 'bash -c "cd projects/a && rm src/x.js"',
    'echo x > projects\\\\a\\\\src\\\\x.js', 'mv projects/a /tmp/x'];
  for (const c of fromHome) assert.equal(hbash(w.home, w.home, c).code, 2, 'from home: ' + c);
  for (const f of [w.b + '/../a/src/x.js', w.home + '/projects/a./src/x.js', (w.home + '/projects/a/src/x.js').replace(/\//g, '\\')])
    assert.equal(hedit(w.home, w.b, f).code, 2, 'edit ' + f);
  assert.equal(hedit(w.home, w.b, '../a/src/x.js', 'Write').code, 2, 'relative file path against the cwd');
});

test('the kit in the home .claude/ is blocked while only B has a flow; each project\'s config only while its own flow is open', () => {
  const w = homeRepo(); at(w.b, 'build');
  fs.writeFileSync(w.a + '/agentio.config.json', '{}'); fs.writeFileSync(w.b + '/agentio.config.json', '{}');
  for (const f of ['.claude/hooks/flow-guard.js', '.claude/hooks/flow-lib.js', '.claude/hooks/agentio-user-hooks.js', '.claude/settings.json', '.claude/settings.local.json',
    '.claude/skills/flow/build-page.js', '.claude/skills/flow/parts/index.js', '.claude/skills/flow/parts/look.css', '.claude/agentio-cloud-setup.sh', 'agentio.config.json'])
    assert.equal(hedit(w.home, w.a, w.home + '/' + f).code, 2, f);
  assert.equal(hbash(w.home, w.home, 'echo x > .claude/settings.json').code, 2);
  assert.equal(hbash(w.home, w.a, 'rm ../../.claude/hooks/flow-turn.js').code, 2);
  assert.equal(hedit(w.home, w.b, w.b + '/agentio.config.json').code, 2, 'B is open');
  assert.equal(hedit(w.home, w.a, w.a + '/agentio.config.json').code, 0, 'A has no flow');
  assert.equal(hedit(w.home, w.home, w.home + '/.claude/skills/flow/SKILL.md').code, 0, 'skill text stays editable');
  const free = homeRepo();
  assert.equal(hedit(free.home, free.home, free.home + '/.claude/hooks/flow-guard.js').code, 0, 'no flow anywhere: the kit is free');
});

test('flow-state: --project, use, and projects', () => {
  const w = bugInA();
  let r = hcli(w.home, w.home, 'projects'); assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^a\b.*open/m); assert.match(r.out, /^b\b/m); assert.doesNotMatch(r.out, /^b\b.*open/m);
  r = hcli(w.home, w.home, '--project', 'a', 'status'); assert.equal(r.code, 0, r.err); assert.match(r.out, /Interview \(Current\)/);
  r = hcli(w.home, w.home, 'status', '--project', 'b'); assert.notEqual(r.code, 0); assert.match(r.err, /no flow is open/);
  for (const bad of ['../x', 'a/b', '..', 'nope']) assert.notEqual(hcli(w.home, w.home, 'use', bad).code, 0, bad);
  assert.equal(hcli(w.home, w.home, 'use', 'b').code, 0);
  assert.equal(hcli(w.home, w.home, 'start', 'bug', 'fix b').code, 0, 'acts on the used project');
  assert.equal(state(w.b).task, 'fix b'); assert.equal(fs.existsSync(L.statePath(w.home)), false);
  assert.equal(hcli(w.home, w.home, 'use', 'home').code, 0);
  assert.equal(hcli(w.home, w.home, 'start', 'research', 'kit docs').code, 0); assert.equal(state(w.home).task, 'kit docs');
  assert.equal(hcli(w.home, w.a, '--project', '.', 'status').code, 0, '. is the home');
  assert.equal(hcli(w.home, w.b + '/src', 'status').code, 0, 'cwd inside a project wins over the pointer');
  assert.match(hcli(w.home, w.a, 'status').out, /Reproduce/);
});

test('flow-turn: active project from cwd, then the use pointer, then the only open flow; else one line asking for use', () => {
  const w = bugInA();
  let r = hsay(w.home, w.a + '/src', 'go'); assert.match(r.out, /Project: a\b/); assert.match(r.out, /Interview \(Current\)/);
  r = hsay(w.home, w.home, 'go'); assert.match(r.out, /Project: a\b/, 'the only open flow');
  assert.equal(hcli(w.home, w.b, 'start', 'bug', 'fix b').code, 0);
  r = hsay(w.home, w.home, 'go');
  assert.equal(r.out.trim().split('\n').length, 1, r.out); assert.match(r.out, /use <name>/);
  hcli(w.home, w.home, 'use', 'b');
  r = hsay(w.home, w.home, 'go'); assert.match(r.out, /Project: b\b/); assert.match(r.out, /--project b/);
  r = hsay(w.home, w.a, '/flow stop'); assert.equal(state(w.a).active, false); assert.equal(state(w.b).active, true, '/flow stop closes only the active project');
});
test('flow-turn: in a home the output is at most one line longer than outside', () => {
  const plain = project(); cli(plain, 'start', 'bug', 'x');
  const w = bugInA();
  const n = (r) => r.out.trim().split('\n').length;
  assert.ok(n(hsay(w.home, w.a, 'go')) <= n(say(plain, 'go')) + 1);
  const empty = homeRepo(); const plain2 = project();
  assert.ok(n(hsay(empty.home, empty.home, 'hi')) <= n(say(plain2, 'hi')) + 1);
});

test('flow-proof runs the checks of every open project in a proof phase, each with its own command and cwd', () => {
  const w = homeRepo();
  fs.writeFileSync(w.a + '/agentio.config.json', JSON.stringify({ commands: { test: 'node -e "require(\'fs\').writeFileSync(\'ran-a\',\'\')"' } }));
  fs.writeFileSync(w.b + '/agentio.config.json', JSON.stringify({ commands: { test: 'node -e "require(\'fs\').writeFileSync(\'ran-b\',\'\')"' } }));
  at(w.a, 'build'); at(w.b, 'build');
  const r = hhook('flow-proof.js', w.home, w.home, { hook_event_name: 'Stop' });
  assert.equal(r.code, 0, r.err);
  assert.ok(fs.existsSync(w.a + '/ran-a')); assert.ok(fs.existsSync(w.b + '/ran-b'));
  assert.equal(fs.existsSync(w.a + '/ran-b'), false); assert.equal(fs.existsSync(w.home + '/ran-a'), false);
  fs.writeFileSync(w.a + '/agentio.config.json', JSON.stringify({ commands: { test: 'node -e "process.exit(1)"' } }));
  const r2 = hhook('flow-proof.js', w.home, w.b, { hook_event_name: 'Stop' });
  assert.equal(r2.code, 2); assert.match(r2.err, /projects\/a/); assert.doesNotMatch(r2.err, /projects\/b/);
  assert.equal(state(w.a).proofRounds, 1); assert.equal(state(w.b).proofRounds || 0, 0);
});
test('flow-proof skips projects whose flow is not in a proof phase', () => {
  const w = homeRepo(); at(w.a, 'tests'); fs.writeFileSync(w.a + '/agentio.config.json', JSON.stringify({ commands: { test: 'node -e "require(\'fs\').writeFileSync(\'ran-a\',\'\')"' } }));
  assert.equal(hhook('flow-proof.js', w.home, w.home, { hook_event_name: 'Stop' }).code, 0); assert.equal(fs.existsSync(w.a + '/ran-a'), false);
});

test('outside a home nothing changes: projects/ is just a folder of the one project', () => {
  const d = project(); fs.mkdirSync(d + '/projects/a', { recursive: true }); at(d, 'plan');
  assert.equal(edit(d, 'projects/a/x.js').code, 2);
  assert.equal(edit(d, '.flow/notes.md').code, 0);
  assert.doesNotMatch(say(d, 'go').out, /Project:/);
});
test('PAGE from the turn line builds into the active project\'s .flow/, not the home\'s', () => {
  const w = homeRepo(); at(w.a, 'plan');
  const r = hsay(w.home, w.a, 'go'); const m = /PAGE = (node "[^"]+" --dir "[^"]+")/.exec(r.out); assert.ok(m, r.out);
  fs.copyFileSync(path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures', 'plan.json'), w.a + '/.flow/plan.json');
  fs.rmSync(w.a + '/.flow/tasks.json', { force: true }); // the helper's tasks are not the fixture's: PAGE plan refuses a plan and tasks that disagree
  const b = require('child_process').spawnSync(m[1] + ' plan', { shell: true, cwd: w.home, encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: w.home }) });
  assert.equal(b.status, 0, b.stderr); assert.ok(fs.existsSync(w.a + '/.flow/plan.html')); assert.equal(fs.existsSync(w.home + '/.flow/plan.html'), false);
});

test('the home turns the factory on: a project under projects/ with no factory settings of its own stays off', () => {
  const w = homeRepo(); fs.writeFileSync(w.home + '/agentio.config.json', JSON.stringify({ home: true, commands: { test: null }, factory: { enabled: true, tracker: { type: 'github', repo: 'acme/widgets' } } }));
  const F = L.factory();
  assert.equal(F.enabled(w.a), false, 'the home\'s switch does not reach a'); assert.equal(F.tracked(w.a), false, 'nor its tracker');
  assert.equal(F.enabled(w.home), true, 'the home itself has it on');
  fs.writeFileSync(w.b + '/agentio.config.json', JSON.stringify({ factory: { enabled: true } }));
  assert.equal(F.enabled(w.b), true, 'a project\'s own switch works'); assert.equal(F.tracked(w.b), false, 'and does not borrow the home\'s tracker');
});
test('flow-lib setting / factoryConfig / cardsDir: a project never takes the home\'s factory', () => {
  const w = homeRepo(); fs.writeFileSync(w.home + '/agentio.config.json', JSON.stringify({ home: true, paths: { decisions: 'adr' }, factory: { enabled: true, cardsDir: 'cards', tracker: { type: 'github' } } }));
  assert.equal(L.setting(w.a, 'factory'), undefined); assert.deepEqual(L.factoryConfig(w.a), {}); assert.equal(L.cardsDir(w.a), null);
  assert.equal(L.setting(w.a, 'paths.decisions'), 'adr', 'a path setting still falls back on the home');
  assert.equal(L.cardsDir(w.home), 'cards', 'the home keeps its own');
  fs.writeFileSync(w.a + '/agentio.config.json', JSON.stringify({ factory: { enabled: true } }));
  assert.deepEqual(L.factoryConfig(w.a), { enabled: true }); assert.equal(L.cardsDir(w.a), 'backlog');
});
