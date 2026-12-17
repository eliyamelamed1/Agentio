'use strict';
// Review round 1 of the three-stops flow, install and page fixes: a hand edit of the live copy committed during the flow still fails
// the install check; the questions page starts with nothing pressed (the read-back too), copies a note-only question as NOT ANSWERED,
// keeps its answer bar on screen, leads with a numbered step line and folds "Not doing" on a phone; the builder refuses long titles
// and labels and an option id used twice. The docs say which blocks still ask the user, and no reply-format check.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const TMP = require('../../../../../test/tmp.js'); const H = require('../../../hooks/test/helper');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');
const LIB = path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-lib.js'); const L = require(LIB);
const BUILD = path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// ---- 1. the install check compares a live copy with the commit the flow opened on ----
function homeKit() {
  const tmp = (p) => TMP.make(p).replace(/\\/g, '/');
  const k = tmp('agentiokitfix-'); const home = tmp('agentiohomefix-'); const stateHome = tmp('agentiostatefix-');
  for (const f of ['install.js', 'agentio.config.example.json']) fs.copyFileSync(path.join(ROOT, f), path.join(k, f));
  for (const d of ['workflow', 'vendor', 'guides', 'team', 'guards', 'scripts']) fs.cpSync(path.join(ROOT, 'src', d), path.join(k, 'src', d), { recursive: true });
  const env = Object.assign({}, process.env, { HOME: home, USERPROFILE: home, AGENTIO_TEST: '1', AGENTIO_FLOW_STATE_HOME: stateHome });
  delete env.FLOW_HOOK; delete env.CLAUDE_PROJECT_DIR; delete env.NODE_TEST_CONTEXT;
  const node = (args) => cp.spawnSync(process.execPath, args, { encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
  const git = (...a) => { const r = cp.spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: k, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 }); assert.equal(r.status, 0, 'git ' + a.join(' ') + ': ' + r.stderr); return r.stdout.trim(); };
  const r = node([k + '/install.js', '--home']); assert.equal(r.status, 0, r.stderr + r.stdout);
  git('init', '-q'); git('add', '-A'); git('commit', '-q', '-m', 'installed');
  const check = () => { const x = node([k + '/install.js', '--home', '--check']); return { code: x.status, out: x.stdout + x.stderr }; };
  const flow = (patch) => {
    fs.mkdirSync(k + '/.flow', { recursive: true });
    const tasks = [{ id: 'T1', title: 'change the hooks', files: ['src/workflow/hooks/**'], tests: ['src/workflow/hooks/test/x.test.js'] }];
    fs.writeFileSync(k + '/.flow/tasks.json', JSON.stringify(tasks)); fs.writeFileSync(k + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks }));
    const state = Object.assign({ project: k, active: true, paused: false, type: 'feature', task: 'change the hooks',
      phases: ['questions', 'plan', 'tests', 'build', 'verify', 'simplify', 'review', 'retro', 'explain'], phase: 'build',
      approvals: { plan: true, explain: false }, approvedPlan: L.planHash(k), tasks, current: 'T1' }, patch || {});
    const file = L.statePath(k, stateHome);
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(state, null, 2));
  };
  return { k, check, flow, git };
}
test('a hand edit of a live copy, committed during the flow, still fails: the compare is with the commit the flow opened on', { timeout: 300000 }, () => {
  const h = homeKit(); h.flow({ openedAt: h.git('rev-parse', 'HEAD') });
  fs.appendFileSync(h.k + '/src/workflow/hooks/flow-turn.js', '\n// changed by the flow\n');
  let r = h.check(); assert.equal(r.code, 0, 'the plan\'s own file waits:\n' + r.out);
  fs.appendFileSync(h.k + '/.claude/hooks/flow-turn.js', '\n// edited by hand\n');
  h.git('add', '-A'); h.git('commit', '-q', '-m', 'a hand edit, committed');
  r = h.check();
  assert.equal(r.code, 1, 'committed or not, the live copy differs from the one the flow opened on:\n' + r.out);
  assert.match(r.out, /differs\s+\.claude\/hooks\/flow-turn\.js/);
  h.flow({ openedAt: '0123456789abcdef0123456789abcdef01234567' });
  assert.equal(h.check().code, 1, 'an openedAt that is no commit: nothing waits');
});

// ---- the questions page ----
const valid = () => ({
  title: 'Lock an account after failed logins',
  readBack: { who: 'People who log in', examples: ['When a user fails 5 times → the account locks', 'When locked → they see the minutes left', 'When 15 minutes pass → login works again'], notDoing: ['No email to the user'] },
  questions: [
    { key: 'limit', label: 'Limit', question: 'How many failed tries before the lock?', pick: 'five', pickWhy: 'Rarely hit by a typo, still stops guessing.',
      options: [{ id: 'five', title: '5 tries, 15 minutes', gives: 'Few real users locked out.', costs: 'A script gets 5 guesses per 15 minutes.' },
        { id: 'three', title: '3 tries, 30 minutes', gives: 'Fewer guesses for a script.', costs: 'More real users locked out.' }] },
    { key: 'message', label: 'Message', question: 'What does a locked user see?', pick: 'minutes', pickWhy: 'Clear, and the page already says the account exists.',
      options: [{ id: 'minutes', title: 'Try again in N minutes', gives: 'The user knows when to come back.', costs: 'Says the account exists.' },
        { id: 'generic', title: 'Same as a wrong password', gives: 'Hides the lock.', costs: 'The user keeps trying and stays locked.' }] },
  ],
});
function build(data) {
  const d = H.project(); fs.mkdirSync(d + '/.flow', { recursive: true }); fs.writeFileSync(d + '/.flow/questions.json', JSON.stringify(data));
  const r = cp.spawnSync(process.execPath, [BUILD, 'questions', '--dir', d], { encoding: 'utf8' });
  const f = d + '/.flow/questions.html';
  return { code: r.status, err: r.stderr, html: fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '' };
}
const refused = (r, ...want) => { assert.equal(r.code, 1, 'built, but should be refused'); assert.match(r.err, /NOT built/); assert.equal(r.html, '', 'no page'); for (const w of want) assert.match(r.err, w); };

test('nothing is pressed when the page opens (the read-back too): no option is pressed and every question reads "not answered"', () => {
  const r = build(valid()); assert.equal(r.code, 0, r.err);
  assert.doesNotMatch(r.html, /aria-pressed="true"|class="opt sel/);
  const list = r.html.slice(r.html.indexOf('id="steps"'), r.html.indexOf('</ol>', r.html.indexOf('id="steps"')));
  assert.equal((list.match(/<span class="achip empty">not answered<\/span>/g) || []).length, 2, 'both questions are open');
  assert.match(r.html, /const ans = Array\(N\)\.fill\(null\)/, 'the page script starts with no answer');
  assert.ok(r.html.includes('People who log in') && r.html.includes('No email to the user'), 'the read-back (who, not doing) is on the page for the user to read');
});
test('the answer bar (Back, Use recommended, Plan, Auto mode) stays on screen at the bottom, after the questions; on a phone its buttons share the width', () => {
  const r = build(valid()); const h = r.html;
  assert.match(h, /\.foot\{flex:none;display:flex/, 'the bar does not scroll away'); assert.doesNotMatch(h, /\.foot\{[^}]*position:(fixed|absolute)/);
  assert.match(h, /@media \(max-width:720px\)\{\.foot\{[^}]*\}\.foot \.actions\{width:100%\}\.foot \.actions \.btn\{flex:1 1 0\}\}/, 'on a phone the buttons share the width');
  assert.ok(h.indexOf('id="steps"') < h.indexOf('<div class="foot">'), 'in the flow after the questions, so it never covers them');
  const ids = ['back', 'unsure', 'plan', 'auto'].map((id) => h.indexOf('id="' + id + '"', h.indexOf('<div class="foot">'))); assert.ok(ids.every((i) => i > 0) && ids.every((x, i) => !i || x > ids[i - 1]), 'the buttons, in order');
});
test('first screen: the page opens on the first question with the read-back (who it is for) at the left; "Not doing" has its own list for the check screen', () => {
  const r = build(valid()); const h = r.html;
  assert.match(h, /Question 1 of 2/); assert.ok(h.indexOf('>Understand<') < h.indexOf('id="steps"'), 'Understand comes first');
  assert.match(h, /id="notdoing"/); assert.match(h, /const D = [^\n]*"notDoing":\["No email to the user"\]/);
});

test('builder: an option title over 60 characters, or a question label over 40, is refused, naming the question and the option', () => {
  let d = valid(); d.questions[1].options[0].title = 'x'.repeat(61); refused(build(d), /question 2/, /minutes/, /title/, /60/);
  d = valid(); d.questions[0].label = 'y'.repeat(41); refused(build(d), /question 1/, /label/, /40/);
  d = valid(); d.questions[1].options[0].title = 'x'.repeat(60); d.questions[0].label = 'y'.repeat(40); assert.equal(build(d).code, 0, 'at the limit builds');
});
test('builder: two options with the same id in one question are refused', () => {
  const d = valid(); d.questions[0].options[1].id = 'five';
  refused(build(d), /question 1/, /"five"/, /twice/);
});

// ---- the docs ----
test('the docs limit "no block sends the agent to the user" to the flow guard, and name the two rules that still ask', () => {
  for (const f of ['README.md', 'src/guards/README.md']) {
    const t = read(f);
    assert.doesNotMatch(t, /no block sends the agent/, f);
    assert.match(t, /no flow-guard block sends the agent/, f);
    assert.match(t, /force-push/, f); assert.match(t, /rm-root/, f);
  }
});
test('src/workflow/README.md says no hook checks the reply format', () => assert.match(read('src/workflow/README.md'), /no hook checks the reply's format/));
