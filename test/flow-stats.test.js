'use strict';
// flow-stats.js aggregates (median work time by type and tier, share of flows with a FAIL round, top finding categories, slowest
// phase, test share, trend) and flow-pace.js's form check and safety refusal, without a flow.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'statshome-')); process.env.HOME = HOME; process.env.USERPROFILE = HOME; process.env.AGENTIO_TEST = '1';
const ST = require(path.join(ROOT, 'workflow', 'hooks', 'flow-stats.js'));
const P = require(path.join(ROOT, 'workflow', 'hooks', 'flow-pace.js'));
const T = require(path.join(ROOT, 'workflow', 'hooks', 'flow-timeline.js'));
const M = 60000;
const rec = (type, tier, work, fail, cats, phases, testMs) => ({ v: 1, type, card: tier ? { id: 'C', tier } : null, workMs: work, waitMs: 0, reviews: { rounds: fail ? 2 : 1, failRounds: fail ? 1 : 0, byLens: {} }, findingCategories: cats, phases, testMs, runs: [] });

test('stats over 3 fixture records: medians, FAIL share, top categories, slowest phase, test share', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'statsproj-')); const dir = d + '/docs/flow-stats'; fs.mkdirSync(dir, { recursive: true });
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
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'statsproj-'));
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
