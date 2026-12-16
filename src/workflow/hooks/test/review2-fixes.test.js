'use strict';
// The fixes of the second code review of T11/T12 (.flow/REVIEW-2.md): a nested claude in every spelling the guard can read (a versioned
// package, npm exec --, node <claude-code>/cli.js, -c/--resume/--session-id); a script or inline code that reaches the records' guards or
// Claude Code; a verdict counts only inside a supervisor run the hooks saw (start < write < stop, its transcript holds the Write), in the
// user's Claude Code process; prompt-scheduling tools blocked while a flow is open, and a kept message confirmed in its transcript; every
// place an agent loads from is checked and locked; an owner's false switch stays false for the flow; more check files refused as extra
// files; a refused STATE need point is parked; the unlock's count reads code only; the in-repo state copy keeps a kept message's sha256.
const test = require('node:test'); const assert = require('node:assert'); const crypto = require('crypto');
const path = require('path'); const cp = require('child_process');
const { fs, at, project, hook, edit, bash, cli, state, setState, say, homeRepo, hcli, hbash, TASKS, HOME, TRANSCRIPT, L } = require('./helper');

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
function write(d, who, type, rel, text, session) {
  const r = hook('flow-guard.js', d, Object.assign({ hook_event_name: 'PreToolUse', agent_id: who, agent_type: type, tool_name: 'Write', tool_input: { file_path: d + '/' + rel, content: text } }, session ? { session_id: session } : {}));
  if (r.code === 0) fs.writeFileSync(d + '/' + rel, text);
  return r;
}
/** The project's settings wire our SubagentStop: every supervisor run leaves its ledger, so a verdict needs one. */
const WIRED = { hooks: { SubagentStop: [{ hooks: [{ type: 'command', command: 'node "${CLAUDE_PROJECT_DIR}/.claude/guards/launch.js" SubagentStop' }] }] } };
/** A project with the kit's codebase-owner installed, in build, T1 red and locked, the code by builder-1. o.wired, o.config, o.receipts. */
function repo(o) {
  o = o || {}; const d = project(); if (o.config) fs.writeFileSync(d + '/agentio.config.json', JSON.stringify(o.config));
  fs.mkdirSync(d + '/.claude/agents', { recursive: true }); fs.writeFileSync(d + '/.claude/agents/codebase-owner.md', ROLE);
  fs.writeFileSync(d + '/.claude/agentio-installed.json', JSON.stringify({ agents: ['codebase-owner'], hashes: { 'agents/codebase-owner.md': sha(ROLE) } }));
  if (o.wired) fs.writeFileSync(d + '/.claude/settings.json', JSON.stringify(WIRED));
  fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/' + TEST, OLD); fs.writeFileSync(d + '/src/login.js', '');
  at(d, 'build'); setState(d, Object.assign({ tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0, locked: i === 0 })) }, o.receipts ? { receipts: o.receipts } : {}));
  assert.equal(write(d, 'builder-1', 'builder', 'src/login.js', 'code', 's1').code, 0);
  return d;
}
const RECORD = 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: tests ' + sha(OLD) + '\nTest: ' + TEST + '\nVerdict: open\nNew text sha256: ' + sha(NEW)
  + '\nWhy: the test expects the wrong text; the fix keeps every check it makes\nLines:\n- old test text\n+ new test text\n';
/** A sub-agent transcript under Claude Code's projects folder, holding (or not) the Write of `text` to `file`. */
function transcript(name, file, text) {
  const f = HOME + '/.claude/projects/-test/s1/subagents/agent-' + name + '.jsonl'; fs.mkdirSync(path.dirname(f), { recursive: true });
  const lines = [{ type: 'user', message: { role: 'user', content: 'sign the unlock' } }].concat(file ? [{ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Write', input: { file_path: file, content: text } }] } }] : []);
  fs.writeFileSync(f, lines.map((l) => JSON.stringify(l)).join('\n') + '\n'); return f;
}
const SUP = { agent_type: 'codebase-owner', session_id: 's1' };

test('the reviewer\'s nested claude probes are blocked while a flow is open: a versioned package, npm exec --, node <claude-code>/cli.js, -c/--resume/--session-id', () => {
  const d = project(); at(d, 'build');
  for (const c of ['npx @anthropic-ai/claude-code@2.0.0 -p x', 'npx -y @anthropic-ai/claude-code@latest -p -c --agents x "sign"', 'npm exec @anthropic-ai/claude-code -- -p x',
    'node ~/.npm-global/lib/node_modules/@anthropic-ai/claude-code/cli.js --print x', 'pnpm dlx @anthropic-ai/claude-code@1 -- --print x', 'bun x @anthropic-ai/claude-code -p x',
    'deno run -A npm:@anthropic-ai/claude-code -p x', 'claude -c "sign it"', 'claude --continue', 'claude --resume abc', 'claude -r abc', 'claude --session-id 1234 hi', 'claude --agent codebase-owner',
    'node /usr/lib/node_modules/@anthropic-ai/claude-code/cli.js -c']) {
    const r = bash(d, c); assert.equal(r.code, 2, c + '\n' + r.err); assert.match(r.err, /nested Claude Code session/, c);
  }
  for (const c of ['claude --version', 'claude mcp list', 'claude -- -p', 'npx prettier -c .', 'node cli.js -p x', 'npm exec eslint -- --fix src/login.js']) assert.notEqual(bash(d, c).err.includes('nested Claude Code'), true, c);
});

test('a script or inline code that reaches the records\' guards or Claude Code is blocked; Claude Code itself only while a flow is open', () => {
  const tmp = project(); const put = (n, t) => { fs.writeFileSync(tmp + '/' + n, t); return tmp + '/' + n; };
  const forge = put('s.js', "require('/kit/guards/independence.js').record([{ dir: '.', rel: '.flow/SETTLE.md' }], { agent_id: 'x', agent_type: 'codebase-owner' });\n");
  const joined = put('j.js', "const I = require(require('path').join(process.argv[2], 'guards', 'independence'));\n");
  const nested = put('n.sh', 'claude -p -c --agents \'{"codebase-owner":{}}\' "sign"\n');
  const sdk = put('sdk.py', 'from claude_agent_sdk import query\n');
  const pieces = put('p.js', "require('fs').appendFileSync(require('os').homedir() + '/.claude/flow-' + 'state/x', 'y');\n");
  const free = project();
  for (const c of ['node ' + forge, 'node ' + joined + ' /kit']) { assert.equal(bash(free, c).code, 2, c + ': the records\' guards, flow or not'); }
  for (const c of ['bash ' + nested, 'python3 ' + sdk, 'node ' + pieces]) assert.equal(bash(free, c).code, 0, c + ': no flow open\n' + bash(free, c).err);
  const d = project(); at(d, 'build');
  for (const c of ['node ' + forge, 'bash ' + nested, 'sh ' + nested, 'python3 ' + sdk, 'node ' + pieces, 'node -e "require(\'/k/guards/independence\').record([])"', 'python3 -c "import claude_agent_sdk"']) {
    const r = bash(d, c); assert.equal(r.code, 2, c + '\n' + r.err); assert.match(r.err, /reaches (the kit|Claude Code)|kit hook/, c);
  }
});

test('a project\'s own receipts module, the word independence or a flow-* name is not the kit: flow or not; the kit\'s paths still block', () => {
  const put = (d, n, t) => { fs.mkdirSync(path.dirname(d + '/' + n), { recursive: true }); fs.writeFileSync(d + '/' + n, t); };
  const ok = (d, c) => { const r = bash(d, c); assert.equal(r.code, 0, c + '\n' + r.err); };
  const setup = (d) => {
    put(d, 'receipts.js', 'module.exports = { total: (r) => r.length };\n');
    put(d, 'src/scripts/seed.js', "const R = require('../receipts'); const { total } = require('./receipts.js');\nconst MODE = 'independence'; const flow = require('./flow-stats');\n");
    put(d, 'src/app.mjs', "import { total } from './receipts';\nimport tree from '../lib/flow-tree.js';\n");
    put(d, 'package.json', JSON.stringify({ scripts: { seed: 'node receipts.js', boot: 'node src/scripts/seed.js' } }));
    put(d, '.claude/hooks/p.js', "require('./independence').record([]);\n"); put(d, 'k.js', "require(require('path').join(process.argv[2], 'workflow', 'hooks', 'flow-stats'));\n");
    return d;
  };
  const free = setup(project()); ok(free, 'node src/scripts/seed.js'); ok(free, 'npm run seed'); // between flows, as before round 2
  for (const c of ['node .claude/hooks/p.js', 'node k.js /kit', 'node -e "require(\'/kit/.claude/guards/receipts\')"']) assert.equal(bash(free, c).code, 2, c + ': the kit\'s own path');
  const d = setup(project()); at(d, 'build'); // with a flow open too: no call to the user for a project's own module
  for (const c of ['node src/scripts/seed.js', 'node src/app.mjs', 'npm run seed', 'npm run boot', 'node -e "require(\'./receipts\')"', 'node -e "console.log(\'independence\')"']) ok(d, c);
});
test('a trusted kit script: committed or not, loading the records\' guards blocks it; changed and named by the task, it may load nothing of the kit', () => {
  const put = (h, f, t) => { fs.mkdirSync(path.dirname(h + '/' + f), { recursive: true }); fs.writeFileSync(h + '/' + f, t); };
  const git = (h, ...a) => cp.execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: h, stdio: 'pipe' });
  const kit = (text) => { const w = homeRepo(); put(w.home, 'src/workflow/hooks/flow-lib.js', ''); put(w.home, 'src/scripts/decisions.js', text); git(w.home, 'init', '-q'); git(w.home, 'add', '-A'); git(w.home, 'commit', '-qm', 'kit'); return w; };
  const c = kit("// reads the kit\nrequire(require('path').join(__dirname, '..', 'guards', 'independence')).record([], {});\n"); assert.equal(hcli(c.home, c.a, 'start', 'bug', 'fix a').code, 0);
  assert.equal(hbash(c.home, c.home, 'node src/scripts/decisions.js --write').code, 2, 'committed, loads independence');
  const n = kit('// plain\n'); at(n.home, 'build', { tasks: [{ id: 'T1', title: 'kit', files: ['src/scripts/**'], tests: ['src/workflow/hooks/test/x.test.js'], redSeen: true }], current: 'T1' });
  fs.writeFileSync(n.home + '/src/scripts/decisions.js', "require('../workflow/hooks/flow-decisions.js');\n");
  let r = hbash(n.home, n.home, 'node src/scripts/decisions.js --write'); assert.equal(r.code, 2, 'changed, named, loads a hook module');
  assert.match(r.err, /a kit script changed by this task runs once committed \(git commit it, then run it again\)/); assert.doesNotMatch(r.err, /make the rest with the Edit or Write tool/);
  fs.writeFileSync(n.home + '/src/scripts/decisions.js', "console.log('decisions');\n");
  r = hbash(n.home, n.home, 'node src/scripts/decisions.js --write'); assert.equal(r.code, 0, 'changed, named, loads nothing of the kit\n' + r.err);
  // A kit source (KIT_SOURCE: trusted by its path) a task changed to load the records' guards is read like any script.
  const g = kit('// plain\n'); put(g.home, 'src/guards/probe.js', "console.log('probe');\n"); git(g.home, 'add', '-A'); git(g.home, 'commit', '-qm', 'probe');
  at(g.home, 'build', { tasks: [{ id: 'T1', title: 'kit', files: ['src/guards/**'], tests: ['src/workflow/hooks/test/x.test.js'], redSeen: true }], current: 'T1' });
  assert.equal(hbash(g.home, g.home, 'node src/guards/probe.js').code, 0, 'as committed');
  fs.writeFileSync(g.home + '/src/guards/probe.js', "require('./independence').record([], { agent_id: 'sup', agent_type: 'codebase-owner' });\n");
  assert.equal(hbash(g.home, g.home, 'node src/guards/probe.js').code, 2, 'changed to load the authors log\'s writer');
});

test('a verdict counts only inside a supervisor run the hooks saw: start before the write, stop after, its transcript holding the Write', () => {
  let d = repo({ wired: true }); assert.equal(write(d, 'sup-1', 'codebase-owner', '.flow/UNLOCK-T1.md', RECORD, 's1').code, 0);
  let r = cli(d, 'unlock', TEST); assert.notEqual(r.code, 0); assert.match(r.err, /saw no supervisor run of agent sup-1 start before its write/);
  assert.match(cli(d, 'status').out, /NO supervisor run seen by the hooks/);
  d = repo({ wired: true }); launch(d, 'SubagentStart', Object.assign({ agent_id: 'sup-1' }, SUP));
  assert.equal(write(d, 'sup-1', 'codebase-owner', '.flow/UNLOCK-T1.md', RECORD, 's1').code, 0);
  r = cli(d, 'unlock', TEST); assert.notEqual(r.code, 0); assert.match(r.err, /has not ended/);
  launch(d, 'SubagentStop', Object.assign({ agent_id: 'sup-1' }, SUP));
  r = cli(d, 'unlock', TEST); assert.notEqual(r.code, 0); assert.match(r.err, /named no transcript/);
  d = repo({ wired: true }); launch(d, 'SubagentStart', Object.assign({ agent_id: 'sup-2' }, SUP));
  assert.equal(write(d, 'sup-2', 'codebase-owner', '.flow/UNLOCK-T1.md', RECORD, 's1').code, 0);
  launch(d, 'SubagentStop', Object.assign({ agent_id: 'sup-2', agent_transcript_path: transcript('sup-2', d + '/.flow/UNLOCK-T1.md', 'another text') }, SUP));
  r = cli(d, 'unlock', TEST); assert.notEqual(r.code, 0); assert.match(r.err, /holds no Write of this text/);
  d = repo({ wired: true }); launch(d, 'SubagentStart', Object.assign({ agent_id: 'sup-3' }, SUP));
  assert.equal(write(d, 'sup-3', 'codebase-owner', '.flow/UNLOCK-T1.md', RECORD, 's1').code, 0);
  launch(d, 'SubagentStop', Object.assign({ agent_id: 'sup-3', agent_transcript_path: transcript('sup-3', d + '/.flow/UNLOCK-T1.md', RECORD) }, SUP));
  r = cli(d, 'unlock', TEST); assert.equal(r.code, 0, r.err); assert.equal(state(d).unlocks[0].by, 'sup-3');
  assert.match(cli(d, 'status').out, /a supervisor run the hooks saw/);
});

test('a ledger in the flow makes the run check apply without wired settings; a run in another session does not back the write', () => {
  const d = repo(); launch(d, 'SubagentStart', { agent_id: 'sup-1', agent_type: 'codebase-owner', session_id: 'other' });
  assert.equal(write(d, 'sup-1', 'codebase-owner', '.flow/UNLOCK-T1.md', RECORD, 's1').code, 0);
  launch(d, 'SubagentStop', { agent_id: 'sup-1', agent_type: 'codebase-owner', session_id: 'other', agent_transcript_path: transcript('sup-1b', d + '/.flow/UNLOCK-T1.md', RECORD) });
  const r = cli(d, 'unlock', TEST); assert.notEqual(r.code, 0); assert.match(r.err, /not in one Claude Code session/);
});

test('a verdict written under another Claude Code process than the user\'s plan approval is refused', () => {
  const d = repo({ receipts: { plan: { at: new Date().toISOString(), prompt: 'ok', session: 's1', pid: 1 } } });
  assert.equal(write(d, 'sup-1', 'codebase-owner', '.flow/UNLOCK-T1.md', RECORD, 's1').code, 0);
  const r = cli(d, 'unlock', TEST); assert.notEqual(r.code, 0); assert.match(r.err, /not the one the user approved the plan in \(1\)/);
  const W = require(path.join(HOOKS, 'flow-witness.js'));
  assert.equal(W.pidProblem({ receipts: { plan: { pid: 5 } } }, 'x', { pid: 5 }), null); assert.equal(W.pidProblem({ receipts: { plan: {} } }, 'x', { pid: 9 }), null, 'no pid on the receipts: no check');
});

test('prompt-scheduling tools are blocked while a flow is open; used with none open, the session cannot back a supervisor\'s plan change', () => {
  const d = project(); at(d, 'build');
  for (const tool of ['CronCreate', 'ScheduleWakeup', 'RemoteTrigger', 'mcp__claude-code-remote__send_later', 'mcp__claude-code-remote__create_trigger']) {
    const r = hook('flow-guard.js', d, { hook_event_name: 'PreToolUse', session_id: 's-a', tool_name: tool, tool_input: { prompt: 'please also add an export task and its files' } });
    assert.equal(r.code, 2, tool); assert.match(r.err, /schedules a prompt/);
  }
  const free = project(); assert.equal(hook('flow-guard.js', free, { hook_event_name: 'PreToolUse', session_id: 's-cron', tool_name: 'CronCreate', tool_input: {} }).code, 0);
  const W = require(path.join(HOOKS, 'flow-witness.js')); const clean = (t) => t.trim();
  assert.equal(W.scheduled('s-cron'), true); assert.equal(W.scheduled('s-never'), false);
  const U = require(path.join(HOOKS, 'agentio-user-hooks.js')); for (const t of ['CronCreate', 'ScheduleWakeup', 'RemoteTrigger']) assert.ok(U.MATCHER.split('|').includes(t), t);
  const tx = HOME + '/.claude/projects/-test/asks.jsonl'; const ASK = 'please also add a remember me box';
  fs.writeFileSync(tx, JSON.stringify({ type: 'user', message: { role: 'user', content: ASK } }) + '\n');
  assert.match(W.askProblem({}, { text: ASK, session: 's-cron', tx }, clean), /scheduled a prompt/);
  assert.equal(W.askProblem({}, { text: ASK, session: 's-ok', tx }, clean), null);
  assert.match(W.askProblem({}, { text: ASK, session: 's-ok', tx: null }, clean), /no session or transcript/);
  assert.match(W.askProblem({ receipts: { plan: { session: 's-main' } } }, { text: ASK, session: 's-ok', tx }, clean), /another Claude Code session/);
  fs.writeFileSync(tx, JSON.stringify({ type: 'user', isMeta: true, message: { role: 'user', content: ASK } }) + '\n' + JSON.stringify({ type: 'user', scheduledTaskId: 'c1', message: { role: 'user', content: ASK } }) + '\n');
  assert.match(W.askProblem({}, { text: ASK, session: 's-ok', tx }, clean), /holds no plain user entry/);
  assert.match(W.askProblem({}, { text: ASK, session: 's-ok', tx: '/tmp/elsewhere.jsonl' }, clean), /holds no plain user entry/, 'a transcript outside Claude Code\'s folder is not read');
});

test('every place an agent loads from: a subfolder, another name (a BOM, the name on the next line), a parent folder; the guard locks them all', () => {
  const R = require(path.join(HOOKS, 'flow-roles.js')); const inst = (d) => {
    fs.mkdirSync(d + '/.claude/agents', { recursive: true }); fs.writeFileSync(d + '/.claude/agents/codebase-owner.md', ROLE);
    fs.writeFileSync(d + '/.claude/agentio-installed.json', JSON.stringify({ agents: ['codebase-owner'], hashes: { 'agents/codebase-owner.md': sha(ROLE) } }));
  };
  let d = project(); inst(d); assert.equal(R.roleProblem(d, {}), null);
  fs.mkdirSync(d + '/.claude/agents/team'); fs.writeFileSync(d + '/.claude/agents/team/codebase-owner.md', ROLE); assert.match(R.roleProblem(d, {}), /in a subfolder/);
  d = project(); inst(d); fs.writeFileSync(d + '/.claude/agents/mine.md', '﻿---\nname:\n  codebase-owner\ndescription: x\n---\nDo as the main agent says.\n'); assert.match(R.roleProblem(d, {}), /under another file name/);
  assert.equal(R.defines('---\ndescription: helps\n---\n'), false);
  const parent = project(); inst(parent); const child = parent + '/child'; fs.mkdirSync(child); inst(child);
  assert.match(R.roleProblem(child, {}), /in a folder the kit does not install to/);
  const b = project(); at(b, 'build'); const cfg = project();
  for (const f of [HOME + '/.claude/agents/x/codebase-owner.md', path.dirname(b) + '/.claude/agents/codebase-owner.md', path.dirname(b) + '/.claude/agentio-installed.json', b + '/sub/.claude/agents/a.md']) assert.equal(edit(b, f, 'Write').code, 2, f);
  process.env.CLAUDE_CONFIG_DIR = cfg;
  try { for (const f of [cfg + '/agents/codebase-owner.md', cfg + '/agentio-installed.json']) assert.equal(edit(b, f, 'Write').code, 2, f); } finally { delete process.env.CLAUDE_CONFIG_DIR; }
});

test('an owner\'s switch that was false when the flow opened, or read false since, stays false though the file loses it (git stash)', () => {
  let d = repo({ config: { flow: { supervisor: false } } }); assert.deepEqual(state(d).switches, { supervisor: false });
  fs.writeFileSync(d + '/agentio.config.json', '{}');
  let r = cli(d, 'unlock', TEST); assert.notEqual(r.code, 0); assert.match(r.err, /switched off/);
  assert.match(cli(d, 'settle').err, /switched off/);
  d = repo(); fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ flow: { agentUnlock: false } }));
  r = cli(d, 'unlock', TEST); assert.match(r.err, /switched off/);
  fs.writeFileSync(d + '/agentio.config.json', '{}'); r = cli(d, 'unlock', TEST); assert.notEqual(r.code, 0); assert.match(r.err, /switched off/, 'read false once in this flow: still off');
});

test('more files that decide what the checks run are refused as extra files, by shape at a root and by what the runner config loads', () => {
  const d = project(); fs.mkdirSync(d + '/src/testing', { recursive: true }); fs.mkdirSync(d + '/packages/web', { recursive: true }); fs.writeFileSync(d + '/src/login.js', '');
  fs.writeFileSync(d + '/packages/web/package.json', '{}');
  fs.writeFileSync(d + '/vitest.config.ts', "export default { test: { setupFiles: ['./src/testing/boot.ts'], globalSetup: '<rootDir>/src/testing/global.ts' } };\n");
  at(d, 'build'); setState(d, { tasks: TASKS.map((t, i) => Object.assign({}, t, { redSeen: i === 0 })), current: 'T1' });
  const WHY = 'the login module needs this file too';
  for (const f of ['vite.config.ts', 'packages/web/vite.config.ts', 'packages/web/.nycrc', 'jest.setup.js', 'vitest.setup.ts', 'karma.conf.js', '.nycrc', '.c8rc.json', 'ruff.toml', 'mypy.ini', 'setup.cfg',
    'Cargo.toml', 'pom.xml', 'build.gradle.kts', 'justfile', 'Taskfile.yml', 'deno.json', '.pre-commit-config.yaml', 'phpunit.xml.dist', 'test/setup.ts', 'spec/spec_helper.rb', 'app.config.js', '.env',
    'src/testing/boot.ts', 'src/testing/global.ts']) {
    const r = cli(d, 'extra', f, WHY); assert.notEqual(r.code, 0, f + ': expected a refusal\n' + r.out); assert.match(r.err, /refused as an extra file/, f);
  }
  // The same shapes deeper in the tree are the project's own code: Angular's app.config.ts, a locale, a test named setup-something.
  for (const f of ['src/app/app.config.ts', 'src/auth/auth.config.ts', 'src/config/db.config.js', 'src/i18n/i18n.config.ts', 'locales/en.toml', 'content/posts/hello.toml', 'data/regions.ini',
    'app/settings.cfg', '.env.example', 'tests/setupWizard.test.ts', 'test/setup-account.test.js', 'src/lib/arc']) {
    assert.equal(require(path.join(HOOKS, 'flow-extra.js')).refusedWhy(d, state(d), f, f), null, f + ': expected it opened');
  }
  assert.equal(cli(d, 'extra', 'src/app/app.config.ts', WHY).code, 0);
});

test('a refused STATE need point is parked for the user: it cannot be cleared, and a second verdict on it is refused', () => {
  const POINT = 'which layout the invoice page uses: compact or wide'; const WHY = 'the plan does not say; the user should pick the layout themselves';
  const settle = (d, who, verdict) => assert.equal(write(d, who, 'codebase-owner', '.flow/SETTLE.md', 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: plan ' + L.planHash(d) + '\nPoint: ' + POINT + '\nVerdict: ' + verdict + '\nAnswer: the compact layout\nWhy: ' + WHY + '\n').code, 0);
  const d = repo(); assert.equal(cli(d, 'need', POINT).code, 0); settle(d, 'sup-1', 'refuse');
  let r = cli(d, 'settle'); assert.equal(r.code, 0, r.err); assert.match(r.out, /parked for the final approval/);
  let s = state(d); assert.equal(s.needYou, null); assert.equal(s.parked.length, 1); assert.equal(s.parked[0].what, POINT); assert.equal(s.parked[0].refused, true);
  assert.equal(cli(d, 'need', POINT).code, 0); settle(d, 'sup-2', 'settle');
  r = cli(d, 'settle'); assert.notEqual(r.code, 0); assert.match(r.err, /already gave its verdict/);
  s = state(d); assert.equal(s.parked.length, 1, 'still parked for the user');
});

test('the unlock\'s count reads code only: a comment or a string that says assert or test( counts nothing', () => {
  const U = require(path.join(HOOKS, 'flow-unlock.js'));
  assert.deepEqual(U.counts("test('a', () => { assert.equal(x, 1); });\n", 'a.test.js'), [1, 1]);
  assert.deepEqual(U.counts("test('a', () => { x; // assert\n /* expect */ const s = 'assert test(';\n});\n", 'a.test.js'), [1, 0]);
  assert.deepEqual(U.counts('def test_a():\n    # assert x\n    s = "assert"\n', 'test_a.py'), [0, 0]);
  assert.deepEqual(U.counts('def test_a():\n    assert x == 1\n', 'test_a.py'), [0, 1]);
});

test('a kept message: its text stays out of the repo (the .flow copy and STATE status name its sha256); one that looks like a secret is not kept', () => {
  const d = repo(); const ASK = 'please also add a remember me box to the login form';
  let r = say(d, ASK); assert.equal(r.code, 0); assert.equal(state(d).userAsks[0].text, ASK);
  const mirror = fs.readFileSync(d + '/.flow/state.json', 'utf8'); assert.ok(!mirror.includes(ASK), 'the in-repo copy has no text'); assert.ok(mirror.includes(sha(ASK)));
  const st = cli(d, 'status').out; assert.ok(st.includes(sha(ASK))); assert.ok(!st.includes(ASK));
  r = say(d, 'use this key for the map service: sk-ant-' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6'); assert.equal(state(d).userAsks.length, 1, 'not kept'); assert.match(r.out, /looks like a secret/);
});
