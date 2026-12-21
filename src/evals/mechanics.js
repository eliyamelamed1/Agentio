'use strict';
// Level 1 mechanics: each case (evals/cases/mechanics/*.json, evals/CASES.md) is a list of steps driven through a REALLY installed kit:
// a fresh `node install.js <toy repo>` with a throwaway HOME, then hook payloads piped to the installed .claude/core/hook.js and commands
// run through the installed .claude/core/cli.js. Requiring this file points HOME at a throwaway folder, so nothing here ever reads or
// writes the real home.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..');
const norm = (p) => String(p).replace(/\\/g, '/');
const tmp = (p) => norm(fs.mkdtempSync(path.join(os.tmpdir(), p)));
const HOME = tmp('evalshome-'); process.env.HOME = HOME; process.env.USERPROFILE = HOME;
const cleanEnv = (extra) => { const env = Object.assign({}, process.env, { HOME, USERPROFILE: HOME }, extra || {}); delete env.CLAUDE_PROJECT_DIR; return env; };
const git = (dir, args) => cp.spawnSync('git', args, { cwd: dir, encoding: 'utf8' });

/** A key-shaped string, built here so no file of the kit holds one (the secrets rule would rightly block it). */
const SECRET = () => 'sk-' + 'ant-' + 'a1B2'.repeat(8);
const expand = (kit, text) => String(text || '').replace(/\{\{secret\}\}/g, SECRET);

/** A fresh repo install of kitRoot into a toy git repo: { root (the project), core (the installed core folder) }. */
function install(kitRoot) {
  const root = tmp('evalsrepo-'); fs.writeFileSync(root + '/package.json', JSON.stringify({ name: 'toy', scripts: { test: 'node -e 0' } }));
  git(root, ['init', '-q', '-b', 'work']); git(root, ['add', '-A']); git(root, ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init']);
  const r = cp.spawnSync(process.execPath, [path.join(kitRoot || ROOT, 'install.js'), root], { encoding: 'utf8', env: cleanEnv() });
  if (r.status !== 0) throw new Error('install failed: ' + (r.stderr + r.stdout).slice(0, 300));
  return { root, core: root + '/.claude/core' };
}
const res = (r) => ({ code: r.status === null ? 1 : r.status, out: r.stdout || '', err: r.stderr || '' });
/** One hook event with the JSON payload on stdin, as Claude Code sends it. */
const hook = (kit, event, payload) => res(cp.spawnSync(process.execPath, [kit.core + '/hook.js', event], { input: JSON.stringify(Object.assign({ cwd: kit.root }, payload)), encoding: 'utf8', env: cleanEnv({ CLAUDE_PROJECT_DIR: kit.root }) }));
const cli = (kit, args) => res(cp.spawnSync(process.execPath, [kit.core + '/cli.js'].concat(args), { cwd: kit.root, encoding: 'utf8', env: cleanEnv({ CLAUDE_PROJECT_DIR: kit.root }) }));

/** Runs one step; returns { r: { code, out, err }, what, dflt }. Steps: cli [args], say "<prompt>", write <file> + content, bash "<cmd>", file <f> + content. */
function act(kit, s) {
  if (s.cli) return { r: cli(kit, s.cli), what: 'cli ' + s.cli.join(' '), dflt: true };
  if (s.say !== undefined) return { r: hook(kit, 'UserPromptSubmit', { prompt: s.say }), what: 'say "' + s.say + '"' };
  if (s.write) return { r: hook(kit, 'PreToolUse', { tool_name: 'Write', tool_input: { file_path: path.join(kit.root, s.write), content: expand(kit, s.content) } }), what: 'write ' + s.write, dflt: true };
  if (s.bash) return { r: hook(kit, 'PreToolUse', { tool_name: 'Bash', tool_input: { command: expand(kit, s.bash) } }), what: 'bash ' + s.bash, dflt: true };
  if (s.file) { const f = kit.root + '/' + s.file; fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, expand(kit, s.content)); return { r: { code: 0, out: '', err: '' }, what: 'file ' + s.file }; }
  throw new Error('unknown step: ' + JSON.stringify(s).slice(0, 80));
}
/** What is wrong with one step's answer, or null. expect: blocked (a pattern on stderr; exit 2), allowed (exit 0), shows / hides
 *  (patterns on stdout). A cli, write or bash step without expect must be allowed. */
function judge(s, x) {
  const e = s.expect || (x.dflt ? { allowed: true } : {}); const r = x.r; const got = 'got exit ' + r.code + (r.err ? ': ' + r.err.trim().split('\n')[0].slice(0, 160) : '');
  if (e.blocked) { if (r.code !== 2) return 'expected blocked by /' + e.blocked + '/, ' + got; if (!new RegExp(e.blocked, 'im').test(r.err)) return 'expected blocked by /' + e.blocked + '/, blocked by: ' + r.err.trim().split('\n')[0].slice(0, 160); }
  if (e.allowed && r.code !== 0) return 'expected allowed, ' + got;
  if (e.shows && !new RegExp(e.shows, 'm').test(r.out)) return 'expected the text /' + e.shows + '/, shown: ' + (r.out.trim().slice(0, 200) || '(nothing)');
  if (e.hides && new RegExp(e.hides, 'm').test(r.out)) return 'expected no text /' + e.hides + '/, shown: ' + r.out.trim().slice(0, 200);
  return null;
}
/** One case on a freshly installed kit (kitRoot: the kit tree to install, default this one). { id, pass, message, source }. */
function runCase(c, kitRoot) {
  let kit; try { kit = install(kitRoot); } catch (e) { return { id: c.id, pass: false, message: 'install failed: ' + String(e.message).slice(0, 200), source: c.source }; }
  for (let i = 0; i < c.steps.length; i++) {
    let x; try { x = act(kit, c.steps[i]); } catch (e) { return { id: c.id, pass: false, message: 'step ' + (i + 1) + ': ' + String(e.message).slice(0, 200), source: c.source }; }
    const bad = judge(c.steps[i], x); if (bad) return { id: c.id, pass: false, message: 'step ' + (i + 1) + ' (' + x.what + '): ' + bad, source: c.source };
  }
  fs.rmSync(kit.root, { recursive: true, force: true });
  return { id: c.id, pass: true, message: c.promise || '', source: c.source };
}
function run(cases, kitRoot) { const out = cases.map((c) => runCase(c, kitRoot)); return { cases: out, pass: out.filter((c) => c.pass).length, total: out.length }; }

// ---- the case cache of one test run (AGENTIO_EVALS_CASE_CACHE=<dir>: run-tests.js sets it for its own run; never on for a user) ----
// A case's outcome is a function of what it runs on, so a PASSING case is reused when all of that is byte-identical: the tree a fresh
// install of kitRoot leaves (every file, the toy repo's .git too but its commit objects, refs, logs and index, which carry the clock; an
// install names no path of its own, so two copies of the same sources hash the same), the case, the code that drives it (this file and every module it requires), Node, and the environment but the
// per-process temp and home paths. Any changed byte of those misses. A failure is never stored. A case another process of the run is
// running right now is waited for (its lock file), not run twice.
const crypto = require('crypto');
const sha1 = (x) => crypto.createHash('sha1').update(x).digest('hex');
const GIT_CLOCK = new Set(['objects', 'logs', 'refs', 'index', 'ORIG_HEAD']);
const ENV_PER_PROCESS = new Set(['HOME', 'USERPROFILE', 'TMPDIR', 'TEMP', 'TMP', 'AGENTIO_OWN_TMP', 'AGENTIO_LOCK_DIR', 'AGENTIO_EVALS_CASE_CACHE', 'PWD', 'OLDPWD', 'SHLVL', '_']);
/** A hash of every file under root (path and bytes), sorted. */
function treeHash(root) {
  const h = crypto.createHash('sha1');
  (function walk(rel, inGit) {
    for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (inGit && GIT_CLOCK.has(e.name) && rel.endsWith('.git')) continue;
      const r = rel ? rel + '/' + e.name : e.name; const p = path.join(root, r);
      if (e.isDirectory()) walk(r, inGit || e.name === '.git'); else h.update(r + '\0' + (e.isSymbolicLink() ? 'link ' + fs.readlinkSync(p) : sha1(fs.readFileSync(p))) + '\n');
    }
  })('', false);
  return h.digest('hex');
}
/** What every case of this process shares: the driving code, Node, the environment, the explain fixture. Called before any install, so
 *  no installed module (K.install requires two) is in the walk: those are in the tree hash. */
function sharedKey(kitRoot) {
  const here = path.resolve(__dirname, '..', '..'); const seen = new Set();
  (function walk(m) { if (seen.has(m.filename)) return; seen.add(m.filename); for (const c of m.children) walk(c); })(module); // this file and all it requires
  const mods = Array.from(seen).filter((f) => fs.existsSync(f)).sort();
  const code = mods.map((f) => (f.startsWith(here + path.sep) ? path.relative(here, f) : f) + '\0' + sha1(fs.readFileSync(f))).join('\n');
  const env = Object.keys(process.env).filter((k) => !ENV_PER_PROCESS.has(k)).sort().map((k) => k + '=' + process.env[k]).join('\n');
  const fixture = 'none';
  return sha1([process.version, process.platform, process.arch, code, env, fixture].join('\n\0'));
}
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** The JSON stored in file, else compute() run here, stored when keep(value) (a failure never is): { value, hit }. While another process
 *  of the run computes the same file (its lock file), it is waited for, not computed twice; a lock older than staleMs is taken over. */
function onceShared(file, compute, keep, staleMs) {
  const lock = file + '.lock'; const hit = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; } };
  let mine = false;
  for (let waited = 0; ; waited += 200) {
    const got = hit(); if (got) return { value: got, hit: true };
    try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); mine = true; break; } catch (e) { /* another process computes it */ }
    let age = Infinity; try { age = Date.now() - fs.statSync(lock).mtimeMs; } catch (e) { continue; } // lock just gone: look again
    if (age > staleMs || waited > 2 * staleMs) break; // a stale lock: compute it here
    pause(200);
  }
  const drop = () => { if (mine) try { fs.rmSync(lock, { force: true }); } catch (e) { /* gone */ } };
  process.on('exit', drop);
  try {
    const value = compute();
    if (keep(value)) try { fs.writeFileSync(file + '.' + process.pid, JSON.stringify(value)); fs.renameSync(file + '.' + process.pid, file); } catch (e) { /* only a cache */ }
    return { value, hit: false };
  } finally { drop(); mine = false; process.removeListener('exit', drop); }
}
/** run() through the cache in dir: { cases, pass, total, shared: how many passing cases were reused }. */
function runShared(cases, kitRoot, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const base = sharedKey(kitRoot); const trees = {};
  const treeOf = (mode) => { if (!trees[mode]) { const kit = install(kitRoot); trees[mode] = treeHash(kit.root); fs.rmSync(kit.root, { recursive: true, force: true }); } return trees[mode]; };
  let shared = 0;
  const out = cases.map((c) => {
    const mode = c.mode === 'home' ? 'home' : 'repo'; const file = path.join(dir, sha1(base + '\0' + treeOf(mode) + '\0' + mode + '\0' + JSON.stringify(c)) + '.json');
    const got = onceShared(file, () => runCase(c, kitRoot), (r) => r.pass, 60000); if (got.hit) shared++; // a case takes seconds
    return got.value;
  });
  return { cases: out, pass: out.filter((c) => c.pass).length, total: out.length, shared };
}
module.exports = { run, runShared, onceShared, sharedKey, treeHash, runCase, judge, expand, HOME };
