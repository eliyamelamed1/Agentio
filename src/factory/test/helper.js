'use strict';
// Shared setup for the factory tests: its own temp HOME, toy git projects with the factory switched on, the factory CLI from the
// sources, and a card filled the way an agent fills one.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.join(__dirname, '..', '..', '..');
const FACTORY = path.join(ROOT, 'src', 'factory');
const CLI = path.join(FACTORY, 'cli.js');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-home-'));
process.env.HOME = HOME; process.env.USERPROFILE = HOME; // the weekly record lands in this HOME, never the real one
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p || 'factory-'));
const git = (d, args) => cp.spawnSync('git', args.split(' '), { cwd: d, encoding: 'utf8' });

/** The factory CLI from project folder d (CLAUDE_PROJECT_DIR = d). */
function fcli(d, args, opts) {
  const o = opts || {}; const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d, HOME, USERPROFILE: HOME }, o.env || {});
  const r = cp.spawnSync(process.execPath, [o.cli || CLI].concat(args), { cwd: d, encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
/** A git project with the factory switched on (extra: more "factory" keys; null: no config at all). */
function project(cfg) {
  const d = tmp('factory-proj-'); if (cfg !== null) fs.writeFileSync(d + '/agentio.config.json', JSON.stringify(cfg || {}));
  git(d, 'init -q'); return d;
}
const factoryProject = (extra) => project({ factory: Object.assign({ enabled: true }, extra || {}) });
const BODY = {
  Problem: '- Anyone can try passwords on an account without limit.',
  Acceptance: '- Given 5 failed logins in 15 minutes, when the user tries again, then the login is refused with the minutes left.\n- Lock check → unit test login.lock.test.js passes',
  'Not doing': '- A reset link by email.',
  'What else can break': '- The login route → its existing tests stay green',
  'Open questions': '- none',
};
/** Fills the sections of card file f (the agent's edit) and returns its text. */
function fill(f, body) {
  let text = fs.readFileSync(f, 'utf8');
  for (const [h, v] of Object.entries(Object.assign({}, BODY, body || {}))) text = text.replace(new RegExp('(^## ' + h + '[ \\t]*\\r?\\n)(?:(?!^## )[\\s\\S])*', 'm'), (m, head) => head + v + '\n\n');
  fs.writeFileSync(f, text); return text;
}
/** new + fill + tier: a card ready to start. Returns { id, file }. */
function card(d, title, opts) {
  const o = opts || {}; const r = fcli(d, ['new', title || 'Lock an account after failed logins']);
  if (r.code !== 0) throw new Error(r.err + r.out);
  const id = /Card (\d+) created/.exec(r.out)[1]; const file = d + '/' + /created: (\S+)/.exec(r.out)[1];
  fill(file, o.body);
  if (o.tier !== null) { const t = fcli(d, ['set', id, 'tier', o.tier || 'low']); if (t.code !== 0) throw new Error(t.err); }
  if (o.kind) fcli(d, ['set', id, 'kind', o.kind]);
  return { id, file };
}
const meta = (file) => { const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(file, 'utf8')); const out = {}; for (const l of m[1].split(/\r?\n/)) { const k = /^([\w-]+):\s*(.*)$/.exec(l); if (k) out[k[1]] = k[2].trim(); } return out; };
module.exports = { fs, path, cp, ROOT, FACTORY, CLI, HOME, tmp, git, fcli, project, factoryProject, fill, card, meta, BODY };
