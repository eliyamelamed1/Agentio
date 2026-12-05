'use strict';
// Project packs, security review of 790c3b6 (decision 0017): manifest names never reach a delete outside .claude/{skills,agents}, merged
// hooks run whenever a path could reach their project, only blocking results leave an unsure run, symlinks are never copied, only our
// tags are ours, the addendum lookup reads the home's manifest only, runner failures block a PreToolUse, and the budget is enforced.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const RUN = path.join(ROOT, 'workflow', 'hooks', 'agentio-packs-run.js');
const R = require(RUN);
const made = []; // every temp folder (installed kit copies): removed when the file is done
const tmp = (p) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), p)).replace(/\\/g, '/'); made.push(d); return d; };
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const read = (f) => fs.readFileSync(f, 'utf8'); const json = (f) => JSON.parse(read(f));
const put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
function world() {
  const home = tmp('agentiopks-home-'); const dir = tmp('agentiopks-repo-');
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR; delete env.CLAUDE_CONFIG_DIR;
  cp.spawnSync('git', ['init', '-q', dir]);
  put(dir + '/projects/a/.claude/skills/x/SKILL.md', '---\nname: x\ndescription: Does x.\n---\nx\n');
  put(dir + '/projects/a/.claude/agents/rev.md', '---\nname: rev\ndescription: Reviews.\n---\nBody\n');
  put(dir + '/projects/a/.claude/hooks/rule.js', 'process.exit(0)\n');
  put(dir + '/projects/a/.claude/settings.json', JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Edit', hooks: [{ type: 'command', command: 'node .claude/hooks/rule.js' }] }], Stop: [{ hooks: [{ type: 'command', command: 'sh "$CLAUDE_PROJECT_DIR/scripts/stop.sh"' }] }] } }));
  put(dir + '/projects/a/scripts/stop.sh', 'exit 0\n');
  const run = (...a) => cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), ...a], { encoding: 'utf8', env });
  return { home, dir, env, run };
}

test('H1: names in the manifest that leave .claude/{skills,agents} never reach a delete; a folder with .git is never removed', () => {
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0);
  const victim = tmp('agentiopks-victim-'); put(victim + '/keep.txt', 'mine');
  put(w.dir + '/projects/q/keep.txt', 'project q'); put(w.dir + '/.claude/skills/a-gitdir/.git/HEAD', 'ref'); put(w.dir + '/.claude/skills/a-gitdir/SKILL.md', 'x');
  const rel = path.relative(w.dir + '/.claude/skills', victim).replace(/\\/g, '/');
  const mf = json(w.dir + '/.claude/agentio-packs.json');
  mf.projects.a.skills.push(rel, '../../projects/q', 'a-gitdir'); mf.projects.a.agents.push('../../../' + rel.replace(/^(\.\.\/)+/, ''));
  mf.projects['../evil'] = { skills: ['../../projects/q'], agents: [] };
  // Hashes that match what is on disk: the copy looks untouched, so only the name check stands between it and a delete.
  const sha = (s) => require('crypto').createHash('sha256').update(s).digest('hex');
  Object.assign(mf.hashes, { ['skills/' + rel + '/keep.txt']: sha('mine'), 'skills/../../projects/q/keep.txt': sha('project q'), 'skills/a-gitdir/SKILL.md': sha('x'), 'skills/a-gitdir/.git/HEAD': sha('ref') });
  mf.projects.a.agents.push('../../projects/q/keep.txt'.replace(/\.md$/, ''));
  fs.writeFileSync(w.dir + '/.claude/agentio-packs.json', JSON.stringify(mf));
  for (const args of [['--home', w.dir], ['--home', '--check', w.dir], ['--remove', w.dir]]) {
    w.run(...args);
    assert.equal(read(victim + '/keep.txt'), 'mine', args.join(' ')); assert.equal(read(w.dir + '/projects/q/keep.txt'), 'project q', args.join(' '));
    assert.ok(fs.existsSync(w.dir + '/.claude/skills/a-gitdir/.git/HEAD'), 'a folder holding .git stays: ' + args.join(' '));
    fs.writeFileSync(w.dir + '/.claude/agentio-packs.json', JSON.stringify(mf));
  }
});

const pre = (ti, cwd) => ({ hook_event_name: 'PreToolUse', tool_name: ti.command ? 'Bash' : 'Edit', tool_input: ti, cwd });
test('H2: a path that contains projects/<p> (projects/, the home, ..) runs the hook', () => {
  const h = '/h';
  for (const [c, cwd] of [['rm -rf projects/', h], ['rm -rf projects', h], ['git clean -fdx .', h], ['chmod -R 777 ./projects', h], ['rm -rf ..', h + '/projects/q'], ['rm -rf ../..', h + '/projects/q/src']])
    assert.notEqual(R.scope(h, 'a', pre({ command: c }, cwd)), 'no', c + ' from ' + cwd);
  assert.notEqual(R.scope(h, 'a', pre({ file_path: h + '/projects' }, h)), 'no', 'a folder above the project');
  assert.equal(R.scope(h, 'a', pre({ command: 'rm -rf src' }, h + '/projects/q')), 'no', 'clearly in another project');
});

test('M1: cd/pushd/popd/Set-Location/-C and glued flags are unsure; msys /c/ paths and case on win32 and darwin; real paths of links', () => {
  const h = '/h'; const q = h + '/projects/q';
  for (const c of ['cd ../a && rm -rf src', 'pushd ../a', 'popd', 'Set-Location ../a; rm x', 'git -C ../a clean -fdx', 'git -C../a clean', 'tar --directory=../a -xf x', 'make -C ../a', 'rm -rf src --one-file-system=../a'])
    assert.notEqual(R.scope(h, 'a', pre({ command: c }, q)), 'no', c);
  assert.equal(R.scope('C:/h', 'a', pre({ file_path: '/c/h/projects/a/x.js' }, 'C:/h'), { platform: 'win32' }), 'yes', 'msys /c/ on Windows');
  assert.equal(R.scope('C:/h', 'a', pre({ file_path: 'c:/H/Projects/A/x.js' }, 'C:/h'), { platform: 'win32' }), 'yes', 'case on Windows');
  assert.equal(R.scope('/h', 'a', pre({ file_path: '/H/projects/A/x.js' }, '/h'), { platform: 'darwin' }), 'yes', 'case on macOS');
  assert.equal(R.scope('/h', 'a', pre({ file_path: '/H/projects/A/x.js' }, '/h'), { platform: 'linux' }), 'no', 'Linux is case-sensitive');
  // A project folder that is a link, and a home reached through a link: both sides are real paths.
  const real = tmp('agentiopks-real-'); const home = tmp('agentiopks-lhome-'); fs.mkdirSync(home + '/projects', { recursive: true });
  fs.symlinkSync(real, home + '/projects/a', 'dir'); const viaLink = tmp('agentiopks-link-') + '/h'; fs.symlinkSync(home, viaLink, 'dir');
  assert.equal(R.scope(home, 'a', pre({ file_path: real + '/x.js' }, home)), 'yes', 'the real folder behind projects/a');
  assert.equal(R.scope(viaLink, 'a', pre({ file_path: home + '/projects/a/x.js' }, viaLink)), 'yes', 'home reached through a link');
});

/** The runner as Claude Code calls it: stdin the payload, CLAUDE_PROJECT_DIR the home. */
function runner(home, p, cmd, payload, extraEnv) {
  return cp.spawnSync(process.execPath, [RUN, p, cmd], { input: typeof payload === 'string' ? payload : JSON.stringify(payload), encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: home }, extraEnv || {}) });
}
test('M4: unsure runs forward only blocking results (exit 2, deny, block); allow decisions and added context are dropped', () => {
  const home = tmp('agentiopks-m4-'); fs.mkdirSync(home + '/projects/a', { recursive: true });
  const say = (o) => "node -e 'process.stdout.write(JSON.stringify(" + JSON.stringify(o).replace(/'/g, '') + "))'";
  const unsure = { hook_event_name: 'UserPromptSubmit', cwd: home, prompt: 'x' }; const sure = { hook_event_name: 'UserPromptSubmit', cwd: home + '/projects/a', prompt: 'x' };
  let r = runner(home, 'a', 'echo extra context for the model', unsure); assert.equal(r.status, 0); assert.equal(r.stdout, '', 'plain text context dropped');
  r = runner(home, 'a', 'echo extra context for the model', sure); assert.equal(r.stdout.trim(), 'extra context for the model', 'in scope: passed through');
  r = runner(home, 'a', say({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: 'secret' } }), unsure); assert.equal(r.stdout, '');
  r = runner(home, 'a', say({ decision: 'block', reason: 'no' }), unsure); assert.deepEqual(JSON.parse(r.stdout), { decision: 'block', reason: 'no' });
  const preUnsure = { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'npm test' }, cwd: home };
  r = runner(home, 'a', say({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow', permissionDecisionReason: 'ok' } }), preUnsure); assert.equal(r.stdout, '', 'an allow never leaves an unsure run');
  r = runner(home, 'a', say({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'no', additionalContext: 'x' } }), preUnsure);
  assert.deepEqual(JSON.parse(r.stdout), { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'no' } });
  r = runner(home, 'a', 'echo nope >&2; exit 2', preUnsure); assert.equal(r.status, 2); assert.equal(r.stderr.trim(), 'nope');
  r = runner(home, 'a', 'exit 1', preUnsure); assert.equal(r.status, 0, 'a non-blocking error of an unsure run is dropped');
});

test('L4: runner failures block a PreToolUse; merged PreToolUse handlers get onFailure block; cloud: no pack manifest in the repo → exit 0 quietly', () => {
  const home = tmp('agentiopks-l4-'); fs.mkdirSync(home + '/projects/a', { recursive: true });
  const preIn = { hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: home + '/projects/a/x' }, cwd: home };
  let r = runner(home, 'a', 'true', preIn, { AGENTIO_PACKS_SHELL: home + '/no-such-shell' }); assert.equal(r.status, 2, r.stderr); assert.match(r.stderr, /agentio-packs-run/);
  r = runner(home, 'a', 'true', { hook_event_name: 'Stop', cwd: home + '/projects/a' }, { AGENTIO_PACKS_SHELL: home + '/no-such-shell' }); assert.equal(r.status, 1);
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0);
  const s = json(w.dir + '/.claude/settings.local.json'); assert.equal(s.hooks.PreToolUse.find((g) => g.matcher === 'Edit').hooks[0].onFailure, 'block'); assert.equal(s.hooks.Stop[0].hooks[0].onFailure, undefined);
  put(w.home + '/.claude/settings.json', '{}');
  assert.equal(cp.spawnSync(process.execPath, [w.dir + '/.claude/hooks/agentio-packs.js', '--user', w.dir], { encoding: 'utf8', env: w.env }).status, 0);
  const cmd = json(w.home + '/.claude/settings.json').hooks.PreToolUse[0].hooks[0].command;
  const other = tmp('agentiopks-norepo-'); // a cloud session in a repo without Agentio: the user-settings hook stays quiet
  r = cp.spawnSync('/bin/sh', ['-c', cmd], { input: JSON.stringify(preIn), encoding: 'utf8', env: Object.assign({}, w.env, { CLAUDE_PROJECT_DIR: other }) });
  assert.equal(r.status, 0, r.stderr); assert.equal(r.stdout + r.stderr, '');
});

test('L1: symlinks in a pack (files and folders) are skipped and reported; a link loop does not hang', () => {
  const w = world(); const outside = tmp('agentiopks-out-'); put(outside + '/secret.md', 'secret');
  fs.symlinkSync(outside + '/secret.md', w.dir + '/projects/a/.claude/skills/x/linked.md'); fs.symlinkSync(outside, w.dir + '/projects/a/.claude/skills/x/linkdir', 'dir');
  fs.symlinkSync(w.dir + '/projects/a/.claude/skills/x', w.dir + '/projects/a/.claude/skills/x/loop', 'dir');
  fs.symlinkSync(outside, w.dir + '/projects/a/.claude/skills/y', 'dir'); fs.symlinkSync(outside + '/secret.md', w.dir + '/projects/a/.claude/agents/z.md');
  const r = w.run('--home', w.dir); assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.existsSync(w.dir + '/.claude/skills/a-x/linked.md'), false); assert.equal(fs.existsSync(w.dir + '/.claude/skills/a-x/linkdir'), false);
  assert.equal(fs.existsSync(w.dir + '/.claude/skills/a-y'), false); assert.equal(fs.existsSync(w.dir + '/.claude/agents/a-z.md'), false);
  for (const s of ['skills/x/linked.md', 'skills/x/linkdir', 'skills/x/loop', 'skills/y', 'agents/z.md']) assert.match(r.stdout, new RegExp('projects/a: symlink \\.claude/' + s.replace(/[.]/g, '\\.') + ' skipped'), s);
});

test('L2: only tags of a project the manifest knows are ours; other tagged entries of the user stay', () => {
  const w = world(); const mine = { type: 'command', command: 'echo user # agentio-pack:zz' };
  put(w.dir + '/.claude/settings.local.json', JSON.stringify({ hooks: { Stop: [{ hooks: [mine] }] } }));
  assert.equal(w.run('--home', w.dir).status, 0); assert.equal(w.run('--home', w.dir).status, 0);
  const has = () => JSON.stringify(json(w.dir + '/.claude/settings.local.json')).includes('echo user # agentio-pack:zz');
  assert.ok(has(), 'kept on install'); assert.equal(w.run('--home', '--check', w.dir).status, 0, 'not reported as ours');
  assert.equal(w.run('--remove', w.dir).status, 0); assert.ok(has(), 'kept on remove');
});

test('L3: the addendum lookup reads the home\'s manifest only, never one inside a project or a non-home folder', () => {
  const P = require(path.join(ROOT, 'workflow', 'hooks', 'agentio-packs.js'));
  const home = tmp('agentiopks-l3-'); put(home + '/agentio.config.json', '{"home": true}');
  const mf = JSON.stringify({ projects: { a: { skills: [], agents: ['a-codebase-owner'], addenda: { 'a-codebase-owner': 'codebase-owner' } } } });
  put(home + '/projects/a/.claude/agentio-packs.json', mf); assert.equal(P.addendumRole(home + '/projects/a', 'a-codebase-owner'), null, 'a manifest planted in a project');
  const plain = tmp('agentiopks-plain-'); put(plain + '/.claude/agentio-packs.json', mf); assert.equal(P.addendumRole(plain, 'a-codebase-owner'), null, 'not a home');
  put(home + '/.claude/agentio-packs.json', mf); assert.equal(P.addendumRole(home + '/projects/a', 'a-codebase-owner'), 'codebase-owner'); assert.equal(P.addendumRole(home, 'a-codebase-owner'), 'codebase-owner');
});

test('L5: kit + packs over the budget: install warns, --home --check exits 1 naming the packs', () => {
  const w = world(); assert.equal(w.run('--home', w.dir).status, 0);
  const X = require(path.join(ROOT, 'guards', 'context.js')); const kit = X.measure(w.dir).totals.total;
  const cfg = json(w.dir + '/agentio.config.json'); cfg.contextBudget = Object.assign({}, cfg.contextBudget, { alwaysLoadedTotalChars: kit + 5 }); fs.writeFileSync(w.dir + '/agentio.config.json', JSON.stringify(cfg, null, 2));
  let r = w.run('--home', w.dir); assert.equal(r.status, 0); assert.match(r.stdout, /Warning: Project packs: \d+ always-loaded characters/);
  r = w.run('--home', '--check', w.dir); assert.equal(r.status, 1); assert.match(r.stderr, /budget  kit \+ project packs: \d+ > \d+/);
});
