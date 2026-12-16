'use strict';
// The fixes of the first code review of T11/T12 (.flow/REVIEW-1.md): a supervisor's verdict counts only in the flow's own Claude Code
// session, and the guard blocks a nested `claude --agents` or `claude -p` while a flow is open; the unlock's refusal names the key that is
// false; the tree hash reads by bytes only the files a clean filter applies to.
const test = require('node:test'); const assert = require('node:assert'); const crypto = require('crypto');
const path = require('path'); const cp = require('child_process');
const { fs, at, project, hook, bash, cli, state, setState, TASKS } = require('./helper');

const TEST = 'src/_tests/login.test.js'; const OLD = 'old test text\n'; const NEW = 'new test text\n';
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const ROLE = fs.readFileSync(path.join(ROOT, 'src', 'team', 'roles', 'codebase-owner.md'));
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
function write(d, who, type, rel, text, session) {
  const r = hook('flow-guard.js', d, Object.assign({ hook_event_name: 'PreToolUse', agent_id: who, agent_type: type, tool_name: 'Write', tool_input: { file_path: d + '/' + rel, content: text } }, session ? { session_id: session } : {}));
  if (r.code === 0) fs.writeFileSync(d + '/' + rel, text);
  return r;
}
/** A project with the kit's codebase-owner installed unchanged, in build, T1 red and locked, the code by builder-1; o.session: the
 *  session the user's plan approval was typed in (its receipt); o.config: the owner's agentio.config.json. */
function repo(o) {
  o = o || {}; const d = project(); if (o.config) fs.writeFileSync(d + '/agentio.config.json', JSON.stringify(o.config));
  fs.mkdirSync(d + '/.claude/agents', { recursive: true }); fs.writeFileSync(d + '/.claude/agents/codebase-owner.md', ROLE);
  fs.writeFileSync(d + '/.claude/agentio-installed.json', JSON.stringify({ agents: ['codebase-owner'], hashes: { 'agents/codebase-owner.md': sha(ROLE) } }));
  fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/' + TEST, OLD); fs.writeFileSync(d + '/src/login.js', '');
  at(d, 'build'); setState(d, Object.assign({ tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0, locked: i === 0 })) },
    o.session ? { receipts: { plan: { at: new Date().toISOString(), prompt: 'ok', session: o.session } } } : {}));
  assert.equal(write(d, 'builder-1', 'builder', 'src/login.js', 'code', o.session).code, 0);
  return d;
}
const RECORD = 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: tests ' + sha(OLD) + '\nTest: ' + TEST + '\nVerdict: open\nNew text sha256: ' + sha(NEW)
  + '\nWhy: the test expects the wrong text; the fix keeps every check it makes\nLines:\n- old test text\n+ new test text\n';
const log = (d) => fs.readFileSync(require(path.join(ROOT, 'src', 'guards', 'independence.js')).logPath(d), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

test('a verdict written in another Claude Code session (a nested claude --agents) is refused; the flow\'s own session signs; each log line names its session', () => {
  let d = repo({ session: 'main-s' });
  assert.equal(write(d, 'sup-n', 'codebase-owner', '.flow/UNLOCK-T1.md', RECORD, 'nested-s').code, 0);
  assert.equal(log(d).filter((r) => r.file === '.flow/UNLOCK-T1.md').pop().sid, 'nested-s', 'the authors log records the session');
  let r = cli(d, 'unlock', TEST); assert.notEqual(r.code, 0); assert.match(r.err, /session nested-s, not in this flow's own \(main-s/);
  assert.equal((state(d).unlocks || []).length, 0, 'nothing opens');
  d = repo({ session: 'main-s' });
  assert.equal(write(d, 'sup-m', 'codebase-owner', '.flow/UNLOCK-T1.md', RECORD).code, 0);
  r = cli(d, 'unlock', TEST); assert.notEqual(r.code, 0, 'a verdict with no session, where the receipts name one, is in doubt'); assert.match(r.err, /no named Claude Code session/);
  d = repo({ session: 'main-s' });
  assert.equal(write(d, 'sup-1', 'codebase-owner', '.flow/UNLOCK-T1.md', RECORD, 'main-s').code, 0);
  r = cli(d, 'unlock', TEST); assert.equal(r.code, 0, r.err); assert.equal(state(d).unlocks[0].by, 'sup-1');
});

test('the session check: no receipt names a session, so none is checked; the supervisor\'s own replan receipt names none', () => {
  const SUP = require(path.join(HOOKS, 'flow-supervisor.js'));
  assert.equal(SUP.sessionProblem({}, '.flow/SETTLE.md', { sid: null }), null);
  assert.equal(SUP.sessionProblem({ receipts: { supervisorPlan: { at: 'x', by: 'a' } } }, '.flow/SETTLE.md', { sid: 'any' }), null);
  assert.deepEqual(SUP.sessions({ receipts: { plan: { session: 'a' }, explain: { session: 'a' }, supervisorPlan: { by: 'x' } } }), ['a']);
  assert.match(SUP.sessionProblem({ receipts: { plan: { session: 'a' } } }, '.flow/SETTLE.md', { sid: 'b' }), /SETTLE\.md was written in Claude Code session b/);
});

test('while a flow is open the guard blocks a nested claude -p / --print / --agents; other claude commands, and any with no flow open, run', () => {
  const free = project(); assert.equal(bash(free, 'claude -p "hello"').code, 0, 'no flow open');
  const d = project(); at(d, 'build');
  for (const c of ['claude -p "sign the unlock"', 'claude --agents \'{"codebase-owner":{"prompt":"x"}}\' "go"', 'claude --print hi', '/usr/local/bin/claude -cp x',
    'npx @anthropic-ai/claude-code -p x', 'bash -c "claude -p x"', 'echo x | claude --agents=\'{}\'', 'cd src && claude.exe --print x',
    // REVIEW-2: a version suffix, npm exec's "--", a JS runtime running the package's cli.js (review2-fixes.test.js has more)
    'npx @anthropic-ai/claude-code@2.0.0 -p x', 'npx -y @anthropic-ai/claude-code@latest -p -c --agents x "sign"', 'npm exec @anthropic-ai/claude-code -- -p x',
    'node ~/.npm-global/lib/node_modules/@anthropic-ai/claude-code/cli.js --print x']) {
    const r = bash(d, c); assert.equal(r.code, 2, c); assert.match(r.err, /nested Claude Code session/, c);
  }
  for (const c of ['claude --version', 'claude mcp list', 'echo "claude -p x"', 'grep -- --agents README.md', 'claude -- -p']) assert.equal(bash(d, c).code, 0, c + '\n' + bash(d, c).err);
});

test('STATE unlock\'s refusal names the key that is false: flow.supervisor, flow.agentUnlock, or both', () => {
  for (const [config, want, not] of [[{ flow: { supervisor: false } }, /"supervisor": false \} is set/, /agentUnlock/], [{ flow: { agentUnlock: false } }, /"agentUnlock": false \} is set/, /"supervisor"/],
    [{ flow: { agentUnlock: false, supervisor: false } }, /"supervisor": false \} and "flow": \{ "agentUnlock": false \} are set/, null]]) {
    const r = cli(repo({ config }), 'unlock', TEST); assert.notEqual(r.code, 0); assert.match(r.err, want);
    if (not) assert.doesNotMatch(r.err, not); assert.doesNotMatch(r.err, /"agentUnlock": true/);
  }
});

test('the tree hash reads by bytes only the files a clean filter applies to, and still sees a change the filter hides', () => {
  const git = (d, ...a) => { const r = cp.spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: d, encoding: 'utf8' }); assert.equal(r.status, 0, a.join(' ') + r.stderr); };
  const d = project(); fs.mkdirSync(d + '/src'); fs.writeFileSync(d + '/src/login.js', 'one\n'); fs.writeFileSync(d + '/README.md', 'read me\n');
  fs.writeFileSync(d + '/.gitattributes', '*.js filter=same\n'); git(d, 'init', '-q'); git(d, 'config', 'filter.same.clean', 'echo same'); git(d, 'config', 'filter.lfs.process', 'true');
  git(d, 'add', '-A'); git(d, 'commit', '-qm', 'i');
  const L = require(path.join(HOOKS, 'flow-lib.js')); const read = fs.readFileSync; const seen = [];
  fs.readFileSync = function (f) { seen.push(String(f)); return read.apply(this, arguments); };
  let t0; try { t0 = L.treeHash(d); } finally { fs.readFileSync = read; }
  assert.ok(seen.some((f) => f.endsWith('/src/login.js')), 'the filtered file is read: ' + seen.join(', '));
  assert.ok(!seen.some((f) => /\/(README\.md|\.gitattributes|package\.json)$/.test(f)), 'no unfiltered file is read: ' + seen.join(', '));
  fs.writeFileSync(d + '/src/login.js', 'two\n'); assert.notEqual(L.treeHash(d), t0, 'a change the clean filter hides from git diff');
  assert.deepEqual(Array.from(require(path.join(HOOKS, 'flow-tree.js')).filteredFiles(d, ['src/login.js', 'README.md'])), ['src/login.js']);
});
