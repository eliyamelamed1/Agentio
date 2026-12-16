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
test('Model names live in one place: no role body, flow skill or guide names a model as the one to use', () => {
  const MODEL = /\b(opus|sonnet|haiku|fable)\b/i;
  for (const r of roles) assert.doesNotMatch(r.body, MODEL, r.name + ': the body names a model; the frontmatter and team/models.json hold them');
  for (const f of ['src/workflow/skills/flow/SKILL.md', 'src/workflow/skills/flow/review.md', 'src/team/INDEPENDENCE.md']) assert.doesNotMatch(read(path.join(ROOT, f)), MODEL, f);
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
test('The plan page shows the table\'s model for a ticket with none, and the card\'s own when it has one', () => {
  const P = require(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'plan-page.js'));
  const d = JSON.parse(read(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'test', 'fixtures', 'plan.json')));
  d.tasks = d.tasks.slice(0, 2); d.tasks[0].model = 'Opus · high'; delete d.tasks[1].model; d.tasks[1].size = 'S';
  const html = P.renderPlan(d, { esc: (s) => String(s), chips: () => '', reply: 'ok' });
  const row = (id) => (new RegExp('<li data-ticket="' + id + '">[\\s\\S]*?</li>').exec(html) || [''])[0];
  assert.match(row(d.tasks[0].id), /<em>Opus · high</); assert.match(row(d.tasks[1].id), /<em>Sonnet/, 'size S falls back to the table');
  const bare = Object.assign({}, d.tasks[1]); delete bare.size; delete bare.kind; bare.id = 'TX'; d.tasks = [bare];
  const html2 = P.renderPlan(d, { esc: (s) => String(s), chips: () => '', reply: 'ok' });
  const tx = (new RegExp('<li data-ticket="TX">[\\s\\S]*?</li>').exec(html2) || [''])[0];
  assert.match(tx, /<em>Sonnet/, 'item 8: no kind, no size: the mid tier, not Opus');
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
  assert.match(read(path.join(ROOT, 'src', 'workflow', 'hooks', 'test', 'helper.js')), /'research-auditor' : 'codebase-owner'/);
  const rj = JSON.parse(read(path.join(ROOT, 'src', 'team', 'roles.json'))).roles;
  assert.deepEqual(Object.keys(rj), SIX); assert.deepEqual(rj.builder, { writes: ['code', 'tests'], reviews: [] });
});
test('Item 6: every role that reviews a class with a record file has the Write tool; the refusal names the Write tool', () => {
  for (const r of roles.filter((x) => x.reviews.some((c) => T.RECORDED.includes(c)))) assert.ok(r.tools.includes('Write'), r.name);
  assert.ok(roles.find((r) => r.name === 'user-advocate').tools.includes('Write'), 'the user advocate records its findings');
  for (const n of ['codebase-owner', 'definition-checker', 'user-advocate']) assert.equal(roles.find((r) => r.name === n).tools.includes('Edit'), false, n + ': a reviewer writes only its record');
  const g = read(path.join(ROOT, 'src', 'guards', 'independence.js')); assert.doesNotMatch(g, /Write\/Edit|Write or Edit tool/); assert.match(g, /writes it with the Write tool/);
});
test('Item 12: the repo\'s own agentio.config.json has every key the example has', () => {
  const ex = JSON.parse(read(path.join(ROOT, 'agentio.config.example.json'))); const own = JSON.parse(read(path.join(ROOT, 'agentio.config.json')));
  const keys = (o, p) => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? keys(v, p + k + '.') : [p + k]));
  const have = new Set(keys(own, '')); for (const k of keys(ex, '')) assert.ok(have.has(k), 'missing ' + k);
});
test('Item 9: the always-loaded total (skills + agents + the no-flow line) fits contextBudget.alwaysLoadedTotalChars, set just above it', () => {
  const G = require(path.join(ROOT, 'src', 'guides', 'lib.js')); const ex = JSON.parse(read(path.join(ROOT, 'agentio.config.example.json')));
  const limit = ex.contextBudget.alwaysLoadedTotalChars; assert.ok(Number.isInteger(limit));
  const skills = G.listGuides().map((g) => g.meta).concat(['src/workflow/skills/flow/SKILL.md', 'src/factory/SKILL.md', 'src/factory/weekly-check/SKILL.md', 'src/evals/SKILL.md'].map((f) => G.parse(read(path.join(ROOT, f))).meta)).reduce((n, m) => n + m.name.length + m.description.length, 0);
  const agents = roles.reduce((n, r) => n + r.name.length + r.description.length, 0);
  const d = TMP.make('budget-'); const hooks = path.join(ROOT, 'src', 'workflow', 'hooks');
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d, HOME: d, USERPROFILE: d }); delete env.FLOW_HOOK;
  const turn = cp.spawnSync(process.execPath, [path.join(hooks, 'flow-turn.js')], { input: JSON.stringify({ cwd: d, hook_event_name: 'UserPromptSubmit', session_id: 's', prompt: 'hello' }), encoding: 'utf8', env }).stdout.split(hooks.replace(/\\/g, '/')).join('').split(hooks).join('');
  assert.match(turn, /No flow is open/);
  const total = skills + agents + turn.length;
  assert.ok(total <= limit, 'always-loaded total ' + total + ' > ' + limit); assert.ok(limit - total <= 300, 'the cap sits just above the measured total (' + total + ' of ' + limit + ')');
  assert.ok(total < 8462 && limit < 8600, 'six agents instead of 22: the total went down (' + total + ', cap ' + limit + ')');
  // install --check prints one line with the total against the target's budget; over it is a warning, not a failure.
  const home = TMP.make('budgethome-'); const ienv = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete ienv.FLOW_HOOK; delete ienv.CLAUDE_PROJECT_DIR;
  const run = (...a) => cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), ...a], { encoding: 'utf8', env: ienv });
  const repo = TMP.make('budgetrepo-'); assert.equal(run(repo).status, 0);
  // Deliberate change (T8 review): install --check prints guards/context.js's total (one function, one number with evals/check.js),
  // not a count of its own; its no-flow line runs the launcher, so it can differ from flow-turn.js alone by a few characters.
  const m = JSON.parse(cp.spawnSync(process.execPath, ['-e', 'console.log(JSON.stringify(require(process.argv[1]).measure(process.argv[2]).totals))', path.join(ROOT, 'src', 'guards', 'context.js'), repo], { encoding: 'utf8', env: ienv }).stdout);
  assert.equal(m.skills, skills); assert.equal(m.agents, agents); assert.ok(m.total <= limit, m.total + ' > ' + limit);
  let r = run('--check', repo); assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, new RegExp('^Always-loaded text: ' + m.total + ' of ' + limit + ' characters \\(skills ' + skills + ', agents ' + agents + ', flow-turn ' + m.hookNoFlow + '\\)\\.$', 'm'));
  fs.mkdirSync(repo + '/.claude/skills/mine', { recursive: true }); fs.writeFileSync(repo + '/.claude/skills/mine/SKILL.md', '---\nname: mine\ndescription: ' + 'x'.repeat(400) + '\n---\n');
  r = run('--check', repo); assert.equal(r.status, 0, 'over the budget is a warning only'); assert.match(r.stdout, new RegExp('^Warning: always-loaded text is over its budget: \\d+ of ' + limit, 'm'));
});
test('No removed role is named as a role where the kit tells an agent what to do: flow skill and prompts, INDEPENDENCE.md, READMEs, guides', () => {
  const G = require(path.join(ROOT, 'src', 'guides', 'lib.js'));
  const files = ['src/workflow/skills/flow/SKILL.md', 'src/workflow/skills/flow/review.md', 'src/workflow/skills/flow/pages.md', 'src/workflow/skills/flow-chat/SKILL.md', 'src/team/INDEPENDENCE.md',
    'src/guards/README.md', 'README.md', 'src/workflow/INSTALL.md', 'src/chat-pack/PROJECT-RULES.template.md'].concat(G.listGuides().map((g) => path.relative(ROOT, g.file)));
  const named = new RegExp('\\b(' + REMOVED.filter((n) => n.includes('-')).join('|') + ')\\b|`(' + REMOVED.join('|') + ')`|\\b(CTO|CEO)\\b|22 roles');
  for (const f of files) assert.doesNotMatch(read(path.join(ROOT, f)), named, f);
  const review = read(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'review.md'));
  const signers = Array.from(review.matchAll(/role `([a-z-]+)`/g), (m) => m[1]);
  assert.ok(signers.length >= 4); for (const s of signers) assert.ok(['codebase-owner', 'definition-checker', 'research-auditor', 'user-advocate'].includes(s), s);
});
test('The flow skill runs the agents: it names the builder, modelFor and the four reviewers', () => {
  const s = read(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'SKILL.md'));
  assert.match(s, /`builder`/); assert.match(s, /modelFor/);
  for (const n of ['codebase-owner', 'definition-checker', 'research-auditor', 'user-advocate', 'researcher']) assert.match(s, new RegExp('`' + n + '`'), n);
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

test('T14 item 6: the model split. Builder on Sonnet unless the task is security, guard or installer; main review on Opus; re-checks on Sonnet; simple checks on Haiku', () => {
  for (const t of [{ kind: 'feature', size: 'L' }, { size: 'XL' }, { kind: 'feature' }]) assert.equal(T.modelFor(t).model, 'sonnet', JSON.stringify(t) + ': a non-security build is not sent to Opus by its size');
  for (const kind of ['guard', 'installer', 'security']) assert.deepEqual(T.modelFor({ kind, size: 'S' }), { model: 'opus', effort: 'high', tier: 'security', source: 'kind' }, kind);
  assert.deepEqual(T.modelFor({ kind: 'feature', size: 'S', security: true }), { model: 'opus', effort: 'high', tier: 'security', source: 'security' }, 'a task that declares security');
  assert.equal(T.modelFor({ kind: 'feature', security: false }).model, 'sonnet');
  assert.equal(T.modelFor({ kind: 'feature', security: true, model: 'sonnet' }).model, 'opus', 'a card model below the security tier is refused when security applies'); assert.equal(T.modelFor({ kind: 'feature', security: 'true' }).model, 'opus', 'the string counts too'); assert.equal(T.modelFor({ kind: 'feature', security: true, model: 'fable' }).model, 'fable', 'a model above the tier is fine');
  assert.equal(T.modelFor({ kind: 'bug' }).tier, 'debug', 'T13: a bug is still debug on Opus'); assert.equal(T.modelFor({ kind: 'bug' }).model, 'opus');
  assert.deepEqual(T.modelFor({ kind: 'review' }), { model: 'opus', effort: 'high', tier: 'review', source: 'kind' });
  assert.deepEqual(T.modelFor({ kind: 'recheck' }), { model: 'sonnet', effort: 'medium', tier: 'recheck', source: 'kind' });
  assert.deepEqual(T.modelFor({ kind: 'check' }), { model: 'haiku', effort: 'low', tier: 'lookup', source: 'kind' });
  assert.deepEqual(T.checkRoles(), [], 'every role still uses a model/effort pair of the table');
});

test('T14 review: a task touching a security path runs on the security tier whatever its kind; a card model below it is refused', () => {
  const PATHS = ['src/guards/x.js', 'src/guards/rules/a.js', 'src/workflow/hooks/flow-state.js', '.claude/guards/launch.js', '.claude/hooks/a.js', 'install.js', 'src/scripts/install/copy.js', 'src/team/lib.js', 'projects/p/agentio-packs.json', 'src/workflow/hooks/agentio-packs-lib.js'];
  assert.ok(Array.isArray(TABLE.securityPaths) && TABLE.securityPaths.length >= 8);
  for (const f of PATHS) assert.deepEqual(T.modelFor({ kind: 'feature', files: [f] }), { model: 'opus', effort: 'high', tier: 'security', source: 'path' }, f);
  assert.equal(T.modelFor({ kind: 'feature', files: ['./src/guards/x.js'] }).source, 'path', 'a leading ./');
  assert.equal(T.modelFor({ kind: 'feature', files: ['src/a.js', 'src/guards/*.js'] }).model, 'opus', 'a glob in the list');
  for (const f of ['src/guards-doc.js', 'docs/install.js.md', 'src/a.js', 'src/team/README.md']) assert.equal(T.modelFor({ kind: 'feature', files: [f] }).model, 'sonnet', f);
  assert.equal(T.modelFor({ kind: 'feature', files: ['src/guards/x.js'], model: 'sonnet' }).model, 'opus', 'a card model below the tier is refused');
  assert.equal(T.modelFor({ kind: 'feature', files: ['src/guards/x.js'], model: 'fable' }).model, 'fable');
  assert.equal(T.modelFor({ kind: 'bug', files: ['src/guards/x.js'] }).tier, 'debug', 'a kind already on Opus stays as it is');
  assert.equal(T.modelFor({ kind: 'feature', files: ['src/guards/x.js'], model: 'sonnet' }).source, 'path');
});
