'use strict';
// The installed-kit layer: the kit as a user gets it. A real `node install.js` (home mode, or repo mode into a temp repo) with a fake
// HOME, then every call goes to the INSTALLED launcher (<target>/.claude/guards/launch.js) and the installed flow-state.js, never to
// the sources. A file the installer leaves out shows up here as a failing flow, not as a passing source-tree test.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..');
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p)).replace(/\\/g, '/');
const HOME = tmp('kithome-'); process.env.HOME = HOME; process.env.USERPROFILE = HOME;
process.env.AGENTIO_LOCK_DIR = tmp('kitlock-'); // the pre-push gate's heavy lock: one per test file
const cleanEnv = (extra) => { const env = Object.assign({}, process.env, { HOME, USERPROFILE: HOME }, extra || {}); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR; return env; };
/** A toy project: its test passes only once src/login.js exists (the task's own file: going green changes nothing outside the task). */
function toy(d) {
  fs.mkdirSync(d + '/src/_tests', { recursive: true });
  fs.writeFileSync(d + '/check.js', "process.exit(require('fs').existsSync('src/login.js') ? 0 : 1)");
  fs.writeFileSync(d + '/package.json', JSON.stringify({ name: 'toy', scripts: { test: 'node check.js' } }));
  return d;
}
const git = (d, cmd) => cp.spawnSync('git -c user.email=a@b -c user.name=t -c init.defaultBranch=main ' + cmd, { cwd: d, shell: true, encoding: 'utf8' });
/** Installs the kit. mode 'repo': into a temp git repo that is the project. mode 'home': a temp home (--home <dir>) with one project,
 *  projects/app. kitRoot: the kit tree to install from (default: this one; the evals install other versions). Returns paths and the
 *  installed flow-lib (loaded from the installed tree). */
function install(mode, kitRoot) {
  const root = tmp(mode === 'home' ? 'kithomedir-' : 'kitrepo-');
  if (mode !== 'home') { toy(root); git(root, 'init -q'); git(root, 'add -A'); git(root, 'commit -qm init'); }
  const r = cp.spawnSync(process.execPath, [path.join(kitRoot || ROOT, 'install.js')].concat(mode === 'home' ? ['--home', root] : [root]), { encoding: 'utf8', env: cleanEnv() });
  if (r.status !== 0) throw new Error('install failed: ' + r.stderr + r.stdout);
  const proj = mode === 'home' ? toy(root + '/projects/app') : root;
  if (mode === 'home') { git(proj, 'init -q'); git(proj, 'add -A'); git(proj, 'commit -qm init'); }
  const claude = root + '/.claude';
  return { mode, root, proj, claude, launcher: claude + '/guards/launch.js', stateCli: claude + '/hooks/flow-state.js', L: require(claude + '/hooks/flow-lib.js'), installOut: r.stdout };
}
/** Claude's own idle transcript of the session, as a real prompt names it. */
const TRANSCRIPT = (() => { const d = HOME + '/.claude/projects/-kit'; fs.mkdirSync(d, { recursive: true }); const f = d + '/s1.jsonl';
  fs.writeFileSync(f, JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'done' }], stop_reason: 'end_turn' } }) + '\n'); return f; })();
/** One event through the installed launcher, the way Claude Code runs it: CLAUDE_PROJECT_DIR is the target, cwd the project. */
function event(kit, name, input) {
  const inp = Object.assign({ cwd: kit.proj, hook_event_name: name, session_id: 's1' }, input || {});
  const r = cp.spawnSync(process.execPath, [kit.launcher, name], { input: JSON.stringify(inp), encoding: 'utf8', env: cleanEnv({ CLAUDE_PROJECT_DIR: kit.root }), cwd: inp.cwd });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const say = (kit, prompt) => event(kit, 'UserPromptSubmit', { prompt, transcript_path: TRANSCRIPT });
const pre = (kit, tool, toolInput, extra) => event(kit, 'PreToolUse', Object.assign({ tool_name: tool, tool_input: toolInput }, extra || {}));
const bash = (kit, command, extra) => pre(kit, 'Bash', { command }, extra);
const stop = (kit) => event(kit, 'Stop', {});
/** A Write as Claude Code does it: the launcher sees the call; when it lets it through, the file lands. agent: a sub-agent's id. */
function write(kit, rel, content, agent) {
  const file = kit.proj + '/' + rel; const r = pre(kit, 'Write', { file_path: file, content }, agent ? { agent_id: agent, agent_type: agent.replace(/-\d+$/, '') } : {});
  if (r.code === 0) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); }
  return r;
}
/** The installed flow-state.js, run from the project folder. */
function cli(kit, ...args) {
  const r = cp.spawnSync(process.execPath, [kit.stateCli].concat(args), { cwd: kit.proj, encoding: 'utf8', env: cleanEnv({ CLAUDE_PROJECT_DIR: kit.root }) });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const state = (kit) => JSON.parse(fs.readFileSync(kit.L.statePath(kit.proj), 'utf8'));
const hashOf = (kit, cls) => new RegExp('^' + cls + ' ([0-9a-f]+)$', 'm').exec(cli(kit, 'hash').out)[1];
const sig = (role, cls, hash) => 'Reviewer: ' + role + '\nModel: sonnet\nI did not write this.\nReviewed: ' + cls + ' ' + hash + '\n';
const TASKS = [{ id: 'T1', title: 'login', files: ['src/login.js'], tests: ['src/_tests/login.test.js'] }];
/** A plan for the toy task, its page stamped, and (unless opts.critic is false) the critic's record written by a sub-agent through the
 *  installed launcher. opts.author: the agent that writes plan.json and tasks.json with the Write tool ('main' for the main agent);
 *  without it they are written behind the hooks. Returns the critic write's answer (null without one). Shared with the evals. */
function planReady(kit, tasks, opts) {
  const t = tasks || TASKS; const o = opts || {};
  const put = (rel, text) => { if (!o.author) return fs.writeFileSync(kit.proj + '/' + rel, text); const r = write(kit, rel, text, o.author === 'main' ? null : o.author); if (r.code !== 0) throw new Error(rel + ': ' + r.err); };
  put('.flow/tasks.json', JSON.stringify(t));
  put('.flow/plan.json', JSON.stringify({ title: 'x', tasks: t.map((x) => ({ id: x.id, files: (x.files || []).concat(x.tests || []) })) }));
  fs.writeFileSync(kit.proj + '/.flow/plan.html', '<html><head><meta name="flow-plan" content="' + kit.L.planHash(kit.proj) + '"></head></html>');
  if (o.critic === false) return null;
  return write(kit, '.flow/PLAN-CRITIC.md', sig('definition-checker', 'plan', hashOf(kit, 'plan')) + '- no finding\n', 'definition-checker-1');
}
/** The explain page built by the installed build-page.js from the kit's fixture. */
function explainPage(kit, kitRoot) {
  fs.copyFileSync(path.join(kitRoot || ROOT, 'workflow', 'skills', 'flow', 'test', 'fixtures', 'explain.json'), kit.proj + '/.flow/explain.json');
  const r = cp.spawnSync(process.execPath, [kit.claude + '/skills/flow/build-page.js', 'explain'], { cwd: kit.proj, encoding: 'utf8', env: cleanEnv({ CLAUDE_PROJECT_DIR: kit.root }) });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
/** Every file under dir, with "/". */
const files = (dir, rel, acc) => { for (const e of fs.readdirSync(dir + (rel ? '/' + rel : ''), { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) files(dir, r, acc); else acc.push(r); } return acc; };
module.exports = { ROOT, HOME, tmp, toy, git, install, event, say, pre, bash, stop, write, cli, state, hashOf, sig, files, cleanEnv, TRANSCRIPT, TASKS, planReady, explainPage, fs, path, cp };
