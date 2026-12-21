'use strict';
// The factory's small shim: paths, config and the shared slug. No engine behind it; the factory stands on its own.
const fs = require('fs'); const os = require('os'); const path = require('path'); const crypto = require('crypto');

const norm = (p) => String(p || '').replace(/\\/g, '/');
const lower = (p) => (process.platform === 'win32' || process.platform === 'darwin' ? String(p).toLowerCase() : String(p));
const readJson = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; } };
/** ~/.claude/agentio-state: records kept out of the repo (the weekly check's memory). */
const stateHome = (home) => norm(home || os.homedir()) + '/.claude/agentio-state';
/** A per-project record file in stateHome. */
const statePath = (dir, home) => stateHome(home) + '/' + crypto.createHash('sha1').update(lower(norm(path.resolve(dir)))).digest('hex').slice(0, 16) + '.json';
/** The project: CLAUDE_PROJECT_DIR when set, else the folder the command runs in. */
const projectDir = () => norm(path.resolve(process.env.CLAUDE_PROJECT_DIR || process.cwd()));
/** A dotted key of the project's agentio.config.json, or undefined. */
function setting(dir, key) {
  let v = readJson(path.join(dir, 'agentio.config.json'), {});
  for (const k of String(key).split('.')) { if (v === null || typeof v !== 'object') return undefined; v = v[k]; }
  return v;
}
const factoryConfig = (dir) => { const f = setting(dir, 'factory'); return f && typeof f === 'object' ? f : {}; };
/** The cards folder (relative), when the factory is on; null when off or when it points outside the project (or into .claude/.agentio). */
function cardsDir(dir) {
  const f = factoryConfig(dir); if (f.enabled !== true) return null;
  const d = norm(typeof f.cardsDir === 'string' && f.cardsDir.trim() ? f.cardsDir.trim() : 'backlog').replace(/^\.\//, '').replace(/\/+$/, '');
  return /^\/|^[A-Za-z]:|(^|\/)\.\.(\/|$)|^\.flow(\/|$)|^\.agentio(\/|$)|^\.claude(\/|$)|^\.?$/.test(d) ? null : d;
}
/** A file name part from a title (copy of records/decisions.js slug: installed, the factory has no records/ beside it). */
const slug = (t, max, fallback) => String(t).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max || 60).replace(/-+$/, '') || fallback || 'decision';
const team = () => require(path.join(__dirname, '..', 'team', 'lib.js'));
module.exports = { norm, lower, readJson, stateHome, statePath, projectDir, setting, factoryConfig, cardsDir, slug, team };
