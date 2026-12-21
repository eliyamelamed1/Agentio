'use strict';
// T14 item 5: the ablation eval is a design, not a run: evals/ablation.md and evals/ablation-spec.json. The spec is checked here, so the owner
// can run it later without finding a case that does not exist or a guide a role never loads. The cut rule is a function, tested on made-up scores.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..'); const A = require(path.join(ROOT, 'src', 'evals', 'ablation.js'));
// What a role loads: the guides (src/guides/<name>) its role file names in backticks.
const rolesOf = () => Object.fromEntries(fs.readdirSync(path.join(ROOT, 'src', 'team', 'roles')).filter((f) => /\.md$/.test(f)).map((f) => { const t = fs.readFileSync(path.join(ROOT, 'src', 'team', 'roles', f), 'utf8'); const guides = Array.from(new Set(Array.from(t.matchAll(/`([a-z0-9]+(?:-[a-z0-9]+)*)`/g), (m) => m[1]))).filter((g) => fs.existsSync(path.join(ROOT, 'src', 'guides', g, 'SKILL.md'))); return [f.replace(/\.md$/, ''), { name: f.replace(/\.md$/, ''), guides }]; }));
const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'evals', 'ablation-spec.json'), 'utf8'));

test('the spec: two sides, blind, at least 3 runs per side, only existing cases, trims only of guides the role loads', () => {
  assert.deepEqual(Object.keys(spec.sides).sort(), ['A', 'B']); assert.equal(spec.sides.A.kit, 'full'); assert.equal(spec.sides.B.kit, 'trimmed');
  assert.equal(spec.blind, true); assert.ok(spec.runsPerSide >= 3); assert.equal(spec.run, 'by the owner, later: this change does not run it');
  const roles = rolesOf();
  assert.ok(Object.keys(spec.cases).length >= 3);
  for (const [id, role] of Object.entries(spec.cases)) { assert.ok(fs.existsSync(path.join(ROOT, 'src', 'evals', 'cases', 'full', id, 'case.json')), id); assert.ok(roles[role], role); }
  for (const [role, drop] of Object.entries(spec.sides.B.trim)) { assert.ok(roles[role], role); for (const g of drop) assert.ok(roles[role].guides.includes(g), role + ' does not load ' + g); }
  assert.ok(Object.keys(spec.sides.B.trim).some((r) => Object.values(spec.cases).includes(r)), 'a trimmed role has a case');
  assert.match(fs.readFileSync(path.join(ROOT, 'src', 'evals', 'ablation.md'), 'utf8'), /cut only if B scores at least A on every case/i);
});
test('the cut rule: B must be at least A on every case, miss no critical A found, and cost less; otherwise nothing is cut', () => {
  const run = (a, b) => ({ score: a, criticalFound: 1, cost: 100 }); const mk = (A, B) => ({ A, B });
  const ok = { c1: mk([run(8), run(7), run(9)], [run(8), run(8), run(9)].map((x) => Object.assign(x, { cost: 70 }))), c2: mk([run(5), run(5), run(6)], [run(6), run(5), run(6)].map((x) => Object.assign(x, { cost: 70 }))) };
  assert.deepEqual(A.decide(spec, ok), { cut: true, why: [] });
  const worse = JSON.parse(JSON.stringify(ok)); worse.c2.B.forEach((x) => { x.score = 3; }); assert.match(A.decide(spec, worse).why.join(), /c2: B scores below A/);
  const missed = JSON.parse(JSON.stringify(ok)); missed.c1.B[0].criticalFound = 0; assert.match(A.decide(spec, missed).why.join(), /c1: B missed a critical finding that A found/);
  const dear = JSON.parse(JSON.stringify(ok)); for (const c of Object.values(dear)) c.B.forEach((x) => { x.cost = 100; }); assert.match(A.decide(spec, dear).why.join(), /B is not cheaper/);
  const few = JSON.parse(JSON.stringify(ok)); few.c1.A.pop(); assert.match(A.decide(spec, few).why.join(), /c1: needs 3 runs per side/);
  assert.equal(A.decide(spec, worse).cut, false);
});
