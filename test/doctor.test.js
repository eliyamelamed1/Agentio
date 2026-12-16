'use strict';
// node install.js --doctor: one line per check, ✓ / ✗ / ? with its fix; "hooks seen" counts only REAL Claude Code firings (a payload
// with transcript_path and no AGENTIO_TEST marker), never the kit's own test runs.
const test = require('node:test'); const assert = require('node:assert');
const K = require('./installed/helper');
const { fs, path, cp } = K;
const KIT = K.install('home');
const doctor = () => { const r = cp.spawnSync(process.execPath, [path.join(K.ROOT, 'install.js'), '--doctor', KIT.root], { encoding: 'utf8', env: K.cleanEnv() }); return { code: r.status, out: r.stdout, err: r.stderr }; };
/** The installed launcher with a payload like Claude Code's; real: without the test marker. */
function fire(event, extra, real) {
  const env = K.cleanEnv({ CLAUDE_PROJECT_DIR: KIT.root }); if (real) delete env.AGENTIO_TEST; else env.AGENTIO_TEST = '1';
  const input = Object.assign({ cwd: KIT.root, hook_event_name: event, session_id: 's-real', transcript_path: K.TRANSCRIPT }, extra || {});
  return cp.spawnSync(process.execPath, [KIT.launcher, event], { input: JSON.stringify(input), encoding: 'utf8', env, cwd: KIT.root });
}
const line = (out, what) => out.split('\n').find((l) => l.slice(2).startsWith(what)) || '';

test('--doctor on a fresh home: every check passes, "hooks seen" is ? with what to do; it fits one screen', () => {
  const r = doctor(); assert.equal(r.code, 0, r.out + r.err);
  for (const w of ['Node', 'installed', 'hooks wired', 'hooks on', 'matches sources', 'runs here', 'git', 'projects/ ignored']) assert.match(line(r.out, w), /^✓ /, w + ': ' + r.out);
  assert.match(line(r.out, 'hooks seen'), /^\? hooks seen +never seen in a real Claude Code session yet: open Claude Code here and type any message, then run --doctor again$/);
  assert.match(line(r.out, 'sub-agent ids'), /^\? /);
  assert.ok(r.out.trim().split('\n').length <= 20, 'one screen');
  for (const l of r.out.trim().split('\n')) assert.match(l, /^[✓✗?] /, l);
});

test('A test-run firing (marker set) does not count; a real one does, per event with its count; an agent id turns on strong mode', () => {
  for (const ev of ['UserPromptSubmit', 'PreToolUse', 'Stop', 'SubagentStart', 'SubagentStop']) assert.equal(fire(ev, ev === 'PreToolUse' ? { tool_name: 'Bash', tool_input: { command: 'ls' } } : /^Subagent/.test(ev) ? { agent_id: 'h-1', agent_type: 'builder' } : { prompt: 'hi' }).status, 0, ev);
  assert.match(line(doctor().out, 'hooks seen'), /never seen/, 'the marker keeps test firings out');
  assert.equal(fire('UserPromptSubmit', { prompt: 'hi', transcript_path: undefined }, true).status, 0);
  assert.match(line(doctor().out, 'hooks seen'), /never seen/, 'no transcript_path: not Claude Code');
  fire('UserPromptSubmit', { prompt: 'hi' }, true); fire('UserPromptSubmit', { prompt: 'again' }, true);
  let out = doctor().out;
  assert.match(line(out, 'hooks seen'), /^\? hooks seen +prompt 2x, last 0m ago — not yet: tool, stop \(let one reply finish\)$/);
  fire('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' }, agent_id: 'a-1', agent_type: 'codebase-owner' }, true); fire('Stop', {}, true);
  out = doctor().out;
  assert.match(line(out, 'hooks seen'), /^✓ hooks seen +prompt 2x, last 0m ago · tool 1x, last 0m ago · stop 1x, last 0m ago$/);
  assert.match(line(out, 'sub-agent ids'), /^✓ sub-agent ids +seen \(1, last 0m ago\): strong independence mode is available$/);
  const seen = JSON.parse(fs.readFileSync(require(path.join(K.ROOT, 'src', 'guards', 'firings.js')).seenPath(KIT.root), 'utf8'));
  assert.equal(seen.recent.length, 4); assert.deepEqual(Object.keys(seen.recent[3]).sort(), ['agent', 'at', 'event', 'hookEventName', 'session', 'transcript']);
  assert.ok(!JSON.stringify(seen).includes('again'), 'no prompt text is kept');
});

test('disableAllHooks in settings.local.json is ✗ with the fix on the same line, and the exit code is 1', () => {
  const f = KIT.claude + '/settings.local.json'; fs.writeFileSync(f, JSON.stringify({ disableAllHooks: true }));
  try {
    const r = doctor(); assert.equal(r.code, 1);
    assert.match(line(r.out, 'hooks on'), /^✗ hooks on +disableAllHooks is true in \.claude\/settings\.local\.json — fix: delete that line by hand/);
  } finally { fs.rmSync(f); }
  const gone = KIT.claude + '/hooks/flow-pace.js'; const keep = fs.readFileSync(gone); fs.rmSync(gone);
  try { const r = doctor(); assert.equal(r.code, 1); assert.match(line(r.out, 'matches sources'), /^✗ matches sources +1 file differ \(missing \.claude\/hooks\/flow-pace\.js\) — fix: node install\.js --home /); } finally { fs.writeFileSync(gone, keep); }
});

test('--doctor on a folder with no kit says how to install, and is allowed while a flow is open (read-only)', () => {
  const empty = K.tmp('nokit-'); const r = cp.spawnSync(process.execPath, [path.join(K.ROOT, 'install.js'), '--doctor', empty], { encoding: 'utf8', env: K.cleanEnv() });
  assert.equal(r.status, 1); assert.match(r.stdout, /^✗ installed +no kit in .* — fix: node install\.js --home /m);
  assert.equal(K.cli(KIT, 'start', 'bug', 'x').code, 0);
  const inst = path.join(K.ROOT, 'install.js').replace(/\\/g, '/');
  assert.equal(K.bash(KIT, 'node "' + inst + '" --doctor').code, 0, 'the doctor only reads');
  assert.equal(K.bash(KIT, 'node "' + inst + '" --home "' + KIT.root + '"').code, 2, 'an install is still blocked');
  fs.rmSync(KIT.L.statePath(KIT.proj), { force: true });
});

test('Review fix 1: a payload naming a transcript that is not Claude Code\'s (missing, outside ~/.claude/projects, or stale) is not a real firing; the doctor says what the line proves', () => {
  const fake = K.tmp('notclaude-') + '/s.jsonl'; fs.writeFileSync(fake, '{}\n');
  const stale = K.HOME + '/.claude/projects/-old/s.jsonl'; fs.mkdirSync(path.dirname(stale), { recursive: true }); fs.writeFileSync(stale, '{}\n');
  const old = new Date(Date.now() - 3 * 86400000); fs.utimesSync(stale, old, old);
  const F = require(path.join(K.ROOT, 'src', 'guards', 'firings.js')); const before = fs.existsSync(F.seenPath(KIT.root)) ? fs.readFileSync(F.seenPath(KIT.root), 'utf8') : null;
  for (const tp of [K.HOME + '/.claude/projects/-kit/missing.jsonl', fake, stale]) fire('UserPromptSubmit', { prompt: 'hi', transcript_path: tp, session_id: 'forged' }, true);
  const after = fs.existsSync(F.seenPath(KIT.root)) ? fs.readFileSync(F.seenPath(KIT.root), 'utf8') : null;
  assert.equal(after, before, 'none of the three counted');
  const out = doctor().out;
  assert.match(out, /recorded by the hooks; an agent with shell access could fake this file: the blocked edit in docs\/VERIFY\.md is the real proof/);
});
