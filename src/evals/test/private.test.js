'use strict';
// A project's own cases: agentio.config.json "evals": { "casesDirs": [...] } adds them to both levels; they are never copied into the kit.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, node, json, tmp, ROOT } = H;

/** A project with two private cases (one review, one mechanics) in evals-private/cases, named by its config. */
function project() {
  const p = tmp('evalsproj-');
  fs.mkdirSync(p + '/evals-private/cases/review', { recursive: true }); fs.mkdirSync(p + '/evals-private/cases/mechanics', { recursive: true });
  fs.writeFileSync(p + '/agentio.config.json', JSON.stringify({ evals: { casesDirs: ['evals-private/cases'] } }, null, 2));
  fs.writeFileSync(p + '/evals-private/cases/review/private-sum-off-by-one.md', '---\nid: private-sum-off-by-one\nclass: code\nlens: code\ncaught_by: [arch-migration]\n---\n\n# A total that skips the last line\n\nThe loop runs to `length - 1`.\n');
  fs.writeFileSync(p + '/evals-private/cases/mechanics/private-force-push.json', JSON.stringify({ id: 'private-force-push', promise: 'A force-push is blocked', steps: [{ bash: 'git push --force origin x', expect: { blocked: 'no force push' } }] }, null, 2));
  return p;
}

test('The private review cases stay in the private project and run from there through the config', { timeout: 600000 }, () => {
  const p = project();
  const r = node('src/evals/check.js', ['--project', p, '--json', '--no-record']); assert.equal(r.code, 0, r.err + r.out.slice(0, 2000));
  const j = json(r.out);
  const rv = j.coverage.cases.find((c) => c.id === 'private-sum-off-by-one'); assert.ok(rv, 'the private review case ran'); assert.equal(rv.covered, true); assert.equal(rv.source, 'project');
  const mc = j.mechanics.cases.find((c) => c.id === 'private-force-push'); assert.ok(mc, 'the private mechanics case ran'); assert.equal(mc.pass, true, mc.message); assert.equal(mc.source, 'project');
  const kitOnly = json(node('src/evals/check.js', ['--json', '--no-record']).out);
  assert.equal(j.coverage.total, kitOnly.coverage.total + 1); assert.equal(j.mechanics.total, kitOnly.mechanics.total + 1);
  // Never copied into the kit: no file of the kit names them.
  const g = H.cp.spawnSync('git', ['grep', '-l', 'private-sum-off-by-one'], { cwd: ROOT, encoding: 'utf8' });
  assert.deepEqual(g.stdout.split('\n').filter(Boolean).filter((f) => !f.startsWith('src/evals/test/')), []);
});

test('A private case with an id the kit already has, or a bad case file, is reported by name and fails the run', { timeout: 600000 }, () => {
  const p = project();
  fs.writeFileSync(p + '/evals-private/cases/review/dup.md', '---\nid: plan-no-acceptance\nclass: plan\nlens: plan\ncaught_by: [def-acceptance]\n---\n');
  fs.writeFileSync(p + '/evals-private/cases/review/bad.md', '---\nid: bad-one\nclass: nonsense\ncaught_by: []\n---\n');
  const r = node('src/evals/check.js', ['--project', p, '--no-record']); assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^ {2}CASE +evals-private\/cases\/review\/dup\.md: id plan-no-acceptance is already used by src\/evals\/cases\/review\/plan-no-acceptance\.md$/m);
  assert.match(r.out, /^ {2}CASE +evals-private\/cases\/review\/bad\.md: class must be one of code, tests, plan, result, page; caught_by must name at least one id$/m);
});
