'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { project, cli, state, setState, at, fs, signedReview } = require('./helper'); // reviews are signed by a fresh reviewer (team/INDEPENDENCE.md)

test('start: picks the phases of the type', () => {
  const d = project(); const r = cli(d, 'start', 'bug', 'fix the flaky login test');
  assert.equal(r.code, 0); assert.deepEqual(state(d).phases.slice(0, 3), ['questions', 'reproduce', 'tests']); assert.equal(state(d).task, 'fix the flaky login test');
});
test('start: unknown type is refused', () => { assert.notEqual(cli(project(), 'start', 'magic', 'x').code, 0); });
test('start: refuses to overwrite an open flow', () => { const d = project(); cli(d, 'start', 'bug', 'a'); assert.notEqual(cli(d, 'start', 'bug', 'b').code, 0); });
test('next: plan cannot be left without approval', () => {
  const d = project(); at(d, 'plan'); const r = cli(d, 'next');
  assert.notEqual(r.code, 0); assert.match(r.err, /approv/i); assert.equal(state(d).phase, 'plan');
});
test('next: plan cannot be left without a plan page and tasks with files', () => {
  const d = project(); at(d, 'plan', { approvals: { plan: true, explain: false } }); fs.rmSync(d + '/.flow/tasks.json');
  assert.match(cli(d, 'next').err, /tasks\.json/);
});
test('next: an approved plan with tasks and a page moves on and loads the tasks', () => {
  const d = project(); at(d, 'plan', { tasks: [] }); require('./helper').say(d, '/flow ok');
  const r = cli(d, 'next'); assert.equal(r.code, 0, r.err); assert.equal(state(d).phase, 'tests'); assert.equal(state(d).tasks.length, 2); assert.equal(state(d).current, 'T1');
});
test('red: a failing test run is recorded and locks the task tests', () => {
  const d = project(); at(d, 'tests'); fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/src/_tests/login.test.js', '');
  const r = cli(d, 'red'); assert.equal(r.code, 0, r.err); assert.equal(state(d).tasks[0].redSeen, true); assert.equal(state(d).tasks[0].locked, true);
});
test('red: passing tests are not red', () => {
  const d = project(); at(d, 'tests'); fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/src/_tests/login.test.js', ''); fs.writeFileSync(d + '/green', '');
  assert.notEqual(cli(d, 'red').code, 0); assert.equal(state(d).tasks[0].redSeen, false);
});
test('red: refused when the task has no test file yet', () => { const d = project(); at(d, 'tests'); assert.match(cli(d, 'red').err, /no test file/i); });
test('next: tests phase needs the first task red', () => {
  const d = project(); at(d, 'tests'); assert.notEqual(cli(d, 'next').code, 0);
});
test('next: build cannot be left while a task never went red', () => {
  const d = project(); at(d, 'build'); const s = state(d); s.tasks[0].redSeen = true; setState(d, { tasks: s.tasks });
  assert.match(cli(d, 'next').err, /T2/);
});
test('verify: red tests keep the phase, green writes VERIFY.md and allows next', () => {
  const d = project(); at(d, 'verify');
  assert.notEqual(cli(d, 'next').code, 0);
  assert.notEqual(cli(d, 'verify').code, 0); assert.match(fs.readFileSync(d + '/.flow/VERIFY.md', 'utf8'), /RESULT: RED/);
  fs.writeFileSync(d + '/green', ''); assert.equal(cli(d, 'verify').code, 0); assert.match(fs.readFileSync(d + '/.flow/VERIFY.md', 'utf8'), /RESULT: GREEN/);
  assert.equal(cli(d, 'next').code, 0); assert.equal(state(d).phase, 'simplify');
});
test('no result line: REVIEW.md has no PASS or FAIL line → refuse to move to the next phase', () => {
  const d = project(); at(d, 'review'); fs.writeFileSync(d + '/green', ''); cli(d, 'verify'); fs.writeFileSync(d + '/.flow/REVIEW.md', '# review\nlooks fine');
  const r = cli(d, 'next'); assert.notEqual(r.code, 0); assert.match(r.err, /RESULT: PASS/);
});
test('review FAIL sends the task back to build, 3 times at most; the 4th FAIL goes on with the findings open', () => {
  const d = project(); at(d, 'review'); fs.writeFileSync(d + '/green', ''); cli(d, 'verify'); signedReview(d, 'RESULT: FAIL\n');
  assert.equal(cli(d, 'next').code, 0); assert.equal(state(d).phase, 'build'); assert.equal(state(d).reviewRounds, 1);
  setState(d, { phase: 'review', reviewRounds: 3 }); signedReview(d, 'RESULT: FAIL\n'); cli(d, 'verify'); cli(d, 'next');
  assert.equal(state(d).phase, 'retro'); assert.equal(state(d).reviewOpen, true); assert.ok(!state(d).needYou);
});
test('review PASS moves on only with skip reasons for skipped findings', () => {
  const d = project(); at(d, 'review'); fs.writeFileSync(d + '/green', ''); cli(d, 'verify');
  signedReview(d, 'RESULT: PASS\n## Fixed\n- a\n## Skipped\n- b\n');
  assert.match(cli(d, 'next').err, /reason/i);
  signedReview(d, 'RESULT: PASS\n## Fixed\n- a\n## Skipped\n- b — reason: style only\n');
  assert.equal(cli(d, 'next').code, 0); assert.equal(state(d).phase, 'retro');
});
test('retro needs RETRO.md and the decision record (or "none"); explain needs the explain page', () => {
  const d = project(); fs.writeFileSync(d + '/green', ''); at(d, 'retro'); assert.notEqual(cli(d, 'next').code, 0);
  fs.writeFileSync(d + '/.flow/RETRO.md', '- lesson'); assert.match(cli(d, 'next').err, /no decision record yet/);
  assert.equal(cli(d, 'decision', '--none', 'nothing decided').code, 0); assert.match(cli(d, 'next').err, /\.flow\/PACE\.md is missing/);
  assert.equal(cli(d, 'pace', '--none', 'nothing to learn').code, 0); assert.match(cli(d, 'next').err, /no green full run after the flow's records/);
  assert.equal(cli(d, 'verify').code, 0); assert.equal(cli(d, 'next').code, 0); assert.equal(state(d).phase, 'explain');
  assert.match(cli(d, 'next').err, /explain\.html/);
});
test('task: switches the current task, unknown id refused', () => {
  const d = project(); at(d, 'build'); assert.equal(cli(d, 'task', 'T2').code, 0); assert.equal(state(d).current, 'T2'); assert.notEqual(cli(d, 'task', 'T9').code, 0);
});
test('a skipped finding that starts with Z still counts its reason', () => {
  const d = project(); at(d, 'review'); fs.writeFileSync(d + '/green', ''); cli(d, 'verify');
  signedReview(d, 'RESULT: PASS\n## Skipped\n- Zod schema name — reason: style\n');
  assert.equal(cli(d, 'next').code, 0, cli(d, 'status').err);
});
test('review FAIL keeps the findings as REVIEW-1.md', () => {
  const d = project(); at(d, 'review'); fs.writeFileSync(d + '/green', ''); cli(d, 'verify'); signedReview(d, 'RESULT: FAIL\n## Fix\n- a\n');
  cli(d, 'next'); assert.match(fs.readFileSync(d + '/.flow/REVIEW-1.md', 'utf8'), /## Fix/);
});
test('questions: once asked, the phase waits for the answer', () => {
  const d = project(); cli(d, 'start', 'feature', 'x'); fs.writeFileSync(d + '/.flow/questions.html', '<html>');
  assert.match(cli(d, 'next').err, /interviewing the user/, 'never skipped');
  assert.equal(cli(d, 'asked').code, 0); assert.match(cli(d, 'next').err, /waits for the user/);
  const { say } = require('./helper'); const r = say(d, 'Warning place: A · No tested swap: A');
  assert.match(r.out, /answered the questions/); assert.doesNotMatch(r.out, /NEED YOU/);
  assert.equal(cli(d, 'next').code, 0); assert.equal(state(d).phase, 'plan');
});
test('start keeps the last task\'s decisions and later list in .flow/history', () => {
  const d = project(); cli(d, 'start', 'bug', 'a'); fs.writeFileSync(d + '/.flow/DECISIONS.md', 'old'); setState(d, { active: false });
  cli(d, 'start', 'bug', 'b'); assert.equal(fs.existsSync(d + '/.flow/DECISIONS.md'), false);
  const h = fs.readdirSync(d + '/.flow/history'); assert.equal(fs.readFileSync(d + '/.flow/history/' + h[0] + '/DECISIONS.md', 'utf8'), 'old');
});
test('research: questions → plan → work → review → retro → explain', () => {
  const d = project(); cli(d, 'start', 'research', 'compare queues'); assert.deepEqual(state(d).phases, ['questions', 'plan', 'work', 'review', 'retro', 'explain']);
});

test('approval is tied to what the guard enforces', () => {
  const { say, edit } = require('./helper');
  let d = project(); at(d, 'plan'); fs.rmSync(d + '/.flow/plan.html'); say(d, '/flow ok'); assert.equal(state(d).approvals.plan, false, 'no page, no approval');
  d = project(); at(d, 'plan'); say(d, '/flow ok'); fs.writeFileSync(d + '/.flow/tasks.json', JSON.stringify([{ id: 'T1', title: 'x', files: ['**'], tests: ['t.test.js'] }]));
  assert.match(cli(d, 'next').err, /changed after the user approved/); assert.equal(state(d).approvals.plan, false);
  d = project(); at(d, 'plan'); fs.writeFileSync(d + '/.flow/tasks.json', JSON.stringify([{ id: 'T1', title: 'x', files: ['**'], tests: ['src/_tests/login.test.js'] }])); require('./helper').page(d); require('./helper').critic(d); say(d, '/flow ok');
  assert.match(cli(d, 'next').err, /not in the "files" the plan page shows/);
  d = project(); at(d, 'build'); assert.equal(edit(d, '.flow/tasks.json', 'Write').code, 2); assert.equal(edit(d, '.flow/plan.json', 'Write').code, 2);
});
test('research review FAIL goes back to work, not to a build phase it does not have', () => {
  const d = project(); cli(d, 'start', 'research', 'x'); setState(d, { phase: 'review' }); signedReview(d, 'RESULT: FAIL\n', 'result');
  assert.equal(cli(d, 'next').code, 0); assert.equal(state(d).phase, 'work');
});
test('red: test paths with spaces and brackets are quoted', () => {
  const d = project(); at(d, 'tests', { tasks: [{ id: 'T1', title: 'x', files: ['a.js'], tests: ['app/(auth) x/a.test.js'], redSeen: false }] });
  fs.mkdirSync(d + '/app/(auth) x', { recursive: true }); fs.writeFileSync(d + '/app/(auth) x/a.test.js', '');
  fs.writeFileSync(d + '/.flow/config.json', JSON.stringify({ test: 'node check.js', testFile: 'node -e "process.exit(process.argv[1].endsWith(\'a.test.js\') ? 0 : 3)" {files}' }));
  assert.match(cli(d, 'red').err, /the tests pass/);
});
test('a damaged state file blocks instead of allowing', () => {
  const { say, edit } = require('./helper');
  const d = project(); at(d, 'plan'); fs.writeFileSync(require('./helper').L.statePath(d), '{"active": tr');
  assert.equal(edit(d, 'src/login.js').code, 2); assert.match(say(d, 'hi').out, /damaged/); assert.notEqual(cli(d, 'start', 'bug', 'x').code, 0);
});
test('/flow type with a bad name changes nothing', () => {
  const { say } = require('./helper'); const d = project(); cli(d, 'start', 'bug', 'x');
  assert.match(say(d, '/flow type constructor').out, /Unknown type/); assert.equal(state(d).type, 'bug'); assert.match(say(d, 'go').out, /Reproduce/);
});
