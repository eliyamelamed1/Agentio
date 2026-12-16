'use strict';
// The evals as part of the kit: the skill installs (repo and home), --check sees it, the scripts and the baseline are protected kit
// files in a home while a flow is open (the cases stay editable), and the tamper check fingerprints the scripts.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, node, tmp, ROOT } = H;
const W = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'test', 'helper.js'));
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

test('In a home with a flow open: evals/*.js and evals/baseline.json are locked like install.js; the cases and the docs stay editable', () => {
  const w = W.homeRepo(); const h = w.home;
  for (const f of ['src/evals/check.js', 'src/evals/run.js', 'src/evals/gate.js', 'src/evals/lib.js', 'src/evals/baseline.json', 'src/evals/cases/review/x.md', 'src/evals/cases/mechanics/x.json', 'src/evals/README.md', 'src/evals/SKILL.md'])
    { fs.mkdirSync(path.dirname(h + '/' + f), { recursive: true }); fs.writeFileSync(h + '/' + f, ''); }
  assert.equal(W.hcli(h, w.a, 'start', 'bug', 'fix a').code, 0);
  for (const f of ['src/evals/check.js', 'src/evals/run.js', 'src/evals/gate.js', 'src/evals/lib.js', 'src/evals/baseline.json']) assert.equal(W.hedit(h, h, h + '/' + f, 'Write').code, 2, 'locked: ' + f);
  for (const f of ['src/evals/cases/review/x.md', 'src/evals/cases/mechanics/x.json', 'src/evals/README.md', 'src/evals/SKILL.md', 'src/evals/cases/review/new.md']) assert.equal(W.hedit(h, h, h + '/' + f, 'Write').code, 0, 'editable: ' + f);
  assert.equal(W.hbash(h, h, 'echo {} > src/evals/baseline.json').code, 2);
  assert.equal(W.hbash(h, h, 'node src/evals/check.js --compare').code, 0, 'running it is fine');
});

test('The tamper check fingerprints the evals scripts beside workflow/ in the sources', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-kit.js'), 'utf8');
  assert.match(src, /'evals'/);
  const d = tmp('evalskit-'); fs.mkdirSync(d + '/src/workflow/hooks', { recursive: true }); fs.mkdirSync(d + '/src/evals', { recursive: true });
  for (const f of fs.readdirSync(path.join(ROOT, 'src', 'workflow', 'hooks')).filter((x) => x.endsWith('.js'))) fs.copyFileSync(path.join(ROOT, 'src', 'workflow', 'hooks', f), d + '/src/workflow/hooks/' + f);
  fs.writeFileSync(d + '/src/evals/check.js', '// v1\n');
  const r = H.cp.spawnSync(process.execPath, ['-e', 'console.log(JSON.stringify(Object.keys(require(process.argv[1]).snapshot(process.argv[2]))))', d + '/src/workflow/hooks/flow-kit.js', d], { encoding: 'utf8', env: H.env() });
  assert.ok(JSON.parse(r.stdout).includes('../evals/check.js'), r.stdout + r.stderr);
});

test('Every installed skill description, the evals one included, still fits the tight skills budget', () => {
  const ex = JSON.parse(fs.readFileSync(path.join(ROOT, 'agentio.config.example.json'), 'utf8'));
  const metas = G.listGuides().map((g) => g.meta).concat(['src/workflow/skills/flow/SKILL.md', 'src/factory/SKILL.md', 'src/factory/weekly-check/SKILL.md', 'src/evals/SKILL.md'].map((f) => G.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')).meta));
  const total = metas.reduce((n, m) => n + m.name.length + m.description.length, 0);
  assert.ok(total <= ex.contextBudget.skillDescriptionChars, total + ' > ' + ex.contextBudget.skillDescriptionChars);
});
