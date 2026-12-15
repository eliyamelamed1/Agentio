'use strict';
const TMP = require('../../test/tmp.js');
// guides/: how-to guides tagged by task kind, values from agentio.config.json, an index that cannot go stale.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const G = require(path.join(ROOT, 'guides', 'lib.js'));
const read = (f) => fs.readFileSync(f, 'utf8');
const guides = G.listGuides();
const byName = (n) => guides.find((g) => g.name === n);
const EXAMPLE = JSON.parse(read(path.join(ROOT, 'agentio.config.example.json')));
const SAMPLE = { commands: { test: 'make check', typecheck: null }, branches: { main: 'trunk' }, language: 'French' };

test('Every guide has a tag (any task or code only), a name equal to its folder, and a one-line description under 200 characters', () => {
  assert.ok(guides.length >= 20, 'the moved guides and the three new ones are here: ' + guides.length);
  for (const g of guides) {
    assert.ok(['any task', 'code only'].includes(g.applies), g.name + ' applies: ' + g.applies);
    assert.equal(g.meta.name, path.basename(g.dir), g.name + ': name must be the folder name');
    assert.match(g.name, /^[a-z0-9]+(-[a-z0-9]+)*$/, g.name);
    assert.ok(g.description.length >= 30 && g.description.length < 200, g.name + ' description length ' + g.description.length);
    assert.doesNotMatch(g.description, /[\r\n]/);
    assert.match(g.description, /^Use /, g.name + ': a description says when to use the guide');
    assert.deepEqual(Object.keys(g.meta).sort(), ['applies', 'description', 'name'], g.name + ': frontmatter holds name, description, applies');
  }
});
test('The three new guides exist, are tagged any task, and stay under 60 lines', () => {
  for (const n of ['research', 'checking-claims', 'artifact-work']) {
    const g = byName(n); assert.ok(g, n); assert.equal(g.applies, 'any task', n);
    assert.ok(read(g.file).split('\n').length <= 60, n + ' is under 60 lines');
  }
});
test('A research task loads no guide tagged code only; a code task loads all', () => {
  const r = G.guidesFor('research'); assert.ok(r.length >= 3);
  assert.ok(r.every((g) => g.applies === 'any task'));
  assert.deepEqual(r.map((g) => g.name).filter((n) => ['research', 'checking-claims', 'artifact-work'].includes(n)).sort(), ['artifact-work', 'checking-claims', 'research']);
  assert.ok(!r.some((g) => ['testing', 'react', 'git', 'typescript'].includes(g.name)));
  for (const t of ['feature', 'bug', 'refactor']) assert.equal(G.guidesFor(t).length, guides.length, t);
  assert.ok(G.guidesFor('some-new-kind').every((g) => g.applies === 'any task'), 'an unknown task kind is treated like research');
});
test('A guide with a config value renders that value for a sample config', () => {
  assert.equal(G.render('run {{config.commands.test}} on {{config.branches.main}} in {{config.language}}', SAMPLE), 'run make check on trunk in French');
  assert.equal(G.render('{{config.commands.test}} {{config.commands.test}}', SAMPLE), 'make check make check');
  assert.equal(G.render('no tokens here', SAMPLE), 'no tokens here');
  // a real guide: the testing guide shows the project's test command
  const out = G.render(read(byName('testing').file), SAMPLE, { known: EXAMPLE });
  assert.ok(out.includes('make check')); assert.doesNotMatch(out, /\{\{config\./);
});
test('A token with an unknown key throws and names the key', () => {
  assert.throws(() => G.render('x {{config.commands.nope}}', SAMPLE), /commands\.nope/);
  assert.throws(() => G.render('x {{config.nothing.at.all}}', SAMPLE), /nothing\.at\.all/);
  assert.throws(() => G.render('x {{config.commands}}', SAMPLE), /commands/, 'a section is not a value');
});
test('A token whose value is null renders a clear "not set" message naming the key', () => {
  assert.equal(G.render('{{config.commands.typecheck}}', SAMPLE), '(not set in agentio.config.json: commands.typecheck)');
  // a key the example knows but this config lacks counts as not set, not as a typo
  assert.equal(G.render('{{config.paths.docs}}', SAMPLE, { known: EXAMPLE }), '(not set in agentio.config.json: paths.docs)');
  assert.throws(() => G.render('{{config.paths.docs}}', SAMPLE), /paths\.docs/, 'without the example it is unknown');
});
test('The artifact guide lists desktop, phone, light and dark checks, and the other required habits', () => {
  const t = read(byName('artifact-work').file).toLowerCase();
  for (const w of ['desktop', 'phone', 'light', 'dark', 'console', 'real browser', 'click', 'back up', 'test plan', 'design language']) assert.ok(t.includes(w), w);
  assert.match(t, /desktop[^\n]*phone|phone[^\n]*desktop/); assert.match(t, /light[^\n]*dark|dark[^\n]*light/);
});
test('The research and checking-claims guides carry their required rules', () => {
  const r = read(byName('research').file).toLowerCase();
  for (const w of ['question', 'primary source', 'unknown', 'stop', 'short answer']) assert.ok(r.includes(w), 'research: ' + w);
  const c = read(byName('checking-claims').file).toLowerCase();
  for (const w of ['source', 'computed', 'not verified', 'date']) assert.ok(c.includes(w), 'checking-claims: ' + w);
});
test('INDEX.md is in sync with the guides, and --check says so', () => {
  assert.equal(read(path.join(ROOT, 'guides', 'INDEX.md')), G.indexText(guides));
  for (const g of guides) assert.ok(G.indexText(guides).includes('| ' + g.name + ' | ' + g.applies + ' | '), g.name);
  const cp = require('child_process');
  const ok = cp.spawnSync(process.execPath, [path.join(ROOT, 'guides', 'lib.js'), '--check'], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
});
test('INDEX.md check fails with the guide named when the index is stale or a guide is invalid', () => {
  const os = require('os'); const cp = require('child_process');
  const d = TMP.make('agentioguides-');
  fs.mkdirSync(d + '/alpha'); fs.writeFileSync(d + '/alpha/SKILL.md', '---\nname: alpha\ndescription: Use when testing the index of a small guide set.\napplies: any task\n---\n# a\n');
  fs.writeFileSync(d + '/INDEX.md', G.indexText(G.listGuides(d)));
  assert.equal(G.checkIndex(d).ok, true);
  fs.mkdirSync(d + '/beta'); fs.writeFileSync(d + '/beta/SKILL.md', '---\nname: beta\ndescription: Use when a second guide is added without the index.\napplies: code only\n---\n# b\n');
  const stale = G.checkIndex(d); assert.equal(stale.ok, false); assert.match(stale.problems.join('\n'), /INDEX\.md/);
  fs.writeFileSync(d + '/INDEX.md', G.indexText(G.listGuides(d))); assert.equal(G.checkIndex(d).ok, true);
  fs.writeFileSync(d + '/beta/SKILL.md', '---\nname: beta\ndescription: Use when the tag is missing from a guide.\n---\n# b\n');
  const bad = G.checkIndex(d); assert.equal(bad.ok, false); assert.match(bad.problems.join('\n'), /beta.*applies/);
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'guides', 'lib.js'), '--check', d], { encoding: 'utf8' });
  assert.equal(r.status, 1); assert.match(r.stdout + r.stderr, /beta/);
});
test('Every {{config.…}} token used in a guide exists in agentio.config.example.json, and every new key is documented in _help', () => {
  const used = new Set();
  for (const g of guides) for (const f of G.guideFiles(g)) if (/\.md$/.test(f)) for (const k of G.tokens(read(path.join(g.dir, f)))) used.add(k);
  assert.ok(used.size >= 5, 'guides use config values: ' + used.size);
  const pick = (o, k) => k.split('.').reduce((a, p) => (a && Object.prototype.hasOwnProperty.call(a, p) ? a[p] : undefined), o);
  for (const k of used) assert.notStrictEqual(pick(EXAMPLE, k), undefined, 'config example lacks ' + k);
  for (const k of used) assert.ok(new RegExp('\\b' + k.split('.')[0] + '\\b').test(EXAMPLE._help), '_help does not explain the section of ' + k);
  assert.match(EXAMPLE._help, /paths:[^.]*docs/, 'the new key paths.docs is explained in _help');
});
test('Size budget: guide description lines total at most 4,000 characters, and no SKILL.md is over 250 lines', () => {
  const total = guides.reduce((n, g) => n + g.description.length, 0);
  assert.ok(total <= 4000, 'descriptions total ' + total);
  for (const g of guides) for (const f of G.guideFiles(g)) if (/\.md$/.test(f)) assert.ok(read(path.join(g.dir, f)).split('\n').length <= 250, g.name + '/' + f + ' is over 250 lines');
});
test('Moved guides keep the owner\'s rules: spot checks that the method survived the cleaning', () => {
  assert.match(read(byName('bug-learning').file), /Level 2/);
  assert.match(read(byName('testing').file), /cheapest layer/);
  assert.match(read(byName('rtl').file), /logical/i);
  assert.equal(byName('hebrew-rtl'), undefined, 'hebrew-rtl became the generic rtl guide');
  for (const n of ['impeccable', 'grilling', 'agent-teams', 'factory', 'neon', 'knowledge']) assert.equal(byName(n), undefined, n + ' is not a guide');
});
test('The flow skill tells the agent to pick guides, in at most 3 added lines, and a research task uses only any-task guides', () => {
  const t = read(path.join(ROOT, 'workflow', 'skills', 'flow', 'SKILL.md'));
  const lines = t.split('\n').filter((l) => /guides/i.test(l)); assert.ok(lines.length >= 1 && lines.length <= 3, 'lines mentioning guides: ' + lines.length);
  assert.match(lines.join('\n'), /any task/); assert.match(lines.join('\n'), /research/i);
});

test('Skill descriptions fit the budget: name + description of every skill the kit installs (flow + guides + factory + weekly-check + evals) stay within contextBudget.skillDescriptionChars', () => {
  // Deliberate change (T8 review): 4,770 sat exactly at the measured total, so a needed trigger word could only go in by cutting another;
  // +150 is the stated working margin (docs/decisions/0008).
  const limit = EXAMPLE.contextBudget.skillDescriptionChars; assert.equal(limit, 4920, 'the budget key exists and is 4,920 (4,770 + a working margin of 150)');
  assert.match(EXAMPLE._help, /skillDescriptionChars/, 'documented in _help');
  const skills = guides.map((g) => g.meta).concat(fs.readdirSync(path.join(ROOT, 'workflow', 'skills')).filter((n) => n === 'flow').map((n) => G.parse(read(path.join(ROOT, 'workflow', 'skills', n, 'SKILL.md'))).meta));
  for (const f of ['factory/SKILL.md', 'factory/weekly-check/SKILL.md', 'evals/SKILL.md']) skills.push(G.parse(read(path.join(ROOT, f))).meta);
  assert.ok(skills.length === guides.length + 4);
  const total = skills.reduce((n, m) => n + m.name.length + m.description.length, 0);
  assert.ok(total <= limit, 'name + description total ' + total + ' > ' + limit); assert.ok(limit - total <= 250, 'a tight ceiling with a small working margin (' + total + ' of ' + limit + ')');
});
test('The flow skill description keeps its trigger phrases: the flow starting by itself is the owner\'s key requirement', () => {
  const d = G.parse(read(path.join(ROOT, 'workflow', 'skills', 'flow', 'SKILL.md'))).meta.description;
  assert.match(d, /Start it unasked/, 'starts without being asked');
  for (const w of ['feature', 'refactor', 'research']) assert.match(d, new RegExp('\\b' + w + '\\b'), w);
  assert.match(d, /hook "\[flow\]"/, 'the hook message'); assert.match(d, /\/flow\b/, 'the command');
  assert.match(d, /Not for quick questions/, 'what it is not for');
});
test('The vaguest descriptions say WHEN precisely, and artifact-work and design-workflow are clearly different', () => {
  assert.doesNotMatch(byName('testing').description, /any logic/);
  assert.doesNotMatch(byName('checking-claims').description, /any fact, number or date/);
  assert.doesNotMatch(byName('structure').description, /creating a new file,/);
  assert.doesNotMatch(byName('research').description, /find something out/);
  assert.match(byName('artifact-work').description, /single page|one file|chat/); assert.match(byName('design-workflow').description, /code repo|repository/);
  assert.doesNotMatch(byName('artifact-work').description, /visible UI change/); assert.doesNotMatch(byName('design-workflow').description, /single file|in a chat/);
  assert.match(read(byName('artifact-work').file), /clickable options inside the page, not as a chat question/);
});
test('Guides carry no private-app wording: no recipe or cooking examples, system-guide says when it applies', () => {
  assert.match(read(byName('system-guide').file), /Applies when/i);
  for (const g of guides) for (const f of G.guideFiles(g)) if (/\.md$/.test(f)) assert.doesNotMatch(read(path.join(g.dir, f)), /\b(recipes?|cook\w*|chefs?|ingredients?)\b/i, g.name + '/' + f);
  assert.doesNotMatch(read(byName('design-workflow').file), /\b\d+ px apart|80 px between/);
  assert.doesNotMatch(read(byName('testing').file), /hosted CI is advisory/);
  assert.doesNotMatch(read(byName('claude-md').file), /150.200 instructions/);
});
