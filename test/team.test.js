'use strict';
// team/: the roles, the one model table, and the docs generated from them.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const T = require(path.join(ROOT, 'team', 'lib.js'));
const S = require(path.join(ROOT, 'scripts', 'facts-scan.js'));
const read = (f) => fs.readFileSync(f, 'utf8');
const roles = T.listRoles();
const TABLE = T.loadTable();

test('22 roles, and every role file names a model and an effort from the table', () => {
  assert.equal(roles.length, 22, roles.map((r) => r.name).join());
  const pairs = Object.values(TABLE.tiers).map((r) => r.model + '/' + r.effort);
  for (const r of roles) {
    assert.ok(r.model && r.effort, r.name + ' has model and effort');
    assert.ok(pairs.includes(r.model + '/' + r.effort), r.name + ': ' + r.model + '/' + r.effort + ' is a row of models.json');
  }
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
  assert.ok(by('research-auditor').reviews.includes('result')); assert.deepEqual(by('researcher').reviews, []); assert.ok(by('backend-engineer').writes.includes('code'));
  assert.equal(by('cto').reviews.includes('plan'), false, 'the cto writes plans');
  assert.deepEqual(by('frontend-engineer').reviews, []); assert.ok(by('tester').writes.includes('tests'));
  assert.ok(roles.filter((r) => r.reviews.length).length >= 6);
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
  assert.match(read(path.join(ROOT, 'team', 'MODELS.md')), /unknown work is treated as a well-specified build, so the planner sets kind/);
  assert.equal(T.label(T.modelFor({ size: 'S' })), 'Sonnet · high');
});
test('Model names live in one place: no role body, flow skill or guide names a model as the one to use', () => {
  const MODEL = /\b(opus|sonnet|haiku|fable)\b/i;
  for (const r of roles) assert.doesNotMatch(r.body, MODEL, r.name + ': the body names a model; the frontmatter and team/models.json hold them');
  for (const f of ['workflow/skills/flow/SKILL.md', 'workflow/skills/flow/review.md', 'team/INDEPENDENCE.md']) assert.doesNotMatch(read(path.join(ROOT, f)), MODEL, f);
  assert.match(read(path.join(ROOT, 'team', 'MODELS.md')), /Opus/);
});
test('No role file contains a private fact outside its project block (the facts scan covers team/ and .claude/agents/)', () => {
  const found = S.scanRepo(ROOT).findings.filter((f) => /^(team\/|\.claude\/agents\/)/.test(f.file));
  assert.deepEqual(found.map((f) => f.file + ':' + f.line + ' ' + f.pattern), []);
  // The role-scoped patterns catch the private wording found in the role sources.
  const hits = (t) => S.scanText('team/roles/x.md', t, []).map((f) => f.pattern);
  for (const t of ['the cook mid-recipe', 'see rule 26', 'card 0001 ships', 'before Gate B', 'https://x-staging.onrender.com']) assert.ok(hits(t).length, 'caught: ' + t);
  assert.deepEqual(hits('a person in the middle of a task'), []);
  for (const r of roles) {
    const parts = r.body.split(/^## Project block[ \t]*$/m); assert.ok(parts.length <= 2, r.name + ': one project block at most');
    assert.doesNotMatch(parts[0], /\{\{config\./, r.name + ': project values only inside the project block');
    if (parts[1]) assert.match(parts[1], /\{\{config\.[a-zA-Z.]+\}\}/, r.name + ': a project block holds config values');
  }
});
test('Every config value a role uses is a key of the example config, so a repo install can render it', () => {
  const G = require(path.join(ROOT, 'guides', 'lib.js')); const ex = JSON.parse(read(path.join(ROOT, 'agentio.config.example.json')));
  for (const r of roles) for (const k of G.tokens(r.text)) assert.ok(G.lookup(ex, k).found, r.name + ': ' + k);
});
test('team/README.md and team/MODELS.md are generated and current; the README answers its question and links both docs', () => {
  assert.deepEqual(T.checkDocs(), []);
  const rd = read(path.join(ROOT, 'team', 'README.md'));
  assert.match(rd, /who does what, on which model, and who may review/); assert.match(rd, /\(MODELS\.md\)/); assert.match(rd, /\(INDEPENDENCE\.md\)/);
  for (const r of roles) assert.ok(rd.includes('| ' + r.name + ' |'), r.name);
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'team', 'lib.js'), '--check'], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr);
});
test('The plan page shows the table\'s model for a ticket with none, and the card\'s own when it has one', () => {
  const P = require(path.join(ROOT, 'workflow', 'skills', 'flow', 'plan-page.js'));
  const d = JSON.parse(read(path.join(ROOT, 'workflow', 'skills', 'flow', 'test', 'fixtures', 'plan.json')));
  d.tasks = d.tasks.slice(0, 2); d.tasks[0].model = 'Opus · high'; delete d.tasks[1].model; d.tasks[1].size = 'S';
  const html = P.renderPlan(d, { esc: (s) => String(s), chips: () => '', reply: 'ok' });
  const row = (id) => (new RegExp('<li data-ticket="' + id + '">[\\s\\S]*?</li>').exec(html) || [''])[0];
  assert.match(row(d.tasks[0].id), /chip mdl">Opus</); assert.match(row(d.tasks[1].id), /chip mdl">Sonnet</, 'size S falls back to the table');
  const bare = Object.assign({}, d.tasks[1]); delete bare.size; delete bare.kind; bare.id = 'TX'; d.tasks = [bare];
  const html2 = P.renderPlan(d, { esc: (s) => String(s), chips: () => '', reply: 'ok' });
  const tx = (new RegExp('<li data-ticket="TX">[\\s\\S]*?</li>').exec(html2) || [''])[0];
  assert.match(tx, /chip mdl">Sonnet</, 'item 8: no kind, no size: the mid tier, not Opus');
});
test('Agent descriptions fit their budget: contextBudget.agentDescriptionChars, documented in _help', () => {
  const ex = JSON.parse(read(path.join(ROOT, 'agentio.config.example.json')));
  const limit = ex.contextBudget.agentDescriptionChars; assert.ok(Number.isInteger(limit), 'the key exists');
  assert.match(ex._help, /agentDescriptionChars/);
  const total = roles.reduce((n, r) => n + r.name.length + r.description.length, 0);
  assert.ok(total <= limit, 'name + description total ' + total + ' > ' + limit);
  assert.ok(limit - total <= 200, 'the cap sits just above the measured total (' + total + ' of ' + limit + ')');
});

test('Item 2: no role both writes and reviews a class, every class has a reviewer, and --check enforces it', () => {
  assert.deepEqual(T.checkClasses(), []);
  for (const c of T.CLASSES) assert.ok(roles.some((r) => r.reviews.includes(c) && !r.writes.includes(c)), c + ' has a reviewer that does not write it');
  const bad = roles.map((r) => (r.name === 'cto' ? Object.assign({}, r, { reviews: ['plan', 'code'] }) : r));
  assert.match(T.checkClasses(bad).join('\n'), /class plan: cto both write and review it/);
  assert.match(T.checkClasses(roles.map((r) => Object.assign({}, r, { reviews: r.reviews.filter((c) => c !== 'page') }))).join('\n'), /class page: no role reviews it/);
  const review = read(path.join(ROOT, 'workflow', 'skills', 'flow', 'review.md'));
  assert.match(review, /role `research-auditor`, class `result`/); assert.doesNotMatch(review, /role `researcher`/);
  assert.match(read(path.join(ROOT, 'workflow', 'hooks', 'test', 'helper.js')), /'research-auditor' : 'codebase-owner'/);
  assert.deepEqual(JSON.parse(read(path.join(ROOT, 'team', 'roles.json'))).roles.cto, { writes: ['plan'], reviews: ['code'] });
});
test('Item 6: every role that reviews a class with a record file has the Write tool; the refusal names the Write tool', () => {
  for (const r of roles.filter((x) => x.reviews.some((c) => T.RECORDED.includes(c)))) assert.ok(r.tools.includes('Write'), r.name);
  assert.ok(roles.find((r) => r.name === 'kit-keeper').tools.includes('Write'));
  const g = read(path.join(ROOT, 'guards', 'independence.js')); assert.doesNotMatch(g, /Write\/Edit|Write or Edit tool/); assert.match(g, /writes it with the Write tool/);
});
test('Items 5 and 12: roles use plain words and no app-specific process (cards, risk tier, waves, gates, north-star ...)', () => {
  const JARGON = /\bcards?\b|risk tier|value link|\bwaves?\b|\bgates?\b|north-star|launch readiness|channel plan|blocked-by|\bintake\b|done checklist|check log|decisions log|phone first/i;
  for (const r of roles) assert.doesNotMatch(r.text, JARGON, r.name);
  for (const n of ['backend-engineer', 'frontend-engineer', 'tester']) assert.match(roles.find((r) => r.name === n).body, /LESSONS\.md/, n + ' names the lessons file that exists');
  for (const n of ['quality-lead', 'staging-patrol', 'qa-explorer']) assert.match(roles.find((r) => r.name === n).text, /if configured|configured one/, n);
  assert.doesNotMatch(read(path.join(ROOT, 'team', 'README.md')), /north-star|launch readiness/);
});
test('Item 12: the repo\'s own agentio.config.json has every key the example has', () => {
  const ex = JSON.parse(read(path.join(ROOT, 'agentio.config.example.json'))); const own = JSON.parse(read(path.join(ROOT, 'agentio.config.json')));
  const keys = (o, p) => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? keys(v, p + k + '.') : [p + k]));
  const have = new Set(keys(own, '')); for (const k of keys(ex, '')) assert.ok(have.has(k), 'missing ' + k);
});
test('Item 9: the always-loaded total (skills + agents + the no-flow line) fits contextBudget.alwaysLoadedTotalChars, set just above it', () => {
  const G = require(path.join(ROOT, 'guides', 'lib.js')); const ex = JSON.parse(read(path.join(ROOT, 'agentio.config.example.json')));
  const limit = ex.contextBudget.alwaysLoadedTotalChars; assert.ok(Number.isInteger(limit)); assert.match(ex._help, /alwaysLoadedTotalChars/);
  const skills = G.listGuides().map((g) => g.meta).concat(G.parse(read(path.join(ROOT, 'workflow', 'skills', 'flow', 'SKILL.md'))).meta).reduce((n, m) => n + m.name.length + m.description.length, 0);
  const agents = roles.reduce((n, r) => n + r.name.length + r.description.length, 0);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'budget-')); const hooks = path.join(ROOT, 'workflow', 'hooks');
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d, HOME: d, USERPROFILE: d }); delete env.FLOW_HOOK;
  const turn = cp.spawnSync(process.execPath, [path.join(hooks, 'flow-turn.js')], { input: JSON.stringify({ cwd: d, hook_event_name: 'UserPromptSubmit', session_id: 's', prompt: 'hello' }), encoding: 'utf8', env }).stdout.split(hooks.replace(/\\/g, '/')).join('').split(hooks).join('');
  assert.match(turn, /No flow is open/);
  const total = skills + agents + turn.length;
  assert.ok(total <= limit, 'always-loaded total ' + total + ' > ' + limit); assert.ok(limit - total <= 300, 'the cap sits just above the measured total (' + total + ' of ' + limit + ')');
  // install --check prints one line with the total against the target's budget; over it is a warning, not a failure.
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'budgethome-')); const ienv = Object.assign({}, process.env, { HOME: home, USERPROFILE: home }); delete ienv.FLOW_HOOK; delete ienv.CLAUDE_PROJECT_DIR;
  const run = (...a) => cp.spawnSync(process.execPath, [path.join(ROOT, 'install.js'), ...a], { encoding: 'utf8', env: ienv });
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'budgetrepo-')); assert.equal(run(repo).status, 0);
  let r = run('--check', repo); assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, new RegExp('^Always-loaded text: ' + total + ' of ' + limit + ' characters \\(skills ' + skills + ', agents ' + agents + ', flow-turn ' + turn.length + '\\)\\.$', 'm'));
  fs.mkdirSync(repo + '/.claude/skills/mine', { recursive: true }); fs.writeFileSync(repo + '/.claude/skills/mine/SKILL.md', '---\nname: mine\ndescription: ' + 'x'.repeat(400) + '\n---\n');
  r = run('--check', repo); assert.equal(r.status, 0, 'over the budget is a warning only'); assert.match(r.stdout, /^Warning: always-loaded text is over its budget: \d+ of 8600/m);
  r = run('--home', '--check', ROOT); assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /always-loaded text/i);
});
