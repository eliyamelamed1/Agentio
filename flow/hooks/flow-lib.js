'use strict';
// Shared code for the /flow hooks. Plain Node, no dependencies, works on Windows and Linux.
const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');

const TYPES = {
  feature: ['questions', 'plan', 'tests', 'build', 'verify', 'simplify', 'review', 'retro', 'explain'],
  bug: ['reproduce', 'tests', 'build', 'verify', 'review', 'retro', 'explain'],
  refactor: ['plan', 'tests', 'build', 'verify', 'review', 'retro', 'explain'],
  research: ['questions', 'work', 'review', 'retro', 'explain'],
};
const LABEL = { questions: 'Questions', reproduce: 'Reproduce', plan: 'Plan', tests: 'Tests first', build: 'Build', work: 'Work', verify: 'Verify', simplify: 'Simplify', review: 'Review', retro: 'Retro', explain: 'Explain' };
// Phases where the hook runs tests + typecheck + lint before the agent may stop.
const PROOF_PHASES = ['build', 'verify', 'simplify', 'review'];
const MAX_ROUNDS = 2;

const norm = (p) => String(p || '').replace(/\\/g, '/');
const lower = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
/** The project root: CLAUDE_PROJECT_DIR, else the nearest folder up from cwd that has .flow/state.json, else .git, else cwd. */
function projectDir(input) {
  if (process.env.CLAUDE_PROJECT_DIR) return norm(process.env.CLAUDE_PROJECT_DIR);
  const start = norm(path.resolve((input && input.cwd) || process.cwd()));
  for (const mark of ['/.flow/state.json', '/.git']) {
    let d = start;
    for (;;) { if (fs.existsSync(d + mark)) return d; const up = norm(path.dirname(d)); if (up === d) break; d = up; }
  }
  return start;
}
function flowDir(dir) { return dir + '/.flow'; }
// The real state lives outside the repo, in ~/.claude/flow-state/, so nothing written inside the repo can change an approval.
// .flow/state.json is a copy for reading.
function stateHome() { return norm(os.homedir()) + '/.claude/flow-state'; }
function statePath(dir) { return stateHome() + '/' + require('crypto').createHash('sha1').update(lower(norm(path.resolve(dir)))).digest('hex').slice(0, 16) + '.json'; }
function mirrorPath(dir) { return flowDir(dir) + '/state.json'; }
function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; } }
/** null when there is no state file; { corrupt: true } when it exists but does not parse (the hooks then block, not allow). */
function readState(dir) {
  let raw; try { raw = fs.readFileSync(statePath(dir), 'utf8'); } catch (e) { return null; }
  try { const s = JSON.parse(raw.replace(/^\uFEFF/, '')); return s && typeof s === 'object' && Array.isArray(s.phases) ? s : { corrupt: true }; } catch (e) { return { corrupt: true }; }
}
/** Write to a temp file, then rename: a crash never leaves half a state file. */
function writeState(dir, state) {
  fs.mkdirSync(stateHome(), { recursive: true });
  const file = statePath(dir); const text = JSON.stringify(Object.assign({ project: norm(path.resolve(dir)) }, state), null, 2);
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, text);
  try { fs.renameSync(tmp, file); } catch (e) { fs.copyFileSync(tmp, file); fs.rmSync(tmp, { force: true }); }
  try { fs.mkdirSync(flowDir(dir), { recursive: true }); fs.writeFileSync(mirrorPath(dir), text.replace(/^\{/, '{\n  "_note": "Copy for reading only. The hooks use ' + file + '",')); } catch (e) { /* the copy is only for reading */ }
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
  return new RegExp('^' + globBody(g) + (plain ? '(?:/.*)?' : '') + '$', process.platform === 'win32' ? 'i' : '');
}
function matchAny(globs, relPath) { return (globs || []).some((g) => globToRe(g).test(relPath)); }
const TEST_RE = /(^|\/)(_tests?|__tests__|__mocks__|__fixtures__|fixtures|tests?|e2e|spec)\/|\.(test|spec|journey|e2e)\.[cm]?[jt]sx?$|(^|\/)(test-?utils|setup-?tests)\.[cm]?[jt]sx?$/i;
function isTestFile(relPath) { return TEST_RE.test(relPath); }
function taskOf(state, relPath) { return (state.tasks || []).find((t) => matchAny(t.files, relPath) || matchAny(t.tests, relPath)); }
function currentTask(state) { return (state.tasks || []).find((t) => t.id === state.current) || null; }

function detectConfig(dir) {
  const pkg = readJson(dir + '/package.json', {});
  const scripts = pkg.scripts || {};
  const has = (f) => fs.existsSync(dir + '/' + f);
  const cfg = { timeoutSec: 240 };
  if (scripts.test) cfg.test = 'npm test';
  if (scripts.typecheck) cfg.typecheck = 'npm run typecheck'; else if (has('tsconfig.json')) cfg.typecheck = 'npx --no-install tsc --noEmit';
  if (scripts.lint) cfg.lint = 'npm run lint';
  else if (['eslint.config.js', 'eslint.config.mjs', 'eslint.config.cjs', '.eslintrc', '.eslintrc.js', '.eslintrc.json', '.eslintrc.cjs'].some(has)) cfg.lint = 'npx --no-install eslint .';
  return cfg;
}
function readConfig(dir) { return Object.assign(detectConfig(dir), readJson(flowDir(dir) + '/config.json', {})); }

function run(cmd, dir, timeoutSec) {
  const env = Object.assign({}, process.env, { CI: '1', FLOW_HOOK: '1' }); delete env.NODE_TEST_CONTEXT; // a hook started from inside a test run must still run the project's tests
  const r = cp.spawnSync(cmd, { cwd: dir, shell: true, encoding: 'utf8', timeout: (timeoutSec || 240) * 1000, env, maxBuffer: 32 * 1024 * 1024 });
  const out = ((r.stdout || '') + (r.stderr || '')).trim();
  const timedOut = !!(r.error && r.error.code === 'ETIMEDOUT');
  return { cmd, ok: r.status === 0 && !timedOut, code: r.status, timedOut, out };
}
const tail = (text, lines) => String(text).split(/\r?\n/).slice(-lines).join('\n');

/** Runs test, typecheck and lint. A missing command is listed as "not run", never as passed. */
function runChecks(dir) {
  const cfg = readConfig(dir);
  const results = []; const notRun = [];
  for (const key of ['test', 'typecheck', 'lint']) {
    if (!cfg[key]) { notRun.push(key); continue; }
    results.push(Object.assign({ key }, run(cfg[key], dir, cfg.timeoutSec)));
  }
  const green = results.length > 0 && results.every((r) => r.ok);
  return { green, results, notRun };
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
/** A fingerprint of the project files, .flow/ excluded. Git diffs plus size and time of untracked files; without git, every file. */
function treeHash(dir) {
  const h = require('crypto').createHash('sha1');
  const git = (args) => cp.spawnSync('git ' + args + ' -- . ":(exclude).flow"', { cwd: dir, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const diff = git('diff HEAD');
  const diff2 = diff.status === 0 ? diff : git('diff'); // a repo with no commit yet
  const others = git('ls-files -o --exclude-standard');
  if (diff2.status === 0 && others.status === 0) {
    h.update(diff2.stdout);
    for (const f of others.stdout.split(/\r?\n/).filter(Boolean)) { try { const st = fs.statSync(dir + '/' + f); h.update(f + ':' + st.size + ':' + st.mtimeMs + '\n'); } catch (e) { /* gone */ } }
    return h.digest('hex');
  }
  for (const f of walkFiles(dir, '', []).sort()) { try { const st = fs.statSync(dir + '/' + f); h.update(f + ':' + st.size + ':' + st.mtimeMs + '\n'); } catch (e) { /* gone */ } }
  return h.digest('hex');
}
function writeVerify(dir, checks) {
  const lines = ['# VERIFY', '', 'RESULT: ' + (checks.green ? 'GREEN' : 'RED'), 'When: ' + new Date().toISOString(), ''];
  for (const r of checks.results) lines.push('## ' + r.key + ': ' + (r.ok ? 'pass' : r.timedOut ? 'TIMED OUT' : 'FAIL (exit ' + r.code + ')'), '`' + r.cmd + '`', '```', tail(r.out, 30), '```', '');
  if (checks.notRun.length) lines.push('## Not run', checks.notRun.map((k) => '- ' + k + ': no command found. Set it in .flow/config.json').join('\n'), '');
  fs.mkdirSync(flowDir(dir), { recursive: true });
  fs.writeFileSync(flowDir(dir) + '/VERIFY.md', lines.join('\n'));
}
function stepList(state) {
  const i = state.phases.indexOf(state.phase);
  return state.phases.map((p, k) => (k + 1) + '. ' + LABEL[p] + (k < i ? ' ✅' : k === i ? ' (Current)' : '')).join('\n');
}
/** What the flow is waiting for from the user right now, or null. */
function waiting(state) {
  if (state.phase === 'plan' && !state.approvals.plan) return 'approve the plan page (.flow/plan.html). Reply /flow ok, or say what to change.';
  if (state.phase === 'explain' && !state.approvals.explain) return 'check the explain page (.flow/explain.html). Reply /flow ok, or say what is wrong.';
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
function readStdin() { try { return JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch (e) { return {}; } }

module.exports = { stateHome, mirrorPath, planHash, isType, walkFiles, TYPES, LABEL, PROOF_PHASES, MAX_ROUNDS, norm, lower, projectDir, flowDir, statePath, readJson, readState, writeState, isOn, rel, globToRe, matchAny, isTestFile, taskOf, currentTask, readConfig, detectConfig, run, tail, runChecks, treeHash, writeVerify, stepList, waiting, readStdin, home: () => norm(os.homedir()) };
