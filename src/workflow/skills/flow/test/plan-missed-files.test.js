'use strict';
// T7: `PAGE plan` names the generated files a plan's tasks miss, on the page and in .flow/plan-missed.json; a task that lists the
// whole folder covers them, and then nothing is named. More cases: workflow/skills/flow/test/plan-missed-files-more.test.js.
const TMP = require('../../../../../test/tmp.js');
const test = require('node:test'); const assert = require('node:assert');
const cp = require('child_process');
const { ROOT, plan, fs, path } = require('./plan-fixture');
const BUILD = path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js');
const { withoutLook } = require('./live-page.js');

/** Builds the plan page in a temp project whose config says src/a.js generates docs/index.md; the first task lists `files`. */
function build(files) {
  const dir = TMP.make('planmissed-'); fs.mkdirSync(dir + '/.flow');
  fs.writeFileSync(dir + '/agentio.config.json', JSON.stringify({ flow: { generated: [{ when: 'src/a.js', then: ['docs/index.md'] }] } }));
  fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify(plan((x) => { x.tasks[0].files = files; })));
  const env = Object.assign({}, process.env); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR;
  const r = cp.spawnSync(process.execPath, [BUILD, 'plan', '--dir', dir], { cwd: dir, encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
  return { html: fs.readFileSync(dir + '/.flow/plan.html', 'utf8'), missed: JSON.parse(fs.readFileSync(dir + '/.flow/plan-missed.json', 'utf8')).missed };
}

test('A task lists src/a.js, which generates docs/index.md, and no task lists docs/index.md: the page and plan-missed.json name it', () => {
  const r = build(['src/a.js']);
  assert.ok(r.html.includes('Not in the plan: docs/index.md'), 'the page names the missed file');
  assert.deepEqual(r.missed.map((m) => m.file), ['docs/index.md']);
});

test('A task that also lists docs/** covers it: nothing is named', () => {
  const r = build(['src/a.js', 'docs/**']);
  assert.ok(!withoutLook(r.html).includes('Not in the plan:'), 'the page names nothing'); // the live look's word list is not the page
  assert.deepEqual(r.missed, []);
});
