'use strict';
// install.js: kit into a repo. Every test gets its own HOME and its own repo.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
require('./tmp-record.js'); // under run-tests.js the file fails if anything is left in its own temp dir
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p)).replace(/\\/g, '/');
function world() {
  const home = tmp('agentiohome-'), repo = tmp('agentiorepo-');
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete env.CLAUDE_PROJECT_DIR;
  const run = (...a) => cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), ...a], { encoding: 'utf8', env });
  return { home, repo, env, run };
}
const read = (f) => fs.readFileSync(f, 'utf8');
const json = (f) => JSON.parse(read(f));
const OURS = /[\\/]core[\\/]hook\.js/;
const handlers = (s, ev) => ((s.hooks || {})[ev] || []).flatMap((g) => g.hooks || []);
const EVENTS = ['UserPromptSubmit', 'PreToolUse'];
const ourCount = (s) => ['UserPromptSubmit', 'PreToolUse', 'Stop', 'SessionStart'].reduce((n, ev) => n + handlers(s, ev).filter((h) => OURS.test(h.command)).length, 0);
const OLD = 'node "${CLAUDE_PROJECT_DIR}/.claude/guards/launch.js" ';
const MINE = { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }], PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'node workflow-guard.js' }, { type: 'command', command: 'node mine.js' }] }] }, model: 'x' };

test('Install twice: the repo keeps its own hooks, ours are added once, a second run changes nothing', () => {
  const w = world(); fs.mkdirSync(w.repo + '/.claude'); fs.writeFileSync(w.repo + '/.claude/settings.json', JSON.stringify(MINE, null, 2));
  let r = w.run(w.repo); assert.equal(r.status, 0, r.stderr + r.stdout);
  const s = json(w.repo + '/.claude/settings.json');
  assert.equal(s.model, 'x'); assert.equal(ourCount(s), EVENTS.length);
  for (const ev of EVENTS) assert.equal(handlers(s, ev).find((h) => OURS.test(h.command)).command, 'node "${CLAUDE_PROJECT_DIR}/.claude/core/hook.js" ' + ev, ev);
  assert.equal(handlers(s, 'Stop').length, 1); assert.equal(handlers(s, 'Stop')[0].command, 'echo mine');
  assert.deepEqual(s.hooks.PreToolUse[0], MINE.hooks.PreToolUse[0]); // the shared group is untouched
  const pre = s.hooks.PreToolUse.find((g) => (g.hooks || []).some((h) => OURS.test(h.command)));
  assert.equal(pre.matcher, 'Edit|Write|MultiEdit|NotebookEdit|Bash|PowerShell'); assert.equal(pre.hooks[0].onFailure, 'block');
  assert.deepEqual(json(w.repo + '/.claude/settings.json.before-agentio'), MINE);
  const bytes = read(w.repo + '/.claude/settings.json'); const backup = read(w.repo + '/.claude/settings.json.before-agentio');
  r = w.run(w.repo); assert.equal(r.status, 0);
  assert.equal(read(w.repo + '/.claude/settings.json'), bytes); assert.equal(read(w.repo + '/.claude/settings.json.before-agentio'), backup);
});
test('An older layout is replaced: the launcher on every event goes, the core hook comes, the old files go, the user\'s own stay', () => {
  const w = world(); fs.mkdirSync(w.repo + '/.claude/hooks', { recursive: true });
  const old = {}; for (const ev of ['UserPromptSubmit', 'PreToolUse', 'Stop', 'SubagentStart', 'PreCompact']) old[ev] = [{ hooks: [{ type: 'command', command: OLD + ev, timeout: 15 }] }];
  fs.writeFileSync(w.repo + '/.claude/settings.json', JSON.stringify({ hooks: old }));
  fs.writeFileSync(w.repo + '/.claude/hooks/flow-turn.js', '// old'); fs.writeFileSync(w.repo + '/.claude/hooks/mine.js', '// mine');
  assert.equal(w.run(w.repo).status, 0);
  const s = json(w.repo + '/.claude/settings.json');
  assert.equal(ourCount(s), EVENTS.length); assert.deepEqual(Object.keys(s.hooks).sort(), EVENTS.slice().sort());
  assert.equal(fs.existsSync(w.repo + '/.claude/hooks/flow-turn.js'), false); assert.equal(read(w.repo + '/.claude/hooks/mine.js'), '// mine');
});
test('Install into a repo without settings.json creates it, and copies the core, the flow skill and the secret patterns', () => {
  const w = world(); assert.equal(w.run(w.repo).status, 0);
  for (const f of ['.claude/core/hook.js', '.claude/core/state.js', '.claude/core/safety.js', '.claude/core/cli.js', '.claude/guards/secrets.js', '.claude/skills/flow/SKILL.md', 'agentio.config.json'])
    assert.ok(fs.existsSync(w.repo + '/' + f), f);
  assert.equal(fs.existsSync(w.repo + '/.claude/core/test'), false);
  assert.equal(ourCount(json(w.repo + '/.claude/settings.json')), EVENTS.length);
  assert.equal(fs.existsSync(w.home + '/.claude/hooks'), false, 'nothing goes to ~/.claude');
});
test('A broken settings.json is refused before anything is copied', () => {
  for (const bad of ['{oops', 'null', '{"hooks":{"Stop":{}}}']) {
    const w = world(); fs.mkdirSync(w.repo + '/.claude'); fs.writeFileSync(w.repo + '/.claude/settings.json', bad);
    assert.equal(w.run(w.repo).status, 1, bad);
    assert.equal(fs.existsSync(w.repo + '/.claude/core'), false, 'core not copied for ' + bad); assert.equal(fs.existsSync(w.repo + '/.claude/skills'), false);
    assert.equal(fs.existsSync(w.repo + '/agentio.config.json'), false); assert.equal(read(w.repo + '/.claude/settings.json'), bad);
  }
});
test('The config is created once and never overwritten; other skill files update in place', () => {
  const w = world(); assert.equal(w.run(w.repo).status, 0);
  const c = json(w.repo + '/agentio.config.json');
  for (const k of ['commands', 'paths', 'branches', 'language', 'tracker', 'contextBudget', '_help']) assert.ok(k in c, k);
  assert.equal(c.tracker, null);
  fs.writeFileSync(w.repo + '/agentio.config.json', '{"mine":true}\n'); fs.writeFileSync(w.repo + '/.claude/skills/flow/SKILL.md', 'stale\n');
  assert.equal(w.run(w.repo).status, 0);
  assert.equal(read(w.repo + '/agentio.config.json'), '{"mine":true}\n');
  assert.notEqual(read(w.repo + '/.claude/skills/flow/SKILL.md'), 'stale\n');
});
test('--remove takes out only our handlers; the repo keeps its own exactly', () => {
  const w = world(); fs.mkdirSync(w.repo + '/.claude'); fs.writeFileSync(w.repo + '/.claude/settings.json', JSON.stringify(MINE, null, 2));
  assert.equal(w.run(w.repo).status, 0); const r = w.run('--remove', w.repo); assert.equal(r.status, 0, r.stderr);
  const s = json(w.repo + '/.claude/settings.json'); assert.equal(ourCount(s), 0); assert.deepEqual(s, MINE);
  assert.ok(fs.existsSync(w.repo + '/.claude/core/hook.js'), 'files stay');
});
test('--print shows the hooks block; no args and --help show usage', () => {
  const w = world(); const p = w.run('--print'); assert.equal(p.status, 0);
  const b = JSON.parse(p.stdout); assert.equal(b.hooks.PreToolUse[0].hooks[0].timeout, 30); assert.match(b.hooks.PreToolUse[0].hooks[0].command, /CLAUDE_PROJECT_DIR.*core\/hook\.js" PreToolUse$/);
  for (const a of [[], ['--help']]) { const r = w.run(...a); assert.equal(r.status, 0); assert.match(r.stdout, /--remove/); assert.match(r.stdout, /--doctor/); assert.doesNotMatch(r.stdout, /--cloud|--chat|--git-hook/); }
  for (const f of ['--cloud', '--chat', '--git-hook']) assert.equal(w.run(f, w.repo).status, 1, f);
});
test('A missing repo path is an error, not a silent install in the current folder', () => {
  const w = world(); const r = w.run(w.repo + '/nope'); assert.equal(r.status, 1); assert.equal(fs.existsSync(w.repo + '/nope'), false);
});
test('after a repo install the hook works from the repo copy: a prompt, a blocked secret write, a write before "go"', () => {
  const w = world(); assert.equal(w.run(w.repo).status, 0);
  const env = Object.assign({}, w.env, { CLAUDE_PROJECT_DIR: w.repo });
  const hook = (ev, input) => cp.spawnSync(process.execPath, [w.repo + '/.claude/core/hook.js', ev], { input: JSON.stringify(Object.assign({ cwd: w.repo }, input)), encoding: 'utf8', env, cwd: w.repo });
  const cli = (...a) => cp.spawnSync(process.execPath, [w.repo + '/.claude/core/cli.js', ...a], { cwd: w.repo, encoding: 'utf8', env });
  assert.equal(cli('start', 'x').status, 0);
  assert.equal(hook('PreToolUse', { tool_name: 'Write', tool_input: { file_path: w.repo + '/src/a.js', content: 'x' } }).status, 2, 'before go');
  assert.equal(hook('PreToolUse', { tool_name: 'Write', tool_input: { file_path: w.repo + '/.env', content: 'x' } }).status, 2, 'env file');
  const go = hook('UserPromptSubmit', { prompt: 'go' }); assert.equal(go.status, 0, go.stderr); assert.match(go.stdout, /build|plan/i);
});
test('The settings backup: a user repo keeps its first original once; the kit\'s own folder (settings.json in git) gets none', () => {
  const U = require(path.join(ROOT, 'src', 'scripts', 'install', 'hooks-file.js'));
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bak-')); const f = d + '/settings.json'; fs.writeFileSync(f, '{}');
  assert.equal(U.save(f, { a: 1 }, '{}', true), true); assert.equal(fs.existsSync(f + '.before-agentio'), false, 'no backup when asked');
  assert.equal(U.save(f, { a: 2 }, fs.readFileSync(f, 'utf8')), true); assert.equal(fs.existsSync(f + '.before-agentio'), true, 'a user repo keeps one');
  assert.match(read(path.join(ROOT, 'src', 'scripts', 'install', 'settings.js')), /U\.save\(rs\.file, rs\.s, rs\.raw, kitItself\)/);
  fs.rmSync(d, { recursive: true, force: true });
});
