'use strict';
const TMP = require('../tmp.js');
// Shared setup for the evals tests: a HOME of its own, a copy of the kit (the working tree) to weaken or break, and the evals CLIs run
// the way a user runs them. Never the real home.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..');
const tmp = (p) => TMP.make(p).replace(/\\/g, '/');
const HOME = tmp('evalshome-'); process.env.HOME = HOME; process.env.USERPROFILE = HOME;
process.env.AGENTIO_TEST = '1'; // a launcher run by a test is never a real Claude Code firing (guards/firings.js seen)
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
/** Two kits built here, never from a live ref (origin/main, HEAD~1, a sha move under a test): a copy of the working tree each, as a git repo,
 *  that differ in names the TEST made: side A has the role only-on-a, side B the skill only-on-b. Pass them to `plan --a <dir> --b <dir>`. */
function twoKits() {
  const a = kitCopy({ git: false }); const b = kitCopy({ git: false });
  fs.writeFileSync(path.join(a, 'team', 'only-on-a.md'), '---\nname: only-on-a\ndescription: A role only side A has.\n---\nA test role.\n');
  fs.mkdirSync(path.join(b, 'guides', 'only-on-b'), { recursive: true });
  fs.writeFileSync(path.join(b, 'guides', 'only-on-b', 'SKILL.md'), '---\nname: only-on-b\ndescription: Use when a test needs a skill only side B has.\n---\n# only-on-b\n');
  for (const d of [a, b]) { git(d, 'init -q'); git(d, 'add -A'); git(d, 'commit -qm kit'); }
  return { a, b };
}
/** Removes every line of a file that contains needle; returns how many went. */
function dropLines(file, needle) {
  const lines = fs.readFileSync(file, 'utf8').split('\n'); const keep = lines.filter((l) => !l.includes(needle));
  fs.writeFileSync(file, keep.join('\n')); return lines.length - keep.length;
}
const json = (s) => JSON.parse(s);
module.exports = { ROOT, HOME, tmp, env, node, git, kitCopy, twoKits, dropLines, json, fs, path, cp, os };
