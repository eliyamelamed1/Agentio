'use strict';
// T2 (flow logs): the checked copy of a flow's record, the one thing a send may post (workflow/hooks/flow-report.js).
//  - An allowlist: only listed fields are copied (times, stops, blocks per check and verdicts, things let through past a rule, broken
//    seals, review counts, later bugs, the project's kind, languages and size); a field added to the record later is not copied.
//  - Names that are not the kit's own (a custom agent, a project rule, an unknown category) become "other".
//  - Each text line passes a scrub: a line with a path, a file name, a link, an email, a secret or the project's name is left out and
//    named in the dropped list (the panel shows it). Ordinary lines pass.
//  - "flow report numbers": no texts at all.
//  - Later bugs are counted from the other records before the file names are dropped.
//  - Run over the 3 real records in docs/flow-stats/ too.
// The fake tokens below are placeholders (a long x run): the secrets guard lets them into a file, the scrub still refuses them.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const R = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-report.js'));

/** A v2 record as flow-stats.js writes it, with private words in every place they can hide. */
function record(over) {
  return Object.assign({
    v: 2, date: '2026-12-14', type: 'feature', card: { id: 'ACME-42', tier: 'high' }, closed: 'done', way: 'loose',
    project: { kind: 'web app', kindFrom: 'files', languages: ['JavaScript', 'Klingon'], files: 350 },
    workMs: 3600000, waitMs: 600000, totalMs: 4200000, stops: 4,
    unplanned: [{ step: 'build', cause: 'turn ended', ms: 1000 }, { step: 'acme-step', cause: 'acme cause', ms: 5 }],
    phases: { build: { workMs: 100, waitMs: 10, visits: 1, agents: 2 }, 'acme-phase': { workMs: 7, waitMs: 0, visits: 1, agents: 0 } },
    reviews: { rounds: 2, failRounds: 1, byLens: { code: { rounds: 2, fail: 1, findings: 5, sev: { high: 1, low: 4 }, real: 2, judged: 3, reviewMs: 9000, round1: 4, later: 1, afterPass: 0, critAfterPass: 0 }, 'acme-lens': { rounds: 1, fail: 0, findings: 1, sev: {}, real: 0, judged: 0, reviewMs: 5, round1: 1, later: 0, afterPass: 0, critAfterPass: 0 } } },
    findingCategories: { 'code-edge': 3, 'sec-authz': 1, 'acme-billing': 2 },
    findings: { total: 5, real: 2, judged: 3, severity: { high: 1, low: 4 }, perReviewHour: 2 },
    escapes: { lensFailAfterPass: 0, reopened: 1, total: 1 },
    files: ['src/acme/billing.js', 'test/acme-billing.test.js'],
    estimate: { totalMin: 60, actualMin: 50, tasks: [{ id: 'T1', estimateMin: 60, actualMin: 50, redFirst: true }], missing: 0 },
    runs: [{ what: 'red', ms: 100, ok: false, why: 'timeout' }, { what: 'verify test', ms: 200, ok: true }, { what: 'verify acme-smoke', ms: 3, ok: false, why: 'acme-cause' }], testMs: 300,
    notes: { of: 3, written: 2, missing: ['T3'] },
    agents: { count: 3, models: { 'builder · passed at spawn': 1, 'acme-secret-agent · opus': 2 } },
    pace: { none: false, by: 'sub-agent' }, retro: { kept: 1, rolledBack: 0 }, sealBreaks: 1,
    blocks: { 'flow-guard': 3, 'acme-rule': 2 }, hooks: { 'flow-guard': { helped: 1, friction: 1, deadEnd: 0 }, 'acme-rule': { helped: 0, friction: 2, deadEnd: 0 } },
    loosened: [{ kind: 'outside-task', what: 'src/acme/billing.js', detail: 'changed outside the task' }, { kind: 'outside-task', what: 'b.js', detail: 'x' }, { kind: 'acme-kind', what: 'y', detail: 'z' }],
    cost: { alwaysLoaded: 6600, perTurn: 841 }, kit: { sha: '48fe62bebd11', files: 'faa5a449fdb0' },
    texts: {
      task: 'fix the crash in billing.js when the cart is empty',
      plan: ['Empty carts no longer crash', 'Why: users lose their order and/or their session', 'How: guard the empty case, e.g. return early'],
      agreed: ['An empty cart shows a short message', 'The acme-shop checkout keeps its old look'],
      decision: ['Keep the guard in one place', 'Moved the helpers to C:\\Users\\dana\\shop', 'Why: 3/4 of the tasks went red first'],
      advice: ['Ask fewer questions at the plan stop, on/off is enough', 'Rotate the key ghp_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'],
      lessons: ['A plan with a picture reads faster (v2.0 is 1.5x faster)', 'See https://wiki.example.org/carts for the rule'],
      pace: ['Change: ask dana@acme.io before the plan · Saves: 10 min · Risk: none', 'Change: run the red test first · Saves: one round · Risk: low'],
    },
  }, over || {});
}
const PRIVATE = ['acme', 'ACME', 'billing', 'dana', 'example.org', 'Users', 'Klingon', 'src/', '.js', 'ghp_', 'kindFrom', 'secret-agent'];
const leaks = (obj) => PRIVATE.filter((w) => JSON.stringify(obj).includes(w));

test('No leak: file names, a custom agent name, a task line with a file name, a decision line with a path, a lesson with a link, a pace change with an email: none is in the copy, each dropped line is named', () => {
  const { copy, dropped } = R.copy(record(), { mode: 'texts', names: ['acme-shop'] });
  assert.deepEqual(leaks(copy), [], 'nothing private in the copy');
  assert.equal(copy.files, undefined, 'the file names are never copied');
  const named = dropped.map((d) => [d.field, d.why]);
  for (const want of [['task', 'a file name'], ['decision', 'a path'], ['lessons', 'a link'], ['pace', 'an email'], ['advice', 'a secret'], ['agreed', "the project's name"]]) {
    assert.ok(named.some((n) => n[0] === want[0] && n[1] === want[1]), 'dropped and named: ' + want.join(' / ') + ' (got ' + JSON.stringify(named) + ')');
  }
  for (const d of dropped) { assert.ok(Number.isInteger(d.line) && d.line >= 1, 'each dropped line has its number'); assert.equal(typeof d.text, 'string', 'and its text, for the panel'); }
  assert.equal(dropped.length, 6, 'exactly the six risky lines are dropped');
  // Ordinary lines pass the scrub (must-pass probes).
  assert.equal(copy.texts.task, null, 'the task line with a file name is left out');
  assert.deepEqual(copy.texts.plan, record().texts.plan);
  assert.deepEqual(copy.texts.agreed, ['An empty cart shows a short message']);
  assert.deepEqual(copy.texts.decision, ['Keep the guard in one place', 'Why: 3/4 of the tasks went red first']);
  assert.deepEqual(copy.texts.advice, ['Ask fewer questions at the plan stop, on/off is enough']);
  assert.deepEqual(copy.texts.lessons, ['A plan with a picture reads faster (v2.0 is 1.5x faster)']);
  assert.deepEqual(copy.texts.pace, ['Change: run the red test first · Saves: one round · Risk: low']);
});

test('Unknown names become "other": agents, rules, verdicts, categories, lenses, phases, steps, causes, runs, kinds of things let through', () => {
  const { copy } = R.copy(record(), { mode: 'texts' });
  assert.deepEqual(copy.agents, { count: 3, models: { 'builder · passed at spawn': 1, 'other · opus': 2 } });
  assert.deepEqual(copy.blocks, { 'flow-guard': 3, other: 2 });
  assert.deepEqual(copy.hooks, { 'flow-guard': { helped: 1, friction: 1, deadEnd: 0 }, other: { helped: 0, friction: 2, deadEnd: 0 } });
  assert.deepEqual(copy.findingCategories, { 'code-edge': 3, 'sec-authz': 1, other: 2 });
  assert.deepEqual(Object.keys(copy.reviews.byLens).sort(), ['code', 'other']);
  assert.equal(copy.reviews.byLens.code.findings, 5); assert.equal(copy.reviews.byLens.code.sev.high, 1);
  assert.deepEqual(Object.keys(copy.phases).sort(), ['build', 'other']);
  assert.deepEqual(copy.unplanned, [{ step: 'build', cause: 'turn ended', ms: 1000 }, { step: 'other', cause: 'other', ms: 5 }]);
  assert.deepEqual(copy.runs.map((r) => r.what), ['red', 'verify test', 'verify other']);
  assert.deepEqual(copy.runs.map((r) => r.why), ['timeout', null, 'other'], 'why a run failed: timeout, test or setup; anything else reads other');
  assert.deepEqual(copy.notes, { of: 3, written: 2, missing: 1 }, 'notes as numbers: the task ids are never sent');
  assert.deepEqual(copy.letThrough, { 'outside-task': 2, other: 1 }, 'things let through past a rule: counted by kind, never their files');
  assert.deepEqual(copy.card, { tier: 'high' }, 'the tier is sent, the card id is not');
});

test('Listed numbers are copied; a field added to the record later is not, and a number field holding text reads null', () => {
  const rec = record({ addedLater: 'acme internals', stops: 'acme', workMs: -5 });
  const { copy } = R.copy(rec, { mode: 'texts' });
  assert.equal(copy.addedLater, undefined, 'a field is sent only once it is listed');
  assert.equal(copy.stops, null, 'text in a number field is never sent'); assert.equal(copy.workMs, null);
  assert.equal(copy.waitMs, 600000); assert.equal(copy.totalMs, 4200000); assert.equal(copy.sealBreaks, 1); assert.equal(copy.testMs, 300);
  assert.deepEqual(copy.escapes, { lensFailAfterPass: 0, reopened: 1, total: 1 });
  assert.deepEqual(copy.findings, { total: 5, real: 2, judged: 3, severity: { critical: 0, high: 1, medium: 0, low: 4 }, perReviewHour: 2 });
  assert.deepEqual(copy.estimate, { totalMin: 60, actualMin: 50, missing: 0, tasks: [{ id: 'T1', estimateMin: 60, actualMin: 50, redFirst: true }] });
  assert.deepEqual(copy.kit, { sha: '48fe62bebd11', files: 'faa5a449fdb0' }); assert.deepEqual(copy.cost, { alwaysLoaded: 6600, perTurn: 841 });
  assert.equal(copy.type, 'feature'); assert.equal(copy.closed, 'done'); assert.equal(copy.way, 'loose'); assert.equal(copy.date, '2026-12-14');
  assert.deepEqual(copy.pace, { none: false, by: 'sub-agent' }); assert.deepEqual(copy.retro, { kept: 1, rolledBack: 0 });
});

test('The project: its kind, main languages and size (small, medium, large) are sent; its name and file count never', () => {
  const p = (files) => R.copy(record({ project: { kind: 'web app', languages: ['JavaScript', 'Klingon'], files } }), { mode: 'numbers' }).copy.project;
  assert.deepEqual(p(350), { kind: 'web app', languages: ['JavaScript', 'other'], size: 'medium' });
  assert.equal(p(20).size, 'small'); assert.equal(p(5000).size, 'large');
  assert.equal(R.copy(record({ project: { kind: 'acme engine', languages: [], files: 1 } }), { mode: 'numbers' }).copy.project.kind, 'other');
});

test('"flow report numbers": every text is left out, the numbers are the same', () => {
  const full = R.copy(record(), { mode: 'texts' }); const nums = R.copy(record(), { mode: 'numbers' });
  assert.equal(nums.copy.texts, undefined, 'no texts in numbers mode'); assert.deepEqual(nums.dropped, []);
  const { texts, ...rest } = full.copy; assert.ok(texts);
  assert.deepEqual(nums.copy, rest);
  for (const line of [].concat(...Object.values(record().texts))) assert.ok(!JSON.stringify(nums.copy).includes(line.slice(0, 20)), 'no text: ' + line);
  assert.throws(() => R.copy(record(), { mode: 'all' }), /mode/, 'an unknown mode is refused, never read as texts');
});

test('T9 comfort and setup: marks per page with size, wait and changes, rounds, unclear notes; the words pass the scrub; numbers mode sends marks, no words', () => {
  const rec = record({
    comfort: { pages: { questions: { mark: 'unclear', size: { items: 3, words: 400 }, waitMs: 5000, changes: 1 }, plan: { mark: 'acme mark', size: null, waitMs: 'x', changes: 0, note: 'acme' } }, rounds: 2, unclear: 1 },
    setup: { system: 'windows', claude: '2.1.7', checks: ['test', 'acme-check'] },
    texts: Object.assign({}, record().texts, { marks: ['plan page, long: too many tasks', 'result page, missing: see src/acme/billing.js'], unclear: ['what a lock means', 'mail dana@acme.io'] }),
  });
  const t = R.copy(rec, { mode: 'texts', names: ['acme-shop'] });
  assert.deepEqual(t.copy.comfort, { pages: { questions: { mark: 'unclear', size: { items: 3, words: 400 }, waitMs: 5000, changes: 1 }, plan: { mark: 'other', size: null, waitMs: null, changes: 0 }, result: { mark: 'not marked', size: null, waitMs: null, changes: null } }, rounds: 2, unclear: 1 },
    'an unknown mark is "other", a page with none is "not marked", a field not listed is not copied');
  assert.deepEqual(t.copy.setup, { system: 'windows', claude: '2.1.7', checks: ['test', 'other'] });
  assert.deepEqual(t.copy.texts.marks, ['plan page, long: too many tasks']); assert.deepEqual(t.copy.texts.unclear, ['what a lock means']);
  assert.ok(t.dropped.some((x) => x.field === 'marks' && x.why === 'a path'), 'a mark\'s words with a path are left out and named');
  assert.ok(t.dropped.some((x) => x.field === 'unclear' && x.why === 'an email'), 'an unclear note with an email is left out and named');
  assert.deepEqual(leaks(t.copy), []);
  const n = R.copy(rec, { mode: 'numbers' }); assert.equal(n.copy.texts, undefined); assert.deepEqual(n.copy.comfort, t.copy.comfort, 'numbers mode: the marks, no words');
  assert.equal(R.copy(record({ comfort: 'unknown' }), { mode: 'numbers' }).copy.comfort, 'unknown', 'a flow that did not count it reads unknown');
  assert.ok(R.FIELDS.includes('comfort') && R.FIELDS.includes('setup') && R.TEXTS.includes('marks') && R.TEXTS.includes('unclear'));
});

test('Later bugs are counted from the other records before the file names are dropped', () => {
  const a = record({ date: '2026-12-01', file: '2026-12-01-a.json', type: 'feature', files: ['src/acme/billing.js'] });
  const b = record({ date: '2026-12-02', file: '2026-12-02-b.json', type: 'bug', files: ['src/acme/billing.js'] });
  const c = record({ date: '2026-12-03', file: '2026-12-03-c.json', type: 'bug', files: ['src/other.js'] });
  const d = record({ date: '2026-12-04', file: '2026-12-04-d.json', type: 'bug', files: ['src/acme/billing.js', 'x.js'] });
  const all = [a, b, c, d];
  assert.equal(R.copy(a, { mode: 'numbers', records: all }).copy.laterBugs, 2, 'b and d are bug flows on its files');
  assert.equal(R.copy(b, { mode: 'numbers', records: all }).copy.laterBugs, 1);
  assert.equal(R.copy(d, { mode: 'numbers', records: all }).copy.laterBugs, 0);
  assert.equal(R.copy(a, { mode: 'numbers' }).copy.laterBugs, null, 'no other records given: unknown, never 0');
  assert.deepEqual(leaks(R.copy(a, { mode: 'numbers', records: all }).copy), []);
});

test('The scrub: risky lines are refused with their reason, ordinary lines pass, and each kept line is capped at 220 characters', () => {
  const why = (l, names) => R.scrub(l, names);
  for (const [l, w] of [['edit workflow/hooks/flow-report.js', 'a path'], ['see ./notes', 'a path'], ['in ~/.claude', 'a path'], ['under /etc/hosts', 'a path'], ['the D:\\Projects folder', 'a path'],
    ['fix package.json', 'a file name'], ['the .env file', 'a file name'], ['README.md is long', 'a file name'],
    ['http://x.io', 'a link'], ['go to www.acme.com', 'a link'], ['write to a.b@c.de', 'an email'],
    ['token sk-ant-api03-xxxxxxxxxxxxxxxxxxxxxxxx', 'a secret'], ['password: hunter2', 'a secret'], ['key Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MGFiY2RlZmdo', 'a secret'],
    ['the AcmeShop look', "the project's name"]]) assert.equal(why(l, ['acmeshop']), w, l);
  for (const l of ['Ask fewer questions, and/or show a picture', 'e.g. the plan was long, i.e. too long', 'It took 10:30 minutes, 3/4 of the tasks', 'v2.0 is 1.5x faster.', 'The end. Next time: fewer stops!', 'Change: run the red test first · Saves: one round · Risk: low', 'on/off and yes/no answers', 'A 50% cut in waits (from 12 to 6)']) assert.equal(why(l, ['acmeshop']), null, 'must pass: ' + l);
  const long = 'word '.repeat(80);
  const { copy } = R.copy(record({ texts: { task: long, plan: [long], agreed: [], decision: [], advice: [], lessons: [], pace: [] } }), { mode: 'texts' });
  assert.equal(copy.texts.task.length, 220); assert.equal(copy.texts.plan[0].length, 220);
});

test('The 3 real records in docs/flow-stats/: copied in both modes, no file name, no unknown key, numbers kept, under 65536', () => {
  const dir = path.join(ROOT, 'docs', 'flow-stats');
  const files = fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}-.*\.json$/.test(f)).sort(); assert.ok(files.length >= 3, 'the real records are there');
  const recs = files.map((f) => Object.assign(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), { file: f }));
  for (const rec of recs) {
    for (const mode of ['texts', 'numbers']) {
      const { copy, dropped } = R.copy(rec, { mode, records: recs }); const text = JSON.stringify(copy);
      for (const f of rec.files || []) assert.ok(!text.includes(f), rec.file + ': the file ' + f + ' is not in the copy');
      assert.ok(!text.includes(rec.file.replace(/\.json$/, '')), 'the record\'s own name (its task slug) is not in the copy');
      for (const k of Object.keys(copy)) assert.ok(R.FIELDS.includes(k), rec.file + ': ' + k + ' is a listed field');
      assert.ok(text.length < 65536);
      assert.equal(copy.workMs, rec.workMs); assert.equal(copy.stops, rec.stops); assert.equal(copy.reviews.rounds, rec.reviews.rounds);
      assert.equal(copy.sealBreaks, rec.sealBreaks); assert.equal(Object.values(copy.blocks).reduce((a, b) => a + b, 0), Object.values(rec.blocks).reduce((a, b) => a + b, 0), 'every block is counted, under its rule or "other"');
      assert.equal(copy.agents.count, rec.agents.count); assert.equal(Object.values(copy.agents.models).reduce((a, b) => a + b, 0), Object.values(rec.agents.models).reduce((a, b) => a + b, 0));
      assert.equal(Object.values(copy.findingCategories).reduce((a, b) => a + b, 0), Object.values(rec.findingCategories).reduce((a, b) => a + b, 0));
      assert.deepEqual(copy.blocks['flow-guard'], rec.blocks['flow-guard']);
      if (rec.v < 2) { assert.equal(copy.unplanned, null, 'an older record has no unplanned list: unknown'); assert.equal(copy.project, null); assert.equal(copy.texts, undefined); assert.deepEqual(dropped, []); }
      assert.equal(typeof copy.laterBugs, 'number');
    }
  }
});
