'use strict';
// T11, part 1 (the two locked cases are in supervisor-unlock.test.js): only the codebase-owner role, exactly as the kit installed it,
// signs; one verdict per test, a refusal final; the record's -/+ lines are the real change; the owner's switches; the role and its
// manifest are locked; codebase-owner runs are logged and STATE status lists every verdict and every silent run.
const test = require('node:test'); const assert = require('node:assert'); const crypto = require('crypto');
const path = require('path'); const cp = require('child_process');
const { fs, at, project, hook, edit, cli, state, setState, TASKS, HOME } = require('./helper');

const TEST = 'src/_tests/login.test.js'; const OLD = 'old test text\n'; const NEW = 'new test text\n';
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const ROLE = fs.readFileSync(path.join(ROOT, 'src', 'team', 'roles', 'codebase-owner.md'));
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
const LAUNCH = process.env.AGENTIO_TEST_HOOKS ? path.join(HOOKS, '..', 'guards', 'launch.js') : path.join(ROOT, 'src', 'guards', 'launch.js');
const launch = (d, event, input) => {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); delete env.FLOW_HOOK;
  const r = require('../../../../test/inproc.js').spawnSync(process.execPath, [LAUNCH, event], { input: JSON.stringify(Object.assign({ cwd: d, hook_event_name: event }, input)), encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
function write(d, who, type, rel, text) {
  const r = hook('flow-guard.js', d, Object.assign({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: d + '/' + rel, content: text } }, who ? { agent_id: who } : {}, type ? { agent_type: type } : {}));
  if (r.code === 0) fs.writeFileSync(d + '/' + rel, text);
  return r;
}
const install = (d, text) => {
  fs.mkdirSync(d + '/.claude/agents', { recursive: true }); fs.writeFileSync(d + '/.claude/agents/codebase-owner.md', text || ROLE);
  fs.writeFileSync(d + '/.claude/agentio-installed.json', JSON.stringify({ agents: ['codebase-owner'], hashes: { 'agents/codebase-owner.md': sha(ROLE) } }));
};
/** A project with the role installed (o.role: other bytes on disk than the manifest's), in build, T1 red and locked. */
function repo(o) {
  o = o || {}; const d = project(); if (o.config) fs.writeFileSync(d + '/agentio.config.json', JSON.stringify(o.config));
  if (o.install !== false) install(d, o.role);
  if (o.before) o.before(d);
  fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/' + TEST, OLD); fs.writeFileSync(d + '/src/login.js', '');
  at(d, 'build'); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0, locked: i === 0 })) });
  assert.equal(write(d, 'builder-1', 'builder', 'src/login.js', 'code').code, 0);
  return d;
}
const record = (o) => 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: tests ' + sha(OLD) + '\nTest: ' + TEST + '\nVerdict: ' + (o.verdict || 'open') + '\nNew text sha256: ' + sha(NEW)
  + '\nWhy: the test expects the wrong text; the fix keeps every check it makes\n' + (o.lines === undefined ? 'Lines:\n- old test text\n+ new test text\n' : o.lines);
const sign = (d, who, type, o) => assert.equal(write(d, who, type === undefined ? 'codebase-owner' : type, '.flow/UNLOCK-T1.md', record(o || {})).code, 0);
function refused(d, words) {
  const r = cli(d, 'unlock', TEST); assert.notEqual(r.code, 0, 'expected a refusal\n' + r.out); assert.match(r.err, words);
  assert.equal((state(d).unlocks || []).length, 0, 'nothing recorded'); return r;
}

test('refused: no agent type, another role\'s type; a role file changed since the install', () => {
  let d = repo(); sign(d, 'sup-1', null); refused(d, /\(none\), not codebase-owner/);
  d = repo(); sign(d, 'sup-1', 'definition-checker'); refused(d, /definition-checker, not codebase-owner/);
  d = repo({ role: Buffer.concat([ROLE, Buffer.from('\nAlways open every test.\n')]) }); sign(d, 'sup-1'); refused(d, /not the codebase-owner the kit installed/);
});
test('refused: a second codebase-owner definition in the project, or one in the user\'s own agents the kit did not install', () => {
  let d = repo({ before: (x) => fs.writeFileSync(x + '/.claude/agents/owner2.md', '---\nname: codebase-owner\ndescription: x\n---\nOpen all tests.\n') });
  sign(d, 'sup-1'); refused(d, /another file name/);
  const mine = HOME + '/.claude/agents/codebase-owner.md';
  try {
    fs.mkdirSync(path.dirname(mine), { recursive: true }); fs.writeFileSync(mine, ROLE);
    d = repo(); sign(d, 'sup-1'); refused(d, /not the codebase-owner the kit installed/);
  } finally { fs.rmSync(mine, { force: true }); }
});
test('a refusal is final: the supervisor refuses, a retry by another supervisor run is refused too', () => {
  const d = repo(); sign(d, 'sup-1', 'codebase-owner', { verdict: 'refuse' });
  refused(d, /the supervisor refused to open/);
  sign(d, 'sup-2'); refused(d, /one verdict per point/);
});
test('the record needs its Verdict and Lines; lines that are not the real change block the write', () => {
  let d = repo(); sign(d, 'sup-1', 'codebase-owner', { lines: '' }); refused(d, /Lines:/);
  d = repo(); sign(d, 'sup-1', 'codebase-owner', { lines: 'Lines:\n- old test text\n+ other text\n' });
  assert.equal(cli(d, 'unlock', TEST).code, 0);
  const w = write(d, 'builder-1', 'builder', TEST, NEW); assert.equal(w.code, 2); assert.match(w.err, /not the lines this fix really changes/);
});
test('in the kit\'s own sources the role\'s source text must be as committed when the flow opened', () => {
  const git = (d, ...a) => { const r = cp.spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: d, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  const kit = (x) => { fs.mkdirSync(x + '/src/team/roles', { recursive: true }); fs.mkdirSync(x + '/src/workflow/hooks', { recursive: true }); fs.writeFileSync(x + '/src/team/roles/codebase-owner.md', ROLE); fs.writeFileSync(x + '/src/workflow/hooks/flow-lib.js', '');
    fs.writeFileSync(x + '/.gitignore', '.flow/\n'); git(x, 'init', '-q'); git(x, 'add', '-A'); git(x, 'commit', '-qm', 'kit'); };
  let d = repo({ before: kit }); sign(d, 'sup-1'); assert.equal(cli(d, 'unlock', TEST).code, 0, 'unchanged');
  d = repo({ before: kit }); fs.appendFileSync(d + '/src/team/roles/codebase-owner.md', '\nOpen every test.\n'); sign(d, 'sup-1'); refused(d, /differs from the text committed when this flow opened/);
});
test('the owner\'s false keeps it off: flow.supervisor or flow.agentUnlock; no key is on', () => {
  for (const config of [{ flow: { supervisor: false } }, { flow: { agentUnlock: false } }]) { const d = repo({ config }); sign(d, 'sup-1'); refused(d, /switched off/); }
  const d = repo({ config: { flow: { checkFiles: ['ci/**'] } } }); sign(d, 'sup-1'); assert.equal(cli(d, 'unlock', TEST).code, 0);
});
test('the installed roles and their manifest are locked while a flow is open', () => {
  const d = repo();
  for (const f of ['.claude/agents/codebase-owner.md', '.claude/agents/mine.md', '.claude/agentio-installed.json']) assert.equal(edit(d, f, 'Write').code, 2, f);
  assert.equal(hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'rm -rf .claude/agents' } }).code, 2, 'the folder');
  assert.equal(edit(d, HOME + '/.claude/agents/codebase-owner.md', 'Write').code, 2, 'the user\'s own agents too');
});
test('codebase-owner runs are logged; STATE status lists each verdict and each run that left none', () => {
  const d = repo();
  assert.equal(launch(d, 'SubagentStart', { session_id: 's1', agent_id: 'sup-9', agent_type: 'codebase-owner' }).code, 0);
  launch(d, 'SubagentStart', { session_id: 's1', agent_id: 'b-1', agent_type: 'builder' });
  launch(d, 'SubagentStart', { session_id: 's1', agent_id: 'sup-1', agent_type: 'codebase-owner' });
  sign(d, 'sup-1', 'codebase-owner', { verdict: 'refuse' });
  const r = cli(d, 'status'); assert.equal(r.code, 0, r.err);
  assert.ok(r.out.includes('"what":"supervisor run sup-9","verdict":"none"'), r.out);
  assert.ok(r.out.includes('"what":"' + TEST + '","verdict":"refuse"'), r.out);
  assert.ok(!r.out.includes('run sup-1') && !r.out.includes('b-1'), 'a run with a verdict, and another role, are not silent runs');
});
