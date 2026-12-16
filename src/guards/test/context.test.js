'use strict';
// guards/context.js: what loads on every turn (rule files and their @imports, skill and agent descriptions, the hooks' text),
// against contextBudget.* in agentio.config.json.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, cp, tmp, installInto, config } = H;
const CONTEXT = path.join(H.ROOT, 'src', 'guards', 'context.js');
const ctx = (dir, ...a) => { const env = Object.assign({}, process.env); delete env.CLAUDE_PROJECT_DIR; delete env.FLOW_HOOK; const r = cp.spawnSync(process.execPath, [CONTEXT, dir, ...a], { encoding: 'utf8', env }); return { code: r.status, out: r.stdout, err: r.stderr }; };
const C = require(CONTEXT);

function repo() {
  const d = tmp('ctxrepo-'); assert.equal(installInto(d).status, 0);
  H.gitInit(d); return d;
}
test('The report counts rule files, skills, agents and the hooks\' text per turn, biggest first, against the budget', () => {
  const d = repo(); const m = C.measure(d);
  const kinds = new Set(m.sources.map((s) => s.kind)); for (const k of ['skill', 'agent', 'hook']) assert.ok(kinds.has(k), k);
  assert.ok(m.sources.some((s) => s.kind === 'hook' && /no flow/.test(s.name)) && m.sources.some((s) => s.kind === 'hook' && /flow open/.test(s.name)));
  const sizes = m.sources.map((s) => s.chars); assert.deepEqual(sizes, sizes.slice().sort((a, b) => b - a), 'biggest first');
  assert.equal(m.totals.total, m.totals.rules + m.totals.skills + m.totals.agents + m.totals.hookNoFlow);
  const r = ctx(d); assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /^total +\d+ \/ \d+/m); assert.match(r.out, /^per turn \(flow open\) +\d+ \/ \d+/m);
});
test('@imports are followed once, relative to the file, outside code; a missing one is named', () => {
  const d = tmp('ctximp-'); fs.mkdirSync(d + '/docs'); fs.mkdirSync(d + '/.claude');
  fs.writeFileSync(d + '/CLAUDE.md', '# x\n@AGENTS.md\n@docs/style.md\n`@not-an-import.md`\n```\n@also-not.md\n```\n@missing.md\n');
  fs.writeFileSync(d + '/AGENTS.md', 'agents text\n@docs/style.md\n'); fs.writeFileSync(d + '/docs/style.md', 'style\n@../CLAUDE.md\n');
  fs.writeFileSync(d + '/.claude/CLAUDE.md', 'claude-specific\n');
  const files = C.ruleFiles(d).map((f) => f.name);
  assert.deepEqual(files.sort(), ['.claude/CLAUDE.md', 'AGENTS.md', 'CLAUDE.md', 'docs/style.md'].sort());
  assert.deepEqual(C.ruleFiles(d).missing, ['missing.md (imported by CLAUDE.md)']);
});
test('Adding a rule that pushes the always-loaded text over the budget fails the check and names the source', () => {
  const d = repo(); const m = C.measure(d);
  const c = JSON.parse(fs.readFileSync(d + '/agentio.config.json', 'utf8'));
  c.contextBudget = Object.assign(c.contextBudget, { alwaysLoadedChars: 2000, alwaysLoadedTotalChars: m.totals.total + 500 }); config(d, c);
  H.git(d, 'add -A'); H.git(d, 'commit -qm budget');
  assert.equal(ctx(d).code, 0, 'under the budget');
  fs.mkdirSync(d + '/docs'); fs.writeFileSync(d + '/CLAUDE.md', '# Rules\n@docs/house-rules.md\n'); fs.writeFileSync(d + '/docs/house-rules.md', 'Always do x.\n'.repeat(200));
  H.git(d, 'add -A'); H.git(d, 'commit -qm "house rules"');
  const r = ctx(d); assert.equal(r.code, 1);
  assert.match(r.err, /^Over budget: total \d+ > \d+; rule files \d+ > 2000\./m);
  assert.match(r.err, /^Biggest: docs\/house-rules\.md \(2600\)/m);
  assert.match(r.err, /^Last added: docs\/house-rules\.md \(git: house rules\)/m);
  assert.equal(installInto(d).status, 0); // the guides read the budget values: installed again with the new config
  const i = installInto(d, '--check'); assert.equal(i.status, 0, 'install --check: a warning for a user repo: ' + i.stderr);
  assert.match(i.stdout, /^Warning: over the context budget/m); assert.match(i.stdout, /docs\/house-rules\.md/);
});
test('The kit itself is under its own budget (a failure here, not a warning)', () => {
  const home = tmp('ctxhome-'); const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete env.CLAUDE_PROJECT_DIR; delete env.FLOW_HOOK;
  const r = cp.spawnSync(process.execPath, [CONTEXT, H.ROOT], { encoding: 'utf8', env }); assert.equal(r.status, 0, r.stdout + r.stderr);
});
test('A skill tagged code only is not loaded on a research task', () => {
  // What "loaded" can mean: Claude Code lists every skill's name and description in every session, whatever the task; the kit
  // cannot change that. What the kit controls is which guides the flow tells the agent to use.
  const G = require(path.join(H.ROOT, 'src', 'guides', 'lib.js')); const all = G.listGuides();
  const code = all.filter((g) => g.applies === 'code only').map((g) => g.name); const any = all.filter((g) => g.applies === 'any task').map((g) => g.name);
  assert.ok(code.length && any.length);
  assert.deepEqual(G.guidesFor('research').map((g) => g.name), any);
  const d = repo(); const state = (...a) => cp.spawnSync(process.execPath, [d + '/.claude/hooks/flow-state.js', ...a], { cwd: d, encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d }) });
  const r = state('start', 'research', 'compare two libraries'); assert.equal(r.status, 0, r.stderr);
  const line = r.stdout.split('\n').find((l) => /^Guides for a research task:/.test(l)); assert.ok(line, r.stdout);
  for (const n of any) assert.ok(line.includes(n), n); for (const n of code) assert.ok(!new RegExp('\\b' + n + '\\b').test(line.split('do not apply')[0]), n + ' listed');
  assert.match(line, new RegExp('The ' + code.length + ' code-only guides do not apply\\.$'));
});

// ---- T14 item 4: the context a role starts with ----
const roleChars = (d, role, guides, headings) => {
  const rd = (f) => fs.readFileSync(path.join(d, f), 'utf8').length;
  const review = fs.readFileSync(path.join(d, '.claude/skills/flow/review.md'), 'utf8');
  const sect = (h) => (new RegExp('^## ' + h + '[^\\n]*\\n[\\s\\S]*?(?=^## |(?![\\s\\S]))', 'm').exec(review) || [''])[0].length;
  return rd('.claude/agents/' + role + '.md') + guides.reduce((n, g) => n + rd('.claude/skills/' + g + '/SKILL.md'), 0) + headings.reduce((n, h) => n + sect(h), 0);
};
test('T14: per role, the context is its file + the guides it names + its spawn prompt template; each is shown and held to roleChars', () => {
  const d = repo(); const m = C.measure(d);
  const by = Object.fromEntries(m.roles.map((r) => [r.name, r])); assert.deepEqual(Object.keys(by).sort(), ['builder', 'codebase-owner', 'definition-checker', 'research-auditor', 'researcher', 'user-advocate']);
  assert.deepEqual(by['codebase-owner'].guides, ['architecture', 'claude-md', 'code-style', 'structure', 'testing']);
  assert.equal(by['codebase-owner'].chars, roleChars(d, 'codebase-owner', by['codebase-owner'].guides, ['Code review', 'Security review']));
  assert.equal(by['definition-checker'].chars, roleChars(d, 'definition-checker', ['claude-md', 'task-definition'], ['Plan critic']));
  assert.equal(by.researcher.promptChars, 0, 'no spawn template: the role file is the brief'); assert.ok(by.builder.chars > fs.statSync(d + '/.claude/agents/builder.md').size / 2);
  const r = ctx(d, '--check'); assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /^role codebase-owner +\d+ \/ \d+/m); assert.match(r.out, /^role builder +\d+ \/ \d+/m);
});
test('T14: a role over its roleChars budget fails --check, and the plain run, naming the role and what it loads', () => {
  const d = repo(); const m = C.measure(d); const own = m.roles.find((r) => r.name === 'codebase-owner');
  const c = JSON.parse(fs.readFileSync(d + '/agentio.config.json', 'utf8')); c.contextBudget.roleChars = Object.assign({}, c.contextBudget.roleChars, { 'codebase-owner': own.chars - 1 }); config(d, c);
  for (const a of [['--check'], []]) { const r = ctx(d, ...a); assert.equal(r.code, 1, r.out + r.err); assert.match(r.out + r.err, /role codebase-owner \d+ > \d+/); assert.match(r.err, /codebase-owner.*role file \d+.*guides \d+.*prompt \d+/s); }
  c.contextBudget.roleChars['codebase-owner'] = own.chars; config(d, c); assert.equal(ctx(d, '--check').code, 0, 'at the budget is fine');
});
test('T14: the kit\'s own config budgets every role at its size now plus ~10%, and the repo is inside them', () => {
  const m = C.measure(H.ROOT); const b = m.budget.roleChars; assert.ok(b, 'contextBudget.roleChars is set');
  for (const r of m.roles) { assert.ok(Number.isInteger(b[r.name]), r.name + ' has a budget'); assert.ok(r.chars <= b[r.name], r.name + ' ' + r.chars + ' > ' + b[r.name]); assert.ok(b[r.name] <= Math.ceil(r.chars * 1.1 / 100) * 100 + 100, r.name + ': the budget sits near the size (' + r.chars + ' of ' + b[r.name] + ')'); }
  const ex = JSON.parse(fs.readFileSync(path.join(H.ROOT, 'agentio.config.example.json'), 'utf8')); assert.deepEqual(ex.contextBudget.roleChars, b, 'the example config carries the same defaults');
});
