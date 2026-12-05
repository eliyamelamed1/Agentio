'use strict';
// The kit as installed (test/installed/helper.js): a real `node install.js` into a temp repo and a temp home, then the INSTALLED
// launcher and flow-state.js drive whole flows. The source-tree tests run the hooks from the sources and cannot see a file the
// installer leaves out (guards/rules/independence.js was dropped once: no plan critic write was recorded, the user's ok was refused).
const test = require('node:test'); const assert = require('node:assert');
const K = require('./helper');
const { fs, path, cp } = K;
const C = require(path.join(K.ROOT, 'scripts', 'install', 'copy.js'));
const KEY = 'sk-' + 'ant-' + 'a1B2'.repeat(8); // built here so this file never holds a key-shaped string
const TASKS = [{ id: 'T1', title: 'login', files: ['src/login.js'], tests: ['src/_tests/login.test.js'] }];
const REPO = K.install('repo'); const HOME_KIT = K.install('home');

/** A plan for the toy task, its page stamped, and the critic's record written by a sub-agent through the installed launcher. */
function planReady(kit, tasks) {
  const t = tasks || TASKS;
  fs.writeFileSync(kit.proj + '/.flow/tasks.json', JSON.stringify(t));
  fs.writeFileSync(kit.proj + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks: t.map((x) => ({ id: x.id, files: (x.files || []).concat(x.tests || []) })) }));
  fs.writeFileSync(kit.proj + '/.flow/plan.html', '<html><head><meta name="flow-plan" content="' + kit.L.planHash(kit.proj) + '"></head></html>');
  const r = K.write(kit, '.flow/PLAN-CRITIC.md', K.sig('definition-checker', 'plan', K.hashOf(kit, 'plan')) + '- no finding\n', 'definition-checker-1');
  assert.equal(r.code, 0, r.err);
}
const ok = (r, what) => { assert.equal(r.code, 0, what + ': ' + r.err + r.out); return r; };
const blocked = (r, re, what) => { assert.equal(r.code, 2, what + ': ' + r.out); assert.match(r.err, re, what); return r; };
const fresh = (kit) => { fs.rmSync(kit.L.statePath(kit.proj), { force: true }); fs.rmSync(kit.proj + '/.flow', { recursive: true, force: true }); for (const f of ['src/login.js', 'src/_tests/login.test.js', 'notes.md']) fs.rmSync(kit.proj + '/' + f, { force: true }); };

test('Installed kit: every file the installer places is there, the rules folder whole; --check names a missing file', () => {
  for (const kit of [REPO, HOME_KIT]) {
    for (const k of C.kitFiles()) assert.ok(fs.existsSync(kit.claude + '/' + k.dst), kit.mode + ': ' + k.dst);
    // Independent of kitFiles(): every rule file of the sources is a live rule of the install.
    for (const f of fs.readdirSync(path.join(K.ROOT, 'guards', 'rules'))) assert.ok(fs.existsSync(kit.claude + '/guards/rules/' + f), kit.mode + ': guards/rules/' + f);
  }
  const repo = K.install('repo'); const gone = repo.claude + '/guards/rules/independence.js'; fs.rmSync(gone);
  const r = cp.spawnSync(process.execPath, [path.join(K.ROOT, 'install.js'), '--check', repo.root], { encoding: 'utf8', env: K.cleanEnv() });
  assert.equal(r.status, 1, r.stdout); assert.match(r.stderr, /^  missing  \.claude\/guards\/rules\/independence\.js$/m);
});

/** A feature flow from questions to the closed explain page, every step through the installed launcher and flow-state.js. */
function featureFlow(kit) {
  fresh(kit);
  ok(K.cli(kit, 'start', 'feature', 'add login'), 'start');
  assert.match(K.say(kit, 'go').out, /1\. Questions \(Current\)/);
  ok(K.cli(kit, 'next'), 'questions → plan');
  planReady(kit);
  const approve = K.say(kit, 'ok');
  assert.match(approve.out, /^\[flow\] Approved by the user's message: the plan of project /m, 'the critic write was recorded: ' + approve.out);
  assert.doesNotMatch(approve.out, /the hooks saw no agent write/);
  ok(K.cli(kit, 'next'), 'plan → tests');
  ok(K.write(kit, 'src/_tests/login.test.js', "require('node:test')('login', () => {});\n"), 'write the test');
  assert.match(ok(K.cli(kit, 'red'), 'red').out, /Red recorded for T1\. Its tests are now locked\./);
  blocked(K.write(kit, 'src/_tests/login.test.js', '// weaker\n'), /^\[flow-guard\] Blocked: .*locked/m, 'the locked test');
  ok(K.cli(kit, 'next'), 'tests → build');
  blocked(K.stop(kit), /^\[flow-proof\] Not done: checks are red \(round 1 of 2\)\. Fix the code, not the tests\./, 'no stop while red');
  ok(K.write(kit, 'src/login.js', 'module.exports = 1;\n'), 'build');
  ok(K.stop(kit), 'green stop');
  for (const ph of ['build', 'verify', 'simplify']) ok(K.cli(kit, 'next'), ph);
  const body = 'RESULT: PASS\n## Fix\n## Skipped\n';
  ok(K.write(kit, '.flow/REVIEW.md', K.sig('codebase-owner', 'code', K.hashOf(kit, 'code')) + body), 'the main agent writes the review');
  const self = K.cli(kit, 'next'); assert.equal(self.code, 1);
  assert.match(self.err, /^\[flow-state\] Cannot leave "review": Rule "who wrote it does not review it" \(team\/INDEPENDENCE\.md\): the main agent \(main\) wrote both the code and \.flow\/REVIEW\.md\./);
  ok(K.write(kit, '.flow/REVIEW.md', K.sig('codebase-owner', 'code', K.hashOf(kit, 'code')) + body, 'codebase-owner-1'), 'a reviewer sub-agent writes it');
  assert.match(ok(K.cli(kit, 'next'), 'review → retro').out, /^Independence: strong mode/m);
  fs.writeFileSync(kit.proj + '/.flow/RETRO.md', '- one lesson\n'); assert.match(K.cli(kit, 'next').err, /no decision record yet/);
  ok(K.cli(kit, 'decision', '--none', 'nothing new was decided'), 'the flow\'s decision: none, said explicitly'); ok(K.cli(kit, 'next'), 'retro → explain');
  fs.copyFileSync(path.join(K.ROOT, 'workflow', 'skills', 'flow', 'test', 'fixtures', 'explain.json'), kit.proj + '/.flow/explain.json');
  const page = cp.spawnSync(process.execPath, [kit.claude + '/skills/flow/build-page.js', 'explain'], { cwd: kit.proj, encoding: 'utf8', env: K.cleanEnv({ CLAUDE_PROJECT_DIR: kit.root }) });
  assert.equal(page.status, 0, page.stderr);
  assert.match(K.say(kit, 'ok').out, /^\[flow\] Approved by the user's message: the result \(explain page\) of project /m);
  assert.equal(K.state(kit).active, false); assert.deepEqual(K.state(kit).approvals, { plan: true, explain: true });
}
test('Installed kit, repo mode: a feature flow end to end (critic by a sub-agent, ok, red, build, verify, review by a reviewer, explain)', () => featureFlow(REPO));
test('Installed kit, home mode: the same feature flow in projects/app', () => featureFlow(HOME_KIT));

test('Installed kit: a research flow to its review, the auditor a sub-agent', () => {
  const kit = REPO; fresh(kit);
  ok(K.cli(kit, 'start', 'research', 'compare two libraries'), 'start'); ok(K.cli(kit, 'next'), 'questions → plan');
  planReady(kit, [{ id: 'T1', title: 'compare' }]);
  assert.match(K.say(kit, 'ok').out, /Approved by the user's message: the plan/);
  ok(K.cli(kit, 'next'), 'plan → work'); ok(K.write(kit, 'notes.md', '# findings\n'), 'work'); ok(K.cli(kit, 'next'), 'work → review');
  ok(K.write(kit, '.flow/REVIEW.md', K.sig('research-auditor', 'result', K.hashOf(kit, 'result')) + 'RESULT: PASS\n## Fix\n## Skipped\n', 'research-auditor-1'), 'review');
  assert.match(ok(K.cli(kit, 'next'), 'review → retro').out, /Now in: Retro/);
});

test('Installed kit: a seal broken outside the hooks stops the flow; the user\'s "seal ok" heals it', () => {
  const kit = REPO; fresh(kit);
  K.cli(kit, 'start', 'feature', 'add login'); K.cli(kit, 'next'); planReady(kit); K.say(kit, 'ok'); K.cli(kit, 'next');
  K.write(kit, 'src/_tests/login.test.js', "require('node:test')('login', () => {});\n"); ok(K.cli(kit, 'red'), 'red');
  fs.writeFileSync(kit.proj + '/src/_tests/login.test.js', '// changed behind the hooks\n');
  const r = K.cli(kit, 'next'); assert.equal(r.code, 1); assert.match(r.err, /^\[flow-state\] SEAL BROKEN in .*src\/_tests\/login\.test\.js/m);
  assert.match(K.say(kit, 'what now?').out, /^\[flow\] SEAL BROKEN in /m, 'the alarm on the prompt');
  assert.match(K.say(kit, 'seal ok').out, /^\[flow\] The user accepted the files as they are now \(seal ok: /m);
  ok(K.cli(kit, 'next'), 'the flow moves on');
});

test('Installed kit: pre-push, secrets and the locked config are enforced by the installed rules', () => {
  const kit = REPO; fresh(kit);
  blocked(K.bash(kit, 'git push origin feat'), /^\[prepush\] Blocked: the pre-push gate is red in .+ \(test: FAIL\)\. Fix it, then push again\./, 'red push');
  blocked(K.pre(kit, 'Write', { file_path: kit.proj + '/src/a.js', content: 'const k = "' + KEY + '";\n' }), /^\[secrets\] Blocked: this writes something that looks like a key or password/, 'secret');
  blocked(K.pre(kit, 'Write', { file_path: kit.proj + '/agentio.config.json', content: '{"rules":{"secrets":false}}' }), /^\[config-rules\] Blocked: this switches off secrets/, 'config');
});

test('Installed kit: every installed .js file loads in a child process (no missing sibling)', () => {
  const missing = [];
  for (const kit of [REPO, HOME_KIT]) {
    const js = K.files(kit.claude, '', []).filter((f) => f.endsWith('.js'));
    assert.ok(js.length > 30, js.length);
    const empty = K.tmp('kitload-');
    for (const f of js) {
      const r = cp.spawnSync(process.execPath, ['-e', 'require(process.argv[1])', kit.claude + '/' + f], { input: '{}', cwd: empty, encoding: 'utf8', timeout: 20000, env: K.cleanEnv({ CLAUDE_PROJECT_DIR: empty }) });
      if (/Cannot find module|MODULE_NOT_FOUND/.test(r.stderr + r.stdout)) missing.push(kit.mode + ': ' + f + ': ' + (/Cannot find module '[^']+'/.exec(r.stderr) || [''])[0]);
    }
  }
  assert.deepEqual(missing, []);
});

test('Installed kit: the whole hook and guard suites, run once against the installed tree', { timeout: 600000 }, () => {
  // workflow/hooks/test and test/guards spawn their hooks from AGENTIO_TEST_HOOKS / AGENTIO_TEST_LAUNCH when set (their helpers).
  const kit = K.install('repo');
  const suites = ['workflow/hooks/test', 'test/guards'].flatMap((d) => fs.readdirSync(path.join(K.ROOT, d)).filter((f) => f.endsWith('.test.js')).map((f) => path.join(K.ROOT, d, f)));
  const env = K.cleanEnv({ AGENTIO_TEST_HOOKS: kit.claude + '/hooks', AGENTIO_TEST_LAUNCH: kit.launcher }); delete env.NODE_TEST_CONTEXT;
  const r = cp.spawnSync(process.execPath, ['--test', '--test-reporter=tap'].concat(suites), { cwd: K.ROOT, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
  const n = (k) => Number((new RegExp('^# ' + k + ' (\\d+)$', 'm').exec(r.stdout) || [, -1])[1]);
  assert.ok(n('tests') > 200, 'ran ' + n('tests'));
  assert.equal(n('fail'), 0, r.stdout.split('\n').filter((l) => /^\s*not ok|error:|expected|actual/.test(l)).slice(0, 40).join('\n'));
});
