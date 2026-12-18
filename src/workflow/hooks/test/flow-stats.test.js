'use strict';
const TMP = require('../../../../test/tmp.js');
// flow-stats.js aggregates (median work time by type and tier, share of flows with a FAIL round, top finding categories, slowest
// phase, test share, trend) and flow-pace.js's form check and safety refusal, without a flow.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const HOME = TMP.make('statshome-'); process.env.HOME = HOME; process.env.USERPROFILE = HOME; process.env.AGENTIO_TEST = '1';
const ST = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-stats.js'));
const P = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-pace.js'));
const T = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-timeline.js'));
const M = 60000;
const rec = (type, tier, work, fail, cats, phases, testMs) => ({ v: 1, type, card: tier ? { id: 'C', tier } : null, workMs: work, waitMs: 0, reviews: { rounds: fail ? 2 : 1, failRounds: fail ? 1 : 0, byLens: {} }, findingCategories: cats, phases, testMs, runs: [] });

test('stats over 3 fixture records: medians, FAIL share, top categories, slowest phase, test share', () => {
  const d = TMP.make('statsproj-'); const dir = d + '/docs/flow-stats'; fs.mkdirSync(dir, { recursive: true });
  const recs = [rec('feature', 'low', 30 * M, true, { 'code-edge': 2, 'sec-input': 1 }, { build: { workMs: 20 * M }, review: { workMs: 10 * M } }, 6 * M),
    rec('feature', 'high', 90 * M, false, { 'code-edge': 1 }, { build: { workMs: 50 * M }, review: { workMs: 40 * M } }, 12 * M),
    rec('bug', null, 10 * M, true, { 'code-errors': 3 }, { build: { workMs: 4 * M }, verify: { workMs: 6 * M } }, 2 * M)];
  recs.forEach((r, i) => fs.writeFileSync(dir + '/2026-12-0' + (i + 1) + '-flow-' + i + '.json', JSON.stringify(r)));
  fs.writeFileSync(dir + '/notes.txt', 'not a record');
  const a = ST.aggregate(ST.list(d));
  assert.equal(a.flows, 3);
  assert.deepEqual(a.byType, { feature: { n: 2, medianWorkMs: 60 * M }, bug: { n: 1, medianWorkMs: 10 * M } });
  assert.deepEqual(a.byTier, { low: { n: 1, medianWorkMs: 30 * M }, high: { n: 1, medianWorkMs: 90 * M } });
  assert.equal(Math.round(a.failRoundShare * 100), 67);
  assert.deepEqual(a.topCategories, [['code-edge', 3], ['code-errors', 3], ['sec-input', 1]]);
  assert.deepEqual(a.slowestPhase, ['build', 74 * M]);
  assert.equal(a.testShare, 20 / 130); assert.equal(a.trend, null, 'a trend needs 4 flows');
  const t = ST.text(a);
  assert.match(t, /^Median work time by type: feature 1h00 \(2\) · bug 10m \(1\)$/m);
  assert.match(t, /^Flows with a FAIL review round: 67% · with no pace record \(pace --none\) 0% · pace written by the main agent 0$/m);
  assert.match(t, /^Top finding categories: code-edge 3 · code-errors 3 · sec-input 1$/m);
  assert.match(t, /^Slowest phase \(all flows\): Build 1h14$/m);
  assert.match(t, /^Test time share of work time: 15%$/m);
  assert.equal(ST.text(ST.aggregate([])), 'No flow stats yet (docs/flow-stats/ is empty).');
});

test('paths.flowStats moves the folder; one outside the project falls back to docs/flow-stats', () => {
  const d = TMP.make('statsproj-');
  fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ paths: { flowStats: 'meta/stats/' } })); assert.equal(ST.relDir(d), 'meta/stats');
  fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ paths: { flowStats: '../out' } })); assert.equal(ST.relDir(d), 'docs/flow-stats');
});

test('PACE.md: its form, and a change that drops a safety step is refused while a cheaper step is not', () => {
  const ok = '# PACE\nWork time: 1h40 · waiting for you: 12m\n## Time sinks\n1. Review round 2: 25m\n## Changes\n1. Change: a self-check line in review.md · Saves: ~15m · Risk: low\n';
  assert.deepEqual(P.problems(ok), []);
  assert.deepEqual(P.problems(ok.replace(/## Changes[\s\S]*$/, '## Changes\n- none: a one-file fix\n')), []);
  assert.deepEqual(P.problems('# PACE\n'), ['a line "Work time: <time> · waiting for you: <time>" is missing', '"## Time sinks" with 1 to 3 items is missing', '"## Changes" is missing (0 to 3 items, or one line "- none: <reason>")']);
  assert.match(P.problems(ok.replace('Review round 2: 25m', 'Review was slow')).join(), /time sink 1 has no number/);
  assert.match(P.problems(ok.replace('· Risk: low', '')).join(), /change 1 needs "Change: \.\.\. · Saves: \.\.\. · Risk: \.\.\."/);
  for (const bad of ['fold the security lens into the code review', 'replace the second reviewer with a self-check', 'make the plan stop optional', 'delete the red-test step', 'cut the [sec-input] line', 'one reviewer covers all lenses', 'skip the security review on small diffs', 'drop the red test for refactors', 'remove the plan stop for bugs', 'run verify without the lint check', 'turn off the seal during build', 'no longer ask for approval of the explain page'])
    assert.match(P.problems(ok.replace('a self-check line in review.md', bad)).join(), /change 1 removes a safety step .*refused/, bad);
  for (const fine of ['split the slow e2e test file in two', 'run the changed tests while building; verify keeps the full run', 'add a lint step before review'])
    assert.deepEqual(P.problems(ok.replace('a self-check line in review.md', fine)), [], fine);
  assert.deepEqual(P.problems(ok.replace('Saves: ~15m', 'Saves: one review round less')), [], 'a saving is not a removal');
});

test('The timeline summary: work time is total minus the user\'s waiting; phases add up', () => {
  const at = (s) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();
  const ev = [{ t: at(0), k: 'start', type: 'bug', phase: 'reproduce' }, { t: at(10), k: 'phase', from: 'reproduce', to: 'tests' }, { t: at(40), k: 'wait', from: at(20), ms: 20000, phase: 'tests', stop: true },
    { t: at(50), k: 'run', what: 'red', cmd: 'npm test', ms: 3000, ok: false }, { t: at(60), k: 'phase', from: 'tests', to: 'build' }, { t: at(100), k: 'end', how: 'done' }];
  const s = T.summarize(ev);
  assert.equal(s.totalMs, 100000); assert.equal(s.waitMs, 20000); assert.equal(s.workMs, 80000); assert.equal(s.stops, 1);
  assert.deepEqual(Object.fromEntries(Object.entries(s.phases).map(([k, v]) => [k, v.workMs])), { reproduce: 10000, tests: 30000, build: 40000 });
  assert.equal(T.line(s), 'Work time 1m · waiting for you 20s · review rounds 0 · biggest sink: Build 40s');
  assert.deepEqual([T.dur(45000), T.dur(12 * M), T.dur(100 * M)], ['45s', '12m', '1h40']);
});

test('Escapes are counted from independent sources and shown next to findings per review hour: a later bug flow on the same files', () => {
  const recs = [Object.assign(rec('feature', null, 60 * M, false, {}, { review: { workMs: 30 * M } }, 0), { files: ['src/a.js'], findings: { total: 3, real: 2, judged: 3 }, escapes: { total: 1 } }),
    Object.assign(rec('feature', null, 60 * M, false, {}, { review: { workMs: 30 * M } }, 0), { files: ['src/b.js'], findings: { total: 1, real: 0, judged: 1 }, escapes: { total: 0 } }),
    Object.assign(rec('bug', null, 10 * M, false, {}, {}, 0), { files: ['src/a.js', 'src/_tests/a.test.js'], findings: { total: 0, real: 0, judged: 0 }, escapes: { total: 0 } })];
  const a = ST.aggregate(recs);
  assert.equal(a.laterBugFlows, 1, 'the bug flow touched the first flow\'s file'); assert.equal(a.escapes, 2);
  assert.equal(a.findingsPerReviewHour, 4); assert.deepEqual([a.real, a.judged], [2, 4]);
  assert.match(ST.text(a), /^Findings per review hour: 4 · real 2 of 4 fail-round findings · escapes 2 \(later bug flows on the same files 1\)$/m);
});

test('STATE stats sums tokens, why failed runs failed (not the red step), what was let through and the page marks; an older record adds nothing', () => {
  const a = ST.aggregate([
    Object.assign(rec('feature', null, 10 * M, false, {}, {}, 0), { usage: { total: { input: 100, output: 50, cacheRead: 1000, cacheWrite: 10 } },
      runs: [{ what: 'red', ok: false }, { what: 'verify test', ok: false, why: 'timeout' }, { what: 'verify test', ok: false, why: 'test' }, { what: 'verify test', ok: true }],
      loosened: [{ kind: 'outside-task' }, { kind: 'outside-task' }, { kind: 'tests-red' }], comfort: { pages: { plan: { mark: 'long' }, result: {} } } }),
    Object.assign(rec('bug', null, 5 * M, false, {}, {}, 0), { runs: [{ what: 'proof test', ok: false }] })]);
  assert.deepEqual(a.tokens, { flows: 1, input: 100, output: 50, cacheRead: 1000, cacheWrite: 10 });
  assert.deepEqual(a.causes, { timeout: 1, test: 1, setup: 0, none: 1 }, 'the red step fails by design and is not counted');
  assert.deepEqual(a.letThrough, { 'outside-task': 2, 'tests-red': 1 }); assert.deepEqual(a.pages, { plan: { long: 1 }, result: { 'not marked': 1 } });
  assert.match(ST.text(a), /^Failed runs by cause: timeout 1 · test 1 · setup 0 · not known 1$/m);
  assert.match(ST.text(a), /^Tokens: 150 input\+output, 1010 cache, in 1 flow$/m);
});

test('A finding is real only by evidence tied to it: a write to a file it names, or a test of that file; another file\'s test does not count', () => {
  const at = (s) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();
  const ev = [{ t: at(0), k: 'start', type: 'feature', phase: 'review' },
    { t: at(10), k: 'review', round: 1, lens: 'code', result: 'FAIL', findings: 2, items: [{ ids: ['code-edge'], sev: 'high', files: ['src/a.js'] }, { ids: ['code-dup'], sev: 'low', files: ['src/c.js'] }] },
    { t: at(30), k: 'review', round: 2, lens: 'code', result: 'PASS', findings: 0, items: [], fixed: [] }];
  const writes = (files) => files.map((f, i) => ({ at: at(15 + i), file: f, who: 'main', cls: 'work' }));
  assert.equal(T.summarize(ev, Date.parse(at(40)), writes(['src/_tests/b.test.js'])).realFindings, 0, 'a test of another file proves nothing about these findings');
  assert.equal(T.summarize(ev, Date.parse(at(40)), writes(['src/_tests/a.test.js'])).realFindings, 1, 'a test of src/a.js backs the finding that names it');
  assert.equal(T.summarize(ev, Date.parse(at(40)), writes(['src/c.js', 'src/a.js'])).realFindings, 2);
  assert.equal(T.summarize(ev, Date.parse(at(40)), []).realFindings, 0);
});

// ---- T14: the value of each lens, and estimate against actual ----
const lensRow = (o) => Object.assign({ rounds: 1, fail: 0, findings: 0, sev: {}, real: 0, judged: 0, reviewMs: 0, round1: 0, later: 0, afterPass: 0, critAfterPass: 0 }, o);
const withLens = (r, byLens, extra) => Object.assign(r, { reviews: { rounds: 1, failRounds: 0, byLens }, files: [], escapes: { total: 0, reopened: 0 } }, extra);
test('T14 item 1: the engine\'s summary gives each lens its rounds, review time, findings by severity, confirmed findings and escapes', () => {
  const at = (s) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();
  const rev = (s, round, lens, result, items) => ({ t: at(s), k: 'review', round, lens, result, findings: items.length, ids: [], items });
  const ev = [{ t: at(0), k: 'start', type: 'feature', phase: 'build' }, { t: at(600), k: 'phase', from: 'build', to: 'review' },
    rev(2400, 1, 'code', 'FAIL', [{ ids: ['code-edge'], sev: 'high', files: ['src/a.js'] }, { ids: ['code-dup'], sev: 'low', files: ['src/c.js'] }]), rev(2400, 1, 'security', 'PASS', []),
    { t: at(2400), k: 'phase', from: 'review', to: 'build' }, { t: at(3000), k: 'phase', from: 'build', to: 'review' },
    rev(3600, 2, 'code', 'PASS', []), rev(3600, 2, 'security', 'FAIL', [{ ids: ['sec-input'], sev: 'critical', files: ['src/b.js'] }]), { t: at(3600), k: 'end', how: 'done' }];
  const w = [{ at: at(2500), file: 'src/a.js', who: 'main', cls: 'work' }];
  const s = T.summarize(ev, Date.parse(at(3600)), w);
  assert.deepEqual(Object.keys(s.lenses).sort(), ['code', 'security']);
  const c = s.lenses.code; assert.deepEqual([c.rounds, c.fail, c.findings, c.real, c.judged, c.round1, c.later], [2, 1, 2, 1, 2, 2, 0]);
  assert.deepEqual(c.sev, { high: 1, low: 1 }); assert.equal(c.reviewMs, 1200000, 'the review phase time (2400s) shared equally by its 4 records, 2 of them the code lens');
  const x = s.lenses.security; assert.deepEqual([x.rounds, x.fail, x.findings, x.round1, x.later], [2, 1, 1, 0, 1]); assert.deepEqual(x.sev, { critical: 1 });
  assert.deepEqual([x.afterPass, x.critAfterPass], [1, 1], 'a lens that failed after it had passed, with a critical finding: a critical escape');
  assert.deepEqual([c.afterPass, c.critAfterPass], [0, 0]);
});
test('T14 item 1: the value table over flows: yield of critical+high per review hour, confirmed rate, escapes per lens from later bug flows, marginal round, N shown', () => {
  const f1 = withLens(rec('feature', null, 60 * M, true, {}, {}, 0), { code: lensRow({ rounds: 3, fail: 1, findings: 3, sev: { high: 1, medium: 1, low: 1 }, real: 2, judged: 3, reviewMs: 40 * M, round1: 3, later: 0 }), security: lensRow({ reviewMs: 20 * M }) }, { files: ['src/a.js'], escapes: { total: 1, reopened: 1, lensFailAfterPass: 0 } });
  const f2 = withLens(rec('bug', null, 10 * M, false, { 'sec-input': 2 }, {}, 0), { code: lensRow({ reviewMs: 20 * M }) }, { files: ['src/a.js'] });
  const t = ST.aggregate([f1, f2]).lensTable;
  const c = t.all.code; assert.deepEqual([c.n, c.rounds, c.findings, c.critMajor, c.confirmed, c.judged], [2, 4, 3, 1, 2, 3]);
  assert.equal(c.reviewMs, 60 * M); assert.equal(c.yieldPerHour, 1); assert.equal(Math.round(c.confirmedRate * 100), 67);
  assert.deepEqual([c.marginal.laterRounds, c.marginal.ratio], [2, 0], 'rounds after the first found nothing, against 1.5 per first round');
  const s = t.all.security; assert.deepEqual([s.n, s.escapes, s.criticalEscapes], [1, 1, 1], 'the later bug flow on src/a.js carries a sec- category: the security lens\'s escape');
  assert.deepEqual([c.escapes, c.criticalEscapes], [0, 0]); assert.equal(t.unattributedEscapes, 1, 'the user\'s words at explain belong to no lens');
  assert.equal(t.all.security.yieldPerHour, 0);
  const text = ST.text(ST.aggregate([f1, f2]));
  assert.match(text, /^Lens value .*N = flows/m); assert.match(text, /^ {2}code: N=2 · rounds 4 · review 1h00 · findings 3 \(critical 0, high 1, medium 1, low 1\) · confirmed 2 of 3 · escapes 0 \(critical\/high 0\) · no severity 0 · critical\+high per review hour 1$/m);
  assert.match(text, /^ {2}security: N=1 .*escapes 1 \(critical\/high 1\)/m);
});
test('T14 item 1: no conclusions under 8 flows per change type: the table says so, per type', () => {
  const mk = (type) => withLens(rec(type, null, 10 * M, false, {}, {}, 0), { code: lensRow({ reviewMs: 10 * M }) });
  const seven = Array.from({ length: 7 }, () => mk('feature')).concat([mk('bug')]); let t = ST.aggregate(seven).lensTable;
  assert.equal(t.min, 8); assert.deepEqual([t.byType.feature.n, t.byType.feature.enough, t.byType.bug.enough], [7, false, false]);
  assert.match(ST.text(ST.aggregate(seven)), /^Change types: feature 7 flows \(too few: needs 8\) · bug 1 flow \(too few: needs 8\)$/m);
  t = ST.aggregate(seven.concat([mk('feature')])).lensTable; assert.deepEqual([t.byType.feature.n, t.byType.feature.enough], [8, true]);
  assert.match(ST.text(ST.aggregate(seven.concat([mk('feature')]))), /feature 8 flows \(enough to conclude\)/);
});
test('T14 item 3: the record holds the estimate and the actual per task and in total; stats shows how accurate the estimates are', () => {
  const at = (s) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString(); const d = TMP.make('statsest-'); const root = TMP.make('statsroot-');
  const ev = [{ t: at(0), k: 'start', type: 'feature', phase: 'build' }, { t: at(0), k: 'task', id: 'T1' }, { t: at(1800), k: 'task', id: 'T2' }, { t: at(2700), k: 'wait', from: at(2100), ms: 600000, phase: 'build', stop: true },
    { t: at(3600), k: 'phase', from: 'build', to: 'review' }, { t: at(4200), k: 'end', how: 'done' }];
  for (const e of ev) T.add(d, e);
  const state = { type: 'feature', task: 'x', started: at(0), done: true, tasks: [{ id: 'T1', estimate: 30 }, { id: 'T2', estimate: 10 }], estimateTotal: 40 };
  const r = ST.build(d, root, state, Date.parse(at(4300)));
  assert.deepEqual(r.estimate, { totalMin: 40, actualMin: 60, tasks: [{ id: 'T1', estimateMin: 30, actualMin: 30, redFirst: null }, { id: 'T2', estimateMin: 10, actualMin: 20, redFirst: null }], missing: 0 });
  const none = ST.build(d, root, Object.assign({}, state, { tasks: [{ id: 'T1' }, { id: 'T2' }], estimateTotal: undefined }), Date.parse(at(4300)));
  assert.deepEqual([none.estimate.totalMin, none.estimate.missing], [null, 2], 'no estimate is recorded as missing, never as zero');
  const a = ST.aggregate([r, none, rec('bug', null, 5 * M, false, {}, {}, 0)]).estimates;
  assert.deepEqual([a.flows, a.medianRatio, a.tasks, a.taskMedianRatio, a.flowsWithout], [1, 1.5, 2, 1.5, 2]);
  assert.match(ST.text(ST.aggregate([r, none])), /^Estimate accuracy: actual is 1\.5x the estimate for the whole job \(1 flow\), 1\.5x per task \(2 tasks\) · flows with no estimate 1$/m);
  assert.match(ST.text(ST.aggregate([rec('bug', null, 5 * M, false, {}, {}, 0)])), /^Estimate accuracy: no flow has an estimate yet$/m);
  for (const x of [d, root]) fs.rmSync(x, { recursive: true, force: true });
});

test('T14: per task redFirst: a failing test run was recorded before the first code edit of the task; stats shows the share', () => {
  const at = (s) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString(); const d = TMP.make('statsred-'); const root = TMP.make('statsroot-');
  T.add(d, { t: at(0), k: 'start', type: 'feature', phase: 'build' });
  const L = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-lib.js')); fs.mkdirSync(path.dirname(T.file(d)), { recursive: true });
  fs.writeFileSync(L.statePath(d).replace(/\.json$/, '.authors.jsonl'), [{ at: at(20), file: 'src/a.js', who: 'builder', cls: 'work' }, { at: at(100), file: 'src/b.js', who: 'builder', cls: 'work' }, { at: at(30), file: 'src/_tests/a.test.js', who: 'builder', cls: 'work' }].map((x) => JSON.stringify(x)).join('\n') + '\n');
  const state = { type: 'feature', task: 'x', started: at(0), tasks: [{ id: 'T1', files: ['src/a.js'], tests: ['src/_tests/a.test.js'], redAt: at(10) }, { id: 'T2', files: ['src/*.js'], redAt: at(500) }, { id: 'T3', files: ['src/c.js'] }] };
  const r = ST.build(d, root, state, Date.parse(at(900)));
  assert.deepEqual(r.estimate.tasks.map((t) => [t.id, t.redFirst]), [['T1', true], ['T2', false], ['T3', null]], 'T2 was edited (src/a.js matches its glob) before its red run; T3 has no recorded write: unknown, not a yes or a no');
  assert.deepEqual(ST.aggregate([r]).redFirst, { tasks: 2, first: 1 }, 'a task with no recorded writes is left out of the share');
  assert.match(ST.text(ST.aggregate([r])), /^Tasks that went red before the first code edit: 50% \(1 of 2\)$/m);
  for (const x of [d, root]) fs.rmSync(x, { recursive: true, force: true });
});

test('T14 item 2: the weekly value report proposes depth from the table; lowering is a proposal, never for a lens with a critical escape in the last 20 flows; under 8 flows nothing', () => {
  const mk = (type, extra) => withLens(rec(type, null, 10 * M, false, {}, {}, 0), { code: lensRow({ reviewMs: 30 * M }), security: lensRow({ reviewMs: 30 * M }) }, extra);
  const eight = Array.from({ length: 8 }, () => mk('feature'));
  eight[3] = withLens(rec('feature', null, 10 * M, false, {}, {}, 0), { code: lensRow({ reviewMs: 30 * M }), security: lensRow({ reviewMs: 30 * M, rounds: 2, fail: 1, afterPass: 1, critAfterPass: 1 }) });
  const v = ST.valueReport(eight);
  assert.deepEqual(v.proposals.map((p) => [p.type, p.lens, p.action]), [['feature', 'code', 'lower'], ['feature', 'security', 'add']]);
  assert.equal(v.applied, false); assert.match(v.proposals[0].why, /no critical or high finding in 8 flows/); assert.match(v.proposals[1].why, /critical\/high escape/);
  assert.deepEqual(v.protected, ['security'], 'a lens with a critical escape in the last 20 flows is never proposed for lowering');
  const t = ST.valueText(v); assert.match(t, /^PROPOSE lower: code on feature/m); assert.match(t, /^PROPOSE add: security on feature/m); assert.match(t, /owner decides; the evals gate checks any change/);
  assert.deepEqual(ST.valueReport(eight.slice(0, 7)).proposals, [], 'under 8 flows of a change type: no conclusion'); assert.match(ST.valueText(ST.valueReport(eight.slice(0, 7))), /too few flows/);
  const old = Array.from({ length: 21 }, () => mk('feature')); old[0] = eight[3]; assert.deepEqual(ST.valueReport(old).protected, [], 'an escape older than the last 20 flows no longer protects');
});
test('T14 item 2: the weekly-check skill runs the value report, reports it, and never applies a lowering', () => {
  const t = fs.readFileSync(path.join(ROOT, 'src', 'factory', 'weekly-check', 'SKILL.md'), 'utf8');
  assert.match(t, /stats --value/); assert.match(t, /never apply a lowering|never applies a lowering/i); assert.match(t, /critical escape/); assert.match(t, /evals gate/);
});

test('T14 review: an escape no lens owns in the last 20 flows blocks every lowering; findings with no severity are counted and shown', () => {
  const mk = (type, extra, by) => withLens(rec(type, null, 10 * M, false, {}, {}, 0), by || { code: lensRow({ reviewMs: 30 * M }), security: lensRow({ reviewMs: 30 * M }) }, extra);
  const clean = Array.from({ length: 8 }, () => mk('feature', { files: ['src/a.js'] }));
  assert.deepEqual(ST.valueReport(clean).proposals.map((p) => p.action), ['lower', 'lower'], 'with nothing unowned the lowering stands');
  const bug = mk('bug', { files: ['src/a.js'] }); // a later bug flow on src/a.js with no category: no lens owns this escape
  const v = ST.valueReport(clean.concat([bug])); assert.ok(v.unattributed >= 1); assert.deepEqual(v.proposals.filter((p) => p.action === 'lower'), []);
  assert.match(ST.valueText(v), /No lowering proposed: \d+ escape\(s\) in the last 20 flows no lens owns/);
  const reopened = clean.slice(); reopened[2] = mk('feature', { files: ['src/b.js'], escapes: { total: 1, reopened: 1 } }); assert.equal(ST.valueReport(reopened).unattributed, 1, 'the user\'s words at explain count too');
  const old = [bug].concat(Array.from({ length: 20 }, () => mk('feature', { files: ['src/z.js'] }))); assert.equal(ST.valueReport(old).unattributed, 0, 'older than the last 20 flows: no longer blocks');
  const nosev = mk('feature', {}, { code: lensRow({ findings: 3, sev: { high: 1 }, reviewMs: 30 * M }) }); assert.equal(ST.aggregate([nosev]).lensTable.all.code.noSeverity, 2);
  assert.match(ST.text(ST.aggregate([nosev])), /no severity 2/);
});
test('Hook value: the retro verdicts (.flow/HOOKS.json) are kept per flow, summed per rule, and a rule mostly friction is proposed for loosening', () => {
  const dir = TMP.make('statshooks-'); fs.mkdirSync(dir + '/.flow');
  assert.equal(ST.hookVerdicts(dir), null, 'no file: null');
  fs.writeFileSync(dir + '/.flow/HOOKS.json', JSON.stringify({ 'flow-guard': { helped: 1, friction: 3, deadEnd: -2, note: 'x' }, bad: 'no' }));
  assert.deepEqual(ST.hookVerdicts(dir), { 'flow-guard': { helped: 1, friction: 3, deadEnd: 0 } }, 'counts only, negatives and junk dropped');
  const rec = { blocks: { 'flow-guard': 4, secrets: 1 }, hooks: { 'flow-guard': { helped: 0, friction: 3, deadEnd: 1 }, secrets: { helped: 1, friction: 0, deadEnd: 0 } } };
  const recs = [rec, rec, rec];
  const t = ST.hookTable(recs);
  assert.deepEqual(t['flow-guard'], { blocks: 12, flows: 3, judged: 3, helped: 0, friction: 9, deadEnd: 3 });
  const props = ST.valueReport(recs).proposals.filter((p) => p.action === 'loosen');
  assert.deepEqual(props.map((p) => p.lens), ['hook flow-guard'], 'secrets helped every time: not proposed');
  assert.ok(ST.valueReport(recs.slice(0, 2)).proposals.every((p) => p.action !== 'loosen'), 'fewer than 3 judged flows: no proposal');
  assert.match(ST.text(ST.aggregate(recs)), /flow-guard: 12 in 3 flows · 0 \/ 9 \/ 3 \(judged in 3\)/);
});

// ---- Flow logs T1: old records read unknown, never 0; stats count finished flows only ----
test('STATE stats per step (#86): minutes and tokens per step; tokens only from flows that have them (an older record falls back to usage.byStep)', () => {
  const tk = (i, o, r, w) => ({ input: i, output: o, cacheRead: r, cacheWrite: w });
  const a = ST.aggregate([
    rec('feature', null, 30 * M, false, {}, { build: { workMs: 20 * M, tokens: tk(100, 50, 1000, 0), model: 'claude-sonnet-4-5' }, review: { workMs: 10 * M, tokens: null, model: 'unknown' } }, 0),
    Object.assign(rec('feature', null, 10 * M, false, {}, { build: { workMs: 10 * M } }, 0), { usage: { byStep: { build: tk(10, 5, 100, 0) } } }),
    rec('bug', null, 5 * M, false, {}, { build: { workMs: 5 * M } }, 0)]);
  assert.deepEqual(a.perStep.build, { workMs: 35 * M, flows: 3, tokens: { flows: 2, io: 165, cache: 1100 } });
  assert.deepEqual(a.perStep.review, { workMs: 10 * M, flows: 1, tokens: { flows: 0, io: 0, cache: 0 } });
  assert.match(ST.text(a), /^Per step \(all flows\): Build 35m, 165 input\+output tokens in 2 of 3 flows · Review 10m, tokens unknown$/m);
});

test('Flow logs T1: the 3 real records (no unplanned stops, way or kind) still load, and read as unknown, never as 0', () => {
  const recs = ST.list(ROOT); const old = ['2026-12-08-improve-the-kit-the-flow-calls-the-user-3-times-on.json', '2026-12-09-zero-calls-to-the-user-between-the-plan-approval-a.json', '2026-12-12-trust-mode-after-the-plan-approval-the-guard-logs.json'];
  for (const f of old) assert.ok(recs.some((r) => r.file === f && r.unplanned === undefined), f);
  const a = ST.aggregate(recs.filter((r) => old.includes(r.file)));
  assert.equal(a.flows, 3); assert.deepEqual(a.unplanned, { total: null, flows: 0, unknown: 3 });
  assert.deepEqual(Object.keys(a.byKind), ['unknown']); assert.deepEqual(Object.keys(a.byWay), ['unknown']);
  assert.match(ST.text(a), /^Unplanned stops: unknown \(3 older records have no such field\)$/m);
  const mixed = ST.aggregate([rec('feature', null, 10 * M, false, {}, {}, 0), Object.assign(rec('feature', null, 20 * M, false, {}, {}, 0), { unplanned: [{ step: 'build', cause: 'turn ended' }, { step: 'review', cause: 'agent asked' }], way: 'loose', project: { kind: 'tool' } })]);
  assert.deepEqual(mixed.unplanned, { total: 2, flows: 1, unknown: 1 });
  assert.deepEqual([mixed.byKind.tool.n, mixed.byKind.unknown.n, mixed.byWay.loose.n], [1, 1, 1]);
  assert.match(ST.text(mixed), /^Unplanned stops: 2 in 1 flow · unknown in 1 older record$/m);
});
test('Flow logs T1: a stopped flow is not counted in the medians or the value report; stats says how many were left out', () => {
  const done = Object.assign(rec('feature', null, 10 * M, false, {}, {}, 0), { closed: 'done' }); const stopped = Object.assign(rec('feature', null, 90 * M, true, {}, {}, 0), { closed: 'stopped' });
  const a = ST.aggregate([done, stopped, rec('feature', null, 30 * M, false, {}, {}, 0)]);
  assert.equal(a.flows, 2); assert.equal(a.stopped, 1); assert.deepEqual(a.byType, { feature: { n: 2, medianWorkMs: 20 * M } });
  assert.match(ST.text(a), /^Flow stats: 2 flows \(1 stopped early, not counted\)$/m);
  const eight = Array.from({ length: 8 }, () => withLens(rec('feature', null, 10 * M, false, {}, {}, 0), { code: lensRow({ reviewMs: 30 * M }) }));
  const st = withLens(rec('feature', null, 10 * M, false, {}, {}, 0), { code: lensRow({ reviewMs: 30 * M, afterPass: 1, critAfterPass: 1 }) }, { closed: 'stopped' });
  assert.deepEqual(ST.valueReport(eight.concat([st])).protected, [], 'a stopped flow\'s escape does not protect a lens');
});

test('A failed run keeps its cause (timeout, test or setup) in the timeline, the summary and the stats record; a green run and any other word keep none', () => {
  assert.equal(T.cause({ ok: true, out: 'not ok 1 - x' }), undefined, 'a green run has no cause');
  assert.equal(T.cause({ ok: false, timedOut: true, out: 'not ok 1 - x' }), 'timeout', 'a run cut at its limit, whatever it printed');
  for (const out of ['TAP version 13\nnot ok 1 - adds two numbers\n1..1', '    not ok 2 - a test inside a suite', '# tests 4\r\n# pass 3\r\n# fail 1\r\n# skipped 0', '✓ test/a.test.js  3 tests  0.2 s\n✗ test/b.test.js  3 tests, 1 failed  0.4 s', 'Tests:       1 failed, 5 passed, 6 total', '  12 passing\n  2 failing'])
    assert.equal(T.cause({ ok: false, code: 1, timedOut: false, out }), 'test', out);
  for (const out of ['', undefined, "Error: Cannot find module './gone.js'", 'npm error Missing script: "test"', '# tests 4\n# pass 4\n# fail 0', 'the build is not ok 1 time in 3', 'ok 1 - passes\n# fail 0'])
    assert.equal(T.cause({ ok: false, code: 1, timedOut: false, out }), 'setup', String(out));
  const d = TMP.make('statswhy-'); const root = TMP.make('statswhyroot-');
  T.add(d, { k: 'start', type: 'feature', phase: 'verify' });
  T.run(d, 'verify test', 'npm test', 900, false, T.cause({ ok: false, timedOut: true, out: '' }));
  T.run(d, 'proof test', 'npm test', 40, false, T.cause({ ok: false, out: 'not ok 1 - x' }));
  T.run(d, 'simplify lint', 'npm run lint', 30, false, T.cause({ ok: false, out: 'sh: eslint: not found' }));
  T.run(d, 'verify test', 'npm test', 20, true, 'test'); // green: no cause, whatever is passed
  T.run(d, 'verify test', 'npm test', 10, false, 'the tests of src/billing.js'); // not one of the three words: not kept
  T.run(d, 'red', 'npm test', 5, false); // the red run of a task: none passed
  T.add(d, { k: 'run', what: 'verify test', cmd: 'x', ms: 1, ok: false, why: 'words typed into the file by hand' });
  const WANT = ['timeout', 'test', 'setup', undefined, undefined, undefined, undefined];
  const written = T.read(d).filter((e) => e.k === 'run');
  assert.deepEqual(written.map((e) => e.why), WANT.slice(0, 6).concat('words typed into the file by hand'));
  assert.deepEqual(written.map((e) => 'why' in e), [true, true, true, false, false, false, true], 'no empty key on a run without a cause');
  const s = T.summarize(T.read(d));
  assert.deepEqual(s.runs.map((r) => r.why), WANT, 'the summary carries the three words and nothing else');
  assert.deepEqual(s.runs[0], { what: 'verify test', cmd: 'npm test', ms: 900, ok: false, why: 'timeout' }); assert.deepEqual(s.runs[3], { what: 'verify test', cmd: 'npm test', ms: 20, ok: true });
  const r = ST.build(d, root, { type: 'feature', task: 'x', started: new Date().toISOString(), tasks: [] }, Date.now());
  assert.deepEqual(r.runs, [{ what: 'verify test', ms: 900, ok: false, why: 'timeout' }, { what: 'proof test', ms: 40, ok: false, why: 'test' }, { what: 'simplify lint', ms: 30, ok: false, why: 'setup' },
    { what: 'verify test', ms: 20, ok: true }, { what: 'verify test', ms: 10, ok: false }, { what: 'red', ms: 5, ok: false }, { what: 'verify test', ms: 1, ok: false }]);
  // The copy that leaves the machine (flow-report.js) carries the word too (issue 29): one of the three, never free text.
  const sent = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-report.js')).copy(r, { mode: 'numbers' }).copy;
  assert.deepEqual(sent.runs.slice(0, 2), [{ what: 'verify test', ms: 900, ok: false, why: 'timeout' }, { what: 'proof test', ms: 40, ok: false, why: 'test' }]);
});
