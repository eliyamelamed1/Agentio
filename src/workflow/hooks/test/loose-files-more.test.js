'use strict';
// T3, beside the locked loose-files.test.js: the strict way blocks each as today; in the loose way a command the guard cannot read runs
// and its record names what it changed; code before its test, a test setting and a folder write are recorded; no "scope ok"; the
// false-block fixes in both ways (item m, read-only git, config-rules, the supervisor's refusal, mutate on a kit source), each with a
// must-pass and a must-block probe; and the safety list of this area still blocks in the loose way.
const test = require('node:test'); const assert = require('node:assert');
const os = require('os'); const path = require('path'); const cp = require('child_process');
const { fs, L, HOME, TRANSCRIPT, project, homeRepo, hcli, cli, state, setState, say, at, TASKS } = require('./helper');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const LAUNCH = process.env.AGENTIO_TEST_LAUNCH ? path.resolve(process.env.AGENTIO_TEST_LAUNCH) : path.join(ROOT, 'src', 'guards', 'launch.js');
const LO = require('../flow-loose'); const R = L.guard('receipts');
const unset = () => fs.rmSync(LO.file(), { force: true });
const git = (dir, ...a) => cp.execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: dir, stdio: 'pipe' });
function launch(root, cwd, tool, ti) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: root }); delete env.FLOW_HOOK;
  const r = require('../../../../test/inproc.js').spawnSync(process.execPath, [LAUNCH, 'PreToolUse'], { input: JSON.stringify({ cwd, hook_event_name: 'PreToolUse', session_id: 's-files', tool_name: tool, tool_input: ti }), encoding: 'utf8', env });
  return { code: r.status, err: r.stderr };
}
const pre = (d, tool, ti) => launch(d, d, tool, ti);
const sh = (d, command) => pre(d, 'Bash', { command });
const put = (d, rel, text) => { fs.mkdirSync(path.dirname(d + '/' + rel), { recursive: true }); fs.writeFileSync(d + '/' + rel, text); };
const write = (d, rel, text) => { const r = pre(d, 'Write', { file_path: d + '/' + rel, content: text }); if (r.code === 0) put(d, rel, text); return r; };
const ok = (r, what) => assert.equal(r.code, 0, what + '\n' + r.err);
const no = (r, what, re) => { assert.equal(r.code, 2, what + ': not blocked'); if (re) assert.match(r.err, re, what); };
const recs = (d, kind) => (state(d).loosened || []).filter((x) => !kind || x.kind === kind);
/** A git project in build, T1 red (o.locked: its test locked too), in the given way. */
function building(way, o) {
  const d = project(); fs.writeFileSync(d + '/green', ''); put(d, 'src/_tests/login.test.js', "test('x', () => { assert.ok(1); });\n"); put(d, 'src/login.js', ''); put(d, 'docs/readme.md', 'x');
  git(d, 'init', '-q'); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'init');
  say(d, way === 'strict' ? 'flow strict' : 'flow trust');
  at(d, 'build', { decision: { none: 'nothing decided' } }); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0, locked: i === 0 && !!(o && o.locked) })) });
  say(d, 'begin'); // the first check in build takes the scope's base
  return d;
}

test('the strict way blocks each as today: outside the plan, a test setting, an unreadable command, code before its test, a scope change', () => {
  const d = building('strict');
  no(write(d, 'docs/notes.md', 'x'), 'outside the plan', /not in task T1/);
  no(write(d, 'package.json', '{}'), 'a test setting', /not in task T1/);
  no(sh(d, 'git apply p.diff'), 'an unreadable command', /cannot tell which files/);
  no(sh(d, 'rm -r docs'), 'a folder write', /cannot name/);
  setState(d, { current: 'T2' }); no(write(d, 'src/logout.js', 'x'), 'code before its test', /has not run red yet/);
  fs.writeFileSync(d + '/notes.txt.md', 'x'); assert.match(say(d, 'how is it going').out, /CHANGED OUTSIDE THE TASK/);
  const t = project(); say(t, 'flow strict'); at(t, 'tests'); assert.match(cli(t, 'next').err, /has not run red/, 'the tests gate');
  assert.ok(!recs(d).length && !recs(t).length, 'nothing recorded'); unset();
});

test('the loose way: an unreadable command runs, and its record names what it changed once a check runs', () => {
  const d = building();
  const CMD = 'git apply p.diff'; ok(sh(d, CMD), 'a patch picks its files');
  let r = recs(d, 'unreadable'); assert.equal(r.length, 1); assert.equal(r[0].what, CMD); assert.match(r[0].detail, /what it changed is named after it runs/);
  put(d, 'docs/x.md', 'hi'); fs.writeFileSync(d + '/src/login.js', 'changed'); // what the command did
  assert.doesNotMatch(say(d, 'go on').out, /CHANGED OUTSIDE|SEAL BROKEN/);
  r = recs(d, 'unreadable'); assert.match(r[0].detail, /it changed: (docs\/x\.md, src\/login\.js|src\/login\.js, docs\/x\.md)/);
  assert.ok(recs(d, 'outside-task').some((x) => x.what === 'docs/x.md'), 'outside the task too, from the scope seal');
  ok(sh(d, 'node -e "require(\'fs\').writeFileSync(\'out.json\', \'1\')"'), 'an inline script');
  for (const c of ['git apply ~/.claude/flow-state/p.diff', 'cd .claude && git apply ../p.diff', 'git apply .git/p.diff', 'git apply receipts.diff', 'git apply agentio.config.diff'])
    no(sh(d, c), c, /cannot tell which files|kit|records|agentio/);
  unset();
});

test('the loose way: code before its test, at a file and at the gates, is recorded per task and not blocked', () => {
  const d = building(); setState(d, { current: 'T2' });
  ok(write(d, 'src/logout.js', 'x'), 'T2 not red yet');
  assert.ok(recs(d, 'tests-first').some((x) => x.what === 'src/logout.js' && /T2: written before its test ran red/.test(x.detail)));
  const t = project(); say(t, 'flow trust'); at(t, 'tests');
  ok(cli(t, 'next'), 'the tests gate'); assert.equal(state(t).phase, 'build'); ok(cli(t, 'next'), 'the build gate');
  const tf = recs(t, 'tests-first'); assert.deepEqual([...new Set(tf.map((x) => x.what))].sort(), ['task T1', 'task T2']);
  assert.ok(tf.some((x) => /tests phase was left/.test(x.detail)) && tf.some((x) => /built without its test/.test(x.detail))); unset();
});

test('the loose way: a test setting is recorded under its riskier kind; CI, .git/, the installer and the config stay blocked', () => {
  const d = building();
  for (const f of ['package.json', 'jest.config.js', 'tsconfig.json']) ok(write(d, f, '{}'), f);
  const ts = recs(d, 'test-setting'); assert.deepEqual(ts.map((x) => x.what).sort(), ['jest.config.js', 'package.json', 'tsconfig.json']);
  assert.match(ts.find((x) => x.what === 'package.json').detail, /not in task T1; it holds the test command/);
  for (const f of ['.github/workflows/ci.yml', '.git/config', '.husky/pre-commit', 'install.js', '.gitlab-ci.yml']) no(write(d, f, 'x'), f);
  no(pre(d, 'Write', { file_path: d + '/agentio.config.json', content: '{"rules":{"secrets":false}}' }), 'the config', /kit cannot be changed|hooks, their state/);
  no(sh(d, 'cat .env'), 'printing a .env file', /^\[env-files\]/);
  no(write(d, 'src/key.js', 'const k = "' + 'AK' + 'IA' + 'ABCDEFGHIJKLMNOP' + '";'), 'a secret', /^\[secrets\]/);
  unset();
});

test('the loose way: no "scope ok": a change outside the task is taken in and recorded; a CI file stays an alarm; a folder write runs but not over a locked test', () => {
  const d = building('loose', { locked: true });
  put(d, 'docs/fmt.md', 'x'); assert.doesNotMatch(say(d, 'next step').out, /CHANGED OUTSIDE|scope ok/);
  assert.match(recs(d, 'outside-task').find((x) => x.what === 'docs/fmt.md').detail, /seen after it ran/);
  assert.equal(require('../flow-seal').check(d, state(d)).length, 0, 'the scope seal holds');
  put(d, '.github/workflows/ci.yml', 'x'); assert.match(say(d, 'next step').out, /CHANGED OUTSIDE THE TASK.*\.github\/workflows\/ci\.yml/);
  fs.rmSync(d + '/.github', { recursive: true });
  ok(sh(d, 'rm -r docs'), 'a folder with no locked test'); assert.ok(recs(d, 'unreadable').some((x) => /docs/.test(x.what) && /folder write/.test(x.detail)));
  no(sh(d, 'rm -r src'), 'a folder that holds a locked test'); no(sh(d, 'rm -rf .'), 'the whole project (git\'s folder, a locked test)'); unset();
});

// ---- the false-block fixes, both ways (the strict way is the tests' default) ----
/** A home like Agentio (the kit marker), committed, with project a's flow open. */
function kitHome(files) {
  const w = homeRepo(); put(w.home, 'src/workflow/hooks/flow-lib.js', '');
  for (const [f, t] of Object.entries(files || {})) put(w.home, f, t);
  git(w.home, 'init', '-q'); git(w.home, 'add', '-A'); git(w.home, 'commit', '-qm', 'kit');
  assert.equal(hcli(w.home, w.a, 'start', 'bug', 'fix a').code, 0); return w;
}
const hsh = (w, c) => launch(w.home, w.home, 'Bash', { command: c });
test('item m: a test file that only loads a kit hook runs; one that feeds a hook, or a script that does, stays blocked', () => {
  const w = kitHome({
    'test/x.test.js': "const T = require('../workflow/hooks/flow-turn.js');\nrequire('node:test')('x', () => {});\n",
    'test/feed.test.js': "require('child_process').spawnSync('node', ['src/workflow/hooks/flow-turn.js'], { input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', prompt: 'ok' }) });\n",
    'test/pipe.test.js': "require('child_process').execSync('cat p.json | node src/workflow/hooks/flow-turn.js');\n",
    'tools/feed.js': "require('child_process').spawnSync('node', ['src/workflow/hooks/flow-turn.js'], { input: '{\"prompt\":\"ok\"}' });\n",
    'tools/probe.js': "require('../workflow/hooks/flow-decisions.js');\n",
    'tools/rf.js': "require('react-flow-helpers'); require('./workflow-helpers');\n",
    'tools/fh.js': "require('../workflow/hooks/flow-helpers');\n",
  });
  ok(hsh(w, 'node --test test/x.test.js'), 'a test that only loads a hook');
  ok(hsh(w, 'node tools/rf.js'), 'react-flow-helpers and workflow-helpers are no kit hook');
  for (const c of ['node --test test/feed.test.js', 'node --test test/pipe.test.js', 'node tools/feed.js', 'node tools/probe.js', 'node tools/fh.js']) no(hsh(w, c), c, /reaches the kit/);
});
test('item r: read-only git verbs never count as a write in the home; a checkout and a restore still do', () => {
  const w = kitHome({ 'src/a.js': '' });
  for (const v of ['annotate src/a.js', 'verify-commit HEAD', 'merge-tree HEAD HEAD', 'check-mailmap "A <a@b>"', 'check-ref-format refs/heads/x', 'show-branch', 'patch-id --stable'])
    ok(hsh(w, 'git ' + v), 'git ' + v);
  no(hsh(w, 'git checkout -- src/workflow/hooks/flow-lib.js'), 'checkout of a kit file'); no(hsh(w, 'git restore .'), 'restore of the tree');
});
test('config-rules: a folder called Agentio is not the config file; the config file by name, glob or variable still blocks', () => {
  const base = project() + '/Agentio'; const d = base + '/p'; fs.mkdirSync(d, { recursive: true });
  ok(launch(d, d, 'Bash', { command: 'cd ' + base + ' && git apply p.diff' }), 'a write it cannot read, through a folder named Agentio');
  for (const c of ['F=agentio.config.json; echo {} > "$F"', 'git apply agentio.config.diff', 'git apply agentio.c*', 'git apply "$D".config.json.diff'])
    no(launch(d, d, 'Bash', { command: c }), c, /^\[config-rules\]|agentio\.config/);
});
test('item k: STATE mutate flips a kit source the plan names; not one it does not name, never the live .claude/ copy; a backup is put back', () => {
  const d = project(); const T = [{ id: 'T1', title: 'k', files: ['src/workflow/hooks/x.js'], tests: ['src/workflow/hooks/test/x.test.js'] }];
  put(d, 'src/workflow/hooks/x.js', 'module.exports = true;\n'); put(d, 'src/workflow/hooks/y.js', 'module.exports = true;\n'); put(d, '.claude/hooks/x.js', 'module.exports = true;\n');
  fs.writeFileSync(d + '/green', ''); at(d, 'build'); setState(d, { tasks: T.map((t) => Object.assign({ redSeen: true }, t)) });
  const r = cli(d, 'mutate', 'src/workflow/hooks/x.js'); assert.notEqual(r.code, 2, r.out + r.err); assert.match(r.out, /survived|killed/);
  assert.equal(fs.readFileSync(d + '/src/workflow/hooks/x.js', 'utf8'), 'module.exports = true;\n', 'put back');
  const n = cli(d, 'mutate', 'src/workflow/hooks/y.js'); assert.equal(n.code, 2); assert.match(n.out, /kit source.*plan of the open flow names it/);
  const c = cli(d, 'mutate', '.claude/hooks/x.js'); assert.equal(c.code, 2); assert.match(c.out, /not project source code/);
  fs.writeFileSync(d + '/src/workflow/hooks/y.js', 'module.exports = false;\n');
  fs.writeFileSync(d + '/.flow/mutate-backup.json', JSON.stringify({ pid: 999999, at: Date.now(), file: 'src/workflow/hooks/y.js', bytes: Buffer.from('module.exports = true;\n').toString('base64'), atime: Date.now(), mtime: Date.now() }));
  cli(d, 'status'); assert.equal(fs.readFileSync(d + '/src/workflow/hooks/y.js', 'utf8'), 'module.exports = true;\n', 'a flipped kit source is put back even when the plan does not name it');
});

// ---- the safety walk of this area, the loose way ----
test('the safety list still blocks in the loose way: the live kit and its records, the state home, receipts, transcripts, .git/, the installer', () => {
  const d = building();
  for (const f of [d + '/.claude/settings.json', d + '/.claude/skills/flow/build-page.js', HOME + '/.claude/hooks/flow-guard.js', L.statePath(d), R.fileOf(d), LO.file(), TRANSCRIPT, d + '/.git/HEAD', d + '/.claude/notes.md'])
    no(pre(d, 'Write', { file_path: f, content: 'x' }), f);
  no(sh(d, 'echo x > ' + d + '/.git/hooks/pre-commit'), '.git/hooks by shell');
  const w = kitHome({ 'install.js': '' }); no(hsh(w, 'node install.js --home'), 'the installer mid-flow', /install\.js/);
  assert.ok(!recs(d).length, 'nothing of it recorded'); unset();
});
