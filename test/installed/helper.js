'use strict';
const TMP = require('../tmp.js');
// The installed-kit layer: the kit as a user gets it. A real `node install.js` (home mode, or repo mode into a temp repo) with a fake
// HOME, then every call goes to the INSTALLED launcher (<target>/.claude/guards/launch.js) and the installed flow-state.js, never to
// the sources. A file the installer leaves out shows up here as a failing flow, not as a passing source-tree test.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..');
const tmp = (p) => TMP.make(p).replace(/\\/g, '/');
const HOME = tmp('kithome-'); process.env.HOME = HOME; process.env.USERPROFILE = HOME;
process.env.AGENTIO_TEST = '1'; // a launcher run by a test is never a real Claude Code firing (guards/firings.js seen)
process.env.AGENTIO_LOCK_DIR = tmp('kitlock-'); // the pre-push gate's heavy lock: one per test file
const cleanEnv = (extra) => { const env = Object.assign({}, process.env, { HOME, USERPROFILE: HOME }, extra || {}); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR; return env; };
/** A toy project: its test passes only once src/login.js exists (the task's own file: going green changes nothing outside the task). */
function toy(d) {
  fs.mkdirSync(d + '/src/_tests', { recursive: true });
  fs.writeFileSync(d + '/check.js', "process.exit(require('fs').existsSync('src/login.js') ? 0 : 1)");
  fs.writeFileSync(d + '/package.json', JSON.stringify({ name: 'toy', scripts: { test: 'node check.js' } }));
  return d;
}
const { git } = require('../git-words.js'); // no shell per call
/** A key of the kit tree an install reads: every file's path, size and time (not .git, projects/, .claude/, temp/). Any source change
 *  changes it, so a cached install is never stale. */
function treeKey(dir) {
  const h = require('crypto').createHash('sha1'); const skip = new Set(['.git', 'projects', '.claude', 'temp', 'node_modules', '.flow']);
  const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((x, y) => (x.name < y.name ? -1 : 1))) { if (skip.has(e.name)) continue; const p = path.join(d, e.name); const r = rel + '/' + e.name; if (e.isDirectory()) walk(p, r); else { const st = fs.statSync(p); h.update(r + ':' + st.size + ':' + st.mtimeMs + '\n'); } } };
  walk(dir, ''); return h.digest('hex').slice(0, 16);
}
const CACHE = path.join(os.tmpdir(), 'agentio-kitcache'); const CACHE_KEEP = 6; // installs kept: the newest, by time
/** Keeps the cache small: only the CACHE_KEEP newest installs stay. */
function prune() {
  let es = []; try { es = fs.readdirSync(CACHE).filter((n) => /^[0-9a-f]{16}-(repo|home)$/.test(n)).map((n) => ({ n, t: fs.statSync(path.join(CACHE, n)).mtimeMs })); } catch (e) { return; }
  const old = Date.now() - 30 * 60 * 1000; // never one made in the last 30 minutes: a parallel test may be copying it
  for (const e of es.sort((a, b) => b.t - a.t).slice(CACHE_KEEP).filter((x) => x.t < old)) { fs.rmSync(path.join(CACHE, e.n), { recursive: true, force: true }); fs.rmSync(path.join(CACHE, e.n + '.out'), { force: true }); }
}
/** A fresh install, made once per kit tree and mode and then copied (an install is the same files whatever the folder: nothing in it
 *  names its own path). AGENTIO_NO_KIT_CACHE=1 installs every time. */
function installed(mode, kitRoot) {
  const fresh = () => {
    const root = tmp(mode === 'home' ? 'kithomedir-' : 'kitrepo-');
    if (mode !== 'home') { toy(root); git(root, 'init -q'); git(root, 'add -A'); git(root, 'commit -qm init'); }
    const r = cp.spawnSync(process.execPath, [path.join(kitRoot || ROOT, 'install.js')].concat(mode === 'home' ? ['--home', root] : [root]), { encoding: 'utf8', env: cleanEnv() });
    if (r.status !== 0) throw new Error('install failed: ' + r.stderr + r.stdout);
    return { root, out: r.stdout };
  };
  if (process.env.AGENTIO_NO_KIT_CACHE === '1') return fresh();
  const dir = path.join(CACHE, treeKey(kitRoot || ROOT) + '-' + mode); const out = dir + '.out';
  if (!fs.existsSync(dir) || !fs.existsSync(out)) {
    const made = fresh(); fs.mkdirSync(CACHE, { recursive: true }); const stage = dir + '.' + process.pid + '.tmp';
    fs.cpSync(made.root, stage, { recursive: true });
    try { fs.renameSync(stage, dir); fs.writeFileSync(out, made.out); } catch (e) { fs.rmSync(stage, { recursive: true, force: true }); } // another process won the race: its copy is the same
    prune();
    return made;
  }
  const root = tmp(mode === 'home' ? 'kithomedir-' : 'kitrepo-'); try { fs.cpSync(dir, root, { recursive: true }); } catch (e) { return fresh(); }
  return { root, out: fs.readFileSync(out, 'utf8') };
}
/** Installs the kit. mode 'repo': into a temp git repo that is the project. mode 'home': a temp home (--home <dir>) with one project,
 *  projects/app. kitRoot: the kit tree to install from (default: this one; the evals install other versions). Returns paths and the
 *  installed flow-lib (loaded from the installed tree). */
function install(mode, kitRoot) {
  const { root, out } = installed(mode, kitRoot);
  const proj = mode === 'home' ? toy(root + '/projects/app') : root;
  if (mode === 'home') { git(proj, 'init -q'); git(proj, 'add -A'); git(proj, 'commit -qm init'); }
  const claude = root + '/.claude';
  // The installer writes the review-depth baseline for its target (out of the repo); a cached copy lands in a new folder, so write its own.
  require(claude + '/hooks/flow-pace.js').writeBaseline(require(claude + '/hooks/flow-lib.js'), root);
  return { mode, root, proj, claude, launcher: claude + '/guards/launch.js', stateCli: claude + '/hooks/flow-state.js', L: require(claude + '/hooks/flow-lib.js'), installOut: out };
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
/** The read-back stop: the questions page shown, then the user's "Read-back: right". */
function readBack(kit) { fs.writeFileSync(kit.proj + '/.flow/questions.html', '<html>'); const a = cli(kit, 'asked'); if (a.code !== 0) throw new Error('asked: ' + a.err); say(kit, 'Read-back: right'); return a; }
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
  fs.copyFileSync(path.join(kitRoot || ROOT, 'src', 'workflow', 'skills', 'flow', 'test', 'fixtures', 'explain.json'), kit.proj + '/.flow/explain.json');
  const r = cp.spawnSync(process.execPath, [kit.claude + '/skills/flow/build-page.js', 'explain'], { cwd: kit.proj, encoding: 'utf8', env: cleanEnv({ CLAUDE_PROJECT_DIR: kit.root }) });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
/** The installed build-page.js on the project's own data, e.g. kind "overview" (from modules.json). */
function page(kit, kind) {
  const r = cp.spawnSync(process.execPath, [kit.claude + '/skills/flow/build-page.js', kind], { cwd: kit.proj, encoding: 'utf8', env: cleanEnv({ CLAUDE_PROJECT_DIR: kit.proj }) });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
/** Every file under dir, with "/". */
const files = (dir, rel, acc) => { for (const e of fs.readdirSync(dir + (rel ? '/' + rel : ''), { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) files(dir, r, acc); else acc.push(r); } return acc; };
/** Runs test files of the sources against an installed kit: workflow/hooks/test and guards/test spawn their hooks from
 *  AGENTIO_TEST_HOOKS / AGENTIO_TEST_LAUNCH when set (their helpers). Returns { tests, fail, failures }. */
function suites(list) {
  // An empty list would start `node --test` with no file, which runs every test under ROOT, this one included, without end.
  if (!list.length) throw new Error('suites: no test file to run');
  const kit = install('repo');
  const env = cleanEnv({ AGENTIO_TEST_HOOKS: kit.claude + '/hooks', AGENTIO_TEST_LAUNCH: kit.launcher }); delete env.NODE_TEST_CONTEXT;
  const r = cp.spawnSync(process.execPath, ['--test', '--test-reporter=tap'].concat(list.map((x) => path.join(ROOT, x))), { cwd: ROOT, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
  const n = (k) => Number((new RegExp('^# ' + k + ' (\\d+)$', 'm').exec(r.stdout) || [, -1])[1]);
  return { tests: n('tests'), fail: n('fail'), failures: r.stdout.split('\n').filter((l) => /^\s*not ok|error:|expected|actual/.test(l)).slice(0, 40).join('\n') };
}
/** The test files of one suite folder, sorted; half: 0 or 1 for the first or second half, else all. */
// The timing files run in their own suite file (suites-timing), which run-tests.js runs after the parallel pool.
const TIMING = require(path.join(ROOT, 'run-tests.js')).TIMING;
// Engine tests that moved into workflow/hooks/test from the root test/ folder (#42): they test the sources only (they call the code in
// this process, or read source files), so the installed-tree suites leave them out, as before the move.
const SOURCE_ONLY = new Set(["src/workflow/hooks/test/close-records.test.js", "src/workflow/hooks/test/flow-comfort.test.js", "src/workflow/hooks/test/flow-compact.test.js", "src/workflow/hooks/test/flow-log-payload.test.js", "src/workflow/hooks/test/flow-log-record.test.js", "src/workflow/hooks/test/flow-log-review.test.js", "src/workflow/hooks/test/flow-log-send.test.js", "src/workflow/hooks/test/flow-said.test.js", "src/workflow/hooks/test/flow-ship.test.js", "src/workflow/hooks/test/flow-stats.test.js", "src/workflow/hooks/test/flow-usage.test.js", "src/workflow/hooks/test/flow-value.test.js", "src/workflow/hooks/test/independence-record.test.js", "src/workflow/hooks/test/independence.test.js", "src/workflow/hooks/test/inproc.test.js", "src/workflow/hooks/test/project-dir.test.js"]);
const suiteFiles = (dir, half) => { if (dir === 'timing') return TIMING.slice(); const all = fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith('.test.js')).sort().map((f) => dir + '/' + f).filter((f) => !TIMING.includes(f) && !SOURCE_ONLY.has(f)); const m = Math.ceil(all.length / 2); return half === 0 ? all.slice(0, m) : half === 1 ? all.slice(m) : all; };
/** The installed-tree suites run in four files (suites-*.test.js); each asserts more tests than its floor. The old single test asked for
 *  more than 200 in all: kit.test.js asserts that the floors keep that. */
const FLOORS = { 'hooks-a': 70, 'hooks-b': 60, guards: 50, timing: 25 };
module.exports = { FLOORS, ROOT, HOME, treeKey, suites, suiteFiles, tmp, toy, git, install, event, say, pre, bash, stop, write, cli, state, hashOf, sig, files, cleanEnv, TRANSCRIPT, TASKS, readBack, planReady, explainPage, page, fs, path, cp };
