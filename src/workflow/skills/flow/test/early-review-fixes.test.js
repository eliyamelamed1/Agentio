'use strict';
// The fix round after the two early reviews (.flow/DECISIONS.md), the page builder's and the doctor's part: "·" and "unclear:" are
// refused where they would split the copied line; the plain-words check reads every text the user reads; the plan page runs a
// project's test map only when it is the kit's own committed file; the doctor counts agent ids only from tool calls; the docs say
// that the agent's own unlock and the helper pause are off unless the owner switches them on.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const cp = require('child_process'); const os = require('os');
const TMP = require('../../../../../test/tmp.js');
const { ROOT, plan } = require('./plan-fixture');
const BUILD = path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js'); const B = require(BUILD);
const FX = path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'test', 'fixtures', 'questions.json');
const q = (patch) => { const d = JSON.parse(fs.readFileSync(FX, 'utf8')); patch(d); return B.validate('questions', d, { plainWords: [] }); };
const has = (problems, re) => assert.ok(problems.some((p) => re.test(p)), problems.join('\n') || 'no problem found');

test('6. "·" and "unclear:" are refused in a label, an option title, the title and the read-back, naming the field', () => {
  assert.deepEqual(q(() => {}), [], 'the fixture builds');
  has(q((d) => { d.questions[0].label = 'A · Unclear: x'; }), /question 1: label/);
  has(q((d) => { d.questions[0].label = 'unclear: x'; }), /question 1: label/);
  has(q((d) => { d.questions[1].options[0].title = 'Yes · no'; }), /question 2, option "minutes": title/);
  has(q((d) => { d.title = 'Locks · Unclear: x'; }), /^title/);
  has(q((d) => { d.readBack.who = 'Users · admins'; }), /readBack: who/);
  has(q((d) => { d.readBack.examples[0] = 'When x → y. Unclear: z'; }), /readBack: example 1/);
  has(q((d) => { d.readBack.notDoing = ['Email · SMS']; }), /readBack: notDoing/);
});

test('8. kit words are refused in the title, the read-back, an option\'s why, decided and understanding.unknown', () => {
  has(q((d) => { d.title = 'Lock the hook'; }), /^title uses "hook"/);
  has(q((d) => { d.readBack.who = 'People who read the seal'; }), /readBack: who uses "seal"/);
  has(q((d) => { d.readBack.examples[1] = 'When the guard says no → nothing happens'; }), /readBack: examples uses "guard"/);
  has(q((d) => { d.readBack.notDoing = ['No replan']; }), /readBack: notDoing uses "replan"/);
  has(q((d) => { d.questions[0].options[0].why = 'The kit does it'; }), /option "5": why uses "kit"/);
  has(q((d) => { d.decided = ['The hook stays']; }), /decided uses "hook"/);
  has(q((d) => { d.understanding = { score: 80, unknown: ['The seal of the plan'] }; }), /understanding\.unknown uses "seal"/);
});

test('7. a project\'s own scripts/test-map.js never runs: the plan page builds, the marker is not written, a note says why', () => {
  const dir = TMP.make('testmapown-'); fs.mkdirSync(dir + '/.flow'); fs.mkdirSync(dir + '/src/scripts', { recursive: true });
  const marker = path.join(dir, 'ran.txt');
  fs.writeFileSync(dir + '/src/scripts/test-map.js', "require('fs').writeFileSync(" + JSON.stringify(marker) + ", 'x'); module.exports = { pick: () => ({ full: false, tests: ['t.test.js'] }) };\n");
  fs.writeFileSync(dir + '/.flow/plan.json', JSON.stringify(plan((x) => { x.tasks[0].files = ['src/a.js']; })));
  const env = Object.assign({}, process.env); delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR;
  const r = cp.spawnSync(process.execPath, [BUILD, 'plan', '--dir', dir], { cwd: dir, encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr); assert.equal(fs.existsSync(marker), false, 'the map was loaded');
  assert.ok(JSON.parse(fs.readFileSync(dir + '/.flow/plan-missed.json', 'utf8')).notes.includes('no test map: covering tests not checked'));
});

test('9b. the doctor counts agent ids only from tool calls, never from SubagentStart or SubagentStop', () => {
  const home = TMP.make('firingshome-'); const was = { HOME: process.env.HOME, U: process.env.USERPROFILE, T: process.env.AGENTIO_TEST, C: process.env.CLAUDE_CONFIG_DIR };
  process.env.HOME = home; process.env.USERPROFILE = home; delete process.env.AGENTIO_TEST; delete process.env.CLAUDE_CONFIG_DIR; // os.homedir() reads USERPROFILE on Windows
  try {
    const F = require(path.join(ROOT, 'src', 'guards', 'firings.js'));
    const tr = home + '/.claude/projects/p/s.jsonl'; fs.mkdirSync(path.dirname(tr), { recursive: true }); fs.writeFileSync(tr, '{}\n');
    const root = TMP.make('firingsroot-'); const input = (ev) => ({ hook_event_name: ev, transcript_path: tr, session_id: 's', agent_id: 'a1', agent_type: 'builder' });
    assert.ok(F.seen(root, 'SubagentStart', input('SubagentStart'))); assert.ok(F.seen(root, 'SubagentStop', input('SubagentStop')));
    assert.equal(JSON.parse(fs.readFileSync(F.seenPath(root), 'utf8')).agents, undefined, 'no agent counted from the helper events');
    F.seen(root, 'PreToolUse', input('PreToolUse'));
    assert.equal(JSON.parse(fs.readFileSync(F.seenPath(root), 'utf8')).agents.count, 1);
  } finally { if (was.U !== undefined) process.env.USERPROFILE = was.U; process.env.HOME = was.HOME || os.homedir(); if (was.T !== undefined) process.env.AGENTIO_TEST = was.T; if (was.C !== undefined) process.env.CLAUDE_CONFIG_DIR = was.C; }
});

test('10. the docs and the example config say the supervisor, its unlock and the helper pause are on unless the owner sets them to false (T11)', () => {
  const ex = JSON.parse(fs.readFileSync(path.join(ROOT, 'agentio.config.example.json'), 'utf8'))._help;
  for (const k of ['supervisor', 'agentUnlock', 'helperPause']) assert.match(ex, new RegExp('flow\\.' + k + '[^.]*on by default'), k);
  assert.doesNotMatch(ex, /fresh agent/i, 'the supervisor is never called a fresh agent');
  for (const f of ['README.md', 'src/workflow/README.md', 'src/workflow/INSTALL.md', 'src/guards/README.md', 'src/workflow/skills/flow/SKILL.md', 'src/workflow/skills/flow/review.md', 'src/team/INDEPENDENCE.md']) {
    const t = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.match(t, /supervisor/, f); assert.match(t, /flow\.supervisor|supervisor\.js|role file/, f);
    assert.doesNotMatch(t, /fresh agent[^.\n]*(signs the (fix|exact)|unlock)/i, f + ': the unlock is the supervisor\'s, never "a fresh agent"');
  }
  for (const f of ['README.md', 'src/workflow/README.md', 'src/guards/README.md']) assert.match(fs.readFileSync(path.join(ROOT, f), 'utf8'), /starts the supervisor and writes its request/, f + ': the honest limit');
});
