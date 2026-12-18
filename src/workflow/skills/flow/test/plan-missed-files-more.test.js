'use strict';
// T7, the cases beside the locked workflow/skills/flow/test/plan-missed-files.test.js: covering tests from the project's test map (scripts/test-map.js),
// no map or a broken one (a note, never a crash), the count on the page's first screen, the kit's own scripts/plan-generated.json,
// and the docs that tell the planner and the plan critic.
const TMP = require('../../../../../test/tmp.js');
const test = require('node:test'); const assert = require('node:assert');
const cp = require('child_process');
const { ROOT, plan, fs, path } = require('./plan-fixture');
const BUILD = path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js');
const { withoutLook } = require('./live-page.js');
const doc = (f) => fs.readFileSync(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', f), 'utf8');

/** A fake test map: pick(root, { files: [f] }) gives the tests of `map[f]`, as scripts/test-map.js does for one changed file. */
const fakeMap = (map) => "'use strict';\nconst MAP = " + JSON.stringify(map) + ";\nmodule.exports = { pick: (root, o) => { const f = o.files[0]; return f in MAP ? { full: false, tests: MAP[f], why: [] } : { full: true, tests: [], why: [] }; } };\n";

/** Builds the plan page in a temp project: o.config (agentio.config.json), o.files ({ path: text }), o.tasks ([files of T1, T2, T3]). */
function build(o) {
  const dir = TMP.make('planmissedmore-'); fs.mkdirSync(dir + '/.flow');
  if (o.config) fs.writeFileSync(dir + '/agentio.config.json', JSON.stringify(o.config));
  for (const [f, text] of Object.entries(o.files || {})) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text); }
  // A test map runs only as the kit's own, committed file (build-page.js missedFiles): the project looks like the kit and commits it.
  if (o.files && o.files['src/scripts/test-map.js'] !== undefined) {
    fs.mkdirSync(dir + '/src/workflow/hooks', { recursive: true }); fs.writeFileSync(dir + '/src/workflow/hooks/flow-lib.js', '');
    for (const a of [['init', '-q'], ['add', '-A'], ['commit', '-qm', 'kit']]) assert.equal(cp.spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: dir }).status, 0, a.join(' '));
  }
  fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify(plan((x) => { (o.tasks || []).forEach((files, i) => { if (files) x.tasks[i].files = files; }); })));
  const env = Object.assign({}, process.env); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR;
  const r = cp.spawnSync(process.execPath, [BUILD, 'plan', '--dir', dir], { cwd: dir, encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
  const html = fs.readFileSync(dir + '/.flow/plan.html', 'utf8');
  // T7: the new look has no folded More and no "first screen" slice: the lines sit in their ticket's row, the count in the left column
  return { dir, html, rec: JSON.parse(fs.readFileSync(dir + '/.flow/plan-missed.json', 'utf8')), more: html, top: html };
}
const ticketLine = (more, id) => { const at = more.indexOf('<tr data-ticket="' + id + '"'); return more.slice(at, more.indexOf('</tr>', at)); };

test('Test map: a covering test no task lists is named under its ticket; one a glob of any task covers is not; the file itself is not', () => {
  const r = build({ files: { 'src/scripts/test-map.js': fakeMap({ 'src/a.js': ['test/a.test.js', 'test/other/b.test.js'], 'test/self.test.js': ['test/self.test.js'] }) },
    tasks: [['src/a.js', 'test/self.test.js'], ['test/other/**', 'src/auth/login.ts']] });
  assert.ok(ticketLine(r.more, 'T1').includes('Not in the plan: test/a.test.js (covers src/a.js)'), ticketLine(r.more, 'T1'));
  assert.ok(!r.html.includes('Not in the plan: test/other/b.test.js'), 'covered by the glob of T2');
  assert.ok(!r.html.includes('Not in the plan: test/self.test.js'), 'a test file is not missed by itself');
  assert.deepEqual(r.rec.missed, [{ task: 'T1', file: 'test/a.test.js', kind: 'test', source: 'src/a.js' }]);
  assert.ok(!r.html.includes('no test map'), 'the map was used');
});

test('Test map and generated map together: both named, the generated one says where it comes from', () => {
  const r = build({ config: { flow: { generated: [{ when: 'src/*.js', then: ['docs/index.md'] }] } }, files: { 'src/scripts/test-map.js': fakeMap({ 'src/a.js': ['test/a.test.js'] }) }, tasks: [['src/a.js']] });
  const line = ticketLine(r.more, 'T1');
  assert.ok(line.includes('Not in the plan: test/a.test.js (covers src/a.js)') && line.includes('Not in the plan: docs/index.md (generated from src/a.js)'), line);
  assert.deepEqual(r.rec.missed.map((m) => m.kind + ' ' + m.file).sort(), ['generated docs/index.md', 'test test/a.test.js']);
});

test('Many tests from one file (a file most tests reach) are one line with the count; plan-missed.json keeps every one', () => {
  const tests = ['a', 'b', 'c', 'd', 'e'].map((x) => 'test/' + x + '.test.js');
  const r = build({ files: { 'src/scripts/test-map.js': fakeMap({ 'src/a.js': tests, 'src/b.js': tests.slice(0, 1).concat(['test/f.test.js']) }) }, tasks: [['src/a.js', 'src/b.js']] });
  const line = ticketLine(r.more, 'T1');
  assert.ok(line.includes('Not in the plan: 5 tests that cover src/a.js (the list: .flow/plan-missed.json)'), line);
  assert.ok(line.includes('Not in the plan: test/f.test.js (covers src/b.js)') && !line.includes('Not in the plan: test/a.test.js'), line);
  assert.equal(r.rec.missed.length, 6);
  assert.ok(r.top.includes('6 files the plan may miss'));
});

test('No test map: one short line says so, in the page and in plan-missed.json; the generated map still applies', () => {
  const r = build({ config: { flow: { generated: [{ when: 'src/a.js', then: ['docs/index.md'] }] } }, tasks: [['src/a.js']] });
  assert.ok(r.html.includes('no test map: covering tests not checked'));
  assert.ok(r.rec.notes.includes('no test map: covering tests not checked'), JSON.stringify(r.rec));
  assert.deepEqual(r.rec.missed.map((m) => m.file), ['docs/index.md']);
});

test('A broken test map (a syntax error, or a pick that throws) never stops the page: a note says the covering tests were not checked', () => {
  for (const text of ['module.exports = {', "module.exports = { pick: () => { throw new Error('boom'); } };", 'module.exports = {};']) {
    const r = build({ files: { 'src/scripts/test-map.js': text }, tasks: [['src/a.js']] });
    assert.match(r.html, /test map could not run[^<]*covering tests not checked/, text);
    assert.ok(r.rec.notes.some((n) => /test map could not run/.test(n)), text);
    assert.deepEqual(r.rec.missed, []);
  }
});

test('A broken generated map in the config or in scripts/plan-generated.json never stops the page', () => {
  for (const o of [{ config: { flow: { generated: 'docs/**' } } }, { config: { flow: { generated: [{ when: 3 }, null, { when: 'src/a.js', then: 'x' }] } } }, { files: { 'src/scripts/plan-generated.json': '{ not json' } }]) {
    const r = build(Object.assign({ tasks: [['src/a.js']] }, o));
    assert.deepEqual(r.rec.missed, [], JSON.stringify(o));
  }
});

test('src/scripts/plan-generated.json beside the project root adds its entries ({ generated: [...] })', () => {
  const r = build({ files: { 'src/scripts/plan-generated.json': JSON.stringify({ generated: [{ when: 'src/**', then: ['docs/guide.html'] }] }) }, tasks: [['src/a.js', 'src/b.js']] });
  assert.deepEqual(r.rec.missed.map((m) => m.file + ' ' + m.source), ['docs/guide.html src/a.js'], 'one entry per missed file, from its first source');
});

test('The first screen counts the missed files when there are any, and says nothing when there are none', () => {
  const r = build({ config: { flow: { generated: [{ when: 'src/a.js', then: ['docs/index.md', 'docs/other.md'] }] } }, tasks: [['src/a.js']] });
  assert.ok(r.top.includes('2 files the plan may miss: each is listed under its ticket'), 'the count above the left column');
  const one = build({ config: { flow: { generated: [{ when: 'src/a.js', then: ['docs/index.md'] }] } }, tasks: [['src/a.js']] });
  assert.ok(one.top.includes('1 file the plan may miss: each is listed under its ticket'));
  const none = build({ config: { flow: { generated: [{ when: 'src/a.js', then: ['docs/index.md'] }] } }, tasks: [['src/a.js', 'docs/**']] });
  assert.ok(!withoutLook(none.html).includes('the plan may miss')); // the live look's word list is not the page
});

test('Folders: a task that lists only folders names nothing literally, so nothing is checked or named', () => {
  const r = build({ config: { flow: { generated: [{ when: 'src/**', then: ['docs/index.md'] }] } }, files: { 'src/a.js': '', 'src/scripts/test-map.js': fakeMap({ 'src/a.js': ['test/a.test.js'] }) }, tasks: [['src/**'], ['src/web/*'], ['src/']] });
  assert.deepEqual(r.rec.missed, []);
});

test('The kit\'s own scripts/plan-generated.json parses, and every file it names exists', () => {
  const g = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'scripts', 'plan-generated.json'), 'utf8'));
  assert.ok(Array.isArray(g.generated) && g.generated.length >= 5);
  for (const e of g.generated) {
    assert.ok(typeof e.when === 'string' && e.when.trim() && Array.isArray(e.then) && e.then.length, JSON.stringify(e));
    for (const f of e.then) assert.ok(fs.existsSync(path.join(ROOT, f)), f + ' (from ' + e.when + ') does not exist');
  }
  const { globMatch } = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-match.js'));
  const has = (source, then) => g.generated.some((e) => globMatch(e.when, source) && e.then.includes(then));
  for (const [source, then] of [['docs/decisions/0001-home-repo-with-projects-gitignored.md', 'docs/decisions/INDEX.md'], ['docs/decisions/0001-home-repo-with-projects-gitignored.md', 'docs/guide.html'],
    ['docs/decisions/0001-home-repo-with-projects-gitignored.md', 'docs/overview.html'], ['src/workflow/skills/flow/review.md', 'src/evals/UNCOVERED.md'], ['src/team/roles/builder.md', 'src/evals/UNCOVERED.md'],
    ['src/factory/cards.js', 'src/factory/README.md'], ['src/guards/rules/x.js', 'src/guards/README.md'], ['src/guards/rules/x.js', 'docs/guide.html'], ['README.md', 'docs/guide.html'],
    ['src/workflow/hooks/agentio-user-hooks.js', 'src/factory/weekly-check/depends-on.md'], ['src/guides/a11y/SKILL.md', 'src/guides/INDEX.md']]) assert.ok(has(source, then), source + ' → ' + then);
});

test('The docs say it: the plan critic reads .flow/plan-missed.json in its [plan-files] bullet; pages.md and SKILL.md name it', () => {
  const bullet = doc('review.md').split('\n').find((l) => l.includes('[plan-files]'));
  assert.ok(bullet && bullet.includes('.flow/plan-missed.json'), bullet);
  assert.match(bullet, /says why not/);
  assert.ok(doc('pages.md').includes('plan-missed.json')); assert.ok(doc('SKILL.md').includes('plan-missed.json'));
  assert.ok(doc('pages.md').includes('no test map: covering tests not checked'));
});
