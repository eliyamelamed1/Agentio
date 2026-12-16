'use strict';
// T5, the rest of helper-running.test.js: the limits of the pause (3 stops, 30 minutes, per helper), two helpers, doubt counts the
// round, the launcher and the installer wire SubagentStart and SubagentStop, and `--home --check` while the kit's own flow adds them.
// The pause is on by default since T11 (flow.helperPause); these cases also write true, the owner's false is in early-review-fixes.test.js.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const TMP = require('../../../../test/tmp.js');
const { project, hook, state, at, fs, L } = require('./helper');
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const LAUNCH = process.env.AGENTIO_TEST_HOOKS ? path.join(HOOKS, '..', 'guards', 'launch.js') : path.join(ROOT, 'src', 'guards', 'launch.js');
const LINE = /a helper agent is still working: no round counted/i;
const stop = (d, s) => hook('flow-proof.js', d, { hook_event_name: 'Stop', session_id: s });
// The helper events go through the launcher, as Claude Code sends them: flow-helpers.js has no hand-run entry (early-review-fixes.test.js).
const helper = (d, s, event, id) => launch(d, event, { session_id: s, agent_id: id === undefined ? 'helper-1' : id, agent_type: 'builder' });
/** A project in build whose owner wrote flow.helperPause: true (on by default since T11). */
const building = () => { const d = project(); fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ flow: { helperPause: true } })); at(d, 'build'); return d; };
const ledger = (s) => require(path.join(HOOKS, 'flow-helpers.js')).file(s);
const rounds = (d) => state(d).proofRounds || 0;
const launch = (d, event, input) => {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); delete env.FLOW_HOOK;
  const r = require('../../../../test/inproc.js').spawnSync(process.execPath, [LAUNCH, event], { input: JSON.stringify(Object.assign({ cwd: d, hook_event_name: event }, input)), encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
};

test('a helper pauses at most 3 stops; the 4th counts a round and the helper is dropped', () => {
  const d = building(); helper(d, 's-three', 'SubagentStart');
  for (let i = 1; i <= 3; i++) { const r = stop(d, 's-three'); assert.equal(r.code, 0, 'stop ' + i); assert.match(r.out, LINE); assert.equal(rounds(d), 0); }
  const r = stop(d, 's-three'); assert.equal(r.code, 2); assert.match(r.err, /round 1 of 6/); assert.doesNotMatch(r.out + r.err, LINE);
  assert.equal(stop(d, 's-three').code, 2); assert.equal(rounds(d), 2, 'it never pauses again');
});

test('a helper that started more than 30 minutes ago pauses nothing', () => {
  const d = building(); helper(d, 's-old', 'SubagentStart');
  const f = ledger('s-old'); const led = JSON.parse(fs.readFileSync(f, 'utf8'));
  led.helpers['helper-1'].startedAt = new Date(Date.now() - 31 * 60 * 1000).toISOString(); fs.writeFileSync(f, JSON.stringify(led));
  const r = stop(d, 's-old'); assert.equal(r.code, 2); assert.match(r.err, /round 1 of 6/);
});

test('two helpers: one ends, the other still pauses; with both ended the round counts', () => {
  const d = building();
  helper(d, 's-two', 'SubagentStart', 'a1'); helper(d, 's-two', 'SubagentStart', 'a2'); helper(d, 's-two', 'SubagentStop', 'a1');
  let r = stop(d, 's-two'); assert.equal(r.code, 0); assert.match(r.out, LINE); assert.equal(rounds(d), 0);
  helper(d, 's-two', 'SubagentStop', 'a2');
  r = stop(d, 's-two'); assert.equal(r.code, 2); assert.equal(rounds(d), 1);
});

test('a SubagentStop for an unknown agent is harmless; a helper of another session pauses nothing', () => {
  const d = building();
  const x = helper(d, 's-unknown', 'SubagentStop', 'never-started'); assert.equal(x.code, 0); assert.equal(x.out + x.err, '');
  helper(d, 's-other', 'SubagentStart');
  const r = stop(d, 's-unknown'); assert.equal(r.code, 2); assert.equal(rounds(d), 1);
});

test('doubt counts the round: no session id, an unreadable ledger', () => {
  const d = building();
  helper(d, 's-doubt', 'SubagentStart');
  let r = hook('flow-proof.js', d, { hook_event_name: 'Stop' }); assert.equal(r.code, 2, 'a stop with no session id'); assert.equal(rounds(d), 1);
  fs.writeFileSync(ledger('s-doubt'), '{ not json');
  r = stop(d, 's-doubt'); assert.equal(r.code, 2, 'an unreadable ledger'); assert.equal(rounds(d), 2);
  helper(d, 's-noid', 'SubagentStart', null); r = stop(d, 's-noid'); assert.equal(r.code, 2, 'a start with no agent id is not recorded');
});

test('no flow open: the helper events record nothing and never block, through the launcher too', () => {
  const d = project();
  for (const ev of ['SubagentStart', 'SubagentStop']) {
    const a = helper(d, 's-noflow', ev); assert.equal(a.code, 0); assert.equal(a.out, '');
    const b = launch(d, ev, { session_id: 's-noflow', agent_id: 'helper-1', agent_type: 'builder' }); assert.equal(b.code, 0, b.err); assert.equal(b.out, '');
  }
  assert.equal(fs.existsSync(ledger('s-noflow')), false);
  assert.equal(launch(d, 'SubagentStart', {}).code, 0, 'an empty payload');
});

test('through the launcher: SubagentStart records the helper, the Stop says the one line, SubagentStop ends it', () => {
  const d = building();
  const a = launch(d, 'SubagentStart', { session_id: 's-launch', agent_id: 'h-9', agent_type: 'builder' }); assert.equal(a.code, 0, a.err); assert.equal(a.out, '');
  let r = launch(d, 'Stop', { session_id: 's-launch' }); assert.equal(r.code, 0, r.err); assert.match(JSON.parse(r.out).systemMessage, LINE); assert.equal(rounds(d), 0);
  assert.equal(launch(d, 'SubagentStop', { session_id: 's-launch', agent_id: 'h-9', agent_type: 'builder' }).code, 0);
  r = launch(d, 'Stop', { session_id: 's-launch' }); assert.equal(r.code, 2); assert.equal(rounds(d), 1);
});

test('green and proven with a helper running: the stop is as before, and the helper\'s pause is not used', () => {
  const d = building(); fs.writeFileSync(d + '/green', '');
  assert.equal(stop(d, 's-green').code, 0); assert.equal(state(d).verified, true);
  helper(d, 's-green', 'SubagentStart');
  const r = stop(d, 's-green'); assert.equal(r.code, 0); assert.doesNotMatch(r.out, LINE); assert.equal(state(d).verified, true);
  assert.equal(JSON.parse(fs.readFileSync(ledger('s-green'), 'utf8')).helpers['helper-1'].stops, 0);
});

test('the events are wired: EVENTS, the launcher, and the settings the installer writes; --home --check passes after an install', { timeout: 300000 }, () => {
  const U = require(path.join(HOOKS, 'agentio-user-hooks.js'));
  for (const ev of ['SubagentStart', 'SubagentStop']) { assert.ok(U.EVENTS.includes(ev), ev); assert.ok(U.HOOK_TIMEOUT[ev] > 0, ev); }
  const home = TMP.make('helperhome-').replace(/\\/g, '/'); const repo = TMP.make('helperrepo-').replace(/\\/g, '/');
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR;
  const run = (...a) => cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), ...a], { encoding: 'utf8', env });
  let r = run('--home', repo); assert.equal(r.status, 0, r.stderr + r.stdout);
  const s = JSON.parse(fs.readFileSync(repo + '/.claude/settings.json', 'utf8'));
  for (const ev of U.EVENTS) assert.ok((s.hooks[ev] || []).some((g) => (g.hooks || []).some((h) => h.command === 'node "${CLAUDE_PROJECT_DIR}/.claude/guards/launch.js" ' + ev)), ev);
  r = run('--home', '--check', repo); assert.equal(r.status, 0, r.stderr + r.stdout);
  delete s.hooks.SubagentStop; fs.writeFileSync(repo + '/.claude/settings.json', JSON.stringify(s, null, 2) + '\n');
  r = run('--home', '--check', repo); assert.equal(r.status, 1, 'no open flow: a missing helper hook fails'); assert.match(r.stderr + r.stdout, /no SubagentStop hook/);
});

test('--home --check while the kit\'s own flow adds the helper events: the installed settings without them wait, nothing else does', { timeout: 300000 }, () => {
  const k = TMP.make('helperkit-').replace(/\\/g, '/'); const home = TMP.make('helperkh-').replace(/\\/g, '/'); const sh = TMP.make('helperks-').replace(/\\/g, '/');
  for (const f of ['install.js', 'agentio.config.example.json']) fs.copyFileSync(path.join(ROOT, f), path.join(k, f));
  for (const dd of ['workflow', 'vendor', 'guides', 'team', 'guards', 'scripts']) fs.cpSync(path.join(ROOT, 'src', dd), path.join(k, 'src', dd), { recursive: true });
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home, AGENTIO_TEST: '1', AGENTIO_FLOW_STATE_HOME: sh }); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR; delete env.NODE_TEST_CONTEXT;
  const git = (...a) => assert.equal(cp.spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: k, encoding: 'utf8', env }).status, 0, a.join(' '));
  const check = () => { const x = cp.spawnSync(process.execPath, [k + '/install.js', '--home', '--check'], { encoding: 'utf8', env, maxBuffer: 64 << 20 }); return { code: x.status, out: x.stdout + x.stderr }; };
  assert.equal(cp.spawnSync(process.execPath, [k + '/install.js', '--home'], { encoding: 'utf8', env }).status, 0);
  // The install as an older kit left it: the live hooks list and the settings know only the first three events.
  const lu = k + '/.claude/hooks/agentio-user-hooks.js'; fs.writeFileSync(lu, fs.readFileSync(lu, 'utf8').replace(/const EVENTS = \[[^\]]*\]/, "const EVENTS = ['UserPromptSubmit', 'PreToolUse', 'Stop']"));
  const sf = k + '/.claude/settings.json'; const s = JSON.parse(fs.readFileSync(sf, 'utf8')); delete s.hooks.SubagentStart; delete s.hooks.SubagentStop; fs.writeFileSync(sf, JSON.stringify(s, null, 2) + '\n');
  git('init', '-q'); git('add', '-A'); git('commit', '-q', '-m', 'installed');
  let r = check(); assert.equal(r.code, 1, 'no flow open: fails\n' + r.out); assert.match(r.out, /no SubagentStart hook/);
  fs.mkdirSync(k + '/.flow', { recursive: true }); const tasks = [{ id: 'T1', title: 'helpers', files: ['src/workflow/**'], tests: ['src/workflow/hooks/test/x.test.js'] }];
  fs.writeFileSync(k + '/.flow/tasks.json', JSON.stringify(tasks)); fs.writeFileSync(k + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks }));
  const sp = cp.spawnSync(process.execPath, ['-e', 'process.stdout.write(require(process.argv[1]).statePath(process.argv[2]))', path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-lib.js'), k], { encoding: 'utf8', env: Object.assign({}, env, { HOME: sh, USERPROFILE: sh }) });
  fs.mkdirSync(path.dirname(sp.stdout), { recursive: true });
  fs.writeFileSync(sp.stdout, JSON.stringify({ project: k, active: true, paused: false, type: 'feature', task: 'helpers', phases: ['questions', 'plan', 'tests', 'build', 'verify', 'simplify', 'review', 'retro', 'explain'], phase: 'build', approvals: { plan: true, explain: false }, approvedPlan: L.planHash(k), tasks, current: 'T1' }));
  r = check(); assert.equal(r.code, 0, 'the plan adds the events: the settings wait\n' + r.out);
  assert.match(r.out, /waiting\s+\.claude\/settings\.json hooks\.SubagentStart \(refreshed when the flow closes\)/);
  const s2 = JSON.parse(fs.readFileSync(sf, 'utf8')); delete s2.hooks.Stop; fs.writeFileSync(sf, JSON.stringify(s2, null, 2) + '\n');
  r = check(); assert.equal(r.code, 1, 'a hand change to the settings never waits\n' + r.out); assert.match(r.out, /no Stop hook/);
});
