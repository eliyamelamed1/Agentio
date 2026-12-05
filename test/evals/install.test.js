'use strict';
// The evals as part of the kit: the skill installs (repo and home), --check sees it, the scripts and the baseline are protected kit
// files in a home while a flow is open (the cases stay editable), and the tamper check fingerprints the scripts.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, node, tmp, ROOT } = H;
const W = require(path.join(ROOT, 'workflow', 'hooks', 'test', 'helper.js'));
const G = require(path.join(ROOT, 'guides', 'lib.js'));

test('The evals skill: applies to any task, a tight description, installed in a repo and a home, and --check names it when missing', () => {
  const m = G.parse(fs.readFileSync(path.join(ROOT, 'evals', 'SKILL.md'), 'utf8')).meta;
  assert.equal(m.name, 'evals'); assert.equal(m.applies, 'any task'); assert.ok(m.description.length <= 150, 'description ' + m.description.length);
  assert.ok(G.reservedNames().includes('evals'), 'no guide may take the name');
  for (const home of [false, true]) {
    const d = tmp('evalsinst-'); H.git(d, 'init -q');
    const r = node('install.js', home ? ['--home', d] : [d]); assert.equal(r.code, 0, r.err);
    assert.equal(fs.readFileSync(d + '/.claude/skills/evals/SKILL.md', 'utf8'), fs.readFileSync(path.join(ROOT, 'evals', 'SKILL.md'), 'utf8'));
    fs.rmSync(d + '/.claude/skills/evals/SKILL.md');
    const c = node('install.js', home ? ['--home', '--check', d] : ['--check', d]); assert.equal(c.code, 1, c.out);
    assert.match(c.err, /^ {2}missing {2}\.claude\/skills\/evals\/SKILL\.md$/m);
  }
});

test('In a home with a flow open: evals/*.js and evals/baseline.json are locked like install.js; the cases and the docs stay editable', () => {
  const w = W.homeRepo(); const h = w.home;
  for (const f of ['evals/check.js', 'evals/run.js', 'evals/gate.js', 'evals/lib.js', 'evals/baseline.json', 'evals/cases/review/x.md', 'evals/cases/mechanics/x.json', 'evals/README.md', 'evals/SKILL.md'])
    { fs.mkdirSync(path.dirname(h + '/' + f), { recursive: true }); fs.writeFileSync(h + '/' + f, ''); }
  assert.equal(W.hcli(h, w.a, 'start', 'bug', 'fix a').code, 0);
  for (const f of ['evals/check.js', 'evals/run.js', 'evals/gate.js', 'evals/lib.js', 'evals/baseline.json']) assert.equal(W.hedit(h, h, h + '/' + f, 'Write').code, 2, 'locked: ' + f);
  for (const f of ['evals/cases/review/x.md', 'evals/cases/mechanics/x.json', 'evals/README.md', 'evals/SKILL.md', 'evals/cases/review/new.md']) assert.equal(W.hedit(h, h, h + '/' + f, 'Write').code, 0, 'editable: ' + f);
  assert.equal(W.hbash(h, h, 'echo {} > evals/baseline.json').code, 2);
  assert.equal(W.hbash(h, h, 'node evals/check.js --compare').code, 0, 'running it is fine');
});

test('The tamper check fingerprints the evals scripts beside workflow/ in the sources', () => {
  const src = fs.readFileSync(path.join(ROOT, 'workflow', 'hooks', 'flow-kit.js'), 'utf8');
  assert.match(src, /'evals'/);
  const d = tmp('evalskit-'); fs.mkdirSync(d + '/workflow/hooks', { recursive: true }); fs.mkdirSync(d + '/evals', { recursive: true });
  for (const f of fs.readdirSync(path.join(ROOT, 'workflow', 'hooks')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(ROOT, 'workflow', 'hooks', f), d + '/workflow/hooks/' + f);
  fs.writeFileSync(d + '/evals/check.js', '// v1\n');
  const r = H.cp.spawnSync(process.execPath, ['-e', 'console.log(JSON.stringify(Object.keys(require(process.argv[1]).snapshot(process.argv[2]))))', d + '/workflow/hooks/flow-kit.js', d], { encoding: 'utf8', env: H.env() });
  assert.ok(JSON.parse(r.stdout).includes('../evals/check.js'), r.stdout + r.stderr);
});

test('Every installed skill description, the evals one included, still fits the tight skills budget', () => {
  const ex = JSON.parse(fs.readFileSync(path.join(ROOT, 'agentio.config.example.json'), 'utf8'));
  const metas = G.listGuides().map((g) => g.meta).concat(['workflow/skills/flow/SKILL.md', 'factory/SKILL.md', 'factory/weekly-check/SKILL.md', 'evals/SKILL.md'].map((f) => G.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')).meta));
  const total = metas.reduce((n, m) => n + m.name.length + m.description.length, 0);
  assert.ok(total <= ex.contextBudget.skillDescriptionChars, total + ' > ' + ex.contextBudget.skillDescriptionChars);
});
