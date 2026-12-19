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
