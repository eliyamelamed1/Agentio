#!/usr/bin/env node
'use strict';
// Runs one merged project hook (a home's project pack, decision 0017):
//   node agentio-packs-run.js <project> '<command>'      (the command line install.js --home writes into the settings)
// Fail closed: a project's hooks are often safety rules. The event is read as one of three:
//   yes     clearly about the project: a path is inside projects/<project>, the session cwd is, or the home's active flow is the project.
//           The command runs and its stdout, stderr and exit code are the hook's.
//   no      clearly about something else: every path was read and none is inside projects/<project> nor holds it (rm -rf projects/,
//           git clean ., rm -rf .. hold it); with no path at all, the session cwd is inside the home but not its root; or (prompt, stop,
//           session start) the session is in another project, or another project's flow is the active one. Exit 0, nothing said.
//   unsure  anything else: a path that holds the project, a command whose paths cannot be read ($, `, ~, globs, cd/pushd/popd/
//           Set-Location, -C, glued flags), no cwd, no flow picked among several, the home root. The command runs, but only a block
//           leaves it (exit 2, "permissionDecision": "deny" or "ask", "decision": "block", "continue": false): an allow, added context or
//           plain output is dropped. Text run as code (| sh, xargs, eval, source, base64 -d, node -e, python -c, awk system()) is unsure too.
// Paths: real paths on both sides (a linked project folder or home), Git Bash /c/... on Windows, case ignored on Windows and macOS.
// A runner failure (no shell, spawn error) exits 2 on PreToolUse, so the tool call is blocked, and 1 elsewhere.
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const norm = (p) => String(p).replace(/\\/g, '/');
const isAbs = (p) => /^([A-Za-z]:)?\//.test(p);
const drive = (p) => /^[A-Za-z]:\//.test(p);
// Git Bash's /c/x as Windows reads it (C:/x), and the //?/ prefix gone: the guard's own reading (flow-paths.js), one copy.
const { winPath } = require('./flow-paths');
/** An absolute, normalised path with "/" (a relative one taken from base). */
function abs(p, base, win) {
  let n = norm(p); if (win) n = winPath(n);
  const a = isAbs(n) ? n : norm(base || '') + '/' + n; const d = drive(a) ? a.slice(0, 2) : '';
  return d + path.posix.normalize(a.slice(d.length)).replace(/(.)\/+$/, '$1');
}
/** The real path: links resolved on the deepest folder that exists, the rest appended. Only on this machine's own file system. */
function real(p) {
  let cur = p; const rest = [];
  for (let i = 0; i < 64; i++) { try { return norm(fs.realpathSync(cur)) + (rest.length ? '/' + rest.reverse().join('/') : ''); } catch (e) { const up = path.dirname(cur); if (up === cur) return p; rest.push(path.basename(cur)); cur = up; } }
  return p;
}
const PATH_KEYS = ['file_path', 'path', 'notebook_path', 'cwd', 'directory'];
// Words that move where the rest of a command runs, or hide a path in a flag: the command cannot be read.
const MOVES = /^(cd|pushd|popd|chdir|set-location|push-location|pop-location|sl)$/i;
// Text run as code: piped into a shell, xargs, eval, source / ., base64 decoding, an interpreter given code inline (-e, -c, -i, -p, -r, --eval),
// (a flag cluster too: perl -pe, ruby -ne, bash -xc), awk calling system(), a here-string or heredoc. Its paths are not in the command line.
const AS_CODE = [/\|\s*(sudo\s+)?(sh|bash|zsh|dash|ksh|fish|pwsh|powershell)\b/i, /(^|[\s;|&(])(xargs|eval|source|exec)\b/, /(^|[;|&(]\s*)\.\s+\S/, /\bbase64\b[^|;&]*\s(-d|-D|--decode)\b/,
  /\b(perl|ruby|python[\d.]*|node|nodejs|deno|bun|php|pwsh|powershell|bash|sh|zsh|dash|ksh|osascript|lua|tclsh)(\.exe)?\s+(-\S*\s+)*(-[A-Za-z]*[ecipr][A-Za-z]*\b|--eval\b|-command\b)/i, /\b[gm]?awk\b[^|;&]*\bsystem\s*\(/,
  /<</]; // a here-string or heredoc: its text goes to whatever reads it (bash <<< …, sh <<EOF, python3 <<EOF)
const unreadable = (cmd) => AS_CODE.some((re) => re.test(cmd)) || /[$`~*?]/.test(cmd) || cmd.replace(/["']/g, ' ').split(/[\s;|&<>()]+/).some((w) => MOVES.test(w) || /^-C/.test(w) || (/^-/.test(w) && /[=\/\\]/.test(w)));
/** The words of a shell command that may be paths: every non-flag word (a bare `projects` counts), split on spaces and operators. */
const words = (cmd) => String(cmd || '').replace(/["']/g, ' ').split(/[\s;|&<>()]+/).filter((w) => w && !w.startsWith('-'));
const pathLike = (w) => /[\/\\.]/.test(w);
/** yes | unsure | no: whether the merged hook of projects/<p> is about this payload (see the head of this file). opts.platform for tests. */
function scope(home, p, payload, opts) {
  const plat = (opts && opts.platform) || process.platform; const win = plat === 'win32'; const ci = win || plat === 'darwin'; const local = plat === process.platform;
  const key = (x) => (ci || drive(x) ? x.toLowerCase() : x);
  // A root (C:/, /) ends with its slash already: compared without it, so C:/projects is inside C:/ (and C:/ itself is).
  const inside = (dir, x) => { const a = key(dir).replace(/\/$/, ''); const b = key(x).replace(/\/$/, ''); return b === a || b.startsWith(a + '/'); };
  const both = (x) => (local && (win || !drive(x)) ? Array.from(new Set([x, real(x)])) : [x]); // a drive path off Windows is not on this disk
  const homes = both(abs(home, '', win)); const projs = homes.flatMap((h) => both(abs(h + '/projects/' + p, '', win)));
  const inHome = (x) => homes.some((h) => inside(h, x)); const isRoot = (x) => homes.some((h) => key(h) === key(x));
  const inProj = (x) => projs.some((q) => inside(q, x)); const holds = (x) => projs.some((q) => inside(x, q));
  const cwdRaw = payload && typeof payload.cwd === 'string' && payload.cwd ? abs(payload.cwd, '', win) : null;
  if (!cwdRaw) return 'unsure';
  const cwds = both(cwdRaw); if (cwds.some(inProj)) return 'yes';
  if (!cwds.some(inHome)) return 'unsure';
  const cwd = cwdRaw;
  const ti = payload.tool_input;
  if (ti && typeof ti === 'object') {
    const cmd = typeof ti.command === 'string' ? ti.command : null; const all = PATH_KEYS.filter((k) => typeof ti[k] === 'string' && ti[k]).map((k) => ti[k]);
    if (cmd !== null) all.push(...words(cmd));
    const res = all.map((x) => both(abs(x, cwd, win))).flat();
    if (res.some(inProj)) return 'yes';
    if (res.some(holds)) return 'unsure';
    if (cmd !== null && unreadable(cmd)) return 'unsure';
    const paths = PATH_KEYS.some((k) => typeof ti[k] === 'string' && ti[k]) || (cmd !== null && words(cmd).some(pathLike));
    if (!paths) return cwds.some(isRoot) ? 'unsure' : 'no'; // no path at all: where the session is decides
    return 'no'; // every path read, none in or above the project
  }
  if (cwds.some((x) => homes.some((h) => inside(h, x) && /^projects\/[^/]+/.test(key(x).slice(key(h).replace(/\/$/, '').length + 1))))) return 'no'; // the session is in another project
  try { const H = require('./flow-home'); const a = H.activeProject(homes[0], cwd); if (!a) return 'unsure'; const at = abs(a, '', win); return inProj(at) ? 'yes' : isRoot(at) ? 'unsure' : 'no'; } catch (e) { return 'unsure'; }
}
/** Back-compatible yes/no: whether the hook runs at all. */
const inScope = (home, p, payload, opts) => scope(home, p, payload, opts) !== 'no';
/** What an unsure run may pass on: only a block. { out, code }. */
function blockOnly(r) {
  if (r.status === 2) return { err: r.stderr, code: 2 };
  let j = null; try { j = JSON.parse(String(r.stdout || '').trim()); } catch (e) { return { code: 0 }; }
  const h = j && j.hookSpecificOutput;
  if (h && (h.permissionDecision === 'deny' || h.permissionDecision === 'ask')) return { out: JSON.stringify({ hookSpecificOutput: { hookEventName: h.hookEventName, permissionDecision: h.permissionDecision, permissionDecisionReason: h.permissionDecisionReason } }), code: 0 };
  if (j && j.decision === 'block') return { out: JSON.stringify({ decision: 'block', reason: j.reason }), code: 0 };
  if (j && j.continue === false) return { out: JSON.stringify({ continue: false, stopReason: j.stopReason }), code: 0 };
  return { code: 0 };
}
module.exports = { scope, inScope, abs, words, winPath, blockOnly };

if (require.main === module) {
  const [p, cmd] = process.argv.slice(2);
  if (!p || typeof cmd !== 'string') { console.error('Usage: node agentio-packs-run.js <project> <command>'); process.exit(1); }
  const home = process.env.CLAUDE_PROJECT_DIR || path.resolve(__dirname, '..', '..');
  let raw = ''; try { raw = fs.readFileSync(0, 'utf8'); } catch (e) { /* no stdin */ }
  let payload = null; try { payload = JSON.parse(raw); } catch (e) { payload = null; }
  const s = payload ? scope(home, p, payload) : 'unsure'; // an unreadable payload: unsure (fail closed)
  if (s === 'no') process.exit(0);
  const dir = path.join(home, 'projects', p); const pre = !payload || payload.hook_event_name === 'PreToolUse';
  const shell = process.env.AGENTIO_PACKS_SHELL || (process.platform === 'win32' ? 'bash' : '/bin/sh'); // AGENTIO_PACKS_SHELL: tests only
  const r = cp.spawnSync(cmd, { cwd: dir, input: raw, shell, env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: dir }), encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  // EPIPE: the command exited without reading its stdin (allowed); its exit code stands.
  if (r.error && !(r.error.code === 'EPIPE' && r.status !== null)) { console.error('agentio-packs-run: could not run the projects/' + p + ' hook (' + r.error.message + ').'); process.exit(pre ? 2 : 1); }
  if (s === 'unsure') { const b = blockOnly(r); if (b.out) process.stdout.write(b.out); if (b.err) process.stderr.write(b.err); process.exit(b.code); }
  if (r.stdout) process.stdout.write(r.stdout); if (r.stderr) process.stderr.write(r.stderr);
  process.exit(r.status === null ? 1 : r.status);
}
