'use strict';
// The kit as installed (test/installed/helper.js): a real `node install.js` into a temp repo and a temp home, then the INSTALLED
// launcher and flow-state.js drive whole flows. The source-tree tests run the hooks from the sources and cannot see a file the
// installer leaves out (guards/rules/independence.js was dropped once: no plan critic write was recorded, the user's ok was refused).
const test = require('node:test'); const assert = require('node:assert');
const K = require('./helper');
const { fs, path, cp } = K;
const C = require(path.join(K.ROOT, 'src', 'scripts', 'install', 'copy.js'));
const KEY = 'sk-' + 'ant-' + 'a1B2'.repeat(8); // built here so this file never holds a key-shaped string
const REPO = K.install('repo'); const HOME_KIT = K.install('home');

/** A plan for the toy task, its page stamped, and the critic's record written by a sub-agent through the installed launcher (helper.js). */
function planReady(kit, tasks) { const r = K.planReady(kit, tasks); assert.equal(r.code, 0, r.err); }
const ok = (r, what) => { assert.equal(r.code, 0, what + ': ' + r.err + r.out); return r; };
const blocked = (r, re, what) => { assert.equal(r.code, 2, what + ': ' + r.out); assert.match(r.err, re, what); return r; };
const fresh = (kit) => { fs.rmSync(kit.L.statePath(kit.proj), { force: true }); fs.rmSync(kit.proj + '/.flow', { recursive: true, force: true }); for (const f of ['src/login.js', 'src/_tests/login.test.js', 'notes.md']) fs.rmSync(kit.proj + '/' + f, { force: true }); };

test('Installed kit: every file the installer places is there, the rules folder whole; --check names a missing file', () => {
  for (const kit of [REPO, HOME_KIT]) {
    for (const k of C.kitFiles()) assert.ok(fs.existsSync(kit.claude + '/' + k.dst), kit.mode + ': ' + k.dst);
    // Independent of kitFiles(): every rule file of the sources is a live rule of the install.
    for (const f of fs.readdirSync(path.join(K.ROOT, 'src', 'guards', 'rules'))) assert.ok(fs.existsSync(kit.claude + '/guards/rules/' + f), kit.mode + ': guards/rules/' + f);
  }
  const repo = K.install('repo'); const gone = repo.claude + '/guards/rules/independence.js'; fs.rmSync(gone);
  const r = cp.spawnSync(process.execPath, [path.join(K.ROOT, 'install.js'), '--check', repo.root], { encoding: 'utf8', env: K.cleanEnv() });
  assert.equal(r.status, 1, r.stdout); assert.match(r.stderr, /^  missing  \.claude\/guards\/rules\/independence\.js$/m);
});

/** A feature flow from questions to the closed explain page, every step through the installed launcher and flow-state.js. */
function featureFlow(kit) {
  fresh(kit);
  ok(K.cli(kit, 'start', 'feature', 'add login'), 'start');
  assert.match(K.say(kit, 'go').out, /1 Interview \(Current\)/);
  K.readBack(kit); ok(K.cli(kit, 'next'), 'questions → plan');
  planReady(kit);
  const approve = K.say(kit, 'ok');
  assert.match(approve.out, /^\[flow\] Approved by the user's message: the plan of project /m, 'the critic write was recorded: ' + approve.out);
  assert.doesNotMatch(approve.out, /the hooks saw no agent write/);
  ok(K.cli(kit, 'next'), 'plan → tests');
  ok(K.write(kit, 'src/_tests/login.test.js', "require('node:test')('login', () => {});\n"), 'write the test');
  assert.match(ok(K.cli(kit, 'red'), 'red').out, /Red recorded for T1\. Its tests are now locked\./);
  blocked(K.write(kit, 'src/_tests/login.test.js', '// weaker\n'), /^\[flow-guard\] Blocked: .*locked/m, 'the locked test');
  ok(K.cli(kit, 'next'), 'tests → build');
  blocked(K.stop(kit), /^\[flow-proof\] Not done: checks are red \(round 1 of 6\)\. Fix the code, not the tests\./, 'no stop while red');
  ok(K.write(kit, 'src/login.js', 'module.exports = 1;\n'), 'build');
  ok(K.stop(kit), 'green stop');
  for (const ph of ['build', 'simplify', 'verify']) ok(K.cli(kit, 'next'), ph);
  const body = 'RESULT: PASS\n## Fix\n## Skipped\n';
  ok(K.write(kit, '.flow/REVIEW.md', K.sig('codebase-owner', 'code', K.hashOf(kit, 'code')) + body), 'the main agent writes the review');
  const self = K.cli(kit, 'next'); assert.equal(self.code, 1);
  assert.match(self.err, /^\[flow-state\] Cannot leave "review": Rule "who wrote it does not review it" \(team\/INDEPENDENCE\.md\): the main agent \(main\) wrote both the code and \.flow\/REVIEW\.md\./);
  ok(K.write(kit, '.flow/REVIEW.md', K.sig('codebase-owner', 'code', K.hashOf(kit, 'code')) + body, 'codebase-owner-1'), 'a reviewer sub-agent writes it');
  assert.match(ok(K.cli(kit, 'next'), 'review → retro').out, /^Independence: strong mode/m);
  fs.writeFileSync(kit.proj + '/.flow/RETRO.md', '- one lesson\n');
  fs.writeFileSync(kit.proj + '/.flow/HOOKS.json', JSON.stringify({ 'flow-guard': { helped: 1, friction: 0, deadEnd: 0 }, 'flow-proof': { helped: 1, friction: 0, deadEnd: 0 } })); // the retro's verdict on the flow's two blocks
  assert.match(K.cli(kit, 'next').err, /no decision record yet/);
  ok(K.cli(kit, 'decision', '--none', 'nothing new was decided'), 'the flow\'s decision: none, said explicitly');
  assert.match(K.cli(kit, 'next').err, /\.flow\/PACE\.md is missing/, 'the pace retro comes before explain');
  ok(K.write(kit, '.flow/PACE.md', '# PACE\nWork time: 1m · waiting for you: 0s\n## Time sinks\n1. Build: 1m\n## Changes\n- none: a toy task\n', 'general-purpose-1'), 'a fresh agent writes the pace record');
  ok(K.cli(kit, 'verify'), 'a full run after the flow\'s records'); ok(K.cli(kit, 'next'), 'retro → explain');
  const page = K.explainPage(kit); assert.equal(page.code, 0, page.err);
  assert.match(K.say(kit, 'ok').out, /^\[flow\] Approved by the user's message: the result \(explain page\) of project /m);
  assert.equal(K.state(kit).active, false); assert.deepEqual(K.state(kit).approvals, { plan: true, explain: true });
}
test('Installed kit, repo mode: a feature flow end to end (critic by a sub-agent, ok, red, build, verify, review by a reviewer, explain)', () => featureFlow(REPO));
test('Installed kit, home mode: the same feature flow in projects/app', () => featureFlow(HOME_KIT));

test('Installed kit: a research flow to its review, the auditor a sub-agent', () => {
  const kit = REPO; fresh(kit);
  ok(K.cli(kit, 'start', 'research', 'compare two libraries'), 'start'); K.readBack(kit); ok(K.cli(kit, 'next'), 'questions → plan');
  planReady(kit, [{ id: 'T1', title: 'compare' }]);
  assert.match(K.say(kit, 'ok').out, /Approved by the user's message: the plan/);
  ok(K.cli(kit, 'next'), 'plan → work'); ok(K.write(kit, 'notes.md', '# findings\n'), 'work'); ok(K.cli(kit, 'next'), 'work → review');
  ok(K.write(kit, '.flow/REVIEW.md', K.sig('research-auditor', 'result', K.hashOf(kit, 'result')) + 'RESULT: PASS\n## Fix\n## Skipped\n', 'research-auditor-1'), 'review');
  assert.match(ok(K.cli(kit, 'next'), 'review → retro').out, /Now in: Retro/);
});

test('Installed kit: a seal broken outside the hooks stops the flow; the user\'s "seal ok" heals it', () => {
  const kit = REPO; fresh(kit);
  K.cli(kit, 'start', 'feature', 'add login'); K.readBack(kit); K.cli(kit, 'next'); planReady(kit); K.say(kit, 'ok'); K.cli(kit, 'next');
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

// The whole hook and guard suites against the installed tree: test/installed/suites-*.test.js (three files, so they run in parallel).
test('Installed kit: the four suite files together still require more than 200 tests (each asserts more than its floor)', () => {
  const files = fs.readdirSync(path.join(K.ROOT, 'test', 'installed')).filter((f) => /^suites-.*\.test\.js$/.test(f)).sort();
  assert.deepEqual(files, ['suites-guards.test.js', 'suites-hooks-a.test.js', 'suites-hooks-b.test.js', 'suites-timing.test.js']);
  for (const f of files) assert.match(fs.readFileSync(path.join(K.ROOT, 'test', 'installed', f), 'utf8'), /const MIN = K\.FLOORS\['[\w-]+'\];[\s\S]*assert\.ok\(r\.tests > MIN/, f + ' asserts its floor');
  assert.ok(Object.values(K.FLOORS).reduce((n, x) => n + x + 1, 0) > 200, 'sum of the floors: ' + JSON.stringify(K.FLOORS));
});
