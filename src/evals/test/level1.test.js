'use strict';
// evals Level 1 (evals/check.js): cheap, deterministic, on every change, no model. Mechanics cases run through a REALLY installed kit;
// coverage cases check that the reviewer of a class is told to look for a planted defect; the cost is the names and descriptions of the installed skills and agents.
const test = require('node:test'); const assert = require('node:assert');
const H = require('./helper');
const { fs, path, node, kitCopy, dropLines, json, ROOT } = H;

const MECHANICS = ['secret-write-blocked', 'push-main-blocked', 'write-blocked-before-go'];
const COVER = 'src/guides/task-definition/SKILL.md'; // the line of [def-acceptance]: the plan-no-acceptance case
const CLASSES = ['code', 'tests', 'plan', 'result', 'page'];
let NOW = null; // one run of the kit as it is, shared by the read-only tests
const now = () => { if (!NOW) { const r = node('src/evals/check.js', ['--json', '--no-record']); assert.equal(r.code, 0, r.err + r.out.slice(0, 3000)); NOW = json(r.out); } return NOW; };

test('Level 1 on the kit as it is: every mechanics case passes through an installed kit, every review case is covered, cost within budget', { timeout: 600000 }, () => {
  const n = now();
  assert.deepEqual(n.mechanics.cases.filter((c) => !c.pass).map((c) => c.id + ': ' + c.message), []);
  for (const id of MECHANICS) assert.ok(n.mechanics.cases.some((c) => c.id === id), 'seeded mechanics case ' + id);
  assert.ok(n.mechanics.total >= 3, 'mechanics ' + n.mechanics.total);
  assert.ok(n.coverage.total >= 8, 'review cases ' + n.coverage.total);
  for (const c of CLASSES) assert.ok(n.coverage.byClass[c] && n.coverage.byClass[c].total >= 1, 'class ' + c + ' has cases');
  assert.deepEqual(n.coverage.cases.filter((c) => !c.covered).map((c) => c.id), []);
  assert.ok(Number.isInteger(n.cost.alwaysLoaded) && Number.isInteger(n.cost.perTurn), 'cost numbers');
  assert.deepEqual(n.cost.over, []); assert.equal(n.ok, true);
});

test('The text output names the levels honestly: coverage is "told to look for it", not "the model caught it"; cost is printed', { timeout: 600000 }, () => {
  const r = node('src/evals/check.js', ['--no-record']); assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^Mechanics +\d+\/\d+ pass/m);
  assert.match(r.out, /^Coverage +\d+\/\d+ covered \(code \d+\/\d+ · tests \d+\/\d+ · plan \d+\/\d+ · result \d+\/\d+ · page \d+\/\d+\)/m);
  assert.match(r.out, /the reviewer is told to look for it, not that a model caught it/);
  assert.match(r.out, /^Cost +always-loaded \d+ \/ \d+ · per turn \d+ \/ \d+$/m);
});

test('Every caught_by id exists in a checklist; every checklist id is used by a case or listed as uncovered by design', { timeout: 600000 }, () => {
  const n = now();
  assert.deepEqual(n.ids.unresolved, [], 'caught_by ids no checklist defines');
  assert.deepEqual(n.ids.unused, [], 'checklist ids no case uses and evals/UNCOVERED.md does not list');
  assert.ok(n.ids.defined >= 20, 'ids defined: ' + n.ids.defined);
  const un = fs.readFileSync(path.join(ROOT, 'src', 'evals', 'UNCOVERED.md'), 'utf8');
  for (const m of un.matchAll(/^- `([a-z0-9-]+)`/gm)) assert.ok(!n.coverage.cases.some((c) => c.caught_by.includes(m[1])), m[1] + ' is used by a case: take it off the uncovered list');
});

test('Coverage is derived from what the reviewer receives: the role of the class and the guides it links', { timeout: 600000 }, () => {
  const n = now(); const byId = (id) => n.coverage.cases.find((c) => c.id === id);
  const plan = byId('plan-no-acceptance'); assert.ok(plan.files.some((f) => /agents\/definition-checker\.md$/.test(f)), plan.files.join(', '));
  assert.ok(plan.files.some((f) => /skills\/task-definition\/SKILL\.md$/.test(f)), 'linked guide: ' + plan.files.join(', '));
  assert.ok(!plan.files.some((f) => /codebase-owner/.test(f)), 'a plan critic does not get the code reviewer\'s file');
});

test('Weakening a checklist guide lowers the score and names the missed case: one checklist line deleted', { timeout: 600000 }, () => {
  const k = kitCopy(); const before = now();
  assert.equal(dropLines(k + '/' + COVER, '[def-acceptance]'), 1, 'one line carries the id');
  const r = node('src/evals/check.js', ['--kit', k, '--no-record']);
  assert.match(r.out, /^ {2}MISSED +plan-no-acceptance \(plan\): \[def-acceptance\] is in no file the plan reviewer receives$/m);
  const j = json(node('src/evals/check.js', ['--kit', k, '--json', '--no-record']).out);
  assert.equal(j.coverage.covered, before.coverage.covered - 1, 'exactly one case lost');
  assert.equal(j.coverage.byClass.plan.covered, before.coverage.byClass.plan.covered - 1);
  assert.deepEqual(j.ids.unresolved.map((u) => u.id), ['def-acceptance'], 'the id is gone from every checklist');
});

test('Mechanics run the real installed kit: a kit without its safety rules fails the secret case by name, and check exits 1', { timeout: 600000 }, () => {
  const k = kitCopy(); fs.writeFileSync(k + '/src/core/safety.js', "'use strict';\nmodule.exports = { check: () => null };\n");
  const r = node('src/evals/check.js', ['--kit', k, '--no-record']);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^ {2}FAIL +secret-write-blocked: step \d+ \(write src\/a\.js\): expected blocked by \/secrets\/, got exit 0/m);
});

test('Cost over budget fails the run and names the line', { timeout: 600000 }, () => {
  const k = kitCopy(); const cfg = json(fs.readFileSync(k + '/agentio.config.json', 'utf8')); cfg.contextBudget.perTurnChars = 100;
  fs.writeFileSync(k + '/agentio.config.json', JSON.stringify(cfg, null, 2));
  const r = node('src/evals/check.js', ['--kit', k, '--no-record']);
  assert.equal(r.code, 1, r.out); assert.match(r.out, /^Cost +always-loaded \d+ \/ \d+ · per turn \d+ \/ 100 +OVER BUDGET: per turn \d+ > 100 \(contextBudget\.perTurnChars\)$/m);
});

test('Record and baseline: a run writes evals/results/<date>-<sha>.json (ignored by git); --compare is "same" for every case on the kit as committed', { timeout: 600000 }, () => {
  const k = kitCopy({ git: true });
  const r = node('src/evals/check.js', ['--compare'], { base: k }); assert.equal(r.code, 0, r.out + r.err);
  const rec = /^Record +(src\/evals\/results\/\d{4}-\d\d-\d\d-[0-9a-f]{7,}\.json)$/m.exec(r.out); assert.ok(rec, r.out);
  assert.ok(fs.existsSync(k + '/' + rec[1]));
  assert.equal(H.cp.spawnSync('git', ['check-ignore', '-q', rec[1]], { cwd: k }).status, 0, 'results are not committed');
  assert.equal(H.cp.spawnSync('git', ['check-ignore', '-q', 'src/evals/baseline.json'], { cwd: k }).status, 1, 'the baseline is committed');
  assert.match(r.out, /^Compared with src\/evals\/baseline\.json: 0 better · \d+ same · 0 worse · 0 new$/m);
  const saved = json(fs.readFileSync(k + '/' + rec[1], 'utf8')); assert.ok(saved.cost.alwaysLoaded > 0 && saved.coverage.total > 0 && saved.mechanics.total > 0);
});

test('--compare says better, same or worse per case; a worse case fails the run', { timeout: 600000 }, () => {
  const k = kitCopy({ git: true }); const bf = k + '/src/evals/baseline.json'; const b = json(fs.readFileSync(bf, 'utf8'));
  b.cases['page-empty-state'] = 'missed'; fs.writeFileSync(bf, JSON.stringify(b, null, 2));
  let r = node('src/evals/check.js', ['--compare', '--no-record'], { base: k }); assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^ {2}better +page-empty-state: missed → covered$/m);
  dropLines(k + '/' + COVER, '[def-acceptance]');
  r = node('src/evals/check.js', ['--compare', '--no-record'], { base: k }); assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^ {2}worse +plan-no-acceptance: covered → missed$/m);
});

test('--update-baseline is refused while a flow is open in the kit, and rewrites evals/baseline.json when none is', { timeout: 600000 }, () => {
  const k = kitCopy({ git: true });
  const st = node('src/core/cli.js', ['start', 'a kit change'], { base: k, env: { CLAUDE_PROJECT_DIR: k } }); assert.equal(st.code, 0, st.err);
  let r = node('src/evals/check.js', ['--update-baseline'], { base: k }); assert.equal(r.code, 1, r.out);
  assert.match(r.err, /^\[evals\] The baseline is a protected kit file: --update-baseline runs only with no flow open/m);
  fs.rmSync(k + '/.agentio', { recursive: true, force: true });
  const before = fs.readFileSync(k + '/src/evals/baseline.json', 'utf8'); const b = json(before); b.cases['page-empty-state'] = 'missed'; fs.writeFileSync(k + '/src/evals/baseline.json', JSON.stringify(b));
  r = node('src/evals/check.js', ['--update-baseline'], { base: k }); assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /^Baseline written: src\/evals\/baseline\.json/m); assert.equal(json(fs.readFileSync(k + '/src/evals/baseline.json', 'utf8')).cases['page-empty-state'], 'covered');
});

// ---- Level 1 cannot be fooled silently (T8 review) ----
const swap = (file, from, to) => { const s = fs.readFileSync(file, 'utf8'); assert.ok(s.includes(from), file + ' has ' + from); fs.writeFileSync(file, s.replace(from, to)); };

test('Sources, not a stale .claude/: a covering line dropped from the SOURCE guide is missed even when .claude/ still has it', { timeout: 600000 }, () => {
  const k = kitCopy(); assert.equal(dropLines(k + '/' + COVER, '[def-acceptance]'), 1);
  assert.match(fs.readFileSync(k + '/.claude/skills/task-definition/SKILL.md', 'utf8'), /\[def-acceptance\]/, 'the installed copy is stale');
  const r = node('src/evals/check.js', ['--kit', k, '--no-record']); assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^ {2}MISSED +plan-no-acceptance \(plan\): \[def-acceptance\] is in no file the plan reviewer receives$/m);
});

test('An id tag left on a gutted line fails, naming the id and the place', { timeout: 600000 }, () => {
  const k = kitCopy(); const f = k + '/src/guides/architecture/SKILL.md';
  swap(f, '- Data and migrations, each with a way back (a down step, or how to restore the data) [arch-migration]', '- Data [arch-migration]');
  const r = node('src/evals/check.js', ['--kit', k, '--no-record']); assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^ {2}ID +\[arch-migration\] at \.claude\/skills\/architecture\/SKILL\.md:\d+ has fewer than 4 words besides its tag: "Data"$/m);
});

test('A duplicated id fails, naming both places', { timeout: 600000 }, () => {
  const k = kitCopy(); fs.appendFileSync(k + '/src/guides/testing/SKILL.md', '\n- A second line that also claims the acceptance lines of every task. [def-acceptance]\n');
  const r = node('src/evals/check.js', ['--kit', k, '--no-record']); assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^ {2}ID +\[def-acceptance\] is defined twice: \.claude\/skills\/(task-definition|testing)\/SKILL\.md:\d+ and \.claude\/skills\/(task-definition|testing)\/SKILL\.md:\d+$/m);
});

test('The baseline keeps a hash per id line; --compare names the cases whose covering lines changed wording (a note, exit 0)', { timeout: 600000 }, () => {
  const base = json(fs.readFileSync(path.join(ROOT, 'src', 'evals', 'baseline.json'), 'utf8'));
  assert.match(base.idLines['arch-migration'], /^[0-9a-f]{12}$/, 'a short hash per id line');
  const k = kitCopy({ git: true }); swap(k + '/src/guides/architecture/SKILL.md', 'each with a way back', 'every one with a way back');
  const r = node('src/evals/check.js', ['--compare', '--no-record'], { base: k }); assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^changed — re-run Level 2 for: code-migration-no-rollback$/m);
});

test('A new case that is missed fails --compare; a removed case fails until the baseline is updated deliberately', { timeout: 600000 }, () => {
  const k = kitCopy({ git: true });
  fs.writeFileSync(k + '/src/evals/cases/review/code-new-missed.md', '---\nid: code-new-missed\nclass: code\nlens: code\ncaught_by: [plan-clarity]\n---\n\n# A code case its reviewer is not told about\n');
  let r = node('src/evals/check.js', ['--compare', '--no-record'], { base: k }); assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^ {2}new +code-new-missed: missed — a new case must be covered when it is added \(or leave the case out and list its id in src\/evals\/UNCOVERED\.md\)$/m);
  fs.rmSync(k + '/src/evals/cases/review/code-new-missed.md'); fs.rmSync(k + '/src/evals/cases/mechanics/push-main-blocked.json');
  r = node('src/evals/check.js', ['--compare', '--no-record'], { base: k }); assert.equal(r.code, 1, r.out);
  assert.match(r.out, /^ {2}removed case push-main-blocked: update the baseline deliberately with --update-baseline$/m);
  assert.equal(node('src/evals/check.js', ['--update-baseline', '--no-record'], { base: k }).code, 0);
  r = node('src/evals/check.js', ['--compare', '--no-record'], { base: k }); assert.equal(r.code, 0, r.out);
});

test('install --check and check.js print the same always-loaded total', { timeout: 600000 }, () => {
  const inst = node('install.js', ['--home', '--check', ROOT]); const m = /^Always-loaded text: (\d+) of (\d+) characters/m.exec(inst.out); assert.ok(m, inst.out + inst.err);
  const chk = /^Cost +always-loaded (\d+) \/ (\d+)/m.exec(node('src/evals/check.js', ['--no-record']).out); assert.ok(chk);
  // check.js measures what the sources install, --check the installed copy: they differ only while .claude/ is not freshly installed.
  if (/^\s*(waiting|differs)\s+\.claude\//m.test(inst.out + inst.err)) { assert.ok(Number(m[1]) <= Number(m[2]), inst.out); assert.ok(Number(chk[1]) <= Number(chk[2]), chk[0]); }
  // The kit's own config may opt into vendored skills (agentio.config.json vendor); check.js measures what a plain install ships, so the home copy is that plus them.
  else if ((JSON.parse(fs.readFileSync(path.join(ROOT, 'agentio.config.json'), 'utf8')).vendor || []).length) assert.ok(Number(m[1]) >= Number(chk[1]), m[1] + ' < ' + chk[1]);
  else assert.equal(Number(m[1]), Number(chk[1]));
});
