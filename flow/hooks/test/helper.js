'use strict';
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const HOOKS = path.resolve(__dirname, '..');
// A home of its own: the real state file lives in <home>/.claude/flow-state/.
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'flowtesthome-')); process.env.HOME = HOME; process.env.USERPROFILE = HOME;
const L = require('../flow-lib');
/** A temp project whose "npm test" passes only when the file `green` exists. */
/** A plan page stamped with the current plan, like build-page.js writes it. */
const page = (dir) => fs.writeFileSync(dir + '/.flow/plan.html', '<html><head><meta name="flow-plan" content="' + L.planHash(dir) + '"></head></html>');
function project(opts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-')).replace(/\\/g, '/');
  fs.writeFileSync(dir + '/check.js', "process.exit(require('fs').existsSync('green') ? 0 : 1)");
  fs.writeFileSync(dir + '/package.json', JSON.stringify({ name: 'toy', scripts: Object.assign({ test: 'node check.js' }, (opts && opts.scripts) || {}) }));
  return dir;
}
function hook(name, dir, input) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: dir }); delete env.FLOW_HOOK;
  const r = cp.spawnSync(process.execPath, [path.join(HOOKS, name)], { input: JSON.stringify(Object.assign({ cwd: dir }, input || {})), encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
function cli(dir, ...args) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: dir }); delete env.FLOW_HOOK;
  const r = cp.spawnSync(process.execPath, [path.join(HOOKS, 'flow-state.js'), ...args], { cwd: dir, encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const state = (dir) => JSON.parse(fs.readFileSync(L.statePath(dir), 'utf8'));
const setState = (dir, patch) => L.writeState(dir, Object.assign(state(dir), patch));
const say = (dir, prompt) => hook('flow-turn.js', dir, { hook_event_name: 'UserPromptSubmit', prompt });
const edit = (dir, file, tool) => hook('flow-guard.js', dir, { hook_event_name: 'PreToolUse', tool_name: tool || 'Edit', tool_input: { file_path: path.isAbsolute(file) ? file : dir + '/' + file } });
const bash = (dir, command) => hook('flow-guard.js', dir, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });
const TASKS = [{ id: 'T1', title: 'login', files: ['src/login.js'], tests: ['src/_tests/login.test.js'] }, { id: 'T2', title: 'logout', files: ['src/logout.js'], tests: ['src/_tests/logout.test.js'] }];
/** A feature flow moved to the given phase the legal way where it matters, by patching state otherwise. */
function at(dir, phase, patch) {
  cli(dir, 'start', 'feature', 'add login');
  fs.writeFileSync(dir + '/.flow/tasks.json', JSON.stringify(TASKS));
  fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks: TASKS.map((t) => ({ id: t.id, files: t.files.concat(t.tests) })) }));
  page(dir);
  if (phase === 'explain') fs.writeFileSync(dir + '/.flow/explain.html', '<html>');
  const approved = phase !== 'questions' && phase !== 'plan';
  setState(dir, Object.assign({ phase, tasks: TASKS.map((t) => Object.assign({ redSeen: false }, t)), current: 'T1', approvals: { plan: approved, explain: false }, approvedPlan: approved ? require('../flow-lib').planHash(dir) : null }, patch || {}));
}
module.exports = { page, HOME, L, project, hook, cli, state, setState, say, edit, bash, at, TASKS, fs };
