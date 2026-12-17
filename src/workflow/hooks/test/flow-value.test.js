'use strict';
// T7 (result against cost): what a flow gave against what it cost, and what each step caught.
//  - One block in the record (value) sets the result beside the cost: agreed lines proven, what was caught by severity, the tokens,
//    the work and wait time, the size of the change (lines only where the project uses git, else 'unknown').
//  - Per step: what it caught, by severity (critical, medium, minor: the reviewers' and critics' own tags, high = critical, low = minor;
//    an untagged one is 'unknown'), critical first and never one total alone, against its tokens and its time.
//  - Caught before any code was written (the questions, the plan critic) is set apart from caught after (verify, the planted bug, review).
//  - The share of tokens and time spent on rework: the fix round after a failed review, and the time after a failed check.
//  - Three counts start now (the plan critic's rounds, each planted bug's result, rework): an older record reads 'unknown', never 0.
//  - The checked copy sends the block as numbers and fixed names only; a finding's text is never sent; letThrough counts the things let
//    through past a rule by kind.
const test = require('node:test'); const assert = require('node:assert');
const { fs, path, project, cli, launch, setState, state, gitInit, git, tmp, ROOT } = require('../../../guards/test/helper');
const ST = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-stats.js'));
const T = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-timeline.js'));
const R = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-report.js'));
const M = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-mutate.js'));

const SEVS = ['critical', 'medium', 'minor', 'unknown'];
const FINDING_TEXT = 'the plan forgets the empty cart';
const critic = (hash, findings) => 'Reviewer: definition-checker\nModel: test\nI did not write this.\nReviewed: plan ' + hash + '\n\nRESULT: FAIL\n\n## Findings\n\n' + findings.map((f) => '- ' + f + '\n').join('') + '\n## Checked, no finding\n\n- the rest [plan-files]\n';
const nudge = (d) => launch('PreToolUse', d, { tool_name: 'Read', tool_input: { file_path: d + '/package.json' } }); // the next hook event
const usage = (i, o) => ({ input_tokens: i, output_tokens: o, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 });

/** A flow as a user runs it: 2 plan critic rounds (5 findings), 2 planted bugs (one killed, one survived), a failed check made green,
 *  1 failing review round (2 findings), its fix round, a passing review. */
function testFlow() {
  const d = project(); const root = tmp('valueroot-'); const base = Date.now();
  assert.equal(cli(d, 'start', 'feature', 'value of a flow').code, 0);
  T.add(d, { k: 'phase', from: 'questions', to: 'plan' });
  fs.mkdirSync(d + '/.flow', { recursive: true });
  fs.writeFileSync(d + '/.flow/PLAN-CRITIC.md', critic('aaaaaaaa1111', [FINDING_TEXT + ' [plan-coverage] [high]', 'T2 is too big [plan-scope] [medium]', 'a line with no tag at all']));
  nudge(d);
  fs.writeFileSync(d + '/.flow/PLAN-CRITIC.md', critic('bbbbbbbb2222', ['the test proves nothing [plan-test-proves] [critical]', 'a word is unclear [plan-clarity] [low]']));
  nudge(d);
  fs.appendFileSync(d + '/.flow/PLAN-CRITIC.md', '\nThe same round, edited once more by its critic.\n'); // the same signed plan: still round 2
  nudge(d);
  setState(d, { phase: 'build', approvals: { plan: true, explain: false }, tasks: [{ id: 'T1', title: 'calc', files: ['src/calc.js'], tests: ['real.test.js'] }], current: 'T1',
    loosened: [{ kind: 'outside-task', what: 'src/secret-place.js', detail: 'changed outside the task' }, { kind: 'made-up-kind', what: 'x', detail: 'y' }] });
  T.add(d, { k: 'phase', from: 'plan', to: 'build' });
  fs.mkdirSync(d + '/src'); fs.writeFileSync(d + '/src/calc.js', 'module.exports = (a, b) => a === b;\n');
  fs.writeFileSync(d + '/real.test.js', "process.exit(require('./src/calc.js')(1, 1) === true ? 0 : 1);");
  fs.writeFileSync(d + '/weak.test.js', "require('./src/calc.js');");
  const cmd = (c) => fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ commands: { test: c } }));
  cmd('node real.test.js'); const killed = M.mutate(d, 'src/calc.js');
  cmd('node weak.test.js'); const survived = M.mutate(d, 'src/calc.js');
  const s = (sec) => new Date(base + sec * 1000).toISOString();
  const sessions = tmp('valuesessions-'); const main = sessions + '/u1.jsonl';
  const asst = (sec, id, u) => JSON.stringify({ type: 'assistant', timestamp: s(sec), message: { id, model: 'claude-opus-4-5', role: 'assistant', content: [{ type: 'text', text: 'x' }], usage: u } });
  fs.writeFileSync(main, [asst(1100, 'm1', usage(100, 10)), asst(1250, 'm2', usage(50, 5)), asst(1450, 'm3', usage(30, 3)), asst(1600, 'm4', usage(20, 2))].join('\n') + '\n');
  T.add(d, { k: 'file', who: 'main', id: 'a', path: main });
  for (const e of [{ t: s(1000), k: 'phase', from: 'build', to: 'verify' },
    { t: s(1200), k: 'run', what: 'verify test', cmd: 'node x', ms: 1000, ok: false }, // a failed check ...
    { t: s(1300), k: 'run', what: 'verify test', cmd: 'node x', ms: 1000, ok: true }, // ... made green: 100 s of rework
    { t: s(1350), k: 'phase', from: 'verify', to: 'review' },
    { t: s(1400), k: 'review', round: 1, lens: 'code', result: 'FAIL', findings: 2, ids: [], titles: [], items: [{ ids: [], sev: 'high', files: ['src/calc.js'], skipped: false }, { ids: [], sev: null, files: [], skipped: false }], fixed: [] },
    { t: s(1400), k: 'phase', from: 'review', to: 'build' }, // the fix round ...
    { t: s(1500), k: 'phase', from: 'build', to: 'review' }, // ... 100 s
    { t: s(1550), k: 'review', round: 2, lens: 'code', result: 'PASS', findings: 0, ids: [], titles: [], items: [], fixed: [] },
    { t: s(1700), k: 'phase', from: 'review', to: 'retro' }]) T.add(d, e);
  const now = base + 2000 * 1000;
  return { d, root, killed, survived, rec: ST.build(d, root, state(d), now) };
}

test('A flow with 2 critic rounds (5 findings), 1 failing review round (2 findings) and a fix round: per step, what it caught, by severity', () => {
  const { d, rec, killed, survived } = testFlow();
  assert.equal(killed.result, 'killed'); assert.equal(survived.result, 'survived');
  const crit = T.read(d).filter((e) => e.k === 'critic'); assert.ok(crit.length >= 2, 'each plan critic round is a timeline event when its signed record is written');
  assert.ok(!JSON.stringify(crit).includes(FINDING_TEXT), 'the critic event holds counts, never a finding\'s text');
  assert.deepEqual(T.read(d).filter((e) => e.k === 'mutate').map((e) => e.result), ['killed', 'survived'], 'each planted bug\'s result is a timeline event');
  const v = rec.value; assert.ok(v, 'the record has a value block');
  assert.equal(v.steps.plan.rounds, 2, 'two signed plans: two rounds; an edit of the same round is not a third');
  assert.deepEqual(v.steps.plan.caught, { critical: 2, medium: 1, minor: 1, unknown: 1 }, 'critic: high = critical, low = minor, untagged = unknown');
  assert.deepEqual(v.caught.before, { critical: 2, medium: 1, minor: 1, unknown: 1, missing: ['questions'] }, '5 caught before code; the questions\' count has no source yet');
  assert.deepEqual(v.steps.review.caught, { critical: 1, medium: 0, minor: 0, unknown: 1 }, 'review: 2 after');
  assert.deepEqual(v.steps.verify.caught, { critical: 0, medium: 0, minor: 0, unknown: 1 }, 'one failed check');
  assert.deepEqual(v.steps.mutate, Object.assign({ runs: 2, killed: 1, survived: 1, caught: { critical: 0, medium: 0, minor: 0, unknown: 1 } }, { ms: v.steps.mutate.ms }), 'a planted bug that survived is a gap found');
  assert.ok(typeof v.steps.mutate.ms === 'number' && v.steps.mutate.ms >= 0);
  assert.deepEqual(v.caught.after, { critical: 1, medium: 0, minor: 0, unknown: 3, missing: [] }, 'after code: review, verify and the planted bug');
  for (const k of ['plan', 'review', 'build', 'verify']) { assert.equal(typeof v.steps[k].workMs, 'number', k + ': its time'); assert.ok(v.steps[k].tokens && typeof v.steps[k].tokens.input === 'number', k + ': its tokens'); }
  assert.equal(v.steps.questions.caught, 'unknown', 'answers that changed the task: no source, unknown, never 0');
  assert.deepEqual(v.steps.review.tokens, { input: 20, output: 2, cacheRead: 0, cacheWrite: 0 }, 'the review step\'s tokens (the fix round counts in build)');
  assert.deepEqual(v.steps.build.tokens, { input: 30, output: 3, cacheRead: 0, cacheWrite: 0 });
  assert.equal(v.rework.ms, 200000, 'rework: 100 s after the failed check, 100 s in the fix round');
  assert.equal(v.rework.share, Math.round(200000 / rec.workMs * 100) / 100, 'the share of the work time');
  assert.deepEqual(v.rework.tokens, { input: 80, output: 8, cacheRead: 0, cacheWrite: 0 }, 'the tokens in those windows');
  assert.equal(v.rework.tokenShare, 0.4, '88 of 220 tokens');
  assert.deepEqual(v.cost.tokens, { input: 200, output: 20, cacheRead: 0, cacheWrite: 0 }); assert.equal(v.cost.workMs, rec.workMs);
  assert.equal(v.change, 'unknown', 'no git here: the lines added and removed are unknown');
  assert.deepEqual(rec.loosened, [{ kind: 'outside-task' }, { kind: 'other' }], 'things let through past a rule: their kinds only, fixed names');
});

test('Critical comes first and is never one total alone; an untagged finding stays \'unknown\', never minor', () => {
  const { rec } = testFlow(); const v = rec.value;
  for (const c of [v.caught.before, v.caught.after, v.steps.plan.caught, v.steps.review.caught, v.steps.verify.caught, v.steps.mutate.caught]) {
    assert.deepEqual(Object.keys(c).slice(0, 4), SEVS, 'by severity, critical first'); assert.equal(c.total, undefined, 'no total alone');
  }
  const old = ST.value({ v: 2, workMs: 1, waitMs: 0, phases: {}, reviews: { rounds: 1 }, findings: { total: 3, severity: { low: 1 } }, runs: [] });
  assert.deepEqual(old.steps.review.caught, { critical: 0, medium: 0, minor: 1, unknown: 2 });
});

test('The 3 real records: what they hold is read, what they never counted reads \'unknown\', never 0', () => {
  const dir = path.join(ROOT, 'docs', 'flow-stats');
  // Records written before the value counts existed (to 14 Dec); a later flow's record counts them and is checked elsewhere.
  const files = fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}-.*\.json$/.test(f) && f < '2026-12-15').sort(); assert.ok(files.length >= 3);
  for (const f of files) {
    const rec = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); const v = ST.value(rec); const sv = rec.findings.severity;
    assert.equal(v.caught.before, 'unknown', f + ': nothing before code was counted then');
    assert.equal(v.steps.plan.rounds, 'unknown'); assert.equal(v.steps.plan.caught, 'unknown'); assert.equal(v.steps.mutate, 'unknown'); assert.equal(v.rework, 'unknown');
    assert.equal(v.cost.tokens, 'unknown', f + ': no session file noted'); assert.equal(v.change, 'unknown'); assert.equal(v.agreed, 'unknown');
    const want = { critical: (sv.critical || 0) + (sv.high || 0), medium: sv.medium || 0, minor: sv.low || 0 }; want.unknown = rec.findings.total - want.critical - want.medium - want.minor;
    assert.deepEqual(v.steps.review.caught, want, f + ': the review\'s findings by severity');
    assert.deepEqual(v.caught.after.missing, ['mutate'], f + ': the planted bug was not counted then');
    assert.equal(v.caught.after.critical, want.critical); assert.equal(v.caught.after.unknown, want.unknown + rec.runs.filter((r) => /^verify\b/.test(r.what) && !r.ok).length);
    assert.equal(R.copy(rec, { mode: 'numbers' }).copy.value, null, f + ': an older record has no value block to send');
  }
});

test('The checked copy sends the value block as numbers and fixed names; no finding text; letThrough is counted by kind', () => {
  const { rec } = testFlow(); assert.ok(R.FIELDS.includes('value'), 'value is on the allowlist');
  const c = R.copy(rec, { mode: 'numbers' }).copy;
  assert.deepEqual(c.value, JSON.parse(JSON.stringify(rec.value)), 'the block is sent as the record holds it');
  assert.deepEqual(c.letThrough, { 'outside-task': 1, other: 1 }, 'letThrough is real now');
  const b = R.body(c); assert.ok(b.includes('"value"')); assert.ok(!b.includes(FINDING_TEXT) && !b.includes('secret-place'), 'no finding text, no file name');
  const odd = R.copy(Object.assign({}, rec, { value: { caught: { before: 'acme words', after: { critical: 'x', medium: 1, minor: 0, unknown: 0, missing: ['acme-step'] } }, steps: { 'acme-step': { workMs: 5 } }, rework: 'unknown' } }), { mode: 'numbers' }).copy.value;
  assert.equal(odd.caught.before, null, 'text in a count reads null'); assert.equal(odd.caught.after.critical, null); assert.deepEqual(odd.caught.after.missing, ['other']);
  assert.deepEqual(Object.keys(odd.steps), ['other'], 'a step the kit does not know is "other"'); assert.equal(odd.rework, 'unknown');
});

test('The size of the change is kept where the project uses git: files, lines added and removed, new test files', () => {
  const d = project(); fs.writeFileSync(d + '/a.js', 'one\ntwo\nthree\n'); gitInit(d);
  assert.equal(cli(d, 'start', 'feature', 'change size').code, 0); assert.ok(state(d).openedAt, 'the flow knows where it started');
  fs.writeFileSync(d + '/a.js', 'one\nTWO\nthree\nfour\n'); fs.writeFileSync(d + '/a.test.js', 'x\ny\n');
  const rec = ST.build(d, tmp('valueroot-'), state(d), Date.now());
  assert.deepEqual(rec.value.change, { files: 2, added: 4, removed: 1, newTests: 1 });
  assert.equal(git(d, 'status --porcelain --untracked-files=no').stdout.trim(), 'M a.js', 'reading the size changes nothing in git');
});
