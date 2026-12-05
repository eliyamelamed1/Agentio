#!/usr/bin/env node
'use strict';
// Runs one merged project hook (a home's project pack, decision 0017) only when the event concerns that project:
//   node agentio-packs-run.js <project> '<command>'      (the command line install.js --home writes into the settings)
// In scope: PreToolUse / PostToolUse (and any event with a tool_input): a file path of the tool input, or the shell command's cwd or
// one of its path words, is inside projects/<project>. Every other event (UserPromptSubmit, Stop, SessionStart …): the session cwd is
// inside projects/<project>, or the home's active flow is that project. Out of scope: exit 0, nothing said.
// In scope: the command runs from the project folder with CLAUDE_PROJECT_DIR set to it, gets the same stdin, and its stdout, stderr
// and exit code are the hook's (exit 2 still blocks). Payload paths may use either slash; Windows (drive-letter) paths compare without case.
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const norm = (p) => String(p).replace(/\\/g, '/');
const isAbs = (p) => /^([A-Za-z]:)?\//.test(p);
const drive = (p) => /^[A-Za-z]:\//.test(p);
/** An absolute, normalised path with "/" (a relative one taken from base). */
function abs(p, base) { const n = norm(p); const a = isAbs(n) ? n : norm(base || '') + '/' + n; const d = drive(a) ? a.slice(0, 2) : ''; return d + path.posix.normalize(a.slice(d.length)).replace(/\/+$/, ''); }
function inside(dir, p) { const a = drive(dir) ? dir.toLowerCase() : dir; const b = drive(p) ? p.toLowerCase() : p; return b === a || b.startsWith(a + '/'); }
const PATH_KEYS = ['file_path', 'path', 'notebook_path', 'cwd', 'directory'];
/** The words of a shell command that may be paths: unquoted, split on spaces, operators and redirections. */
const words = (cmd) => String(cmd || '').replace(/["']/g, ' ').split(/[\s;|&<>()=]+/).filter((w) => w && !w.startsWith('-') && /[\/\\.]/.test(w));
/** Whether a hook payload concerns projects/<p> of home. */
function inScope(home, p, payload) {
  home = abs(home); const proj = home + '/projects/' + p; const cwd = payload && payload.cwd ? abs(payload.cwd) : home;
  const ti = payload && payload.tool_input;
  if (ti && typeof ti === 'object') {
    const paths = PATH_KEYS.filter((k) => typeof ti[k] === 'string' && ti[k]).map((k) => ti[k]);
    if (typeof ti.command === 'string') { if (inside(proj, cwd)) return true; paths.push(...words(ti.command)); }
    else if (!paths.length) return inside(proj, cwd); // a tool with no path: where the session is
    return paths.some((x) => inside(proj, abs(x, cwd)));
  }
  if (inside(proj, cwd)) return true;
  try { const H = require('./flow-home'); const a = H.activeProject(home, cwd); return !!a && inside(proj, abs(a)); } catch (e) { return false; }
}
module.exports = { inScope, abs, words };

if (require.main === module) {
  const [p, cmd] = process.argv.slice(2);
  if (!p || typeof cmd !== 'string') { console.error('Usage: node agentio-packs-run.js <project> <command>'); process.exit(1); }
  const home = process.env.CLAUDE_PROJECT_DIR || path.resolve(__dirname, '..', '..');
  let raw = ''; try { raw = fs.readFileSync(0, 'utf8'); } catch (e) { /* no stdin */ }
  let payload = null; try { payload = JSON.parse(raw); } catch (e) { payload = null; }
  if (payload && !inScope(home, p, payload)) process.exit(0); // an unreadable payload runs the hook: the project's rule decides
  const dir = path.join(home, 'projects', p);
  const r = cp.spawnSync(cmd, { cwd: dir, input: raw, shell: process.platform === 'win32' ? 'bash' : '/bin/sh', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: dir }), encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (r.stdout) process.stdout.write(r.stdout); if (r.stderr) process.stderr.write(r.stderr);
  if (r.error) { console.error('agentio-packs-run: ' + r.error.message); process.exit(1); }
  process.exit(r.status === null ? 1 : r.status);
}
