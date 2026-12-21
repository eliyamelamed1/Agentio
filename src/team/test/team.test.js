'use strict';
const TMP = require('../../../test/tmp.js');
// team/: the roles, the one model table, and the docs generated from them.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const T = require(path.join(ROOT, 'src', 'team', 'lib.js'));
const S = require(path.join(ROOT, 'src', 'scripts', 'facts-scan.js'));
const read = (f) => fs.readFileSync(f, 'utf8');
const roles = T.listRoles();
const TABLE = T.loadTable();

const SIX = ['builder', 'codebase-owner', 'definition-checker', 'research-auditor', 'researcher', 'user-advocate'];
const REMOVED = ['backend-engineer', 'ceo', 'cto', 'frontend-engineer', 'kit-keeper', 'knowledge-lead', 'miss-investigator', 'orchestrator', 'product',
  'project-manager', 'qa-explorer', 'quality-lead', 'staging-patrol', 'tester', 'token-keeper', 'ui-ux-designer', 'ux-researcher'];
test('Exactly six sub-agents; each names a model and an effort from the table, except the builder, whose model comes per task from the table', () => {
  assert.deepEqual(roles.map((r) => r.name), SIX);
  const pairs = Object.values(TABLE.tiers).map((r) => r.model + '/' + r.effort);
  for (const r of roles.filter((x) => x.name !== 'builder')) {
    assert.ok(r.model && r.effort, r.name + ' has model and effort');
    assert.ok(pairs.includes(r.model + '/' + r.effort), r.name + ': ' + r.model + '/' + r.effort + ' is a row of models.json');
  }
  const b = roles.find((r) => r.name === 'builder');
  assert.equal(b.meta.model, undefined, 'the builder has no fixed model: the spawn passes the task\'s model'); assert.equal(b.meta.effort, undefined);
  assert.match(read(path.join(ROOT, 'src', 'team', 'README.md')), /\| builder \| [^|]+ \| per task \(MODELS\.md\) \|/);
  // A role with only one of the two is still an error.
  const d = TMP.make('roles-'); fs.writeFileSync(path.join(d, 'x.md'), '---\nname: x\ndescription: Spawn to do x when y happens, in its own context, for this one test case.\ntools: Read\nmodel: opus\napplies: any task\n---\nbody\n');
  assert.match(T.checkRoles(d).join('\n'), /x: needs both a model and an effort, or neither/);
});
test('Every agent description says when to spawn it; no agent is auto-delegated by its description alone', () => {
  for (const r of roles) assert.match(r.description, /^Spawn\b/, r.name + ': ' + r.description);
});
test('Every role has valid frontmatter: name = file name, one-line description under 200, applies, tools non-empty, known classes', () => {
  for (const r of roles) {
    assert.equal(r.meta.name, r.name, r.name);
    assert.ok(r.description.length >= 30 && r.description.length < 200, r.name + ' description ' + r.description.length);
    assert.doesNotMatch(r.description, /[\r\n]/);
    assert.ok(T.APPLIES.includes(r.applies), r.name + ' applies ' + r.applies);
    assert.ok(r.tools.length >= 1, r.name + ' tools');
    for (const c of r.reviews.concat(r.writes)) assert.ok(T.CLASSES.includes(c), r.name + ': ' + c);
    assert.doesNotMatch(r.text, /^color:|^type:|^capabilities:|^priority:/m, r.name + ': only the fields the kit uses');
  }
  assert.deepEqual(T.checkRoles(), []);
});
test('Reviewers and builders are marked, so the independence check can use them', () => {
  const by = (n) => roles.find((r) => r.name === n);
  assert.ok(by('codebase-owner').reviews.includes('code')); assert.ok(by('definition-checker').reviews.includes('plan'));
  assert.ok(by('research-auditor').reviews.includes('result')); assert.deepEqual(by('researcher').reviews, []); assert.ok(by('builder').writes.includes('code'));
  assert.deepEqual(by('builder').reviews, []); assert.ok(by('builder').writes.includes('tests')); assert.ok(by('codebase-owner').reviews.includes('tests'));
  assert.deepEqual(by('user-advocate').reviews, ['page']); assert.deepEqual(by('researcher').writes, ['result']);
  assert.deepEqual(roles.filter((r) => r.reviews.length).map((r) => r.name), ['codebase-owner', 'definition-checker', 'research-auditor', 'user-advocate']);
});
test('A task with no model on its card falls back to the table; the card value wins; unknown kind gets the default', () => {
  assert.deepEqual(T.modelFor({ size: 'S' }), { model: 'sonnet', effort: 'high', tier: 'build', source: 'size' });
  assert.deepEqual(T.modelFor({ kind: 'rename', size: 'L' }), { model: 'sonnet', effort: 'low', tier: 'mechanical', source: 'kind' }, 'kind before size');
  assert.equal(T.modelFor({ model: 'Opus · high', size: 'S' }).model, 'opus'); assert.equal(T.modelFor({ model: 'Opus · high' }).source, 'card');
  assert.deepEqual(T.modelFor({ model: 'haiku', effort: 'medium' }), { model: 'haiku', effort: 'medium', tier: TABLE.default, source: 'card' });
  assert.equal(T.modelFor({ model: 'opus', size: 'S' }).effort, 'high', 'a card with only a model takes the effort from the table');
  const d = T.modelFor({ kind: 'no-such-kind' }); assert.equal(d.tier, TABLE.default); assert.equal(d.source, 'default');
  assert.deepEqual(T.modelFor({}), T.modelFor(null));
  assert.deepEqual(T.modelFor({}), { model: 'sonnet', effort: 'high', tier: 'build', source: 'default' }, 'item 8: unknown work gets the mid tier, not Opus');
  assert.equal(T.label(T.modelFor({ size: 'S' })), 'Sonnet · high');
});
test('Model names live in one place: no role body, the flow skill or INDEPENDENCE.md names a model as the one to use', () => {
  const MODEL = /\b(opus|sonnet|haiku|fable)\b/i;
  for (const r of roles) assert.doesNotMatch(r.body, MODEL, r.name + ': the body names a model; the frontmatter and team/models.json hold them');
  for (const f of ['src/workflow/skills/flow/SKILL.md', 'src/team/INDEPENDENCE.md']) assert.doesNotMatch(read(path.join(ROOT, f)), MODEL, f);
  assert.match(read(path.join(ROOT, 'src', 'team', 'MODELS.md')), /Opus/);
});
test('No role file contains a private fact outside its project block (the facts scan covers team/ and .claude/agents/)', () => {
  const found = S.scanRepo(ROOT).findings.filter((f) => /^(src\/team\/|\.claude\/agents\/)/.test(f.file));
  assert.deepEqual(found.map((f) => f.file + ':' + f.line + ' ' + f.pattern), []);
  // The role-scoped patterns catch the private wording found in the role sources.
  const hits = (t) => S.scanText('src/team/roles/x.md', t, []).map((f) => f.pattern);
  for (const t of ['the cook mid-recipe', 'see rule 26', 'card 0001 ships', 'before Gate B', 'https://x-staging.onrender.com']) assert.ok(hits(t).length, 'caught: ' + t);
  assert.deepEqual(hits('a person in the middle of a task'), []);
  for (const r of roles) {
    const parts = r.body.split(/^## Project block[ \t]*$/m); assert.ok(parts.length <= 2, r.name + ': one project block at most');
    assert.doesNotMatch(parts[0], /\{\{config\./, r.name + ': project values only inside the project block');
    if (parts[1]) assert.match(parts[1], /\{\{config\.[a-zA-Z.]+\}\}/, r.name + ': a project block holds config values');
  }
});
test('Every config value a role uses is a key of the example config, so a repo install can render it', () => {
  const G = require(path.join(ROOT, 'src', 'guides', 'lib.js')); const ex = JSON.parse(read(path.join(ROOT, 'agentio.config.example.json')));
  for (const r of roles) for (const k of G.tokens(r.text)) assert.ok(G.lookup(ex, k).found, r.name + ': ' + k);
});
test('src/team/README.md and team/MODELS.md are generated and current; the README links both docs', () => {
  assert.deepEqual(T.checkDocs(), []);
  const rd = read(path.join(ROOT, 'src', 'team', 'README.md'));
  assert.match(rd, /\(MODELS\.md\)/); assert.match(rd, /\(INDEPENDENCE\.md\)/);
  for (const r of roles) assert.ok(rd.includes('| ' + r.name + ' |'), r.name);
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'src', 'team', 'lib.js'), '--check'], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
});
test('Agent descriptions fit their budget: contextBudget.agentDescriptionChars', () => {
  const ex = JSON.parse(read(path.join(ROOT, 'agentio.config.example.json')));
  const limit = ex.contextBudget.agentDescriptionChars; assert.ok(Number.isInteger(limit), 'the key exists');
  const total = roles.reduce((n, r) => n + r.name.length + r.description.length, 0);
  assert.ok(total <= limit, 'name + description total ' + total + ' > ' + limit);
  assert.ok(limit - total <= 200, 'the cap sits just above the measured total (' + total + ' of ' + limit + ')');
});

test('Item 2: no role both writes and reviews a class, every class has a reviewer, and --check enforces it', () => {
  assert.deepEqual(T.checkClasses(), []);
  for (const c of T.CLASSES) assert.ok(roles.some((r) => r.reviews.includes(c) && !r.writes.includes(c)), c + ' has a reviewer that does not write it');
  for (const c of T.CLASSES) assert.ok(roles.some((r) => r.reviews.includes(c) && !r.writes.length), c + ' has a reviewer that writes nothing');
  const bad = roles.map((r) => (r.name === 'builder' ? Object.assign({}, r, { reviews: ['code'] }) : r));
  assert.match(T.checkClasses(bad).join('\n'), /class code: builder both write and review it/);
  assert.match(T.checkClasses(roles.map((r) => Object.assign({}, r, { reviews: r.reviews.filter((c) => c !== 'page') }))).join('\n'), /class page: no role reviews it/);
  const rj = JSON.parse(read(path.join(ROOT, 'src', 'team', 'roles.json'))).roles;
  assert.deepEqual(Object.keys(rj), SIX); assert.deepEqual(rj.builder, { writes: ['code', 'tests'], reviews: [] });
});
test('Item 6: every role that reviews a class with a record file has the Write tool', () => {
  for (const r of roles.filter((x) => x.reviews.some((c) => T.RECORDED.includes(c)))) assert.ok(r.tools.includes('Write'), r.name);
  assert.ok(roles.find((r) => r.name === 'user-advocate').tools.includes('Write'), 'the user advocate records its findings');
  for (const n of ['codebase-owner', 'definition-checker', 'user-advocate']) assert.equal(roles.find((r) => r.name === n).tools.includes('Edit'), false, n + ': a reviewer writes only its record');
});
test('Item 12: the repo\'s own agentio.config.json has every key the example has', () => {
  const ex = JSON.parse(read(path.join(ROOT, 'agentio.config.example.json'))); const own = JSON.parse(read(path.join(ROOT, 'agentio.config.json')));
  const keys = (o, p) => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? keys(v, p + k + '.') : [p + k]));
  const have = new Set(keys(own, '')); for (const k of keys(ex, '')) assert.ok(have.has(k), 'missing ' + k);
});
test('Item 9: the always-loaded total (skills + agents) fits contextBudget.alwaysLoadedTotalChars, set just above it; install --check prints it', () => {
  const ex = JSON.parse(read(path.join(ROOT, 'agentio.config.example.json'))); const limit = ex.contextBudget.alwaysLoadedTotalChars; assert.ok(Number.isInteger(limit));
  const home = TMP.make('budgethome-'); const ienv = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete ienv.CLAUDE_PROJECT_DIR;
  const run = (...a) => cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), ...a], { encoding: 'utf8', env: ienv });
  const repo = TMP.make('budgetrepo-'); assert.equal(run(repo).status, 0);
  const r = run('--check', repo); assert.equal(r.status, 0, r.stdout + r.stderr);
  const m = /^Always-loaded text: (\d+) of (\d+) characters \(skills (\d+), agents (\d+)\)\.$/m.exec(r.stdout); assert.ok(m, r.stdout);
  assert.equal(Number(m[2]), limit); assert.ok(Number(m[1]) <= limit, m[1] + ' > ' + limit); assert.ok(limit - Number(m[1]) <= 300, 'the cap sits just above the measured total (' + m[1] + ' of ' + limit + ')');
  // Over the budget is a warning, not a failure.
  fs.mkdirSync(repo + '/.claude/skills/mine', { recursive: true }); fs.writeFileSync(repo + '/.claude/skills/mine/SKILL.md', '---\nname: mine\ndescription: ' + 'x'.repeat(400) + '\n---\n');
  const w = run('--check', repo); assert.equal(w.status, 0, 'over the budget is a warning only'); assert.match(w.stdout, new RegExp('^Warning: always-loaded text is over its budget: \\d+ of ' + limit, 'm'));
});
test('No removed role is named as a role where the kit tells an agent what to do: flow skill, INDEPENDENCE.md, README, guides', () => {
  const G = require(path.join(ROOT, 'src', 'guides', 'lib.js'));
  const files = ['src/workflow/skills/flow/SKILL.md', 'src/team/INDEPENDENCE.md', 'README.md', 'src/workflow/INSTALL.md'].concat(G.listGuides().map((g) => path.relative(ROOT, g.file))).filter((f) => fs.existsSync(path.join(ROOT, f)));
  const named = new RegExp('\\b(' + REMOVED.filter((n) => n.includes('-')).join('|') + ')\\b|`(' + REMOVED.join('|') + ')`|\\b(CTO|CEO)\\b|22 roles');
  for (const f of files) assert.doesNotMatch(read(path.join(ROOT, f)), named, f);
});
test('Every agent but the builder has a model in its own file; the builder has none (a reviewer never gets the task\'s model)', () => {
  for (const n of ['codebase-owner', 'definition-checker', 'research-auditor', 'user-advocate', 'researcher']) assert.ok(roles.find((r) => r.name === n).meta.model, n + ' has its own model');
  assert.equal(roles.find((r) => r.name === 'builder').meta.model, undefined);
});
test('Tools: user-advocate has Write and Bash but not Edit; research-auditor has Edit', () => {
  const ua = roles.find((r) => r.name === 'user-advocate'); const ra = roles.find((r) => r.name === 'research-auditor');
  assert.ok(ua.tools.includes('Write') && ua.tools.includes('Bash') && !ua.tools.includes('Edit'));
  assert.ok(ra.tools.includes('Edit'));
});
test('Skill descriptions keep their trigger words: rtl (reviewing; Hebrew, Arabic, Persian), ship-pr (screenshot method), readable-plans (plan mode, plans folder)', () => {
  const G = require(path.join(ROOT, 'src', 'guides', 'lib.js')); const d = (n) => G.parse(read(path.join(ROOT, 'src', 'guides', n, 'SKILL.md'))).meta.description;
  assert.match(d('rtl'), /reviewing/); for (const w of ['Hebrew', 'Arabic', 'Persian']) assert.match(d('rtl'), new RegExp(w));
  assert.match(d('ship-pr'), /screenshot method/); assert.match(d('readable-plans'), /plan mode/); assert.match(d('readable-plans'), /plans folder/);
});
test('The old roles\' homes: architecture and task-definition are guides; the folded ones are not', () => {
  const G = require(path.join(ROOT, 'src', 'guides', 'lib.js'));
  for (const n of ['architecture', 'task-definition']) assert.ok(G.listGuides().some((x) => x.name === n), n + ' is a guide');
  for (const n of ['orchestrating', 'token-review', 'knowledge', 'kit-boundary']) assert.equal(G.listGuides().some((x) => x.name === n), false, n + ' was folded into an existing home');
});

test('T14 item 6: the model split. Builder on Sonnet unless the task is security, guard or installer; main review on Sonnet (Opus when the diff touches securityPaths); re-checks on Sonnet; simple checks on Haiku', () => {
  for (const t of [{ kind: 'feature', size: 'L' }, { size: 'XL' }, { kind: 'feature' }]) assert.equal(T.modelFor(t).model, 'sonnet', JSON.stringify(t) + ': a non-security build is not sent to Opus by its size');
  for (const kind of ['guard', 'installer', 'security']) assert.deepEqual(T.modelFor({ kind, size: 'S' }), { model: 'opus', effort: 'high', tier: 'security', source: 'kind' }, kind);
  assert.deepEqual(T.modelFor({ kind: 'feature', size: 'S', security: true }), { model: 'opus', effort: 'high', tier: 'security', source: 'security' }, 'a task that declares security');
  assert.equal(T.modelFor({ kind: 'feature', security: false }).model, 'sonnet');
  assert.equal(T.modelFor({ kind: 'feature', security: true, model: 'sonnet' }).model, 'opus', 'a card model below the security tier is refused when security applies'); assert.equal(T.modelFor({ kind: 'feature', security: 'true' }).model, 'opus', 'the string counts too'); assert.equal(T.modelFor({ kind: 'feature', security: true, model: 'fable' }).model, 'fable', 'a model above the tier is fine');
  assert.equal(T.modelFor({ kind: 'bug' }).tier, 'debug', 'T13: a bug is still debug on Opus'); assert.equal(T.modelFor({ kind: 'bug' }).model, 'opus');
  assert.deepEqual(T.modelFor({ kind: 'review' }), { model: 'sonnet', effort: 'high', tier: 'review', source: 'kind' });
  assert.deepEqual(T.modelFor({ kind: 'recheck' }), { model: 'sonnet', effort: 'medium', tier: 'recheck', source: 'kind' });
  assert.deepEqual(T.modelFor({ kind: 'check' }), { model: 'haiku', effort: 'low', tier: 'lookup', source: 'kind' });
  assert.deepEqual(T.checkRoles(), [], 'every role still uses a model/effort pair of the table');
});

test('T14 review: a task touching a security path runs on the security tier whatever its kind; a card model below it is refused', () => {
  const PATHS = ['src/guards/x.js', 'src/guards/rules/a.js', 'src/core/hook.js', '.claude/core/safety.js', '.claude/guards/secrets.js', 'install.js', 'src/scripts/install/copy.js', 'src/team/lib.js'];
  assert.ok(Array.isArray(TABLE.securityPaths) && TABLE.securityPaths.length >= 6);
  for (const f of PATHS) assert.deepEqual(T.modelFor({ kind: 'feature', files: [f] }), { model: 'opus', effort: 'high', tier: 'security', source: 'path' }, f);
  assert.equal(T.modelFor({ kind: 'feature', files: ['./src/guards/x.js'] }).source, 'path', 'a leading ./');
  assert.equal(T.modelFor({ kind: 'feature', files: ['src/a.js', 'src/guards/*.js'] }).model, 'opus', 'a glob in the list');
  for (const f of ['src/guards-doc.js', 'docs/install.js.md', 'src/a.js', 'src/team/README.md']) assert.equal(T.modelFor({ kind: 'feature', files: [f] }).model, 'sonnet', f);
  assert.equal(T.modelFor({ kind: 'feature', files: ['src/guards/x.js'], model: 'sonnet' }).model, 'opus', 'a card model below the tier is refused');
  assert.equal(T.modelFor({ kind: 'feature', files: ['src/guards/x.js'], model: 'fable' }).model, 'fable');
  assert.equal(T.modelFor({ kind: 'bug', files: ['src/guards/x.js'] }).tier, 'debug', 'a kind already on Opus stays as it is');
  assert.equal(T.modelFor({ kind: 'feature', files: ['src/guards/x.js'], model: 'sonnet' }).source, 'path');
});
