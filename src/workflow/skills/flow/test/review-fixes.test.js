'use strict';
// Review round 1 of the three-stops flow, install and page fixes: a hand edit of the live copy committed during the flow still fails
// the install check; the questions page starts with nothing pressed (the read-back too), copies a note-only question as NOT ANSWERED,
// keeps its answer bar on screen, leads with a numbered step line and folds "Not doing" on a phone; the builder refuses long titles
// and labels and an option id used twice. The docs say which blocks still ask the user, and no reply-format check.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const cp = require('child_process'); const vm = require('vm');
const TMP = require('../../../../../test/tmp.js'); const H = require('../../../hooks/test/helper');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');
const LIB = path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-lib.js'); const L = require(LIB);
const BUILD = path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js');
const TPL = fs.readFileSync(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'page-template.html'), 'utf8');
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

/** Runs the page's script against a small stand-in DOM at a given screen width: { ctx, el(id), click(id) }. */
function open(html, width) {
  const script = /<script>([\s\S]*)<\/script>/.exec(html)[1];
  const els = {};
  const el = (id) => els[id] || (els[id] = { id, textContent: '', innerHTML: '', className: '', value: '', style: { display: '', setProperty() {} }, dataset: {}, attrs: {}, listeners: {},
    addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }, setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; },
    querySelectorAll() { return []; }, querySelector() { return null; }, focus() {} });
  const document = { getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, documentElement: { getAttribute: () => null, style: { setProperty() {} } } };
  const ctx = { document, window: { innerWidth: width || 1280 }, localStorage: { getItem: () => null, setItem() {} }, MutationObserver: class { observe() {} }, navigator: {} };
  vm.createContext(ctx); vm.runInContext(script, ctx);
  return { ctx, el, click: (id) => el(id).listeners.click.forEach((f) => f.call(el(id))) };
}

test('read-back: neither Right nor Fix it is pressed when the page opens; the copied line says NOT ANSWERED until one is chosen', () => {
  const r = build(valid()); assert.equal(r.code, 0, r.err);
  const p = open(r.html);
  assert.match(p.el('rb').innerHTML, /data-rb="ok" aria-pressed="false"/);
  assert.match(p.el('rb').innerHTML, /data-rb="fix" aria-pressed="false"/);
  assert.match(p.el('ans').textContent, /^Read-back: NOT ANSWERED · Limit: NOT ANSWERED · Message: NOT ANSWERED$/);
  p.click('picks');
  assert.match(p.el('ans').textContent, /^Read-back: NOT ANSWERED · Limit: 5 tries, 15 minutes · Message: Try again in N minutes$/, 'Take all picks never presses the read-back');
  p.ctx.RBA.ok = true; p.ctx.ansLine(); assert.match(p.el('ans').textContent, /^Read-back: right · /);
  p.ctx.RBA.ok = false; p.ctx.RBA.note = 'not 15 but 30'; p.ctx.ansLine(); assert.match(p.el('ans').textContent, /^Read-back: fix: not 15 but 30 · /);
});
test('a question with a note but no option is copied as NOT ANSWERED with the note', () => {
  const p = open(build(valid()).html);
  p.ctx.NT.limit = 'ask about 2FA first'; p.ctx.ansLine();
  assert.match(p.el('ans').textContent, /Limit: NOT ANSWERED \(note: ask about 2FA first\)/);
  p.ctx.A.limit = 'three'; p.ctx.ansLine();
  assert.match(p.el('ans').textContent, /Limit: 3 tries, 30 minutes \(note: ask about 2FA first\)/);
});
test('the answer bar (the line, Take all picks, Copy my answer) stays on screen at the bottom; on a phone the line keeps to one line', () => {
  const out = /\n\.out\{([^}]*)\}/.exec(TPL); assert.ok(out, 'the .out rule');
  assert.match(out[1], /position:sticky/); assert.match(out[1], /bottom:0/); assert.doesNotMatch(TPL, /position:fixed/);
  assert.match(TPL, /<div class="out">[\s\S]*id="ans"[\s\S]*id="picks"[\s\S]*id="copy"/);
  assert.ok(TPL.indexOf('<div id="qs"></div>') < TPL.indexOf('<div class="out">'), 'in the flow after the last question, so it never covers it');
  assert.match(TPL, /@media \(max-width:820px\)\{[^\n]*\.out code\{[^}]*white-space:nowrap[^}]*text-overflow:ellipsis/);
});
test('first screen: a numbered step line, not the grey dashed note; on a phone "Not doing" folds, "What it will do" stays', () => {
  const r = build(valid()); const p = open(r.html, 390);
  assert.equal(p.el('note').textContent, '1. Check what I understood. 2. Pick one option per question. 3. Press Copy my answer.');
  assert.equal(p.el('note').className, 'steps');
  const steps = /\n\.steps\{([^}]*)\}/.exec(TPL); assert.ok(steps, 'the .steps rule');
  assert.doesNotMatch(steps[1], /dashed|var\(--muted\)/, 'visible: not grey, not dashed');
  const rb = p.el('rb').innerHTML;
  assert.match(rb, /<details class="nd"[^>]*><summary>Not doing \(1\)<\/summary>/);
  assert.ok(rb.indexOf('What it will do') < rb.indexOf('<details'), 'the examples come first, outside the fold');
  assert.doesNotMatch(rb.slice(0, rb.indexOf('<details')), /No email to the user/, 'Not doing is inside the fold');
  const wide = open(r.html, 1280).el('rb').innerHTML;
  assert.doesNotMatch(wide, /<details/, 'on a wide screen nothing is folded');
  assert.match(wide, /<span class="lbl">Not doing<\/span><ul class="u-veto"><li>No email to the user<\/li>/);
  assert.equal(open(r.html, 1280).el('note').className, 'steps', 'the same step line on a wide screen');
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
