'use strict';
// The kit's hooks, its launcher and its state command, run inside the test process instead of in a node process each: a node start
// costs about 80 ms on Linux and several times that on Windows, and the tests make thousands of them.
//   spawnSync(process.execPath, [file, ...args], { input, encoding: 'utf8', env, cwd })
// takes what child_process.spawnSync takes and gives the same answer ({ status, stdout, stderr }). The call sees what a process of its
// own would see: fresh kit modules (their per-run caches, and whatever they read when they load), its own environment, folder and
// uptime. The test process gets its own back when the call ends.
// A real process is started, as before:
//   - for any other file, command or option (only the five ENTRIES below run here);
//   - when AGENTIO_TEST_SPAWN=1 (the whole run, or one test file that sets it at its top, with the reason);
//   - when an installed kit is under test (AGENTIO_TEST_HOOKS / AGENTIO_TEST_LAUNCH; test/installed/).
// What a call here cannot give, so a test file that depends on it sets AGENTIO_TEST_SPAWN=1:
//   - the node start itself: a test that times a hook call (the product's time budgets) must pay it;
//   - the end of the process: a process the hook leaves running (detached) is an orphan after a real hook, here it stays this
//     process's child, and a finished one is alive to process.kill(pid, 0) until the event loop runs. Such a start is refused below.
// workflow/hooks/test/inproc.test.js runs every entry both ways and compares the answers. Not a test file: it has no tests of its own.
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
/** stdin as the hooks read it (flow-lib.js readStdin): JSON, or {} when it is empty or does not parse. */
const stdin = (text) => { try { return JSON.parse(text || '{}'); } catch (e) { return {}; } };
/** What each file does when it is run as a command (its own last lines), as (module, args, input text, io) => exit code;
 *  undefined: not something to run here. The keys are repo paths (scripts/test-map.js reads them as this file's modules). */
const ENTRIES = {
  'src/workflow/hooks/flow-guard.js': (m, args, input, io) => { const r = m.run(stdin(input)); if (r.block) { io.err(r.block); return 2; } return 0; },
  'src/workflow/hooks/flow-turn.js': (m, args, input, io) => { io.out(m.run(stdin(input))); return 0; },
  'src/workflow/hooks/flow-proof.js': (m, args, input, io) => { const r = m.run(stdin(input)); io.err(r.err); if (!r.code && r.note) io.out(JSON.stringify({ systemMessage: r.note })); return r.code; },
  'src/workflow/hooks/flow-state.js': (m, args, input, io) => m.main(args, io) || 0,
  'src/guards/launch.js': (m, args, input, io) => {
    if (!m.EVENTS.includes(args[0])) return undefined; // no event name: the file's own usage line, from a real process
    const r = m.launch(args[0], stdin(input)); if (r.stdout) io.out(r.stdout); if (r.stderr) io.err(r.stderr); return r.code;
  },
};
const real = () => process.env.AGENTIO_TEST_SPAWN === '1' || !!process.env.AGENTIO_TEST_HOOKS || !!process.env.AGENTIO_TEST_LAUNCH;
const OPTIONS = ['input', 'encoding', 'env', 'cwd'];
/** The entry a spawnSync call names, when all of the call can be done here; else null. */
function entryOf(cmd, args, opts) {
  if (real() || cmd !== process.execPath || !Array.isArray(args) || typeof args[0] !== 'string') return null;
  const o = opts || {}; const rel = path.relative(ROOT, path.resolve(args[0])).replace(/\\/g, '/');
  if (!Object.prototype.hasOwnProperty.call(ENTRIES, rel) || o.encoding !== 'utf8' || Object.keys(o).some((k) => !OPTIONS.includes(k))) return null;
  if (o.input !== undefined && typeof o.input !== 'string') return null;
  if (o.cwd !== undefined) { try { if (!fs.statSync(o.cwd).isDirectory()) return null; } catch (e) { return null; } } // a folder that is not there: the real answer
  return rel;
}
/** A kit source file: under the repo, not a test's own file. */
const inKit = (file) => { const rel = path.relative(ROOT, file); return !rel.startsWith('..') && !path.isAbsolute(rel) && !/(^|[\\/])(test|node_modules)[\\/]/.test(rel); };
/** process.env made equal to env (a child's environment is the given one, whole; an undefined value is no variable). */
function setEnv(env) {
  for (const k of Object.keys(process.env)) if (env[k] === undefined) delete process.env[k];
  for (const k of Object.keys(env)) if (env[k] !== undefined && process.env[k] !== String(env[k])) process.env[k] = env[k];
}
/** fn() as a process of its own would run: the given environment and folder, an uptime that starts now, kit modules loaded new.
 *  All of it is put back after, also when fn throws. */
function alone(opts, fn) {
  const env = Object.assign({}, process.env); const cwd = process.cwd(); const uptime = process.uptime; const spawn = cp.spawn;
  const mine = {}; const kids = module.children.length; let left = null;
  if (opts.cwd) process.chdir(opts.cwd);
  for (const k of Object.keys(require.cache)) if (inKit(k)) { mine[k] = require.cache[k]; delete require.cache[k]; }
  try {
    if (opts.env) setEnv(opts.env);
    const t0 = process.hrtime.bigint(); process.uptime = () => Number(process.hrtime.bigint() - t0) / 1e9;
    cp.spawn = function (c, a, o) { if ([a, o].some((x) => x && !Array.isArray(x) && x.detached)) left = [c].concat(Array.isArray(a) ? a.slice(0, 2) : []).join(' '); return spawn.apply(this, arguments); };
    return fn();
  } finally {
    for (const k of Object.keys(require.cache)) if (inKit(k)) delete require.cache[k];
    Object.assign(require.cache, mine); module.children.length = kids; // the call's modules are not kept, by the cache or by this module
    cp.spawn = spawn; process.uptime = uptime; setEnv(env); process.chdir(cwd);
    if (left) throw new Error('test/inproc.js: the call left a process running (' + left + '). After a real hook it is an orphan; here it stays a child of the test. Set process.env.AGENTIO_TEST_SPAWN = \'1\' at the top of this test file, with the reason.');
  }
}
/** child_process.spawnSync, without the process when the call names one of ENTRIES (see the top of this file). */
function spawnSync(cmd, args, opts) {
  const rel = entryOf(cmd, args, opts); if (!rel) return cp.spawnSync(cmd, args, opts);
  const o = opts || {}; const res = { status: null, signal: null, stdout: '', stderr: '' };
  const io = { cwd: null, out: (t) => { res.stdout += t; }, err: (t) => { res.stderr += t; } };
  res.status = alone(o, () => {
    // An exception no one catches ends a node process with exit code 1 and the stack on stderr.
    try { io.cwd = process.cwd(); return ENTRIES[rel](require(path.join(ROOT, rel)), args.slice(1), o.input, io); } catch (e) { io.err(String((e && e.stack) || e) + '\n'); return 1; }
  });
  return res.status === undefined ? cp.spawnSync(cmd, args, opts) : res; // undefined: not a call for here (ENTRIES), nothing was done
}
module.exports = { spawnSync, alone, real, ENTRIES };
