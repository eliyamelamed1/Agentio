'use strict';
// The tests call the hooks, the launcher and the state command inside their own process (test/inproc.js). This file keeps the real
// commands covered: each of the five files is started as a node process (hook JSON on stdin, exit code and output back), and the same
// call inside this process must give the same answer. It also holds what inproc.js promises: a real process when one is asked for,
// and a test process that is left as it was.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path'); const cp = require('child_process');
const { fs, project, at, L, TRANSCRIPT } = require('./helper');
const P = require('../../../../test/inproc.js');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..'); const HOOKS = path.join(ROOT, 'src', 'workflow', 'hooks');
const FILE = { guard: path.join(HOOKS, 'flow-guard.js'), turn: path.join(HOOKS, 'flow-turn.js'), proof: path.join(HOOKS, 'flow-proof.js'), state: path.join(HOOKS, 'flow-state.js'), launch: path.join(ROOT, 'src', 'guards', 'launch.js') };

/** One call, as the helpers make it. way: 'process' (a node process) or 'here' (inside this one). */
function call(way, file, args, input, dir) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: dir }); delete env.FLOW_HOOK; delete env.AGENTIO_TEST_SPAWN;
  const was = process.env.AGENTIO_TEST_SPAWN;
  if (way === 'process') process.env.AGENTIO_TEST_SPAWN = '1'; else delete process.env.AGENTIO_TEST_SPAWN;
  try {
    const r = P.spawnSync(process.execPath, [file].concat(args), { input: input === undefined ? undefined : JSON.stringify(input), encoding: 'utf8', env, cwd: dir });
    return { code: r.status, out: r.stdout, err: r.stderr };
  } finally { if (was === undefined) delete process.env.AGENTIO_TEST_SPAWN; else process.env.AGENTIO_TEST_SPAWN = was; }
}
/** The call as a real process, then inside this one: the same answer. Returns it. Only for calls that change nothing they answer from. */
function both(file, args, input, dir) {
  const real = call('process', file, args, input, dir); const here = call('here', file, args, input, dir);
  assert.deepEqual(here, real, path.basename(file) + ' ' + args.join(' ') + ': inside this process the answer differs from the real command\'s');
  return real;
}
const edit = (d, rel) => ({ cwd: d, hook_event_name: 'PreToolUse', session_id: 'test-session', tool_name: 'Edit', tool_input: { file_path: d + '/' + rel, old_string: '1', new_string: '2' } });
const stop = (d) => ({ cwd: d, hook_event_name: 'Stop', session_id: 'test-session' });
const prompt = (d, text) => ({ cwd: d, hook_event_name: 'UserPromptSubmit', session_id: 'test-session', transcript_path: TRANSCRIPT, prompt: text });
const damage = (d) => fs.writeFileSync(L.statePath(d), '{ not json');

test('flow-guard.js as a command: exit 2 and the reason on stderr for a blocked call, exit 0 and nothing for an allowed one', () => {
  const d = project(); at(d, 'plan');
  const no = both(FILE.guard, [], edit(d, 'src/login.js'), d);
  assert.equal(no.code, 2); assert.match(no.err, /^\[flow-guard\] Blocked: /); assert.equal(no.out, '');
  assert.deepEqual(both(FILE.guard, [], { cwd: d, hook_event_name: 'PreToolUse', session_id: 'test-session', tool_name: 'Bash', tool_input: { command: 'ls src' } }, d), { code: 0, out: '', err: '' });
  assert.deepEqual(both(FILE.guard, [], undefined, d), { code: 0, out: '', err: '' }, 'no stdin: read as {}, nothing to block');
});

test('flow-turn.js as a command: exit 0 and the turn\'s text on stdout', () => {
  const d = project(); at(d, 'plan');
  const r = both(FILE.turn, [], prompt(d, 'what is next?'), d);
  assert.equal(r.code, 0); assert.equal(r.err, ''); assert.match(r.out, /2 Plan \(Current\)/);
});

test('flow-proof.js as a command: exit 2 with the reason on stderr while checks are red; a note for the user as JSON on stdout', () => {
  const d = project(); at(d, 'plan');
  assert.deepEqual(both(FILE.proof, [], stop(d), d), { code: 0, out: '', err: '' }, 'the plan phase runs no checks');
  // Red in the build phase: each red stop counts a round, so the two answers are not compared; both refuse the stop the same way.
  const e = project(); at(e, 'build');
  for (const way of ['process', 'here']) { const r = call(way, FILE.proof, [], stop(e), e); assert.equal(r.code, 2, way + ': ' + r.err + r.out); assert.match(r.err, /^\[flow-proof\] /, way); assert.equal(r.out, '', way); }
  damage(d); const note = both(FILE.proof, [], stop(d), d);
  assert.equal(note.code, 0); assert.equal(note.err, ''); assert.match(JSON.parse(note.out).systemMessage, /damaged/i);
});

test('flow-state.js as a command: the answer on stdout and exit 0; a refusal on stderr and exit 1', () => {
  const d = project(); at(d, 'plan');
  const hash = both(FILE.state, ['hash'], undefined, d);
  assert.equal(hash.code, 0); assert.equal(hash.err, ''); assert.match(hash.out, /^plan [0-9a-f]{40}\ncode [0-9a-f]{40}\n$/);
  const usage = both(FILE.state, ['no-such-verb'], undefined, d);
  assert.equal(usage.code, 1); assert.equal(usage.out, ''); assert.match(usage.err, /^\[flow-state\] usage: start <type>/);
  const next = both(FILE.state, ['next'], undefined, d);
  assert.equal(next.code, 1); assert.match(next.err, /^\[flow-state\] Cannot leave "plan": the plan is not approved/);
  assert.equal(both(FILE.state, ['plan-diff'], undefined, d).code, 0);
  const fresh = project();
  for (const way of ['process', 'here']) { const r = call(way, FILE.state, ['start', 'bug', 'the sum is wrong'], undefined, project()); assert.equal(r.code, 0, way + ': ' + r.err); assert.match(r.out, /^Flow opened\. Type: bug\./, way); assert.equal(r.err, '', way); }
  assert.deepEqual(both(FILE.state, ['status'], undefined, fresh), { code: 1, out: '', err: '[flow-state] no flow is open. Run: start <type> "<task>"\n' });
});

test('flow-state.js knows it is a STATE command both ways: a run gets at most what is left of 570 s, and the answer says so', () => {
  for (const way of ['process', 'here']) {
    const d = project(); at(d, 'verify'); fs.writeFileSync(d + '/green', ''); fs.writeFileSync(d + '/.flow/config.json', JSON.stringify({ test: 'node check.js', timeoutSec: 600 }));
    const r = call(way, FILE.state, ['verify'], undefined, d);
    assert.equal(r.code, 0, way + ': ' + r.err + r.out); assert.match(r.out, /^test: pass$/m, way); assert.match(r.out, /The time limit is 600 s, but a STATE command gives a run at most 570 s/, way);
  }
});

test('src/guards/launch.js as a command: the event as its argument; exit 2 and one reason for a blocked call; without an event, its usage line', () => {
  const d = project(); at(d, 'plan');
  const no = both(FILE.launch, ['PreToolUse'], edit(d, 'src/login.js'), d);
  assert.equal(no.code, 2); assert.match(no.err, /^\[flow-guard\] Blocked: /); assert.equal(no.out, '');
  assert.equal(both(FILE.launch, ['Stop'], stop(d), d).code, 0);
  const said = both(FILE.launch, ['UserPromptSubmit'], prompt(d, 'what is next?'), d);
  assert.equal(said.code, 0); assert.match(said.out, /2 Plan \(Current\)/);
  const bare = both(FILE.launch, [], stop(d), d);
  assert.equal(bare.code, 0); assert.match(bare.err, /^\[guards\] launch\.js needs the event name/);
});

test('A real process when one is asked for: AGENTIO_TEST_SPAWN=1, an installed kit under test, another file, another option', () => {
  const d = project(); const started = []; const spawnSync = cp.spawnSync;
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }); delete env.AGENTIO_TEST_SPAWN; delete env.AGENTIO_TEST_HOOKS; delete env.AGENTIO_TEST_LAUNCH;
  const keep = {}; for (const k of ['AGENTIO_TEST_SPAWN', 'AGENTIO_TEST_HOOKS', 'AGENTIO_TEST_LAUNCH']) { keep[k] = process.env[k]; delete process.env[k]; }
  /** How many node processes the call started for the file itself (a hook's own git calls are not counted). */
  const starts = (file, args, opts) => { started.length = 0; P.spawnSync(process.execPath, [file].concat(args), Object.assign({ encoding: 'utf8', env, cwd: d }, opts)); return started.filter((a) => a[0] === process.execPath && a[1][0] === file).length; };
  cp.spawnSync = function (...a) { started.push(a); return spawnSync.apply(this, a); };
  try {
    assert.equal(P.real(), false); assert.equal(starts(FILE.state, ['status']), 0, 'the state command runs inside this process');
    assert.equal(starts(FILE.guard, [], { input: '{}' }), 0); assert.equal(starts(FILE.launch, ['Stop'], { input: '{}' }), 0);
    for (const [k, v] of [['AGENTIO_TEST_SPAWN', '1'], ['AGENTIO_TEST_HOOKS', HOOKS], ['AGENTIO_TEST_LAUNCH', FILE.launch]]) {
      process.env[k] = v; assert.equal(P.real(), true, k); assert.equal(starts(FILE.state, ['status']), 1, k + ': a real process'); delete process.env[k];
    }
    assert.equal(starts(path.join(HOOKS, 'flow-statusline.js'), [], { input: '{}' }), 1, 'a file that is not one of the five');
    assert.equal(starts(FILE.state, ['status'], { timeout: 60000 }), 1, 'an option this file does not carry out itself');
    assert.equal(starts(FILE.state, ['status'], { cwd: d + '/not-there' }), 1, 'a folder that is not there: the real answer');
    assert.equal(P.spawnSync(process.execPath, [FILE.state, 'status'], { encoding: 'utf8', env, cwd: d + '/not-there' }).status, null);
  } finally { cp.spawnSync = spawnSync; for (const [k, v] of Object.entries(keep)) if (v !== undefined) process.env[k] = v; }
});

test('A call inside this process leaves it as it was: environment, folder, uptime, the modules it loaded; a process left running is refused', () => {
  const d = project(); at(d, 'plan'); const before = { env: Object.assign({}, process.env), cwd: process.cwd(), uptime: process.uptime, spawn: cp.spawn, mods: Object.keys(require.cache).sort(), lib: require(path.join(HOOKS, 'flow-lib.js')) };
  for (const [file, args, input] of [[FILE.guard, [], edit(d, 'src/login.js')], [FILE.turn, [], prompt(d, 'hello')], [FILE.proof, [], stop(d)], [FILE.state, ['status'], undefined], [FILE.launch, ['PreToolUse'], edit(d, 'src/login.js')]]) {
    call('here', file, args, input, d);
    assert.deepEqual(Object.assign({}, process.env), before.env, path.basename(file) + ': the environment'); assert.equal(process.cwd(), before.cwd);
    assert.equal(process.uptime, before.uptime); assert.equal(cp.spawn, before.spawn);
    assert.deepEqual(Object.keys(require.cache).sort(), before.mods, path.basename(file) + ': no module of the call stays loaded');
    assert.equal(require(path.join(HOOKS, 'flow-lib.js')), before.lib, 'the test\'s own flow-lib is the one it had');
  }
  // Every call loads the kit's modules new, as a process does: what a module keeps for one run (flow-lib's real paths, the ignore rules) is not kept for the next.
  const lib = () => P.alone({}, () => require(path.join(HOOKS, 'flow-lib.js'))); const first = lib();
  assert.notEqual(first, before.lib); assert.notEqual(lib(), first); assert.equal(require(path.join(HOOKS, 'flow-lib.js')), before.lib);
  assert.throws(() => P.alone({}, () => cp.spawn(process.execPath, ['-e', ''], { detached: true, stdio: 'ignore' }).unref()), /left a process running .*AGENTIO_TEST_SPAWN/);
  assert.equal(P.alone({ cwd: d }, () => fs.realpathSync(process.cwd())), fs.realpathSync(d)); assert.equal(process.cwd(), before.cwd);
  assert.ok(P.alone({}, () => process.uptime()) < 1, 'uptime starts with the call');
  assert.equal(P.alone({ env: { A_TEST_ONLY: 'x' } }, () => Object.keys(process.env).join()), 'A_TEST_ONLY'); assert.equal(process.env.A_TEST_ONLY, undefined);
});
