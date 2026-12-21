'use strict';
// One call of the GitHub tool (gh) for the record scripts. { ok, out } or { ok: false, why }. Offline, no dependencies, Node 18+.
const fs = require('fs'); const path = require('path'); const cp = require('child_process'); const os = require('os');
const REPO = 'eliyamelamed1/Agentio';
function ghPath() {
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat'] : [''];
  for (const d of String(process.env.PATH || '').split(path.delimiter)) for (const e of d ? exts : []) { const f = path.join(d, 'gh' + e); try { if (fs.statSync(f).isFile()) return f; } catch (x) { /* next */ } }
  return null;
}
const under = (f, d) => path.resolve(f).toLowerCase().startsWith(path.resolve(d).toLowerCase().replace(/[\\/]$/, '') + path.sep);
/** args: gh arguments; input: stdin; until: a Date.now() deadline; o: { cwd, limit (seconds, for the wording) }. */
function gh(args, input, until, o) {
  const LIMIT_MS = ((o && o.limit) || 20) * 1000;
  const f = ghPath(); if (!f) return { ok: false, why: 'the GitHub tool (gh) is not on the PATH: install it and sign in (gh auth login)' };
  if (process.env.AGENTIO_TEST === '1' && !under(f, os.tmpdir())) return { ok: false, why: 'a kit test runs only a stand-in GitHub tool, never the real one' };
  const ms = until - Date.now(); if (ms < 500) return { ok: false, why: 'the ' + LIMIT_MS / 1000 + ' s limit was reached' };
  const shell = /\.(cmd|bat)$/i.test(f);
  const r = cp.spawnSync(shell ? '"' + f + '"' : f, shell ? args.map((a) => '"' + a + '"') : args, { input: input || '', encoding: 'utf8', timeout: ms, windowsHide: true, shell, cwd: (o && o.cwd) || undefined });
  if (r.error || r.status !== 0) return { ok: false, why: r.error && r.error.code === 'ETIMEDOUT' ? 'the GitHub tool did not answer within the ' + LIMIT_MS / 1000 + ' s limit' : 'the GitHub tool said: ' + String(r.stderr || r.error || '').trim().split('\n')[0].slice(0, 200) };
  return { ok: true, out: String(r.stdout || '') };
}
module.exports = { gh, REPO };
