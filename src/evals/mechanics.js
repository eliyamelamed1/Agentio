'use strict';
// Level 1 mechanics: each case (evals/cases/mechanics/*.json, evals/CASES.md) is a list of steps driven through a REALLY installed kit,
// with the same helpers the installed-kit tests use (test/installed/helper.js): a fresh `node install.js` per case with a throwaway
// HOME, then hook payloads to the installed launcher and commands to the installed flow-state.js. Requiring this file points HOME
// at a throwaway folder (the helper does), so nothing here ever reads or writes the real home.
const fs = require('fs'); const path = require('path');
const K = require(path.join(__dirname, '..', '..', 'test', 'installed', 'helper.js'));

/** A key-shaped string, built here so no file of the kit holds one (the secrets rule would rightly block it). */
const SECRET = () => 'sk-' + 'ant-' + 'a1B2'.repeat(8);
/** {{secret}} and {{sig:<role>:<class>}} (a signed review header with the current hash) in a step's content. */
function expand(kit, text) {
  return String(text || '').replace(/\{\{secret\}\}/g, SECRET).replace(/\{\{sig:([a-z-]+):([a-z]+)\}\}/g, (all, role, cls) => K.sig(role, cls, K.hashOf(kit, cls)));
}
const { png } = require(path.join(__dirname, '..', '..', 'test', 'fixtures', 'images.js')); // a real, decodable PNG (what flow-screens.js reads)
const agentOf = (s) => (s.agent ? { agent_id: s.agent, agent_type: s.agent.replace(/-\d+$/, '') } : {});
/** Runs one step; returns { r: { code, out, err }, what, checkByDefault }. */
function act(kit, s, kitRoot) {
  if (s.cli) return { r: K.cli(kit, ...s.cli), what: 'cli ' + s.cli.join(' '), dflt: true };
  if (s.say !== undefined) return { r: K.say(kit, s.say), what: 'say "' + s.say + '"' };
  if (s.write) return { r: K.write(kit, s.write, expand(kit, s.content), s.agent), what: 'write ' + s.write + (s.agent ? ' as ' + s.agent : ''), dflt: true };
  if (s.bash) return { r: K.bash(kit, s.bash, agentOf(s)), what: 'bash ' + s.bash + (s.agent ? ' as ' + s.agent : ''), dflt: true };
  if (s.spawn) return { r: K.pre(kit, 'Agent', Object.assign({ description: 'a task', prompt: 'do it' }, s.spawn)), what: 'spawn ' + (s.spawn.subagent_type || 'agent') + (s.spawn.model ? ' on ' + s.spawn.model : ''), dflt: true };
  if (s.stop) return { r: K.stop(kit), what: 'stop' };
  if (s.planReady) { const o = s.planReady === true ? {} : s.planReady; const r = K.planReady(kit, o.tasks, o); return { r: r || { code: 0, out: '', err: '' }, what: 'plan ready' + (o.critic === false ? ' (no critic)' : ''), dflt: true }; }
  if (s.explainPage) return { r: K.explainPage(kit, kitRoot), what: 'explain page', dflt: true };
  if (s.page) return { r: K.page(kit, s.page), what: 'page ' + s.page, dflt: true };
  if (s.file) { // a change no hook sees: the user's editor, or a command that hides what it writes
    const f = kit.proj + '/' + s.file; fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, expand(kit, s.content));
    return { r: { code: 0, out: '', err: '' }, what: 'file ' + s.file };
  }
  if (s.image) { // a screenshot file as a browser tool writes it: a decodable PNG of the given size
    const f = kit.proj + '/' + s.image; fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, png(s.size[0], s.size[1]));
    return { r: { code: 0, out: '', err: '' }, what: 'image ' + s.image };
  }
  if (s.config) { // the user's own edit of the project's agentio.config.json
    const f = kit.proj + '/agentio.config.json'; let c = {}; try { c = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { c = {}; }
    fs.writeFileSync(f, JSON.stringify(Object.assign(c, s.config), null, 2)); return { r: { code: 0, out: '', err: '' }, what: 'config' };
  }
  throw new Error('unknown step: ' + JSON.stringify(s).slice(0, 80));
}
/** What is wrong with one step's answer, or null. expect: blocked (a rule id), allowed, refused (a pattern on stderr), shows / hides
 *  (patterns on the text the agent is shown). A step without expect must be allowed when it is a cli, write, bash or page step. */
function judge(s, x) {
  const e = s.expect || (x.dflt ? { allowed: true } : {}); const r = x.r; const got = 'got exit ' + r.code + (r.err ? ': ' + r.err.trim().split('\n')[0].slice(0, 160) : '');
  if (e.blocked) { if (r.code !== 2) return 'expected blocked by ' + e.blocked + ', ' + got; if (!new RegExp('^\\[' + e.blocked + '\\]', 'm').test(r.err)) return 'expected blocked by ' + e.blocked + ', blocked by: ' + r.err.trim().split('\n')[0].slice(0, 160); }
  if (e.allowed && r.code !== 0) return 'expected allowed, ' + got;
  if (e.refused) { if (r.code !== 1) return 'expected refused, ' + got; if (!new RegExp(e.refused, 'm').test(r.err)) return 'expected refused with /' + e.refused + '/, refused with: ' + r.err.trim().slice(0, 200); }
  if (e.shows && !new RegExp(e.shows, 'm').test(r.out)) return 'expected the text /' + e.shows + '/, shown: ' + (r.out.trim().slice(0, 200) || '(nothing)');
  if (e.hides && new RegExp(e.hides, 'm').test(r.out)) return 'expected no text /' + e.hides + '/, shown: ' + r.out.trim().slice(0, 200);
  return null;
}
/** One case on a freshly installed kit (kitRoot: the kit tree to install, default this one). { id, pass, message, source }. */
function runCase(c, kitRoot) {
  let kit; try { kit = K.install(c.mode === 'home' ? 'home' : 'repo', kitRoot); } catch (e) { return { id: c.id, pass: false, message: 'install failed: ' + String(e.message).slice(0, 200), source: c.source }; }
  for (let i = 0; i < c.steps.length; i++) {
    let x; try { x = act(kit, c.steps[i], kitRoot); } catch (e) { return { id: c.id, pass: false, message: 'step ' + (i + 1) + ': ' + String(e.message).slice(0, 200), source: c.source }; }
    const bad = judge(c.steps[i], x); if (bad) return { id: c.id, pass: false, message: 'step ' + (i + 1) + ' (' + x.what + '): ' + bad, source: c.source };
  }
  fs.rmSync(kit.root, { recursive: true, force: true });
  return { id: c.id, pass: true, message: c.promise || '', source: c.source };
}
function run(cases, kitRoot) { const out = cases.map((c) => runCase(c, kitRoot)); return { cases: out, pass: out.filter((c) => c.pass).length, total: out.length }; }

// ---- the case cache of one test run (AGENTIO_EVALS_CASE_CACHE=<dir>: run-tests.js sets it for its own run; never on for a user) ----
// A case's outcome is a function of what it runs on, so a PASSING case is reused when all of that is byte-identical: the tree a fresh
// install of kitRoot leaves (every file, the toy repo's .git too but its commit objects, refs, logs and index, which carry the clock; an
// install names no path of its own, so two copies of the same sources hash the same), the kit's explain fixture (the one file a step reads
// from kitRoot itself), the case, the code that drives it (this file and every module it requires), Node, and the environment but the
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
  let fixture = 'none'; try { fixture = sha1(fs.readFileSync(path.join(kitRoot || K.ROOT, 'src', 'workflow', 'skills', 'flow', 'test', 'fixtures', 'explain.json'))); } catch (e) { /* no fixture */ }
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
  const treeOf = (mode) => { if (!trees[mode]) { const kit = K.install(mode, kitRoot); trees[mode] = treeHash(kit.root); fs.rmSync(kit.root, { recursive: true, force: true }); } return trees[mode]; };
  let shared = 0;
  const out = cases.map((c) => {
    const mode = c.mode === 'home' ? 'home' : 'repo'; const file = path.join(dir, sha1(base + '\0' + treeOf(mode) + '\0' + mode + '\0' + JSON.stringify(c)) + '.json');
    const got = onceShared(file, () => runCase(c, kitRoot), (r) => r.pass, 60000); if (got.hit) shared++; // a case takes seconds
    return got.value;
  });
  return { cases: out, pass: out.filter((c) => c.pass).length, total: out.length, shared };
}
module.exports = { run, runShared, onceShared, sharedKey, treeHash, runCase, judge, expand, HOME: K.HOME };
