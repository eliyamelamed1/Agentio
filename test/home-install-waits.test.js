'use strict';
// T3: `node install.js --home --check` while the home's own flow is open with an approved plan. A difference in a file the plan's tasks
// name, whose live copy in .claude/ is unchanged against git HEAD, waits ("refreshed when the flow closes"); any other difference fails.
// The flow state lives in the user's real home folder; a test places it under AGENTIO_FLOW_STATE_HOME (honoured only with AGENTIO_TEST=1).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const TMP = require('./tmp.js'); const ROOT = path.resolve(__dirname, '..');
const LIB = path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-lib.js'); const L = require(LIB);
const tmp = (p) => TMP.make(p).replace(/\\/g, '/');
const WAIT = (f) => new RegExp('waiting\\s+\\.claude/' + f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\(refreshed when the flow closes\\)');

/** A throwaway kit copy installed as a home and committed to its own git, a temp HOME for the installer, and a separate folder that
 *  stands in for the user's real home, where the flow state is looked up. */
function homeKit() {
  const k = tmp('agentiokitwait-'); const home = tmp('agentiohomewait-'); const stateHome = tmp('agentiostatewait-');
  for (const f of ['install.js', 'agentio.config.example.json']) fs.copyFileSync(path.join(ROOT, f), path.join(k, f));
  for (const d of ['workflow', 'vendor', 'guides', 'team', 'guards', 'scripts']) fs.cpSync(path.join(ROOT, 'src', d), path.join(k, 'src', d), { recursive: true });
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home, AGENTIO_TEST: '1', AGENTIO_FLOW_STATE_HOME: stateHome });
  delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR; delete env.NODE_TEST_CONTEXT;
  const node = (args, e) => cp.spawnSync(process.execPath, args, { encoding: 'utf8', env: e || env, maxBuffer: 64 * 1024 * 1024 });
  const git = (...a) => { const r = cp.spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: k, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 }); assert.equal(r.status, 0, 'git ' + a.join(' ') + ': ' + r.stderr); return r; };
  const r = node([k + '/install.js', '--home']); assert.equal(r.status, 0, r.stderr + r.stdout);
  git('init', '-q'); git('add', '-A'); git('commit', '-q', '-m', 'installed');
  const check = (e) => { const x = node([k + '/install.js', '--home', '--check'], e); return { code: x.status, out: x.stdout + x.stderr }; };
  /** The flow state of `forDir` (default: this home), at the path flow-lib's statePath gives when the home folder is stateHome. */
  const flow = (patch, forDir) => {
    fs.mkdirSync(k + '/.flow', { recursive: true });
    const tasks = (patch && patch.tasks) || [{ id: 'T1', title: 'change the hooks', files: ['src/workflow/hooks/**'], tests: ['src/workflow/hooks/test/x.test.js'] }];
    fs.writeFileSync(k + '/.flow/tasks.json', JSON.stringify(tasks)); fs.writeFileSync(k + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks }));
    const state = Object.assign({ project: forDir || k, active: true, paused: false, type: 'feature', task: 'change the hooks',
      phases: ['questions', 'plan', 'tests', 'build', 'verify', 'simplify', 'review', 'retro', 'explain'], phase: 'build',
      approvals: { plan: true, explain: false }, approvedPlan: L.planHash(k), tasks, current: 'T1' }, patch || {});
    const sp = node(['-e', 'process.stdout.write(require(process.argv[1]).statePath(process.argv[2]))', LIB, forDir || k], Object.assign({}, env, { HOME: stateHome, USERPROFILE: stateHome }));
    assert.equal(sp.status, 0, sp.stderr); const file = sp.stdout;
    assert.ok(file.startsWith(stateHome.replace(/\\/g, '/') + '/.claude/flow-state/'), file);
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(state, null, 2));
    return file;
  };
  return { k, env, check, flow, git };
}

test('a source hook the plan names waits while the flow is open; a hand edit of its live copy then fails', { timeout: 300000 }, () => {
  const h = homeKit(); h.flow();
  assert.equal(h.check().code, 0, 'a fresh install with an open flow passes');
  fs.appendFileSync(h.k + '/src/workflow/hooks/flow-turn.js', '\n// changed by the flow\n');
  let r = h.check();
  assert.equal(r.code, 0, 'the plan\'s own file waits:\n' + r.out);
  assert.match(r.out, WAIT('hooks/flow-turn.js'));
  fs.appendFileSync(h.k + '/.claude/hooks/flow-turn.js', '\n// edited by hand\n');
  r = h.check();
  assert.equal(r.code, 1, 'a hand edit of the live copy fails:\n' + r.out);
  assert.match(r.out, /differs\s+\.claude\/hooks\/flow-turn\.js/);
  assert.doesNotMatch(r.out, WAIT('hooks/flow-turn.js'));
});

test('a live copy deleted by hand fails, even when its source is a plan file', { timeout: 300000 }, () => {
  const h = homeKit(); h.flow();
  fs.appendFileSync(h.k + '/src/workflow/hooks/flow-turn.js', '\n// changed by the flow\n');
  fs.rmSync(h.k + '/.claude/hooks/flow-turn.js');
  const r = h.check();
  assert.equal(r.code, 1, 'HEAD has the live file, the tree does not: a hand change:\n' + r.out);
  assert.match(r.out, /missing\s+\.claude\/hooks\/flow-turn\.js/);
});

test('a source no task names fails while the flow is open (and its manifest line with it)', { timeout: 300000 }, () => {
  const h = homeKit(); h.flow();
  fs.appendFileSync(h.k + '/src/guides/code-style/SKILL.md', '\nA line no task covers.\n');
  const r = h.check();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /differs\s+\.claude\/skills\/code-style\/SKILL\.md/);
  assert.doesNotMatch(r.out, WAIT('skills/code-style/SKILL.md'));
});

test('a guide the plan names waits, and the manifest line it changes waits with it', { timeout: 300000 }, () => {
  const h = homeKit(); h.flow({ tasks: [{ id: 'T1', title: 'change a guide', files: ['src/guides/**'], tests: ['src/guides/test/guides.test.js'] }] });
  fs.appendFileSync(h.k + '/src/guides/code-style/SKILL.md', '\nA line the plan covers.\n');
  const r = h.check();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, WAIT('skills/code-style/SKILL.md'));
  assert.match(r.out, WAIT('agentio-installed.json'));
});

test('no flow open, an unapproved plan, a closed or paused flow, another folder\'s flow, or the override without AGENTIO_TEST: drift fails as today', { timeout: 300000 }, () => {
  const h = homeKit();
  fs.appendFileSync(h.k + '/src/workflow/hooks/flow-turn.js', '\n// changed\n');
  let r = h.check(); assert.equal(r.code, 1, 'no flow state at all:\n' + r.out); assert.match(r.out, /differs\s+\.claude\/hooks\/flow-turn\.js/);
  const file = h.flow({ phase: 'plan', approvals: { plan: false, explain: false }, approvedPlan: undefined });
  r = h.check(); assert.equal(r.code, 1, 'the plan is not approved:\n' + r.out); assert.doesNotMatch(r.out, WAIT('hooks/flow-turn.js'));
  h.flow({ active: false }); r = h.check(); assert.equal(r.code, 1, 'the flow is closed:\n' + r.out);
  h.flow({ paused: true }); r = h.check(); assert.equal(r.code, 1, 'the flow is paused:\n' + r.out);
  fs.rmSync(file); const other = tmp('agentioother-'); h.flow({}, other);
  r = h.check(); assert.equal(r.code, 1, 'the open flow is another folder\'s:\n' + r.out);
  h.flow(); assert.equal(h.check().code, 0, 'the home\'s own approved flow: waits');
  const env = Object.assign({}, h.env); delete env.AGENTIO_TEST;
  r = h.check(env); assert.equal(r.code, 1, 'AGENTIO_FLOW_STATE_HOME counts only under AGENTIO_TEST:\n' + r.out);
});

test('a source added or deleted in a plan folder waits; a missing settings hook entry still fails', { timeout: 300000 }, () => {
  const h = homeKit();
  // A hook the installed copy has at HEAD; the flow deletes its source, so .claude/hooks/flow-gone.js is extra until the flow closes.
  fs.writeFileSync(h.k + '/src/workflow/hooks/flow-gone.js', '// a hook this flow removes\n');
  assert.equal(cp.spawnSync(process.execPath, [h.k + '/install.js', '--home'], { encoding: 'utf8', env: h.env }).status, 0);
  h.git('add', '-A'); h.git('commit', '-q', '-m', 'with flow-gone');
  h.flow();
  fs.rmSync(h.k + '/src/workflow/hooks/flow-gone.js');
  fs.writeFileSync(h.k + '/src/workflow/hooks/flow-new.js', '// a hook this flow adds\n');
  let r = h.check();
  assert.equal(r.code, 0, 'a new and a removed plan file both wait:\n' + r.out);
  assert.match(r.out, WAIT('hooks/flow-new.js')); assert.match(r.out, WAIT('hooks/flow-gone.js'));
  const sf = h.k + '/.claude/settings.json'; const s = JSON.parse(fs.readFileSync(sf, 'utf8'));
  delete s.hooks.UserPromptSubmit; fs.writeFileSync(sf, JSON.stringify(s, null, 2) + '\n');
  r = h.check();
  assert.equal(r.code, 1, 'settings drift never waits:\n' + r.out);
  assert.match(r.out, /settings\.json/);
});
