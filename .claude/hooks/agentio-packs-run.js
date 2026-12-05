#!/usr/bin/env node
'use strict';
// Runs one merged project hook (a home's project pack, decision 0017), and skips it only when the event is CLEARLY about something else:
//   node agentio-packs-run.js <project> '<command>'      (the command line install.js --home writes into the settings)
// Fail closed: a project's hooks are often safety rules, so when unsure they run. Skipped (exit 0, nothing said) only when:
//   a tool event: every path is read (tool-input paths, the path words of a shell command with no $, `, ~ or glob) and none is inside
//   projects/<project>; with no path at all (a tool without one, a command like `npm test`), the session cwd is inside the home but
//   neither its root nor the project (cwd inside the project, outside the home, or missing: the hook runs);
//   any other event (prompt, stop, session start …): the session cwd is inside another project, or, at the home, the active flow is
//   another project. Several flows open and none picked, no flow open at the home, an unreadable payload: the hook runs.
// When it runs: from the project folder with CLAUDE_PROJECT_DIR set to it, the same stdin, its stdout, stderr and exit code (2 still
// blocks). Payload paths may use either slash; Windows (drive-letter) paths compare without case.
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const norm = (p) => String(p).replace(/\\/g, '/');
const isAbs = (p) => /^([A-Za-z]:)?\//.test(p);
const drive = (p) => /^[A-Za-z]:\//.test(p);
/** An absolute, normalised path with "/" (a relative one taken from base). */
function abs(p, base) { const n = norm(p); const a = isAbs(n) ? n : norm(base || '') + '/' + n; const d = drive(a) ? a.slice(0, 2) : ''; return d + path.posix.normalize(a.slice(d.length)).replace(/\/+$/, ''); }
function inside(dir, p) { const a = drive(dir) ? dir.toLowerCase() : dir; const b = drive(p) ? p.toLowerCase() : p; return b === a || b.startsWith(a + '/'); }
const same = (a, b) => (drive(a) ? a.toLowerCase() : a) === (drive(b) ? b.toLowerCase() : b);
const PATH_KEYS = ['file_path', 'path', 'notebook_path', 'cwd', 'directory'];
/** The words of a shell command that may be paths: unquoted, split on spaces, operators and redirections. */
const words = (cmd) => String(cmd || '').replace(/["']/g, ' ').split(/[\s;|&<>()=]+/).filter((w) => w && !w.startsWith('-') && /[\/\\.]/.test(w));
/** Whether the merged hook of projects/<p> runs for this payload: false only when the event is clearly about something else. */
function inScope(home, p, payload) {
  home = abs(home); const proj = home + '/projects/' + p; const cwd = payload && typeof payload.cwd === 'string' && payload.cwd ? abs(payload.cwd) : null;
  if (!cwd || !inside(home, cwd) || inside(proj, cwd)) return true; // no cwd, outside the home, or in the project: run
  const other = cwd.slice(home.length + 1).match(/^projects\/([^/]+)/); // the session is in another project's folder
  const ti = payload.tool_input;
  if (ti && typeof ti === 'object') {
    const paths = PATH_KEYS.filter((k) => typeof ti[k] === 'string' && ti[k]).map((k) => ti[k]);
    const cmd = typeof ti.command === 'string' ? ti.command : null;
    if (cmd !== null && /[$`~*?]/.test(cmd)) return true; // a path built at run time: cannot be read
    if (cmd !== null) paths.push(...words(cmd));
    if (paths.some((x) => inside(proj, abs(x, cwd)))) return true;
    if (!paths.length) return same(cwd, home); // no path at all: where the session is decides; the home root is unsure
    return false; // every path read, none in the project
  }
  if (other) return false;
  try { const H = require('./flow-home'); const a = H.activeProject(home, cwd); return !a || same(abs(a), home) || inside(proj, abs(a)); } catch (e) { return true; }
}
module.exports = { inScope, abs, words };

if (require.main === module) {
  const [p, cmd] = process.argv.slice(2);
  if (!p || typeof cmd !== 'string') { console.error('Usage: node agentio-packs-run.js <project> <command>'); process.exit(1); }
  const home = process.env.CLAUDE_PROJECT_DIR || path.resolve(__dirname, '..', '..');
  let raw = ''; try { raw = fs.readFileSync(0, 'utf8'); } catch (e) { /* no stdin */ }
  let payload = null; try { payload = JSON.parse(raw); } catch (e) { payload = null; }
  if (payload && !inScope(home, p, payload)) process.exit(0); // an unreadable payload runs the hook (fail closed)
  const dir = path.join(home, 'projects', p);
  const r = cp.spawnSync(cmd, { cwd: dir, input: raw, shell: process.platform === 'win32' ? 'bash' : '/bin/sh', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: dir }), encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (r.stdout) process.stdout.write(r.stdout); if (r.stderr) process.stderr.write(r.stderr);
  if (r.error) { console.error('agentio-packs-run: ' + r.error.message); process.exit(1); }
  process.exit(r.status === null ? 1 : r.status);
}
