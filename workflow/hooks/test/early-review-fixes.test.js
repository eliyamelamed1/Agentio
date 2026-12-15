'use strict';
// The fix round after the two early reviews (.flow/DECISIONS.md): only stricter rules and true records. The supervisor's unlock (T4,
// T11) and the helper pause (T5) are on unless the owner sets flow.agentUnlock / flow.helperPause to false in agentio.config.json; the tree hash
// sees past git's diff tricks; git config, update-index, format-patch and replace count as writes; the result page carries a stamp of
// what the flow recorded; "Unclear" is cut at its last part; the turn text with a long "Unclear" part fits the per-turn budget.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process'); const crypto = require('crypto');
const { fs, at, project, hook, bash, edit, cli, state, setState, say, TASKS, TRANSCRIPT } = require('./helper');
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const LAUNCH = process.env.AGENTIO_TEST_HOOKS ? path.join(HOOKS, '..', 'guards', 'launch.js') : path.join(ROOT, 'guards', 'launch.js');
const BUILD = path.join(HOOKS, '..', 'skills', 'flow', 'build-page.js');
const FX = path.join(__dirname, '..', '..', 'skills', 'flow', 'test', 'fixtures');
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const TEST = 'src/_tests/login.test.js';
const launch = (d, event, input) => {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); delete env.FLOW_HOOK;
  const r = require('../../../test/inproc.js').spawnSync(process.execPath, [LAUNCH, event], { input: JSON.stringify(Object.assign({ cwd: d, hook_event_name: event }, input)), encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const config = (d, flow) => fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ flow }));
/** A repo in build, T1 red and locked with `old` as its test; builder-1 wrote the code. off: the owner wrote flow.agentUnlock: false
 *  (on by default since T11, when the supervisor signs). */
function locked(old, off) {
  const d = project(); if (off) config(d, { agentUnlock: false });
  fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/' + TEST, old); fs.writeFileSync(d + '/src/login.js', '');
  at(d, 'build'); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0, locked: i === 0 })) });
  assert.equal(write(d, 'builder-1', 'src/login.js', 'code').code, 0);
  return d;
}
function write(d, who, rel, text, type) {
  const r = hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', agent_id: who, agent_type: type || 'builder', tool_name: 'Write', tool_input: { file_path: d + '/' + rel, content: text } });
  if (r.code === 0) fs.writeFileSync(d + '/' + rel, text);
  return r;
}
/** The supervisor's unlock record for a one-line test: the old line removed, the new one added. */
const sign = (d, old, now) => assert.equal(write(d, 'fresh-2', '.flow/UNLOCK-T1.md', 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: tests ' + sha(old) + '\nTest: ' + TEST + '\nVerdict: open\nNew text sha256: ' + sha(now) + '\nWhy: the test expects the wrong text; the fix keeps every check it makes\nLines:\n- ' + old.trim() + '\n+ ' + now.trim() + '\n', 'codebase-owner').code, 0);
function page(d, kind, patch) {
  const x = JSON.parse(fs.readFileSync(path.join(FX, kind + '.json'), 'utf8')); if (patch) patch(x); fs.writeFileSync(d + '/.flow/' + kind + '.json', JSON.stringify(x));
  const r = cp.spawnSync(process.execPath, [BUILD, kind, '--dir', d], { encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }) });
  let html = ''; try { html = fs.readFileSync(d + '/.flow/' + kind + '.html', 'utf8'); } catch (e) { /* not built */ }
  return { code: r.status, err: r.stderr, html };
}

test('1. the owner\'s flow.agentUnlock: false keeps the supervisor\'s unlock off: STATE unlock refuses, the block names only the user\'s unlock, a signed record opens nothing', () => {
  const OLD = 'old test text\n'; const NEW = 'new test text\n'; const d = locked(OLD, true); sign(d, OLD, NEW);
  const r = cli(d, 'unlock', TEST); assert.notEqual(r.code, 0); assert.match(r.err, /the supervisor's unlock is switched off: only the user's \/flow unlock opens a locked test/);
  assert.equal((state(d).unlocks || []).length, 0);
  const b = write(d, 'builder-1', TEST, NEW); assert.equal(b.code, 2); assert.doesNotMatch(b.err, /UNLOCK-T1|unlock src\//); assert.match(b.err, /\/flow unlock/);
  setState(d, { unlocks: [{ test: TEST, task: 'T1', by: 'fresh-2', at: new Date().toISOString(), sha: sha(NEW), why: 'a record made by hand' }] });
  assert.equal(write(d, 'builder-1', TEST, NEW).code, 2, 'a recorded unlock changes nothing while the switch is off');
  assert.equal(edit(d, 'agentio.config.json', 'Write').code, 2, 'the switch is the owner\'s: blocked while a flow is open');
  assert.match(cli(d, 'extra', 'agentio.config.json', 'the agent wants to switch its own unlock on').err, /refused/);
  const free = project(); // no flow open: an agent write that switches one on or off is still blocked
  for (const k of ['agentUnlock', 'helperPause', 'supervisor']) for (const v of [true, false]) {
    const w = launch(free, 'PreToolUse', { tool_name: 'Write', tool_input: { file_path: free + '/agentio.config.json', content: JSON.stringify({ flow: { [k]: v } }) } });
    assert.equal(w.code, 2, k); assert.match(w.err, new RegExp('flow\\.' + k + '.*only the owner'));
  }
});

test('1. on by default: a fix with fewer tests or checks is blocked; the result page shows the changed lines', () => {
  const OLD = "test('a', () => { assert.ok(1); assert.ok(2); });\n"; const WEAK = "test('a', () => { assert.ok(1); });\n";
  let d = locked(OLD); sign(d, OLD, WEAK); assert.equal(cli(d, 'unlock', TEST).code, 0);
  const r = write(d, 'builder-1', TEST, WEAK); assert.equal(r.code, 2); assert.match(r.err, /the fix removes a test or a check: only the user can allow that/);
  const NEW = "test('a', () => { assert.ok(1); assert.equal(2, 2); });\n";
  d = locked(OLD); sign(d, OLD, NEW); assert.equal(cli(d, 'unlock', TEST).code, 0); assert.equal(write(d, 'builder-1', TEST, NEW).code, 0);
  setState(d, { phase: 'explain' }); const u = state(d).unlocks[0];
  const p = page(d, 'explain', (x) => { x.unlocks = [{ test: u.test, why: u.why }]; x.supervisor = [{ what: u.test, verdict: 'open', why: u.why }]; }); assert.equal(p.code, 0, p.err);
  assert.ok(p.html.includes('1 line removed, 1 added'), 'the count');
  assert.ok(p.html.includes('- ' + OLD.trim()), 'the old line'); assert.ok(p.html.includes('+ ' + NEW.trim()), 'the new line');
});

test('2. the owner\'s flow.helperPause: false keeps the helper pause off; a hand run of flow-helpers.js records nothing, and the guard blocks it', () => {
  const d = project(); config(d, { helperPause: false }); at(d, 'build');
  assert.equal(launch(d, 'SubagentStart', { session_id: 's-off', agent_id: 'h1', agent_type: 'builder' }).code, 0);
  const r = launch(d, 'Stop', { session_id: 's-off' }); assert.equal(r.code, 2, 'the red stop counts'); assert.equal(state(d).proofRounds, 1);
  const ledger = require(path.join(HOOKS, 'flow-helpers.js')).file;
  hook('flow-helpers.js', d, { hook_event_name: 'SubagentStart', session_id: 's-hand', agent_id: 'h9' });
  assert.equal(fs.existsSync(ledger('s-hand')), false, 'run by hand, the file does nothing');
  const b = bash(d, 'node "' + HOOKS + '/flow-helpers.js" < event.json'); assert.equal(b.code, 2); assert.match(b.err, /kit hook by hand/);
});

test('2. on by default: at most 6 paused stops per session, whatever the number of helpers; the note says checks were not run', () => {
  const d = project(); at(d, 'build'); const s = 's-cap';
  for (const h of ['h1', 'h2']) {
    launch(d, 'SubagentStart', { session_id: s, agent_id: h, agent_type: 'builder' });
    for (let i = 0; i < 3; i++) { const r = launch(d, 'Stop', { session_id: s }); assert.equal(r.code, 0, h + ' stop ' + i); assert.match(JSON.parse(r.out).systemMessage, /checks not run/); }
  }
  launch(d, 'SubagentStart', { session_id: s, agent_id: 'h3', agent_type: 'builder' });
  assert.equal(launch(d, 'Stop', { session_id: s }).code, 2, 'the 7th stop counts: a new helper does not reopen the pause'); assert.equal(state(d).proofRounds, 1);
  assert.equal(launch(d, 'Stop', { session_id: s }).code, 2, 'a counted red round does not reset the cap: 6 paused stops per session in all'); assert.equal(state(d).proofRounds, 2);
});

test('3. the tree hash sees a change through diff.external, textconv, -diff, assume-unchanged and skip-worktree', () => {
  const L = require(path.join(HOOKS, 'flow-lib.js'));
  const git = (d, ...a) => { const r = cp.spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: d, encoding: 'utf8' }); assert.equal(r.status, 0, a.join(' ') + r.stderr); };
  const repo = (attrs) => { const d = project(); fs.mkdirSync(d + '/src'); fs.writeFileSync(d + '/src/login.js', 'one\n'); if (attrs) fs.writeFileSync(d + '/.gitattributes', attrs); git(d, 'init', '-q'); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'i'); return d; };
  const cases = [
    ['diff.external', (d) => git(d, 'config', 'diff.external', 'true')],
    ['textconv', (d) => git(d, 'config', 'diff.same.textconv', 'echo same #')],
    ['-diff', () => {}],
    ['assume-unchanged before', (d) => git(d, 'update-index', '--assume-unchanged', 'src/login.js')],
    ['skip-worktree before', (d) => git(d, 'update-index', '--skip-worktree', 'src/login.js')],
  ];
  for (const [name, set] of cases) {
    const d = repo(name === 'textconv' ? '*.js diff=same\n' : name === '-diff' ? '*.js -diff\n' : null); set(d);
    const t0 = L.treeHash(d); fs.writeFileSync(d + '/src/login.js', 'two\n');
    assert.notEqual(L.treeHash(d), t0, name);
  }
  for (const flag of ['--assume-unchanged', '--skip-worktree']) {
    const d = repo(); const t0 = L.treeHash(d); git(d, 'update-index', flag, 'src/login.js');
    assert.notEqual(L.treeHash(d), t0, flag + ' set after the hash: the tag alone is a change');
  }
});

test('3. git config with a value, update-index with a flag, format-patch and replace are writes; reads stay free', () => {
  const d = project(); at(d, 'build'); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0 })) });
  for (const c of ['git config diff.external true', 'git config --add core.fsmonitor x', 'git config --unset user.name', 'git config set diff.external x',
    'git update-index --assume-unchanged -- src/login.js', 'git update-index --skip-worktree src/login.js', 'git format-patch -1', 'git replace -f a b', 'git replace a b -- x'])
    assert.equal(bash(d, c).code, 2, c);
  for (const c of ['git config user.name', 'git config --get user.name', 'git config --list', 'git config get user.name', 'git format-patch --stdout -1'])
    assert.equal(bash(d, c).code, 0, c + '\n' + bash(d, c).err);
});

test('4. the result page carries a stamp: built before an extra was recorded, its approval is refused; rebuilt, it is approved', () => {
  const d = project(); fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/src/login.js', '');
  at(d, 'build', { decision: { none: 'nothing decided' } }); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0 })) });
  let p = page(d, 'explain'); assert.equal(p.code, 0, p.err); assert.match(p.html, /<meta name="flow-result" content="[0-9a-f]{64}">/);
  const WHY = 'the login form needs the shared validator';
  assert.equal(cli(d, 'extra', 'src/other.js', WHY).code, 0); setState(d, { phase: 'explain' });
  const r = say(d, 'ok'); assert.match(r.out, /the result page is older than what the flow recorded since: rebuild it \(PAGE explain\)/); assert.equal(state(d).approvals.explain, false);
  assert.match(cli(d, 'next').err, /the result page is older than what the flow recorded since/);
  p = page(d, 'explain', (x) => { x.extras = [{ file: 'src/other.js', why: WHY }]; }); assert.equal(p.code, 0, p.err);
  assert.match(say(d, 'ok').out, /The user approved the result/);
});

test('5. never an extra file: kit sources, eval cases, the configured commands\' files, check configs and CI files', () => {
  const d = project(); const files = ['tools/check.js', 'ci/conf.json', 'config/app.yml'];
  for (const f of files) { fs.mkdirSync(path.dirname(d + '/' + f), { recursive: true }); fs.writeFileSync(d + '/' + f, ''); }
  fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ commands: { test: 'node check.js', lint: 'node ./tools/check.js --config=ci/conf.json' } }));
  at(d, 'build'); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0 })) });
  const WHY = 'the task needs this file after all';
  for (const f of ['factory/lib.js', 'vendor/x/SKILL.md', 'team/lib.js', 'scripts/guide.js', 'guides/lib.js', 'workflow/skills/flow/SKILL.md', 'evals/cases/a.json', 'tools/check.js', 'ci/conf.json',
    'tsconfig.base.json', '.eslintrc.json', 'eslint.config.mjs', 'biome.json', 'web/vitest.config.ts', '.mocharc.yml', 'babel.config.js', '.babelrc', '.npmrc', '.yarnrc.yml', 'pytest.ini', 'pyproject.toml', 'setup.cfg',
    'tox.ini', 'py/conftest.py', 'Makefile', 'GNUmakefile', '.gitignore', 'src/.gitattributes', '.gitmodules', '.github/workflows/ci.yml', '.husky/pre-commit', '.circleci/config.yml', '.gitlab-ci.yml']) {
    const r = cli(d, 'extra', f, WHY); assert.notEqual(r.code, 0, f); assert.match(r.err, /refused as an extra file/, f);
  }
  assert.equal(cli(d, 'extra', 'config/app.yml', WHY).code, 0, 'a file no rule names is fine');
});

test('6. "Unclear" is cut at its last part, and a NOT ANSWERED anywhere in the line keeps the questions open', () => {
  const d = project(); at(d, 'questions', { asked: true, answered: false });
  let r = say(d, 'Read-back: right · A · Unclear: x: NOT ANSWERED'); assert.equal(state(d).answered, false, r.out);
  r = say(d, 'Read-back: right · Limit: 5 tries · Unclear: one · Unclear: two'); assert.equal(state(d).answered, true, r.out);
  assert.match(r.out, /what was unclear on the interview page: two\./);
});

test('9d. the turn text with a 400-character "Unclear" part fits contextBudget.perTurnChars (2000)', () => {
  const d = project(); at(d, 'questions', { asked: true, answered: false });
  const r = launch(d, 'UserPromptSubmit', { session_id: 'test-session', transcript_path: TRANSCRIPT, prompt: 'Read-back: right · Limit: 5 tries · Unclear: ' + 'why is this so long '.repeat(20) });
  assert.equal(r.code, 0, r.err); assert.ok(r.out.length <= 2000, r.out.length + '\n' + r.out); assert.match(r.out, /what was unclear/);
});
