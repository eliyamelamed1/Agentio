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

test('the runner refuses a side that is not one of the three, and a scratch folder inside this checkout', () => {
  const t = twoTasks();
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
