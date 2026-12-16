'use strict';
// Where Claude Code may load the supervisor's role (codebase-owner) from, and the lock on those places while a flow is open
// (flow-supervisor.js roleProblem, flow-guard.js isKitFile). Claude Code reads agent definitions from every .claude/agents folder
// from the working folder up (the project's, its parents', the home's), their subfolders, $CLAUDE_CONFIG_DIR/agents and the managed-
// settings folder. A definition counts only where the kit installs one (the project's .claude/agents, its home's, the user's, the
// config folder's), as the top-level codebase-owner.md with the hash its install manifest records; anywhere else it refuses.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const L = require('./flow-lib');

const ROLE = 'codebase-owner';
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const uniq = (a) => Array.from(new Set(a));
/** The managed-settings folders (an admin's own agents), per OS. */
const MANAGED = process.platform === 'win32' ? ['C:/ProgramData/ClaudeCode', 'C:/Program Files/ClaudeCode'] : process.platform === 'darwin' ? ['/Library/Application Support/ClaudeCode'] : ['/etc/claude-code'];
const configDir = () => (process.env.CLAUDE_CONFIG_DIR ? L.norm(path.resolve(process.env.CLAUDE_CONFIG_DIR)) : null);
/** dir and every folder above it, up to the file system's root. */
function ancestors(dir) { const out = []; for (let d = L.norm(path.resolve(dir)); ;) { out.push(d); const up = L.norm(path.dirname(d)); if (up === d) return out; d = up; } }
/** The folders where the kit installs agents: a codebase-owner there counts with its manifest's hash. */
function installDirs(dir) {
  const root = L.projectDir({ cwd: dir }); const out = [dir, root].map((d) => d + '/.claude/agents');
  if (path.basename(path.dirname(path.resolve(dir))) === 'projects') out.push(L.norm(path.resolve(dir, '..', '..')) + '/.claude/agents');
  out.push(L.home() + '/.claude/agents', L.norm(path.join(__dirname, '..', 'agents'))); if (configDir()) out.push(configDir() + '/agents'); // the kit's own, beside its hooks
  return uniq(out.map((d) => L.norm(path.resolve(d))));
}
/** Every folder Claude Code may load an agent definition from, for this project. */
function agentDirs(dir) {
  const out = installDirs(dir).concat(uniq([dir, L.projectDir({ cwd: dir })].flatMap(ancestors)).map((d) => d + '/.claude/agents'));
  for (const m of MANAGED) out.push(m + '/agents', m + '/.claude/agents');
  return uniq(out.map((d) => L.norm(path.resolve(d))));
}
/** Does this text define codebase-owner: its frontmatter (a BOM or blank lines before it, the name on the next line ...) names it. */
const defines = (text) => { const fm = /^\s*---[ \t]*\r?\n([\s\S]*?)\r?\n---/.exec(String(text).replace(/^\uFEFF/, '')); return !!fm && new RegExp(ROLE, 'i').test(fm[1]); };
/** Every .md under a folder, subfolders too (links followed, 8 deep, 2000 files at most). */
function mdFiles(d, depth, acc) {
  let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return acc; }
  for (const e of es) {
    if (acc.length >= 2000) break; const p = d + '/' + e.name; let dirLike = e.isDirectory();
    if (e.isSymbolicLink()) { try { dirLike = fs.statSync(p).isDirectory(); } catch (x) { continue; } }
    if (dirLike) { if (depth < 8) mdFiles(p, depth + 1, acc); } else if (/\.md$/i.test(e.name)) acc.push(p);
  }
  return acc;
}
/** Why the codebase-owner Claude Code may load is not the kit's own as installed, or null. In the kit's own sources the role's source
 *  text must also be as committed when the flow opened (team/roles is editable, the installed copy is not). */
function roleProblem(dir, state) {
  const homes = installDirs(dir);
  for (const d of agentDirs(dir)) {
    for (const where of mdFiles(d, 0, [])) {
      let bytes; try { bytes = fs.readFileSync(where); } catch (e) { continue; }
      const f = path.basename(where); if (L.lower(f) !== ROLE + '.md' && !defines(bytes.toString('utf8'))) continue;
      const top = L.norm(path.dirname(where)) === d;
      if (!top) return where + ' defines ' + ROLE + ' in a subfolder of ' + d + ', so Claude Code may load it instead of the kit\'s role: the supervisor counts only as the kit installed it.';
      if (f !== ROLE + '.md') return where + ' defines ' + ROLE + ' under another file name, so Claude Code may load it instead of the kit\'s role: the supervisor counts only as the kit installed it.';
      if (!homes.includes(d)) return where + ' defines ' + ROLE + ' in a folder the kit does not install to (' + d + '), so Claude Code may load it instead of the kit\'s role: move it away after the flow, or ask the user.';
      const mf = L.readJson(path.dirname(d) + '/agentio-installed.json', null) || {};
      if (!Array.isArray(mf.agents) || !mf.agents.includes(ROLE) || !mf.hashes || mf.hashes['agents/' + ROLE + '.md'] !== sha(bytes)) return where + ' is not the ' + ROLE + ' the kit installed there (changed since, or put there by hand): the supervisor counts only with its role unchanged. Reinstall the kit after the flow, or ask the user.';
    }
  }
  const src = dir + '/src/team/roles/' + ROLE + '.md';
  if (fs.existsSync(src) && fs.existsSync(dir + '/src/workflow/hooks/flow-lib.js')) {
    const at = state && state.openedAt; const g = at ? require('./flow-tree').git(dir, ['cat-file', 'blob', at + ':src/team/roles/' + ROLE + '.md']) : null;
    const lf = (s) => String(s).replace(/\r\n/g, '\n');
    if (!g || g.status !== 0 || lf(g.stdout) !== lf(fs.readFileSync(src, 'utf8'))) return 'src/team/roles/' + ROLE + '.md differs from the text committed when this flow opened' + (at ? ' (' + at.slice(0, 12) + ')' : '') + ': in the kit\'s own sources the supervisor counts only with its role unchanged in this flow.';
  }
  return null;
}
/** flow-guard: is abs where Claude Code loads agents or an install manifest from (any .claude/agents, any .claude/agentio-installed.json,
 *  $CLAUDE_CONFIG_DIR's, the managed folder)? Locked while a flow is open. */
function agentLock(abs) {
  const a = L.lower(L.norm(abs));
  if (/(^|\/)\.claude\/agents(\/|$)/.test(a) || /(^|\/)\.claude\/agentio-installed\.json$/.test(a)) return true;
  const c = configDir(); const r = c ? L.rel(L.real(c), abs) : null;
  if (r !== null && (r === 'agentio-installed.json' || r === 'agents' || L.lower(r).startsWith('agents/'))) return true;
  return MANAGED.some((m) => L.rel(m, abs) !== null);
}
/** One file in each such folder, for a folder write that reaches it (rm -rf ../.claude, cp -r x/.claude ..): the home's and the config
 *  folder's always, a project's and any folder above it where a .claude exists (a project without one is no kit: its own rules say why). */
function agentAnchors(roots, home) {
  const at = (d) => [d + '/.claude/agents/' + ROLE + '.md', d + '/.claude/agentio-installed.json'];
  const up = uniq(roots.flatMap(ancestors)).filter((d) => fs.existsSync(d + '/.claude'));
  return uniq([home].concat(up).flatMap(at).concat(configDir() ? [configDir() + '/agents/' + ROLE + '.md', configDir() + '/agentio-installed.json'] : []));
}
module.exports = { ROLE, MANAGED, ancestors, installDirs, agentDirs, defines, roleProblem, agentLock, agentAnchors };
