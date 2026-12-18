'use strict';
// A split plan (docs/decisions/0037, workflow/hooks/flow-parts.js): after the user approves a plan with parts, one issue per part goes
// on the board with the two labels; STATE ship --part N opens part N's pull request on part N-1's branch. The GitHub tool is a
// stand-in put first on the PATH that logs its calls and what came on stdin; origin is a bare repo in a temp folder. No network.
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../guards/test/helper');
const { fs, path, project, cli, say, state, setState, git, gitInit, tmp, L } = H;

const GH = tmp('fakegh-parts-');
fs.writeFileSync(GH + '/gh-fake.js', `'use strict';
const fs = require('fs'); const D = ${JSON.stringify(GH)};
const args = process.argv.slice(2); const a = args.join(' ');
let input = ''; try { input = fs.readFileSync(0, 'utf8'); } catch (e) { /* no stdin */ }
fs.appendFileSync(D + '/log.jsonl', JSON.stringify({ args, input }) + '\\n');
const has = (f) => fs.existsSync(D + '/' + f);
const next = () => { const n = Number(has('n') ? fs.readFileSync(D + '/n', 'utf8') : 40) + 1; fs.writeFileSync(D + '/n', String(n)); return n; };
if (/^label create /.test(a)) process.exit(has('labels') ? 1 : 0);
if (/^issue create /.test(a)) { if (has('noissue')) { process.stderr.write('HTTP 403: Resource not accessible\\n'); process.exit(1); } process.stdout.write('https://github.com/o/r/issues/' + next() + '\\n'); process.exit(0); }
if (/^pr list --head /.test(a)) { process.stdout.write('[]'); process.exit(0); }
if (/^pr create /.test(a)) { process.stdout.write('https://github.com/o/r/pull/' + next() + '\\n'); process.exit(0); }
if (/^api repos\\/\\{owner\\}\\/\\{repo\\}\\/branches\\/main\\/protection$/.test(a)) { process.stdout.write('{"required_status_checks":{"contexts":["test"]}}'); process.exit(0); }
if (/^api -X POST repos\\/\\{owner\\}\\/\\{repo\\}\\/issues\\/\\d+\\/labels -f labels\\[\\]=auto-merge$/.test(a)) process.exit(0);
if (/^pr merge \\d+ --auto --merge$/.test(a)) process.exit(0); // into main: GitHub's own auto-merge (no auto-merge Action there)
process.stderr.write('unknown gh call: ' + a + '\\n'); process.exit(2);
`);
if (process.platform === 'win32') fs.writeFileSync(GH + '/gh.cmd', '@"' + process.execPath + '" "%~dp0gh-fake.js" %*\r\n');
else { fs.writeFileSync(GH + '/gh', '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/gh-fake.js" "$@"\n'); fs.chmodSync(GH + '/gh', 0o755); }
process.env.PATH = GH + path.delimiter + process.env.PATH;
const log = () => { try { return fs.readFileSync(GH + '/log.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (e) { return []; } };
const reset = () => { for (const f of fs.readdirSync(GH)) if (!/^gh(\.cmd|-fake\.js)?$/.test(f)) fs.rmSync(GH + '/' + f); };

const TASKS = [{ id: 'T1', title: 'counter', files: ['src/count.js'], tests: ['src/_tests/count.test.js'] }, { id: 'T2', title: 'lock', files: ['src/lock.js'], tests: ['src/_tests/lock.test.js'] }];
const PARTS = [{ title: 'The counter', tasks: ['T1'], estimate: 40, lines: 150 }, { title: 'The lock', tasks: ['T2'], estimate: 45, lines: 200 }];
/** A feature flow at the plan stop (page built, critic signed), its plan split into two parts unless `parts` is null. */
function atPlan(d, parts) {
  cli(d, 'start', 'feature', 'add login lock');
  fs.writeFileSync(d + '/.flow/tasks.json', JSON.stringify(TASKS));
  fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify(Object.assign({ title: 'x', spec: { title: 'Lock after five tries' }, tasks: TASKS.map((t) => ({ id: t.id, title: t.title, files: t.files.concat(t.tests) })) }, parts === null ? {} : { parts: PARTS })));
  fs.writeFileSync(d + '/.flow/plan.html', '<html><head><meta name="flow-plan" content="' + L.planHash(d) + '"></head></html>');
  const text = 'Reviewer: definition-checker\nModel: test\nI did not write this.\nReviewed: plan ' + L.planHash(d) + '\n- no finding\n';
  L.guard('independence').record([{ dir: d, rel: '.flow/PLAN-CRITIC.md' }], { tool_name: 'Write', tool_input: { content: text } }); fs.writeFileSync(d + '/.flow/PLAN-CRITIC.md', text);
  setState(d, { phase: 'plan' });
}

test('After the user approves a split plan, the GitHub tool gets one issue per part with both labels; the parts are kept', () => {
  reset(); const d = project(); atPlan(d);
  const ok = say(d, '/flow ok'); assert.match(ok.out, /The user approved the plan/);
  const issues = log().filter((c) => c.args[0] === 'issue');
  assert.equal(issues.length, 2, JSON.stringify(log()));
  issues.forEach((c, i) => {
    const at = (flag) => c.args.flatMap((x, j) => (x === flag ? [c.args[j + 1]] : []));
    assert.deepEqual(at('--title'), ['add login lock · part ' + (i + 1) + ' of 2']);
    assert.deepEqual(at('--label'), ['Approved (task)', 'feature: add-login-lock']);
    assert.match(c.input, new RegExp('^Part ' + (i + 1) + ' of 2 of: Lock after five tries'));
    assert.match(c.input, new RegExp('- T' + (i + 1) + ': ' + TASKS[i].title));
  });
  assert.ok(log().some((c) => c.args.slice(0, 3).join(' ') === 'label create feature: add-login-lock'), 'the feature label is made first');
  assert.match(ok.out, /Parts filed on the board: #41, #42 \(label "feature: add-login-lock"\)/);
  assert.deepEqual(state(d).parts.map((p) => [p.n, p.tasks, p.issue]), [[1, ['T1'], 41], [2, ['T2'], 42]]);
});

test('The GitHub tool failing files nothing and stops nothing: one line "parts not filed: why"', () => {
  reset(); fs.writeFileSync(GH + '/noissue', ''); const d = project(); atPlan(d);
  const ok = say(d, '/flow ok'); assert.match(ok.out, /The user approved the plan/); assert.equal(state(d).approvals.plan, true);
  assert.match(ok.out, /parts not filed: .*403/);
});

test('A plan with no parts files no issue', () => {
  reset(); const d = project(); atPlan(d, null);
  const ok = say(d, '/flow ok'); assert.match(ok.out, /The user approved the plan/);
  assert.equal(log().length, 0); assert.doesNotMatch(ok.out, /parts/i); assert.equal(state(d).parts, undefined);
});

// ---- the stacked ship ----
/** A project on branch part-1 with an origin, its flow closed by the final approval, the plan's two parts kept. */
function shipped() {
  const origin = tmp('partsorigin-'); git(origin, 'init -q --bare');
  const d = project(); fs.writeFileSync(d + '/.gitignore', '.flow/\n'); fs.writeFileSync(d + '/green', ''); gitInit(d);
  git(d, 'remote add origin "' + origin + '"'); assert.equal(git(d, 'push -q origin main').status, 0); git(d, 'switch -q -c part-1');
  assert.equal(cli(d, 'start', 'feature', 'add login lock').code, 0);
  setState(d, { phase: 'explain' }); fs.writeFileSync(d + '/.flow/explain.html', '<html>');
  assert.equal(cli(d, 'decision', '--none', 'nothing new was decided').code, 0);
  const commit = (f) => { fs.mkdirSync(path.dirname(d + '/' + f), { recursive: true }); fs.writeFileSync(d + '/' + f, 'module.exports = 1;\n'); git(d, 'add -A'); assert.equal(git(d, 'commit -qm "' + f + '"').status, 0); };
  commit('src/count.js');
  assert.match(say(d, 'ok').out, /The user approved the result/); git(d, 'add -A'); git(d, 'commit -qm records');
  setState(d, { parts: [{ n: 1, title: 'The counter', tasks: ['T1'] }, { n: 2, title: 'The lock', tasks: ['T2'] }] });
  return { d, origin, commit };
}
const creates = () => log().filter((c) => c.args[0] === 'pr' && c.args[1] === 'create').map((c) => c.args.join(' '));

test('STATE ship --part 2 opens its pull request on part 1\'s branch, with no auto-merge; part 1 goes to main', () => {
  reset(); const { d, commit } = shipped();
  const one = cli(d, 'ship', '--part', '1'); assert.equal(one.code, 0, one.err);
  assert.deepEqual(creates(), ['pr create --base main --head part-1 --fill --title add login lock · part 1 of 2']);
  assert.match(one.out, /Merges when green/);
  git(d, 'switch -q -c part-2'); commit('src/lock.js'); reset();
  const two = cli(d, 'ship', '--part', '2'); assert.equal(two.code, 0, two.err);
  assert.deepEqual(creates(), ['pr create --base part-1 --head part-2 --fill --title add login lock · part 2 of 2']);
  assert.match(two.out, /opened on part-1/); assert.match(two.out, /Auto-merge not turned on: part 2 stacks on part-1/);
  assert.ok(!log().some((c) => /labels\[\]=auto-merge|^pr merge/.test(c.args.join(' '))), 'no auto-merge into another part');
});

test('Part 2 waits for part 1; part 1 gone from origin (merged), part 2 goes to main; a split plan needs --part', () => {
  reset(); const { d, origin, commit } = shipped();
  const none = cli(d, 'ship'); assert.equal(none.code, 1); assert.match(none.err, /2 parts: .*--part N/);
  const early = cli(d, 'ship', '--part', '2'); assert.equal(early.code, 1); assert.match(early.err, /part 1, which was not shipped yet/);
  assert.equal(cli(d, 'ship', '--part', '3').code, 1);
  assert.equal(cli(d, 'ship', '--part', '1').code, 0);
  git(origin, 'branch -D part-1'); git(d, 'switch -q -c part-2'); commit('src/lock.js'); reset();
  const two = cli(d, 'ship', '--part', '2'); assert.equal(two.code, 0, two.err);
  assert.deepEqual(creates(), ['pr create --base main --head part-2 --fill --title add login lock · part 2 of 2']);
  assert.match(two.out, /Merges when green/);
});
