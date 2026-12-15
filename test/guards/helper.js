'use strict';
// Shared setup for the guards tests: a HOME of its own (the flow state, the firings log and Claude's transcripts live under it),
// toy projects, and the launcher called the way Claude Code calls it (JSON on stdin, the event as its one argument).
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..');
const P = require('../inproc.js'); // the launcher and the state command of the sources run inside this process (AGENTIO_TEST_SPAWN=1: a real process each)
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'guardshome-')).replace(/\\/g, '/'); process.env.HOME = HOME; process.env.USERPROFILE = HOME;
process.env.AGENTIO_TEST = '1'; // a launcher run by a test is never a real Claude Code firing (guards/firings.js seen)
const L = require(path.join(ROOT, 'workflow', 'hooks', 'flow-lib.js'));
// AGENTIO_TEST_LAUNCH / AGENTIO_TEST_HOOKS: drive an installed kit instead of the sources (test/installed/kit.test.js).
const LAUNCH = process.env.AGENTIO_TEST_LAUNCH ? path.resolve(process.env.AGENTIO_TEST_LAUNCH) : path.join(ROOT, 'guards', 'launch.js');
const HOOKS = process.env.AGENTIO_TEST_HOOKS ? path.resolve(process.env.AGENTIO_TEST_HOOKS) : path.join(ROOT, 'workflow', 'hooks');
// Every temp folder tmp() makes (projects, repos, lock dirs), removed once the test file is done (a full disk fails every other run).
const made = []; require('node:test').after(() => { for (const d of made) ((d) => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { process.stderr.write('# temp folder left (' + e.code + ', still in use on Windows): ' + d + '\n'); } })(d); });
const tmp = (p) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), p)).replace(/\\/g, '/'); made.push(d); return d; };
process.env.AGENTIO_LOCK_DIR = tmp('guardslock-'); // the pre-push gate's heavy lock: one per test file, so files running at once never meet

/** A toy project whose test command passes only while the file `green` exists. */
function project(cfg) {
  const d = tmp('guardsproj-');
  fs.writeFileSync(d + '/check.js', "process.exit(require('fs').existsSync('green') ? 0 : 1)");
  fs.writeFileSync(d + '/package.json', JSON.stringify({ name: 'toy', scripts: { test: 'node check.js' } }));
  if (cfg) config(d, cfg);
  return d;
}
const config = (d, c) => fs.writeFileSync(d + '/agentio.config.json', JSON.stringify(c, null, 2));
const git = (d, cmd) => cp.spawnSync('git -c user.email=a@b -c user.name=t -c init.defaultBranch=main ' + cmd, { cwd: d, shell: true, encoding: 'utf8' });
const gitInit = (d) => { git(d, 'init -q'); git(d, 'add -A'); git(d, 'commit -qm init'); return d; };

/** Runs a script the way Claude Code runs a hook. root: CLAUDE_PROJECT_DIR (the project itself, or the home). */
function run(file, args, input, opts) {
  const o = opts || {}; const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: o.root || input.cwd }, o.env || {}); delete env.FLOW_HOOK;
  const r = P.spawnSync(process.execPath, [file].concat(args), { input: JSON.stringify(input), encoding: 'utf8', env, cwd: o.cwdProc || input.cwd });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const launch = (event, dir, input, opts) => run((opts && opts.launcher) || LAUNCH, [event], Object.assign({ cwd: dir, hook_event_name: event, session_id: 's1' }, input || {}), opts);
const pre = (dir, tool, toolInput, opts) => launch('PreToolUse', dir, { tool_name: tool, tool_input: toolInput }, opts);
const bash = (dir, command, opts) => pre(dir, 'Bash', { command }, opts);
const stop = (dir, opts) => launch('Stop', dir, {}, opts);

// ---- Claude's own transcript (JSONL under ~/.claude/projects/): the guard keeps the agent from writing it ----
const userText = (text) => ({ type: 'user', message: { role: 'user', content: text } });
const assistantText = (text) => ({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn' } });
const toolUse = (id, name) => ({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input: {} }], stop_reason: 'tool_use' } });
const toolResult = (id) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
const IDLE = [userText('do the task'), assistantText('Plan page is ready.')];
/** Writes a transcript for session sid and returns its path. */
function transcript(entries, sid, where) {
  const dir = where || HOME + '/.claude/projects/-tmp-proj'; fs.mkdirSync(dir, { recursive: true });
  const f = dir + '/' + (sid || 's1') + '.jsonl'; fs.writeFileSync(f, (entries || IDLE).map((e) => JSON.stringify(e)).join('\n') + '\n');
  return f;
}
/** A prompt as the user types it: a real session, an idle transcript. */
const say = (dir, prompt, opts) => launch('UserPromptSubmit', dir, { prompt, transcript_path: transcript((opts && opts.entries) || IDLE, 's1') }, opts);

const cli = (dir, ...args) => run(path.join(HOOKS, 'flow-state.js'), args, { cwd: dir }, { cwdProc: dir });
const state = (dir) => JSON.parse(fs.readFileSync(L.statePath(dir), 'utf8'));
const setState = (dir, patch) => L.writeState(dir, Object.assign(state(dir), patch));
const firingsFile = (dir) => L.statePath(dir).replace(/\.json$/, '.firings.jsonl');
const firings = (dir) => { try { return fs.readFileSync(firingsFile(dir), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (e) { return []; } };
const TASKS = [{ id: 'T1', title: 'login', files: ['src/login.js'], tests: ['src/_tests/login.test.js'] }];
/** A feature flow at the plan phase, ready for the user's ok (page built, critic signed). */
function atPlan(d) {
  cli(d, 'start', 'feature', 'add login');
  fs.writeFileSync(d + '/.flow/tasks.json', JSON.stringify(TASKS));
  fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks: TASKS.map((t) => ({ id: t.id, files: t.files.concat(t.tests) })) }));
  fs.writeFileSync(d + '/.flow/plan.html', '<html><head><meta name="flow-plan" content="' + L.planHash(d) + '"></head></html>');
  const text = 'Reviewer: definition-checker\nModel: test\nI did not write this.\nReviewed: plan ' + L.planHash(d) + '\n- no finding\n';
  L.guard('independence').record([{ dir: d, rel: '.flow/PLAN-CRITIC.md' }], { tool_name: 'Write', tool_input: { content: text } }); fs.writeFileSync(d + '/.flow/PLAN-CRITIC.md', text);
  setState(d, { phase: 'plan' });
}
/** Installs the kit into a temp repo with install.js (HOME is this test's HOME). */
function installInto(repo, ...flags) {
  const env = Object.assign({}, process.env); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR;
  return cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), ...flags].concat(repo ? [repo] : []), { encoding: 'utf8', env });
}
module.exports = { ROOT, HOME, L, LAUNCH, HOOKS, tmp, project, config, git, gitInit, run, launch, pre, bash, stop, say, cli, state, setState, firings, firingsFile, transcript, userText, assistantText, toolUse, toolResult, IDLE, TASKS, atPlan, installInto, fs, path, cp };
