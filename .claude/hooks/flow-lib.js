'use strict';
// Shared code for the /flow hooks. Plain Node, no dependencies, works on Windows and Linux.
const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');

const TYPES = { // every type starts by interviewing the user (questions), no exception
  feature: ['questions', 'plan', 'tests', 'build', 'simplify', 'verify', 'review', 'retro', 'explain'], // tidy first, then one full check
  bug: ['questions', 'reproduce', 'tests', 'build', 'verify', 'review', 'retro', 'explain'],
  refactor: ['questions', 'plan', 'tests', 'build', 'verify', 'review', 'retro', 'explain'],
  research: ['questions', 'plan', 'work', 'review', 'retro', 'explain'], // a plan stop like any task, and no red test or build
};
const LABEL = { questions: 'Interview', reproduce: 'Reproduce', plan: 'Plan', tests: 'Tests first', build: 'Build', work: 'Work', verify: 'Verify', simplify: 'Simplify', review: 'Review', retro: 'Retro', explain: 'Explain' };
// Phases where the hook runs tests + typecheck + lint before the agent may stop.
const PROOF_PHASES = ['build', 'verify', 'simplify', 'review'];
/** Build, and simplify when it comes before verify, run only the changed-files checks (stops and the simplify gate); verify runs the
 *  full set. A flow opened with the earlier order (verify, then simplify) keeps its stored phases and the full check in simplify. */
const quick = (state) => state.phase === 'build' || (state.phase === 'simplify' && state.phases.indexOf('simplify') < state.phases.indexOf('verify'));
// Red checks: fix rounds before the user is called (from round 3 on, a fresh agent finds the cause first). Review: rounds before the flow goes on.
const FIX_ROUNDS = 6; const REVIEW_ROUNDS = 4;

const norm = (p) => String(p || '').replace(/\\/g, '/');
// Windows and macOS (APFS and HFS+ by default) ignore case in file names: path comparisons fold it there.
const nocase = () => process.platform === 'win32' || process.platform === 'darwin';
const lower = (p) => (nocase() ? p.toLowerCase() : p);
// The names of the state files hash the folder lower-cased on Windows only, as they always have: a macOS flow keeps its state file.
const keyLower = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
// Windows ignores trailing dots and spaces and reads "file::$DATA" as the file itself: strip both before any check.
const clean = (p) => norm(p).split('/').map((part, i) => (i === 0 && /^[A-Za-z]:$/.test(part) ? part : part.replace(/:.*$/, '').replace(/[. ]+$/, (m) => (part === m ? m : '')))).join('/');
/** The real path: symlinks resolved on the deepest folder that exists, the rest appended. A link inside one project that points
 *  into another would otherwise make a file of the second look like a file of the first.
 *  Linear: each folder is looked up once per hook run (cached), and below a folder that does not exist nothing is looked up again.
 *  The old walk up from every level cost about n^2.4 on a long "cd x && cd x ..." chain (17 s for 1,300 levels). */
const realCache = new Map(); // norm path -> { r: real path, there: exists }
function realInfo(p) {
  const todo = []; let cur = p;
  while (!realCache.has(cur)) { const up = norm(path.dirname(cur)); if (up === cur) { realCache.set(cur, { r: lookup(cur) || cur, there: true }); break; } todo.push(cur); cur = up; }
  for (let i = todo.length - 1; i >= 0; i--) {
    const q = todo[i]; const parent = realCache.get(norm(path.dirname(q))); const tail = parent.r.replace(/\/$/, "") + "/" + path.basename(q);
    const hit = parent.there ? lookup(q) : null; // nothing exists below a folder that is not there
    realCache.set(q, hit ? { r: hit, there: true } : { r: tail, there: false });
  }
  return realCache.get(p);
}
function lookup(q) { try { return norm(fs.realpathSync(q)); } catch (e) { return null; } }
function real(p) { return realInfo(norm(p)).r; }
const PROJECT_MARKS = ['/.flow/state.json', '/.git'];
function nearestMarked(start, stop) { // up to stop (inclusive; null: no limit), the marks in order; null when none
  for (const mark of PROJECT_MARKS) for (let d = start; ;) { if (fs.existsSync(d + mark)) return d; const up = norm(path.dirname(d)); if (up === d || d === stop) break; d = up; } return null; }
function openUnder(top) { // projects under top with an open flow (state kept out of the repo), the most recently changed first
  let f = []; try { f = fs.readdirSync(stateHome()).filter((n) => n.endsWith('.json')).map((n) => stateHome() + '/' + n); } catch (e) { return []; }
  return f.map((p) => ({ s: readJson(p, null), t: fs.statSync(p).mtimeMs })).filter((x) => x.s && x.s.active && typeof x.s.project === 'string' && norm(x.s.project).startsWith(top + '/')).sort((x, y) => y.t - x.t).map((x) => norm(x.s.project)); }
/** The project root: CLAUDE_PROJECT_DIR, else the nearest folder up from cwd with .flow/state.json, else .git, else cwd. Cloud: it is the
 *  home folder, not the repo. Unmarked (nor agentio.config.json): an open flow under it (holding cwd, else the latest; a cd cannot step
 *  out), else the nearest marked folder between cwd and it. Always narrower, never wider. */
function projectDir(input) { const top = topDir(input); return worktreeOf(top, norm(path.resolve((input && input.cwd) || process.cwd())) + '/x') || top; } // the worktree the cwd is in is its own project (docs/decisions/0021); topDir: the folder Claude Code opened, which the guard starts from
function topDir(input) {
  const start = norm(path.resolve((input && input.cwd) || process.cwd())); const env = process.env.CLAUDE_PROJECT_DIR; const top = env && norm(path.resolve(env));
  if (!env) return nearestMarked(start, null) || start;
  if (PROJECT_MARKS.concat('/agentio.config.json').some((m) => fs.existsSync(top + m))) return norm(env);
  const open = openUnder(top); if (open.length) return open.find((p) => start === p || start.startsWith(p + '/')) || open[0];
  return (start.startsWith(top + '/') && nearestMarked(start, top)) || norm(env);
}
function flowDir(dir) { return dir + '/.flow'; } const worktreeOf = (root, abs) => require('./flow-home').worktreeOf(root, abs);
// The real state lives outside the repo, in ~/.claude/flow-state/, so nothing written inside the repo can change an approval.
// .flow/state.json is a copy for reading.
// home: a home folder other than os.homedir() (install.js --check reads the user's real one; its tests give it a temp HOME).
function stateHome(home) { return norm(home || os.homedir()) + '/.claude/flow-state'; }
function statePath(dir, home) { return stateHome(home) + '/' + require('crypto').createHash('sha1').update(keyLower(norm(path.resolve(dir)))).digest('hex').slice(0, 16) + '.json'; }
function mirrorPath(dir) { return flowDir(dir) + '/state.json'; }
function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; } }
/** null when there is no state file; { corrupt: true } when it exists but does not parse (the hooks then block, not allow). */
function readState(dir, home) {
  let raw; try { raw = fs.readFileSync(statePath(dir, home), 'utf8'); } catch (e) { return null; }
  try { const s = JSON.parse(raw.replace(/^\uFEFF/, '')); return s && typeof s === 'object' && Array.isArray(s.phases) ? s : { corrupt: true }; } catch (e) { return { corrupt: true }; }
}
/** The engine's invariant (docs/decisions/0011): a flow is closed as done only with the user's approval of the explain page and its
 *  receipt in the state. No command, setting or card may close it otherwise. Returns why not, or null. */
const CLOSE_RULE = 'Rule "the result is always shown to the user" (docs/decisions/0011)';
function closeProblem(state) {
  if (!state || state.corrupt || !state.done) return null;
  const r = state.receipts && state.receipts.explain;
  const has = (x) => !!x && typeof x.at === 'string' && typeof x.prompt === 'string';
  if (state.approvals && state.approvals.explain === true && has(r)) {
    if (r.by !== 'auto') return null; // the user's own ok
    // Auto mode's close (STATE auto-ok, flow-approve.js result) stands only on the user's own receipted pick of auto mode.
    if (state.mode === 'auto' && has(state.receipts.mode)) return null;
    return CLOSE_RULE + ': auto mode closes a flow only on the user\'s own receipted pick of auto mode. Nothing was closed.';
  }
  return CLOSE_RULE + ': a flow closes only with the user\'s approval of the explain page and its receipt. Nothing was closed.';
}
/** Write to a temp file, then rename: a crash never leaves half a state file. A state that would close without the user's approval
 *  receipt is never written (closeProblem): the call throws instead. */
function writeState(dir, state) {
  const shut = closeProblem(state); if (shut) throw new Error(shut);
  fs.mkdirSync(stateHome(), { recursive: true });
  const file = statePath(dir); const text = JSON.stringify(Object.assign({ project: norm(path.resolve(dir)) }, state), null, 2);
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, text);
  try { fs.renameSync(tmp, file); } catch (e) { fs.copyFileSync(tmp, file); fs.rmSync(tmp, { force: true }); }
  // The in-repo copy keeps the user's kept messages by sha256 only (the text may hold what the user pasted; .flow/ may be committed).
  const copy = Array.isArray(state.userAsks) ? JSON.stringify(Object.assign({ project: norm(path.resolve(dir)) }, state, { userAsks: state.userAsks.map((a) => ({ sha: a && a.sha, at: a && a.at, used: !!(a && a.used) })) }), null, 2) : text;
  try { fs.mkdirSync(flowDir(dir), { recursive: true }); fs.writeFileSync(mirrorPath(dir), copy.replace(/^\{/, '{\n  "_note": "Copy for reading only. The hooks use ' + file + '",')); } catch (e) { /* the copy is only for reading */ }
  // .flow/ is a working folder: plans are throwaway, decisions are kept elsewhere. It ignores itself, unless the repo already tracks
  // files under .flow/ (then ignoring them would hide their changes); an existing .flow/.gitignore is never overwritten.
  try { if (!fs.existsSync(flowDir(dir) + '/.gitignore') && !tracksFlow(dir)) fs.writeFileSync(flowDir(dir) + '/.gitignore', '*\n'); } catch (e) { /* only a convenience */ }
}
const tracked = new Map();
/** Does git track any file under dir/.flow/? Asked once per process and project; no git or no repo: no. */
function tracksFlow(dir) {
  if (!tracked.has(dir)) { const r = require('child_process').spawnSync('git', ['ls-files', '--', '.flow'], { cwd: dir, encoding: 'utf8' }); tracked.set(dir, r.status === 0 && !!String(r.stdout || '').trim()); }
  return tracked.get(dir);
}
const isType = (t) => typeof t === 'string' && Object.prototype.hasOwnProperty.call(TYPES, t);
function isOn(state) { return !!(state && !state.corrupt && state.active && !state.paused); }

/** Path relative to the project, with forward slashes; null when the file is outside the project. */
function rel(dir, file) {
  const abs = norm(path.resolve(dir, String(file || '')));
  const base = norm(path.resolve(dir));
  if (lower(abs) === lower(base)) return '';
  return lower(abs).startsWith(lower(base) + '/') ? abs.slice(base.length + 1) : null;
}
function globBody(g) {
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') { re += '.*'; i++; if (g[i + 1] === '/') i++; } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if (c === '{' && g.indexOf('}', i) > i) { const end = g.indexOf('}', i); re += '(?:' + g.slice(i + 1, end).split(',').map(globBody).join('|') + ')'; i = end; }
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return re;
}
/** Glob → RegExp. `*` one segment, `**` any depth, `{a,b}` either. A plain path also covers everything under it. */
function globToRe(glob) {
  let g = norm(glob).replace(/^\.\//, '');
  const plain = !/[*?{]/.test(g);
  if (plain) g = g.replace(/\/+$/, '');
  return new RegExp('^' + globBody(g) + (plain ? '(?:/.*)?' : '') + '$', nocase() ? 'i' : '');
}
// Linear-time matching (flow-match.js): a task glob is written by the agent and must not be able to hang the guard.
function matchAny(globs, relPath) { return (globs || []).some((g) => require('./flow-match').globMatch(g, relPath)); }
const TEST_RE = /(^|\/)(_tests?|__tests__|__mocks__|__fixtures__|fixtures|tests?|e2e|spec)\/|\.(test|spec|journey|e2e)\.[cm]?[jt]sx?$|(^|\/)(test-?utils|setup-?tests)\.[cm]?[jt]sx?$/i;
function isTestFile(relPath) { return TEST_RE.test(relPath); }
/** A code task planned with no test: "noTest": "<why>" in tasks.json and plan.json (the plan page shows the reason). */
const noTest = (t) => !!t && typeof t.noTest === 'string' && t.noTest.trim().length > 0;
/** Is the task past "test first"? Its test ran red, or it was planned with no test. */
const testFirst = (t) => !!t && (!!t.redSeen || noTest(t));
function taskOf(state, relPath) { return (state.tasks || []).find((t) => matchAny(t.files, relPath) || matchAny(t.tests, relPath)); }
function currentTask(state) { return (state.tasks || []).find((t) => t.id === state.current) || null; }

function detectConfig(dir) {
  const pkg = readJson(dir + '/package.json', {});
  const scripts = pkg.scripts || {};
  const has = (f) => fs.existsSync(dir + '/' + f);
  const cfg = {}; // timeoutSec: the config's, when set; else the system sets the limit (flow-loose-checks.js limit)
  if (scripts.test) cfg.test = 'npm test';
  if (scripts.typecheck) cfg.typecheck = 'npm run typecheck'; else if (has('tsconfig.json')) cfg.typecheck = 'npx --no-install tsc --noEmit';
  if (scripts.lint) cfg.lint = 'npm run lint';
  else if (['eslint.config.js', 'eslint.config.mjs', 'eslint.config.cjs', '.eslintrc', '.eslintrc.js', '.eslintrc.json', '.eslintrc.cjs'].some(has)) cfg.lint = 'npx --no-install eslint .';
  return cfg;
}
/** Commands from agentio.config.json (null or empty = not set). The user's .flow/config.json still wins. */
function repoCommands(dir) {
  const c = (readJson(dir + '/agentio.config.json', {}) || {}).commands;
  const out = {};
  if (c && typeof c === 'object') for (const k of ['test', 'typecheck', 'lint', 'testFile', 'testChanged', 'e2e', 'format']) if (typeof c[k] === 'string' && c[k].trim()) out[k] = c[k];
  if (c && Number(c.timeoutSec) > 0) out.timeoutSec = Number(c.timeoutSec);
  return out;
}
function readConfig(dir) { return Object.assign(detectConfig(dir), repoCommands(dir), readJson(flowDir(dir) + '/config.json', {})); }

function run(cmd, dir, timeoutSec) {
  const env = Object.assign({}, process.env, { CI: '1', FLOW_HOOK: '1' }); delete env.NODE_TEST_CONTEXT; // a hook started from inside a test run must still run the project's tests
  const t0 = Date.now();
  const r = cp.spawnSync(cmd, { cwd: dir, shell: true, encoding: 'utf8', timeout: (timeoutSec || 240) * 1000, env, maxBuffer: 32 * 1024 * 1024, detached: process.platform !== 'win32' }); // detached: the shell leads its own process group
  const out = ((r.stdout || '') + (r.stderr || '')).trim();
  const timedOut = !!(r.error && r.error.code === 'ETIMEDOUT'); if (r.error) require('./flow-loose-checks').killTree(r.pid, t0); // cut (time, or too much output): only the shell was killed
  return { cmd, ok: r.status === 0 && !timedOut, code: r.status, timedOut, out, ms: Date.now() - t0 };
}
const tail = (text, lines) => String(text).split(/\r?\n/).slice(-lines).join('\n');

/** Runs test, typecheck, lint, then e2e (the real-app check, optional). A missing command is listed as "not run", never as passed. */
function runChecks(dir, opts) {
  const cfg = readConfig(dir);
  // While building and simplifying (quick), a stop runs only the tests the change touches (testChanged); verify runs the full set.
  // The owner's switch flow.localTests "own" (flow-own.js; opts.own: the flow's state): the flow's own tests instead of the test command.
  const own = opts && opts.own ? require('./flow-own').plan(dir, cfg, opts.own) : null; const narrowed = !!own && !own.full;
  const changedOnly = !narrowed && !!(opts && opts.changed && cfg.testChanged); if (changedOnly) cfg.test = cfg.testChanged;
  if (own && own.cmd) cfg.test = own.cmd;
  const results = []; const notRun = [];
  for (const key of ['test', 'typecheck', 'lint', 'e2e']) {
    if (key === 'test' && own && own.none) continue; // nothing to run: its own result (none below), not "no command"
    if (!cfg[key]) { notRun.push(key); continue; }
    results.push(Object.assign({ key }, require('./flow-loose-checks').timed(dir, cfg, cfg[key], null, opts && opts.room))); // the time limit, a timed-out run once more; room: the Stop hook's
  }
  const empty = !!own && !!own.none; const green = !empty && results.length > 0 && results.every((r) => r.ok);
  // none: the flow has no test file of its own and nothing else is red. Not green, not red; the flow goes on (flow-own.js mark, noneOk).
  return { green, none: empty && results.every((r) => r.ok), ownLine: own ? own.line : '', results, notRun, changedOnly, rises: require('./flow-loose-checks').after(dir, cfg, green && !changedOnly && !narrowed, results) };
}
function walkFiles(base, relDir, acc) {
  let entries = []; try { entries = fs.readdirSync(base + (relDir ? '/' + relDir : ''), { withFileTypes: true }); } catch (e) { return acc; }
  for (const e of entries) {
    if (['node_modules', '.git', '.flow', 'dist', 'build', 'coverage'].includes(e.name)) continue;
    const r = relDir ? relDir + '/' + e.name : e.name;
    if (e.isDirectory()) walkFiles(base, r, acc); else acc.push(r);
  }
  return acc;
}
/** A fingerprint of the project files, .flow/ excluded (and the folders in skip, relative to dir): flow-tree.js, which runs git so that no
 *  git setting of the agent's (external diff, textconv, assume-unchanged, skip-worktree, replace refs, fsmonitor) can hide a change. */
function treeHash(dir, skip) { return require('./flow-tree').treeHash(dir, skip); }
function writeVerify(dir, checks) {
  const lines = ['# VERIFY', '', 'RESULT: ' + (checks.green ? 'GREEN' : checks.none ? 'NOT VERIFIED LOCALLY' : 'RED'), 'When: ' + new Date().toISOString(), ''].concat(checks.ownLine ? [checks.ownLine, ''] : []);
  for (const r of checks.results) lines.push('## ' + r.key + ': ' + (r.ok ? 'pass' : r.timedOut ? 'TIMED OUT' : 'FAIL (exit ' + r.code + ')'), '`' + r.cmd + '`', '```', tail(r.out, 30), '```', '');
  // e2e not run is said in these words: the explain page must then name it under "not verified" (build-page.js).
  if (checks.notRun.length) lines.push('## Not run', checks.notRun.map((k) => (k === 'e2e' ? '- e2e: not run (no command). Set commands.e2e in agentio.config.json to check the real app' : '- ' + k + ': no command found. Set it in .flow/config.json')).join('\n'), '');
  if (checks.formatted) lines.push('## Format', checks.formatted, '');
  // Notes on readable new code, never red (flow-readable.js).
  if (checks.readable) lines.push(require('./flow-readable').section(checks.readable));
  fs.mkdirSync(flowDir(dir), { recursive: true });
  fs.writeFileSync(flowDir(dir) + '/VERIFY.md', lines.join('\n'));
}
function stepList(state) {
  const i = state.phases.indexOf(state.phase);
  return state.phases.map((p, k) => (k + 1) + ' ' + LABEL[p] + (k < i ? ' ✅' : k === i ? ' (Current)' : '')).join('\n');
}
/** What the flow is waiting for from the user right now, or null. */
/** Project files a guard kept out of scope (outside the task, or in no task of the plan after the review). Never left as a follow-up
 *  (owner's rule): the result stop lists them as `/flow add <file>` lines and the ok is refused until each is added or dropped. */
// A kept file that joined a task another way (STATE extra, a replan) is no longer waiting.
const needAdd = (state) => (state && Array.isArray(state.needAdd) ? state.needAdd.filter((f) => !taskOf(state, f)) : []);
const addLines = (state) => needAdd(state).map((f) => '/flow add ' + f);
/** Never kept to add: the safety list of the loose way (secrets, git, CI, the kit, the installer, the owner's switches) and .flow/. */
const SAFETY_FILES = /^(\.git|\.claude)(\/|$)|(^|\/)agentio\.config\.json$|^install\.js$|(^|\/)(\.github|\.husky|\.circleci)(\/|$)|(^|\/)\.gitlab-ci\.yml$|(^|\/)\.env(?!\.(example|sample|template|dist)$)(\.[\w.-]+)?$/i;
const NEVER_ADD = { test: (r) => SAFETY_FILES.test(r) || /^\.flow(\/|$)/i.test(r) };
// The one list of files whose pull request only the owner merges (issue 125): the safety list, the files that decide what checks the
// work, the merge and board scripts, and this list's own source. STATE ship leaves auto-merge off for them, and the auto-merge Action
// skips them: both read this. Not .claude/: it is the installed copy every kit change refreshes beside its sources, and CI fails a copy
// that does not match them (test/home-install.test.js), so it merges with the reviewed sources.
const OWNER_CHECKS = /^(run-tests\.js|src\/scripts\/test-map\.js|src\/scripts\/board\/.+|src\/workflow\/hooks\/flow-lib\.js)$/;
const ownerMerges = (f) => (SAFETY_FILES.test(f) && !/^\.claude\//.test(f)) || OWNER_CHECKS.test(f);
const ADD_MAX = 10; // more kept files than this is a plan problem, not a list for the user to click through
/** A name the user can type as one `/flow add` word, inside the project, not on the safety list. */
const addable = (rel) => typeof rel === 'string' && rel.length <= 200 && /^[\w@+.-]+(\/[\w@+.-]+)*$/.test(rel) && !rel.split('/').includes('..') && !NEVER_ADD.test(rel);
/** Keeps a blocked file to add, in the state as saved now (a guard blocks after this, so nothing else saves it). Once per file, at
 *  most ADD_MAX. True when it is kept (now or before). */
function askAdd(dir, rel) {
  const s = readState(dir);
  if (!addable(rel) || !isOn(s)) return false;
  if (needAdd(s).includes(rel)) return true;
  if (needAdd(s).length >= ADD_MAX) return false;
  s.needAdd = needAdd(s).concat(rel);
  writeState(dir, s);
  return true;
}
/** Files added from the kept list (`{ file, at }`): the result ok waits until each changed after its add, or the user drops it. */
const toFinish = (state) => (state && Array.isArray(state.toFinish) ? state.toFinish : []);
function unfinished(dir, state) {
  return toFinish(state).filter((x) => { try { return fs.statSync(path.join(dir, x.file)).mtimeMs <= Date.parse(x.at); } catch (e) { return true; } }).map((x) => x.file);
}
/** The plan that waits for its ok: 'plan', 'changed plan' (a ready replan, flow-replan.js) or null. */
const planWaits = (state) => (state.phase === 'plan' && !state.approvals.plan ? 'plan' : state.replan && state.replan.ready && !state.approvals.plan ? 'changed plan' : null);
/** Auto mode (flow-mode.js): the user picked it, so the agent approves the plan itself (STATE auto-ok, flow-approve.js). */
const autoMode = (state) => require('./flow-mode').mode(state) === 'auto';
/** The user's own stop (plan or explain) when it waits, as a line, else null. Stops come before an agent's question.
 *  In auto mode the plan and the result are no stop for the user (autoStop says what the agent does there); any: the stop in any
 *  mode, for the user's own bare ok, which still approves it. */
function stopWaiting(state, any) {
  // A changed plan (a replan) is the user's stop in auto mode too: plan changes only come from the user's words, so only their own ok
  // approves it.
  const plan = any || !autoMode(state) || planWaits(state) === 'changed plan' ? planWaits(state) : null;
  if (plan) return 'approve the ' + plan + ' ' + (plan === 'plan' ? 'page ' : '') + '(.flow/plan.html). Reply /flow ok, or say what to change.' + (plan !== 'plan' && autoMode(state) ? ' Auto mode too: only the user\'s own /flow ok approves a changed plan.' : '');
  if (state.phase === 'explain' && !state.approvals.explain && (any || !autoMode(state))) return (needAdd(state).length ? 'first add the files the work was blocked on, each as its own message: ' + addLines(state).join(' · ') + ' (or /flow drop <file>). Then ' : '') + (toFinish(state).length ? 'the added files are finished before the ok (' + toFinish(state).map((x) => x.file).join(', ') + '; or /flow drop <file>). ' : '') + 'check the explain page (.flow/explain.html). Reply /flow ok, or say what is wrong.';
  return null;
}
/** In auto mode at the plan or the result stop: the agent's own step there, naming STATE auto-ok (auto-stop too at the result), else null. */
function autoStop(state) {
  if (autoMode(state) && state.phase === 'explain' && !state.approvals.explain) return 'Auto mode (the user\'s pick): the result waits for no one. Once the explain page is built, the last full run is GREEN and the review passed, close the flow yourself: run STATE auto-ok. If it refuses: fix what it names and run it again (up to 2 retries), then try another way; still failing: run STATE auto-stop "<why>" and post its CRITICAL line in the chat. Never ship a problem.';
  const plan = autoMode(state) ? planWaits(state) : null;
  if (plan !== 'plan') return null; // a changed plan is the user's stop (stopWaiting), never auto-ok's
  return 'Auto mode (the user\'s pick): the ' + plan + ' waits for no one. Once a fresh critic signed this exact plan (.flow/PLAN-CRITIC.md) and .flow/plan.html is built from it, approve it yourself: run STATE auto-ok. Never approve it unsigned; a critic blocker: fix and have it re-signed (up to 2 retries), then try another way.';
}
function waiting(state, any) {
  const stop = stopWaiting(state, any);
  if (stop) return stop;
  if (state.needYou) return state.needYou;
  if (state.phase === 'questions' && state.asked && !state.answered) return 'answer the questions page (.flow/questions.html). Paste the copied line here.';
  return null;
}
/** Fingerprint of the plan the user sees and the task list the guard enforces. */
function planHash(dir) {
  const h = require('crypto').createHash('sha1');
  for (const f of ['plan.json', 'tasks.json']) { try { h.update(f + '\n' + fs.readFileSync(flowDir(dir) + '/' + f, 'utf8')); } catch (e) { h.update(f + ' missing'); } }
  return h.digest('hex');
}
/** One message for a damaged state file, the same from every hook and from a home. */
function damaged(dir, name, inHome) {
  return "the flow state of " + name + " is damaged (" + statePath(dir) + "), so the hooks block changes there. Only the user can clear it: tell them to type /flow reset" + (inHome ? " " + name : "") + " (or fix or delete that file). You cannot clear it yourself.";
}
/** The words that approve when they are the whole message (any case, a final "." or "!"); workflow/INSTALL.md lists the same, a
 *  test keeps the two equal. APPROVAL_NAMED: the words that may come before a project name in a home ("ok a"). */
const APPROVAL_WORDS = ['ok', 'okay', 'yes', 'yep', 'lgtm', 'approve', 'approved', 'i approve', 'ok i approve', 'ok, i approve', 'ok approved', 'אוקיי', 'אוקי', 'כן', 'מאשר', 'מאושר', 'כן מאשר'];
const APPROVAL_NAMED = ['ok', 'okay', 'yes', 'lgtm', 'approve', 'אוקיי', 'מאשר'];
const wordsRe = (words) => words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, (c) => '\\' + c).replace(/ /g, '\\s+')).join('|');
/** The one line every hook gives about a damaged state: the prompt's alarm, and the Stop's message to the user. */
const damagedLine = (dir, name, inHome) => '[flow] The ' + damaged(dir, name, inHome).replace(/^the /, '') + ' Tell the user in one line.';
/** The repo the running kit belongs to, from its hooks folder: <repo>/.claude/hooks installed, <repo>/src/workflow/hooks in the sources. */
const kitRoot = (hooks) => path.resolve(hooks, ...(path.basename(path.dirname(hooks)) === 'workflow' ? ['..', '..', '..'] : ['..', '..']));
/** A guard module: beside the hooks (.claude/hooks/independence.js) or in .claude/guards/ once installed, under guards/ in the
 *  kit's sources. */
function guard(name) {
  const at = [path.join(__dirname, name + '.js'), path.join(__dirname, '..', 'guards', name + '.js'), path.join(__dirname, '..', '..', 'guards', name + '.js')];
  return require(at.find((p) => fs.existsSync(p)) || at[2]);
}
/** The home's agentio.config.json when dir is one of its projects (projects/<name>), else null. */
function homeConfigOf(dir) {
  if (path.basename(path.dirname(path.resolve(dir))) !== 'projects') return null;
  const home = readJson(norm(path.resolve(dir, '..', '..')) + '/agentio.config.json', null);
  return home && home.home === true ? home : null;
}
/** One fallback rule for settings: a project's own value, else its home's (docs/decisions/0009). key: 'factory' (the whole object),
 *  'paths.<name>' (one path, e.g. paths.decisions), 'style.<name>' or 'flow.<name>' (a list of strings, e.g. flow.checkFiles; flow.generated: a list of objects; flow.agentUnlock, flow.helperPause and flow.supervisor: true or false, the owner's switches, on unless false). undefined when neither has it. */
function setting(dir, key) {
  const get = (c) => key.split('.').reduce((o, k) => (o && typeof o === 'object' && !Array.isArray(o) ? o[k] : undefined), c);
  const ok = (v) => (/^flow\.(agentUnlock|helperPause|supervisor)$/.test(key) ? typeof v === 'boolean' : key === 'factory' ?!!v && typeof v === 'object' && !Array.isArray(v) : /^(style|flow)\./.test(key) ? Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string' || (key === 'flow.generated' && !!x && typeof x === 'object')) : typeof v === 'string' && v.trim() !== ''); // flow.generated: [{ when, then }] (build-page.js)
  const own = get(readJson(dir + '/agentio.config.json', null) || {}); const sw = /^flow\.(agentUnlock|helperPause|supervisor)$/.test(key);
  if (ok(own)) return sw ? switchFloor(dir, key.slice(5), own) : own;
  if (key === 'factory') return undefined; // the home's factory switch and tracker never reach a project
  const home = get(homeConfigOf(dir) || {}); const v = ok(home) ? home : undefined; return sw ? switchFloor(dir, key.slice(5), v) : v;
}
/** The owner's switches (flow.agentUnlock, helperPause, supervisor) while a flow is open: one that was false when the flow opened
 *  (state.switches, STATE start) or false whenever a hook read it since stays false for the whole flow, so a git move (stash, reset,
 *  checkout) that drops the owner's uncommitted false cannot switch it on again mid-flow. Between flows the config is read as it is. */
function switchFloor(dir, name, live) {
  const s = readState(dir); if (!isOn(s)) return live;
  if (s.switches && s.switches[name] === false) return false;
  const f = stateHome() + '/switches-' + require('crypto').createHash('sha1').update(lower(norm(path.resolve(dir)))).digest('hex').slice(0, 16) + '.json';
  const j = readJson(f, null); const seen = j && j.started === s.started && Array.isArray(j.off) ? j.off : [];
  if (live === false && !seen.includes(name)) { try { fs.mkdirSync(stateHome(), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ started: s.started, off: seen.concat(name) })); } catch (e) { /* the state copy still holds */ } }
  return live === false || seen.includes(name) ? false : live;
}
/** STATE start: the owner's switches that are false as the flow opens (kept in the state; switchFloor above). */
const switchesAt = (dir) => { const o = {}; for (const n of ['agentUnlock', 'helperPause', 'supervisor']) if (setting(dir, 'flow.' + n) === false) o[n] = false; return o; };
/** The "factory" settings of a project: its own agentio.config.json only, never the home's. {} when none. */
function factoryConfig(dir) { return setting(dir, 'factory') || {}; }
/** The factory's cards folder (relative), when the factory is on: the agent edits cards in every phase, like .flow/; null when off. */
function cardsDir(dir) {
  const f = factoryConfig(dir); if (f.enabled !== true) return null;
  const d = norm(typeof f.cardsDir === 'string' && f.cardsDir.trim() ? f.cardsDir.trim() : 'backlog').replace(/^\.\//, '').replace(/\/+$/, '');
  return /^\/|^[A-Za-z]:|(^|\/)\.\.(\/|$)|^\.flow(\/|$)|^\.claude(\/|$)|^\.?$/.test(d) ? null : d;
}
/** The factory's library (installed .claude/factory/, or factory/ in the kit's sources); null when this kit has none. */
function factory() {
  const at = [path.join(__dirname, '..', 'factory', 'lib.js'), path.join(__dirname, '..', '..', 'factory', 'lib.js')].find((p) => fs.existsSync(p));
  return at ? require(at) : null;
}
/** The page builder's files in skills/flow/: live kit code, protected and tamper-checked like the hooks. */
const PAGE_FILES = ['build-page.js', 'modules-svg.js', 'overview-template.html', 'parts/build.js', 'parts/change-picture.js', 'parts/fonts/Geist-Variable.woff2', 'parts/fonts/OFL.txt', 'parts/index.js', 'parts/interview-chat.js', 'parts/interview-he.json', 'parts/interview-live-script.js', 'parts/interview-live.css', 'parts/interview-live.js', 'parts/interview-script.js', 'parts/interview-view.js', 'parts/interview.js', 'parts/look.css', 'parts/page.js', 'parts/plan-rules.js', 'parts/plan.js', 'parts/result-items.js', 'parts/result.js', 'parts/svg-check.js', 'parts/validate.js']; // every file the page builder loads: a new parts file is listed here (a test compares the list with the folder)
/** The repo's module map (paths.modules, default modules.json), relative and lower-cased: editable in every phase, out of the seals. */
function modulesRel(dir) { const p = ((readJson(dir + '/agentio.config.json', {}) || {}).paths || {}).modules; return lower(norm(typeof p === 'string' && p.trim() ? p.trim() : 'modules.json').replace(/^\.\//, '')); }
function readStdin() { try { return JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch (e) { return {}; } }

module.exports = { kitRoot, topDir, worktreeOf, PAGE_FILES, modulesRel, CLOSE_RULE, closeProblem, setting, switchesAt, factoryConfig, cardsDir, factory, APPROVAL_WORDS, APPROVAL_NAMED, wordsRe, guard, damaged, damagedLine, real, stateHome, mirrorPath, planHash, isType, walkFiles, TYPES, LABEL, PROOF_PHASES, quick, FIX_ROUNDS, REVIEW_ROUNDS, norm, lower, clean, projectDir, flowDir, statePath, readJson, readState, writeState, isOn, rel, globToRe, matchAny, isTestFile, noTest, testFirst, taskOf, currentTask, readConfig, detectConfig, run, tail, runChecks, treeHash, writeVerify, stepList, waiting, stopWaiting, autoStop, readStdin, nocase, keyLower, needAdd, addLines, askAdd, addable, NEVER_ADD, SAFETY_FILES, ownerMerges, toFinish, unfinished, home: () => norm(os.homedir()) };
