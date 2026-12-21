'use strict';
// The evals as part of the kit: the skill installs (repo and home), --check sees it.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, node, tmp, ROOT } = H;
const G = require(path.join(ROOT, 'src', 'guides', 'lib.js'));

test('The evals skill: applies to any task, a tight description, installed in a repo and a home, and --check names it when missing', () => {
  const m = G.parse(fs.readFileSync(path.join(ROOT, 'src', 'evals', 'SKILL.md'), 'utf8')).meta;
  assert.equal(m.name, 'evals'); assert.equal(m.applies, 'any task'); assert.ok(m.description.length <= 150, 'description ' + m.description.length);
  assert.ok(G.reservedNames().includes('evals'), 'no guide may take the name');
  for (const home of [false, true]) {
    const d = tmp('evalsinst-'); H.git(d, 'init -q');
    const r = node('install.js', home ? ['--home', d] : [d]); assert.equal(r.code, 0, r.err);
    assert.equal(fs.readFileSync(d + '/.claude/skills/evals/SKILL.md', 'utf8'), fs.readFileSync(path.join(ROOT, 'src', 'evals', 'SKILL.md'), 'utf8'));
    fs.rmSync(d + '/.claude/skills/evals/SKILL.md');
    const c = node('install.js', home ? ['--home', '--check', d] : ['--check', d]); assert.equal(c.code, 1, c.out);
    assert.match(c.err, /^ {2}missing {2}\.claude\/skills\/evals\/SKILL\.md$/m);
  }
});

test('Every installed skill description, the evals one included, still fits the tight skills budget', () => {
  const ex = JSON.parse(fs.readFileSync(path.join(ROOT, 'agentio.config.example.json'), 'utf8'));
  const metas = G.listGuides().map((g) => g.meta).concat(['src/workflow/skills/flow/SKILL.md', 'src/factory/SKILL.md', 'src/factory/weekly-check/SKILL.md', 'src/evals/SKILL.md'].map((f) => G.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')).meta));
  const total = metas.reduce((n, m) => n + m.name.length + m.description.length, 0);
  assert.ok(total <= ex.contextBudget.skillDescriptionChars, total + ' > ' + ex.contextBudget.skillDescriptionChars);
});
