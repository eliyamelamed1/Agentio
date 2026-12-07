'use strict';
// T2: a research task has no code step. Its phases are questions → plan → work → review → retro → explain; red tests, build, verify and
// simplify do not exist for it. The plan and the result are each reviewed by an agent that did not write them (a text rule here;
// guards/independence.js enforces it since T4).
const test = require('node:test'); const assert = require('node:assert');
const { project, cli, say, state, setState, edit, fs, L, page, signedReview } = require('../../workflow/hooks/test/helper');
const { ROOT, path } = require('./plan-fixture');
const CODE_ONLY = ['tests', 'build', 'verify', 'simplify', 'reproduce'];
const skill = () => fs.readFileSync(path.join(ROOT, 'workflow/skills/flow/SKILL.md'), 'utf8');

test('A research task runs questions → plan → work → review → retro → explain with no code step', () => {
  const d = project(); assert.equal(cli(d, 'start', 'research', 'compare queues').code, 0);
  assert.deepEqual(state(d).phases, ['questions', 'plan', 'work', 'review', 'retro', 'explain']);
  for (const p of CODE_ONLY) assert.ok(!L.TYPES.research.includes(p), p + ' is not a research phase');
  // Walk it with the legal commands: each phase leaves what the next one needs, and none of the code phases shows up.
  const seen = [state(d).phase];
  const go = () => { const r = cli(d, 'next'); assert.equal(r.code, 0, r.err); seen.push(state(d).phase); };
  fs.writeFileSync(d + '/.flow/questions.html', '<html>'); assert.equal(cli(d, 'asked').code, 0); say(d, 'Read-back: right');
  go(); // questions → plan (the read-back stop, even with no question)
  const tasks = [{ id: 'T1', title: 'Compare the queues' }]; // a research step has a title; files and tests are for code
  fs.writeFileSync(d + '/.flow/tasks.json', JSON.stringify(tasks)); fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify({ type: 'research', title: 'x', tasks }));
  assert.match(cli(d, 'next').err, /plan is not approved/);
  page(d); setState(d, { approvals: { plan: true, explain: false }, approvedPlan: L.planHash(d) }); require('../../workflow/hooks/flow-seal').sealPlan(d, state(d));
  go(); // plan → work
  go(); // work → review needs nothing from the code side
  assert.equal(state(d).phase, 'review');
  signedReview(d, 'RESULT: PASS\n## Skipped\n', 'result'); go(); // signed by a fresh reviewer (team/INDEPENDENCE.md)
  fs.writeFileSync(d + '/.flow/RETRO.md', '1 lesson'); assert.equal(cli(d, 'decision', '--none', 'the result is the answer; nothing to keep').code, 0);
  assert.equal(cli(d, 'pace', '--none', 'a short research task').code, 0); go();
  assert.deepEqual(seen, ['questions', 'plan', 'work', 'review', 'retro', 'explain']);
});

test('A research task refuses red with a clear reason, in every phase', () => {
  const d = project(); cli(d, 'start', 'research', 'compare queues');
  for (const phase of ['questions', 'plan', 'work', 'review']) {
    setState(d, { phase }); const r = cli(d, 'red');
    assert.notEqual(r.code, 0, phase); assert.match(r.err, /research task has no red test/i, phase + ': ' + r.err);
  }
  assert.equal(state(d).tasks.some((t) => t.redSeen), false);
});

test('A research task: the plan phase locks project files like any plan, the work phase lets them change', () => {
  const d = project(); cli(d, 'start', 'research', 'compare queues'); fs.mkdirSync(d + '/src', { recursive: true });
  setState(d, { phase: 'plan' }); const r = edit(d, 'src/notes.md', 'Write'); assert.equal(r.code, 2, 'plan: blocked'); assert.match(r.err, /plan is not approved/);
  assert.equal(edit(d, '.flow/plan.json', 'Write').code, 0, '.flow/ files stay writable');
  setState(d, { phase: 'work', approvals: { plan: true, explain: false } }); assert.equal(edit(d, 'src/notes.md', 'Write').code, 0, 'work: allowed');
});

test('A research plan page needs no files or tests on its steps; a code plan still does', () => {
  const { B, plan } = require('./plan-fixture');
  const research = plan((d) => { d.type = 'research'; d.tasks.forEach((t) => { delete t.files; }); });
  assert.deepEqual(B.validate('plan', research), []);
  const code = plan((d) => { d.tasks.forEach((t) => { delete t.files; }); }); assert.match(B.validate('plan', code).join('|'), /T1: files/);
});

test('The skill states the research phases like the state machine and says who reviews the plan and the result', () => {
  const s = skill();
  // The type table in SKILL.md must not drift from the state machine: same phases, same order, for every type.
  for (const [type, phases] of Object.entries(L.TYPES)) {
    const row = s.split('\n').find((l) => l.startsWith('| `' + type + '` |')); assert.ok(row, type + ' row');
    assert.deepEqual(row.split('|')[3].split('→').map((x) => x.trim()), phases, type);
  }
  // The rule is written once, in team/INDEPENDENCE.md (T4); the skill points to it in one line.
  assert.match(s, /who wrote it does not review it: `team\/INDEPENDENCE\.md`/i, 'the independent review rule');
  assert.match(fs.readFileSync(path.join(ROOT, 'team/INDEPENDENCE.md'), 'utf8'), /A plan, code, a page or a research result is reviewed by an agent that did not write it/);
  assert.match(s, /\*\*Research:\*\*|research has no code/i);
});

test('The skill tells the agent about the can-break note and the care-for-the-codebase rules where it reads them', () => {
  const s = skill(); const phase = (name) => { const m = new RegExp('\\*\\*' + name + '[^*]*\\*\\*[^\\n]*(\\n(?!\\*\\*)[^\\n]*)*').exec(s); assert.ok(m, name + ' phase'); return m[0]; };
  assert.match(phase('plan'), /canBreak/);
  const build = phase('build'); for (const w of [/reuse/i, /fit the (existing )?design/i, /leave .* better/i, /docs true/i]) assert.match(build, w);
  assert.match(phase('tests'), /nothing tests|no test covers/i, 'a change nothing tests gets its missing test first');
  assert.ok(s.split('\n').length < 110, 'the skill stays short');
});
