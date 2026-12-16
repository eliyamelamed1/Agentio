'use strict';
// Shared setup for the factory tests: the guards helper (its own HOME, toy projects, the launcher as Claude Code calls it), the factory
// CLI from the sources, and a card filled the way an agent fills one.
const G = require('../../guards/test/helper');
const { fs, path, cp, ROOT } = G;
const FACTORY = path.join(ROOT, 'src', 'factory');
const CLI = path.join(FACTORY, 'cli.js');

/** The factory CLI from project folder d (CLAUDE_PROJECT_DIR = root, the project itself unless a home is given). */
function fcli(d, args, opts) {
  const o = opts || {}; const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: o.root || d }, o.env || {}); delete env.FLOW_HOOK;
  const r = cp.spawnSync(process.execPath, [o.cli || CLI].concat(args), { cwd: d, encoding: 'utf8', env });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
/** A git project with the factory switched on (extra: more "factory" keys). */
function factoryProject(extra) {
  const d = G.project({ factory: Object.assign({ enabled: true }, extra || {}) });
  return G.gitInit(d);
}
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
/** A signed record written through the launcher by a sub-agent (the Write tool as Claude Code does it). */
function agentWrite(d, rel, content, agent) {
  // The launcher records the write at PreToolUse; the agent id makes it a sub-agent's (none = the main agent).
  const file = d + '/' + rel;
  const r2 = G.launch('PreToolUse', d, { tool_name: 'Write', tool_input: { file_path: file, content }, agent_id: agent || undefined, agent_type: agent ? agent.replace(/-\d+$/, '') : undefined });
  if (r2.code === 0) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); }
  return r2;
}
const sig = (role, cls, hash) => 'Reviewer: ' + role + '\nModel: sonnet\nI did not write this.\nReviewed: ' + cls + ' ' + hash + '\n';
const hashOf = (d, cls) => new RegExp('^' + cls + ' ([0-9a-f]+)$', 'm').exec(G.cli(d, 'hash').out)[1];
/** The interview every flow starts with: the page is shown (STATE asked) and the user answers it. */
function interview(d, answer) {
  G.fs.writeFileSync(d + '/.flow/questions.html', '<html></html>');
  const a = G.cli(d, 'asked'); if (a.code !== 0) throw new Error('asked: ' + a.err + a.out);
  G.say(d, answer || 'Read-back: right · Scope: as written');
}
module.exports = Object.assign({}, G, { FACTORY, CLI, fcli, factoryProject, fill, card, meta, agentWrite, sig, hashOf, BODY, interview });
