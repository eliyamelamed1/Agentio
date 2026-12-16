'use strict';
// A plan may list a whole folder; the plan page shows it, and `PAGE plan` refuses a plan whose tasks.json and plan.json disagree
// (the engine refuses that after the user's approval; the page must refuse it before). The kit's own docs state the rule.
const TMP = require('../../../../../test/tmp.js');
const test = require('node:test'); const assert = require('node:assert');
const cp = require('child_process');
const { ROOT, plan, fs, path } = require('./plan-fixture');
const BUILD = path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js');
const doc = (f) => fs.readFileSync(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', f), 'utf8');

/** Builds the plan page in a fresh project folder holding plan.json (and tasks.json when given): { code, err, html }. */
function build(d, tasks) {
  const dir = TMP.make('planfolders-'); fs.mkdirSync(dir + '/.flow');
  fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify(d));
  if (tasks) fs.writeFileSync(dir + '/.flow/tasks.json', JSON.stringify(tasks));
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: dir }); delete env.FLOW_HOOK;
  const r = cp.spawnSync(process.execPath, [BUILD, 'plan'], { cwd: dir, encoding: 'utf8', env });
  const page = dir + '/.flow/plan.html';
  return { code: r.status, err: r.stderr, html: r.status === 0 && fs.existsSync(page) ? fs.readFileSync(page, 'utf8') : '' };
}
/** tasks.json for a plan, as the guard reads it: each task's files and tests (the tests are also listed in files). */
const tasksOf = (d) => d.tasks.map((t) => ({ id: t.id, title: t.title, files: t.files.slice(), tests: [t.files[0]] }));

test('A task may list a whole folder: the page builds and shows it in More as its own entry, with a folders mark on the ticket', () => {
  const d = plan((x) => { x.tasks[0].files = ['src/workflow/hooks/**', 'src/auth/loginTries.ts']; x.tasks[0].tests = ['src/auth/loginTries.ts']; });
  const r = build(d, tasksOf(d)); assert.equal(r.code, 0, r.err);
  assert.ok(r.html.includes('src/workflow/hooks/ (whole folder)'), 'the folder as its own entry');
  assert.ok(r.html.includes('folders: 1'), 'the mark on the ticket line');
  const more = r.html.slice(r.html.indexOf('id="more"'));
  const line = more.slice(more.indexOf('data-depth-ticket="' + d.tasks[0].id + '"')).split('</p>')[0];
  assert.ok(line.indexOf('src/workflow/hooks/ (whole folder)') > 0 && line.indexOf('src/workflow/hooks/ (whole folder)') < line.indexOf('src/auth/loginTries.ts'), 'a folder is listed before single files: ' + line);
  const row = (id) => (new RegExp('<li data-ticket="' + id + '">[\\s\\S]*?</li>').exec(r.html) || [''])[0];
  assert.ok(row(d.tasks[0].id).includes('folders: 1'), 'the mark sits on the ticket row');
  assert.ok(!row(d.tasks[1].id).includes('folders:'), 'no mark where there is no folder');
});

test('A /* folder counts too, and two folders say folders: 2', () => {
  const d = plan((x) => { x.tasks[1].files = ['src/web/*', 'test/**', 'src/auth/login.ts']; });
  const r = build(d, null); assert.equal(r.code, 0, r.err);
  assert.ok(r.html.includes('src/web/ (whole folder)') && r.html.includes('test/ (whole folder)'));
  assert.ok(r.html.includes('folders: 2'));
});

test('A page needs no tasks.json to build (a chat has none)', () => assert.equal(build(plan(), null).code, 0));

test('PAGE plan refuses a tasks.json test file that the plan.json files do not list, and names the task and the file', () => {
  const d = plan(); const t = tasksOf(d); t[1].tests = ['test/not-in-the-plan.test.js'];
  const r = build(d, t); assert.equal(r.code, 1);
  assert.match(r.err, /NOT built\. Fix these/);
  assert.ok(r.err.includes(d.tasks[1].id) && r.err.includes('test/not-in-the-plan.test.js'), r.err);
  assert.equal(r.html, '', 'no page is written');
});

test('PAGE plan refuses a tasks.json files entry that plan.json does not list', () => {
  const d = plan(); const t = tasksOf(d); t[0].files.push('src/extra/file.ts');
  const r = build(d, t); assert.equal(r.code, 1);
  assert.ok(r.err.includes(d.tasks[0].id) && r.err.includes('src/extra/file.ts'), r.err);
});

test('PAGE plan refuses a task id that is on one side only', () => {
  const d = plan(); const t = tasksOf(d); t.push({ id: 'T99', title: 'Ghost', files: ['a.js'], tests: ['a.js'] });
  const a = build(d, t); assert.equal(a.code, 1); assert.ok(a.err.includes('T99'), a.err);
  const b = build(d, tasksOf(d).slice(1)); assert.equal(b.code, 1); assert.ok(b.err.includes(d.tasks[0].id), b.err);
});

test('A folder entry in tasks.json must be in plan.json literally; a plan folder alone does not cover single files', () => {
  const d = plan((x) => { x.tasks[0].files = ['src/workflow/hooks/**', 'src/auth/loginTries.ts']; });
  const t = tasksOf(d); t[0].files = ['src/workflow/hooks/**', 'src/auth/loginTries.ts']; t[0].tests = ['src/workflow/hooks/test/x.test.js'];
  const r = build(d, t); assert.equal(r.code, 1); assert.ok(r.err.includes('src/workflow/hooks/test/x.test.js'), r.err);
});

test('The kit says the rule: pages.md, SKILL.md and the plan critic', () => {
  assert.match(doc('pages.md'), /whole folder/); assert.match(doc('pages.md'), /one by one/);
  assert.match(doc('SKILL.md'), /whole folder/); assert.match(doc('SKILL.md'), /disagree/);
  const rv = doc('review.md'); assert.ok(rv.includes('[plan-files]'));
  assert.ok(rv.indexOf('[plan-files]') > rv.indexOf('[plan-coverage]') && rv.indexOf('[plan-files]') < rv.indexOf('[plan-fact]'), 'after the coverage step');
  for (const tag of ['[plan-coverage]', '[plan-fact]', '[plan-blast]']) assert.ok(rv.includes(tag), 'the other bullets stay: ' + tag);
});
