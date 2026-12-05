'use strict';
// Shared setup for the evals tests: a HOME of its own, a copy of the kit (the working tree) to weaken or break, and the evals CLIs run
// the way a user runs them. Never the real home.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..');
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p)).replace(/\\/g, '/');
const HOME = tmp('evalshome-'); process.env.HOME = HOME; process.env.USERPROFILE = HOME;
const env = (extra) => { const e = Object.assign({}, process.env, { HOME, USERPROFILE: HOME }, extra || {}); delete e.FLOW_HOOK; delete e.CLAUDE_PROJECT_DIR; delete e.NODE_TEST_CONTEXT; return e; };
/** Runs a script of the kit (or of a copy: base) with args, from cwd. */
function node(script, args, opts) {
  const o = opts || {};
  const r = cp.spawnSync(process.execPath, [path.join(o.base || ROOT, script)].concat(args || []), { cwd: o.cwd || o.base || ROOT, encoding: 'utf8', env: env(o.env), maxBuffer: 64 * 1024 * 1024, timeout: o.timeout || 600000 });
  return { code: r.status, out: r.stdout || '', err: r.stderr || '' };
}
const git = (d, cmd) => cp.spawnSync('git -c user.email=a@b -c user.name=t -c init.defaultBranch=main ' + cmd, { cwd: d, shell: true, encoding: 'utf8' });
/** A copy of the kit as it is now (tracked and new files, not what .gitignore ignores), optionally a git repo with one commit. */
function kitCopy(opts) {
  const d = tmp('evalskit-');
  const r = cp.spawnSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  for (const f of r.stdout.split('\0').filter(Boolean)) { const src = path.join(ROOT, f); if (!fs.existsSync(src)) continue; fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.copyFileSync(src, path.join(d, f)); }
  if (opts && opts.git) { git(d, 'init -q'); git(d, 'add -A'); git(d, 'commit -qm kit'); }
  return d;
}
/** Removes every line of a file that contains needle; returns how many went. */
function dropLines(file, needle) {
  const lines = fs.readFileSync(file, 'utf8').split('\n'); const keep = lines.filter((l) => !l.includes(needle));
  fs.writeFileSync(file, keep.join('\n')); return lines.length - keep.length;
}
const json = (s) => JSON.parse(s);
module.exports = { ROOT, HOME, tmp, env, node, git, kitCopy, dropLines, json, fs, path, cp, os };
