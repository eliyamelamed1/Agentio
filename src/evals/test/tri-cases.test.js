'use strict';
// The three-way eval's tasks and its runner's check (evals/tri.md). A task whose hidden tests do not fail on its start, or do not pass
// on its reference fix, would score every side wrong; a task folder missing a part would break a run in the night.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const EVALS = path.join(__dirname, '..'); const CASES = path.join(EVALS, 'cases', 'tri');
const SPEC = JSON.parse(fs.readFileSync(path.join(EVALS, 'tri-spec.json'), 'utf8'));
const FIX = path.join(__dirname, 'fixtures', 'tri', 'cases');

test('the runner check: hidden tests fail on the start and pass on the reference, for the task and its follow-up', () => {
  const r = cp.spawnSync(process.execPath, [path.join(EVALS, 'tri-run.js'), 'check', '--cases', FIX], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /✓ fx-add {2}start 0\/2 · reference 2\/2/);
  assert.match(r.stdout, /✓ fx-add follow-up {2}start 0\/1 · reference 1\/1/);
});

test('the runner check fails a task whose reference does not pass its hidden tests', () => {
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'tri-bad-')); fs.cpSync(path.join(FIX, 'fx-add'), path.join(tmp, 'fx-add'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'fx-add', 'reference', 'src', 'math.js'), "'use strict';\nexports.add = (a, b) => a * b;\n");
  const r = cp.spawnSync(process.execPath, [path.join(EVALS, 'tri-run.js'), 'check', '--cases', tmp], { encoding: 'utf8' });
  assert.equal(r.status, 1); assert.match(r.stdout, /✗ fx-add {2}start 0\/2 · reference 0\/2/);
});

// The runner with a stand-in for claude (fixtures/tri/fake-claude.js): two copies of the fixture task, the plain side only.
const runner = (args, extra) => cp.spawnSync(process.execPath, [path.join(EVALS, 'tri-run.js')].concat(args), { encoding: 'utf8',
  env: Object.assign({}, process.env, { TRI_CLAUDE: path.join(__dirname, 'fixtures', 'tri', 'fake-claude.js'), NODE_TEST_CONTEXT: '' }, extra) });
function twoTasks() {
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'tri-run-'));
  for (const id of ['fx-a', 'fx-b']) { fs.cpSync(path.join(FIX, 'fx-add'), path.join(tmp, 'cases', id), { recursive: true });
    const f = path.join(tmp, 'cases', id, 'case.json'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('"fx-add"', '"' + id + '"')); }
  return { cases: path.join(tmp, 'cases'), out: path.join(tmp, 'out') };
}

test('the runner stops before the next task at the usage limit and says why; run again, it goes on and the report shows every run', () => {
  const t = twoTasks();
  const stop = runner(['run', '--out', t.out, '--cases', t.cases, '--sides', 'plain'], { FAKE_CLAUDE: 'limit' });
  assert.equal(stop.status, 1, stop.stdout + stop.stderr);
  const why = JSON.parse(fs.readFileSync(path.join(t.out, 'stopped.json'), 'utf8'));
  assert.equal(why.task, 'fx-a'); assert.match(why.why, /plain: the plan's usage limit/);
  assert.ok(!fs.existsSync(path.join(t.out, 'runs', 'fx-b-plain')), 'the next task never started');
  const go = runner(['run', '--out', t.out, '--cases', t.cases, '--sides', 'plain']);
  assert.equal(go.status, 0, go.stdout + go.stderr); assert.ok(!fs.existsSync(path.join(t.out, 'stopped.json')));
  const run = JSON.parse(fs.readFileSync(path.join(t.out, 'runs', 'fx-b-plain', 'run.json'), 'utf8'));
  assert.deepEqual([run.testsPassed, run.testsTotal, run.tokens], [0, 3, 240], 'two phases (task and follow-up), 120 tokens each');
  assert.equal(runner(['results', '--out', t.out, '--cases', t.cases]).status, 0);
  const rep = runner(['report', '--out', t.out, '--cases', t.cases]);
  assert.match(rep.stdout, /\| fx-a \| — · — · 0\/3 \|/); assert.match(rep.stdout, /Blind judges/); assert.match(rep.stdout, /not enough runs/);
  assert.doesNotMatch(rep.stdout, /undefined|null/);
});

test('a run with no answer is tried once more; still none, and the runner stops before the next task and says why', () => {
  const t = twoTasks();
  const stop = runner(['run', '--out', t.out, '--cases', t.cases, '--sides', 'plain'], { FAKE_CLAUDE: 'broken' });
  assert.equal(stop.status, 1, stop.stdout + stop.stderr);
  const why = JSON.parse(fs.readFileSync(path.join(t.out, 'stopped.json'), 'utf8'));
  assert.equal(why.task, 'fx-a'); assert.match(why.why, /plain: fx-a plain: no session after a retry: no JSON \(exit 1\): boom/);
  assert.deepEqual(fs.readdirSync(path.join(t.out, 'runs', 'fx-a-plain', 'calls')).sort(), ['main-01-retry.json', 'main-01.json']);
  assert.ok(!fs.existsSync(path.join(t.out, 'runs', 'fx-b-plain')), 'the next task never started');
});

test('the hidden tests see the packages a side installed', () => {
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'tri-dep-')); const c = path.join(tmp, 'fx-dep');
  fs.cpSync(path.join(FIX, 'fx-add'), c, { recursive: true });
  const f = path.join(c, 'case.json'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('"fx-add"', '"fx-dep"'));
  // The reference needs a package that only exists in node_modules (as after `pnpm add`).
  fs.mkdirSync(path.join(c, 'reference', 'node_modules', 'sum-dep'), { recursive: true });
  fs.writeFileSync(path.join(c, 'reference', 'node_modules', 'sum-dep', 'index.js'), 'module.exports = (a, b) => a + b;\n');
  fs.writeFileSync(path.join(c, 'reference', 'src', 'math.js'), "'use strict';\nexports.add = require('sum-dep');\n");
  const r = runner(['check', '--cases', tmp]);
  assert.match(r.stdout, /✓ fx-dep {2}start 0\/2 · reference 2\/2/, r.stdout + r.stderr);
});

test('step scores: each Agentio snapshot is tested with the packages its run installed', () => {
  const t = twoTasks(); const run = path.join(t.out, 'runs', 'fx-a-agentio');
  fs.mkdirSync(path.join(run, 'repo-x', 'node_modules', 'sum-dep'), { recursive: true });
  fs.writeFileSync(path.join(run, 'repo-x', 'node_modules', 'sum-dep', 'index.js'), 'module.exports = (a, b) => a + b;\n');
  fs.writeFileSync(path.join(run, 'run.json'), JSON.stringify({ repo: 'repo-x' }));
  fs.mkdirSync(path.join(run, 'snaps', '01-build', 'src'), { recursive: true });
  fs.writeFileSync(path.join(run, 'snaps', '01-build', 'src', 'math.js'), "'use strict';\nexports.add = require('sum-dep');\n");
  const r = runner(['steps', '--out', t.out, '--cases', t.cases, '--tasks', 'fx-a']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(run, 'steps.json'), 'utf8')), [{ phase: 'build', passed: 2, gained: 0 }]);
});

test('the report shows each task\'s hidden tests, the blind judges per pair, the winner and the judges\' totals', () => {
  const T = require(path.join(EVALS, 'tri.js')); const t = twoTasks(); fs.mkdirSync(t.out, { recursive: true });
  const run = (p) => ({ testsPassed: p, testsTotal: 3, tokens: 1000, ms: 60000, lines: 5 });
  const results = { fx: { agentio: run(3), peer: run(1), plain: run(2) } };
  const judges = { fx: ['sonnet', 'opus'].flatMap((model) => T.PAIRS.flatMap((pair) => ['ab', 'ba'].map((order) => ({ model, pair, order, winner: pair[0] })))) };
  fs.writeFileSync(path.join(t.out, 'results.json'), JSON.stringify({ results, judges, verdict: T.decide(results, judges, ['fx']) }));
  const rep = runner(['report', '--out', t.out]);
  assert.equal(rep.status, 0, rep.stderr);
  assert.match(rep.stdout, /\| fx \| 3\/3 · 1\/3 · 2\/3 \|/);
  assert.match(rep.stdout, /\| agentio-peer: agentio, agentio-plain: agentio, peer-plain: peer \| agentio \|/);
  assert.match(rep.stdout, /Agentio over peer 1-0-0, over plain 1-0-0/);
});

test('the runner refuses a side that is not one of the three, an unknown task, and a scratch folder inside this checkout', () => {
  const t = twoTasks();
  const task = runner(['run', '--out', t.out, '--cases', t.cases, '--sides', 'plain', '--tasks', 'fx-c']);
  assert.equal(task.status, 1); assert.match(task.stderr, /--tasks: no task fx-c \(there are fx-a, fx-b\)/);
  const side = runner(['run', '--out', t.out, '--cases', t.cases, '--sides', '../x']);
  assert.equal(side.status, 1); assert.match(side.stderr, /--sides: \.\.\/x is not one of agentio, peer, plain/);
  const inside = runner(['run', '--out', path.join(EVALS, 'scratch'), '--cases', t.cases, '--sides', 'plain']);
  assert.equal(inside.status, 2); assert.match(inside.stderr, /--out must be outside this checkout/);
  assert.ok(!fs.existsSync(path.join(EVALS, 'scratch')));
});

test('every task the spec names has its folder: task text, rubric, a start, a reference and hidden tests that map, and says where code and tests go', () => {
  assert.deepEqual(SPEC.tasks.slice().sort(), fs.readdirSync(CASES).filter((d) => fs.existsSync(path.join(CASES, d, 'case.json'))).sort());
  for (const id of SPEC.tasks) {
    const dir = path.join(CASES, id); const c = JSON.parse(fs.readFileSync(path.join(dir, 'case.json'), 'utf8'));
    assert.equal(c.id, id);
    for (const f of ['task.md', 'rubric.md']) assert.ok(fs.existsSync(path.join(dir, f)), id + ': ' + f);
    for (const d of [c.project, c.reference]) assert.ok(fs.statSync(path.join(dir, d)).isDirectory(), id + ': ' + d);
    const task = fs.readFileSync(path.join(dir, 'task.md'), 'utf8'); assert.match(task, /`src\//, id + ': names src/'); assert.match(task, /`test\//, id + ': names test/');
    const phases = [c].concat(c.followUp ? [c.followUp] : []);
    for (const p of phases) for (const [from, to] of Object.entries(p.hidden)) { assert.ok(fs.existsSync(path.join(dir, from)), id + ': ' + from); assert.match(to, /^test\/hidden-[a-z-]+\.test\.ts$/, id + ': ' + to); }
    if (c.followUp) { assert.ok(fs.existsSync(path.join(dir, c.followUp.task)), id + ': follow-up text'); assert.ok(fs.statSync(path.join(dir, c.followUp.reference)).isDirectory()); }
    if (c.template) assert.ok(fs.statSync(path.join(CASES, c.template)).isDirectory(), id + ': template');
  }
});
