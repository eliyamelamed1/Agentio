'use strict';
const fs = require('fs'); const os = require('os'); const path = require('path');
const P = require('../../../../test/inproc.js'); // a hook or the state command of the sources runs inside this process (AGENTIO_TEST_SPAWN=1: a real process each)
// AGENTIO_TEST_HOOKS: run the hooks of an installed kit (<target>/.claude/hooks) instead of the sources (test/installed/kit.test.js).
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.resolve(__dirname, '..');
// A home of its own: the real state file lives in <home>/.claude/flow-state/.
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'flowtesthome-')); process.env.HOME = HOME; process.env.USERPROFILE = HOME;
process.env.AGENTIO_TEST = '1'; // a launcher run by a test is never a real Claude Code firing (guards/firings.js seen)
const L = require('../flow-lib');
/** Claude Code's own transcript of the test session (under HOME/.claude/projects/), idle, as a real prompt names it. */
const TRANSCRIPT = (() => { const d = HOME + '/.claude/projects/-test'; fs.mkdirSync(d, { recursive: true }); const f = d + '/test-session.jsonl';
  fs.writeFileSync(f, JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'done' }], stop_reason: 'end_turn' } }) + '\n'); return f; })();
/** A temp project whose "npm test" passes only when the file `green` exists. */
/** A plan page stamped with the current plan, like build-page.js writes it. */
const page = (dir) => fs.writeFileSync(dir + '/.flow/plan.html', '<html><head><meta name="flow-plan" content="' + L.planHash(dir) + '"></head></html>');
// The temp folders project() and homeRepo() make, removed once the test file is done (a full disk fails every other run).
const made = []; require('node:test').after(() => { for (const d of made) ((d) => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { process.stderr.write('# temp folder left (' + e.code + ', still in use on Windows): ' + d + '\n'); } })(d); });
function project(opts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flow-')).replace(/\\/g, '/'); made.push(dir);
  fs.writeFileSync(dir + '/check.js', "process.exit(require('fs').existsSync('green') ? 0 : 1)");
  fs.writeFileSync(dir + '/package.json', JSON.stringify({ name: 'toy', scripts: Object.assign({ test: 'node check.js' }, (opts && opts.scripts) || {}) }));
  return dir;
}
function hook(name, dir, input) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: dir }); delete env.FLOW_HOOK;
  const r = P.spawnSync(process.execPath, [path.join(HOOKS, name)], { input: JSON.stringify(Object.assign({ cwd: dir }, input || {})), encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
function cli(dir, ...args) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: dir }); delete env.FLOW_HOOK;
  const r = P.spawnSync(process.execPath, [path.join(HOOKS, 'flow-state.js'), ...args], { cwd: dir, encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const state = (dir) => JSON.parse(fs.readFileSync(L.statePath(dir), 'utf8'));
const setState = (dir, patch) => {
  L.writeState(dir, Object.assign(state(dir), patch));
  // `red` records a seal for each locked task; a test that locks a task by patching the state gets the record `red` would have made.
  const S = require('../flow-seal'); const st = state(dir); const have = L.readJson(S.sealPath(dir), {}) || {};
  for (const t of st.tasks || []) if (t.locked && !(have.tests && have.tests[t.id])) S.sealTests(dir, t);
};
const say = (dir, prompt) => hook('flow-turn.js', dir, { hook_event_name: 'UserPromptSubmit', session_id: 'test-session', transcript_path: TRANSCRIPT, prompt });
const edit = (dir, file, tool) => hook('flow-guard.js', dir, { hook_event_name: 'PreToolUse', tool_name: tool || 'Edit', tool_input: { file_path: path.isAbsolute(file) ? file : dir + '/' + file } });
const bash = (dir, command) => hook('flow-guard.js', dir, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });
/** A record written with the Write tool: the guard records the write (as it does at PreToolUse), then the file lands. */
const seenWrite = (dir, rel, text) => { L.guard('independence').record([{ dir, rel }], { tool_name: 'Write', tool_input: { content: text } }); fs.writeFileSync(dir + '/' + rel, text); };
/** The plan critic's record (team/INDEPENDENCE.md), signed for the plan as it is now, as a fresh critic agent writes it. */
const critic = (dir) => seenWrite(dir, '.flow/PLAN-CRITIC.md', 'Reviewer: definition-checker\nModel: test\nI did not write this.\nReviewed: plan ' + L.planHash(dir) + '\n- no finding\n');
/** A signed REVIEW.md for the project tree as it is now, as a fresh reviewer writes it (class code, or result for research). */
const signedReview = (dir, body, cls) => seenWrite(dir, '.flow/REVIEW.md', 'Reviewer: ' + (cls === 'result' ? 'research-auditor' : 'codebase-owner') + '\nModel: test\nI did not write this.\nReviewed: ' + (cls || 'code') + ' ' + L.treeHash(dir) + '\n' + body);
const TASKS = [{ id: 'T1', title: 'login', files: ['src/login.js'], tests: ['src/_tests/login.test.js'] }, { id: 'T2', title: 'logout', files: ['src/logout.js'], tests: ['src/_tests/logout.test.js'] }];
/** A feature flow moved to the given phase the legal way where it matters, by patching state otherwise. */
function at(dir, phase, patch) {
  cli(dir, 'start', 'feature', 'add login');
  fs.writeFileSync(dir + '/.flow/tasks.json', JSON.stringify(TASKS));
  fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks: TASKS.map((t) => ({ id: t.id, files: t.files.concat(t.tests) })) }));
  page(dir);
  critic(dir);
  if (phase === 'explain') fs.writeFileSync(dir + '/.flow/explain.html', '<html>');
  // A flow at explain has passed retro, which records the flow's decision (or an explicit none): set it the way that step does.
  if (phase === 'explain' && !(patch && 'decision' in patch)) patch = Object.assign({ decision: { none: 'set by the test helper' } }, patch || {});
  const approved = phase !== 'questions' && phase !== 'plan';
  setState(dir, Object.assign({ phase, tasks: TASKS.map((t) => Object.assign({ redSeen: false, locked: false }, t)), current: 'T1', approvals: { plan: approved, explain: false }, approvedPlan: approved ? require('../flow-lib').planHash(dir) : null }, patch || {}));
  if (approved) require('../flow-seal').sealPlan(dir, state(dir)); // the turn hook records this when the user approves
}
// ---- home repo: Claude Code opens at <home>; projects live in <home>/projects/<name>/ ----
/** A home with the marker and two toy projects, a and b. */
function homeRepo() {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), 'flowhomerepo-')).replace(/\\/g, '/'); made.push(h);
  fs.writeFileSync(h + '/agentio.config.json', JSON.stringify({ home: true, commands: { test: null } }));
  for (const n of ['a', 'b']) { const p = h + '/projects/' + n; fs.mkdirSync(p + '/src', { recursive: true }); fs.writeFileSync(p + '/check.js', "process.exit(require('fs').existsSync('green') ? 0 : 1)"); fs.writeFileSync(p + '/package.json', JSON.stringify({ name: n, scripts: { test: 'node check.js' } })); }
  return { home: h, a: h + '/projects/a', b: h + '/projects/b' };
}
/** A hook called the way Claude Code calls it in a home: CLAUDE_PROJECT_DIR is the home, cwd is wherever the shell is. */
function hhook(name, home, cwd, input) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: home }); delete env.FLOW_HOOK;
  const r = P.spawnSync(process.execPath, [path.join(HOOKS, name)], { input: JSON.stringify(Object.assign({ cwd }, input || {})), encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
function hcli(home, cwd, ...args) {
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: home }); delete env.FLOW_HOOK;
  const r = P.spawnSync(process.execPath, [path.join(HOOKS, 'flow-state.js'), ...args], { cwd, encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const hedit = (home, cwd, file, tool) => hhook('flow-guard.js', home, cwd, { hook_event_name: 'PreToolUse', tool_name: tool || 'Edit', tool_input: { file_path: file } });
const hbash = (home, cwd, command) => hhook('flow-guard.js', home, cwd, { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });
const hsay = (home, cwd, prompt) => hhook('flow-turn.js', home, cwd, { hook_event_name: 'UserPromptSubmit', session_id: 'test-session', transcript_path: TRANSCRIPT, prompt });
module.exports = { TRANSCRIPT, seenWrite, critic, signedReview, page, HOME, L, project, hook, cli, state, setState, say, edit, bash, at, TASKS, fs, homeRepo, hhook, hcli, hedit, hbash, hsay };
