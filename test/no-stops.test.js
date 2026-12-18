'use strict';
// An Auto task runs to its merged pull request with no stop (issue 125, owner's answers): one small fixed task is driven from STATE start
// to the merge through the REAL hooks (the launcher, as Claude Code calls it) and the real state command, against a stand-in GitHub
// (test/fixtures/gh-fake/gh.js, shared). A stop is any request to the user: a "Need you" line, a /flow command or a "... ok" word
// the user is asked to type, state.needYou, or the questions stop asked again after the owner's press. The one thing the owner does is
// that press (Auto, on the interview page); it reaches the session through the comments tool, as in a cloud session.
// A step that takes over 30 s is a stall, and the whole run must end within 5 minutes. A failure names the step.
// Success: the pull request is merged and its checks are green, in the stand-in. No network: the only "GitHub" is the stand-in.
const test = require('node:test'); const assert = require('node:assert'); const cp = require('child_process');
process.env.AGENTIO_MODE_REQUIRED = '1'; // a real flow needs the owner's pick of a mode to leave the interview (flow-mode.js); the kit's tests waive it by default
const H = require('../src/guards/test/helper');
const { fs, path, project, cli, say, launch, stop, state, git, gitInit, L, ROOT } = H;
const TMP = require('./tmp');
const FAKE = require('./fixtures/gh-fake/gh.js');
const FIXTURES = path.join(ROOT, 'src', 'workflow', 'hooks', 'test', 'fixtures');
const PAGES = path.join(ROOT, 'src', 'workflow', 'skills', 'flow'); const BUILD = path.join(PAGES, 'build-page.js');

const STEP_MS = 30000; const RUN_MS = 5 * 60000;
// What a stop looks like in what a hook or the state command says: the user is asked for something.
const STOPS = [
  [/need you/i, 'a "Need you" line'],
  [/\b(?:scope|seal|kit|depth|rules) ok\b/i, 'the user is asked to type a "... ok" word'],
  [/(?:type|say|send|reply|answer|run)\s+`?\/?flow\s+\w+/i, 'the user is asked to type a /flow command'],
  [/\/flow (?:ok|stop|unlock|reset|on|off|add|drop|type)\b/i, 'a /flow command for the user'],
  [/(?<!nothing )waits? for the user/i, 'the flow waits for the user'], // "Nothing waits for the user" is the engine saying it does not
];

// ---- the stand-in GitHub: a gh launcher first on the PATH, in the OS temp folder (the kit's gh caller refuses any other in a test) ----
const GHDIR = TMP.make('nostops-gh-').replace(/\\/g, '/');
const BIN = FAKE.install(TMP.make('nostops-bin-').replace(/\\/g, '/'), GHDIR);
process.env.PATH = BIN + path.delimiter + process.env.PATH;

// ---- the run's bookkeeping: each step is timed, what it printed is read for a stop, the state for a request ----
const t0 = Date.now(); let current = '(before the first step)'; const steps = []; let dir = null; let press = null; // press: the state when the owner pressed
const stopAt = (why, text) => { throw new assert.AssertionError({ message: 'STOP at step "' + current + '": ' + why + (text ? '\n--- what it said ---\n' + String(text).slice(0, 1200) : '') }); };
// The interview is the one place the owner is asked, by design: until the press, the hooks say so in these two lines (and nowhere
// else). Everything else is a stop, before the press and after it. After the press the questions stop must never be said again.
const INTERVIEW_ASK = [/^NEED YOU: answer the questions page \(\.flow\/questions\.html\)\..*$/m, /^End your reply with: 🔴 Need you: <that, in under 12 words>\. Do not continue past this point\.$/m];
/** The text without the interview's standing ask, while the questions page waits for the press (and only then). */
function standing(text) {
  const s = dir && fs.existsSync(L.statePath(dir)) ? state(dir) : null;
  return s && s.phase === 'questions' && s.asked && !s.answered ? INTERVIEW_ASK.reduce((t, re) => t.replace(re, ''), text) : text;
}
/** The text of a hook or command answer is read for a stop; the answer is returned as it is. */
function seen(r) {
  const text = standing([r.out, r.err].filter(Boolean).join('\n'));
  for (const [re, what] of STOPS) if (re.test(text)) stopAt(what + ' (' + re + ')', text);
  return r;
}
/** The state of the flow says the user is asked for something. */
function stateAsks() {
  const s = state(dir);
  if (s.needYou) stopAt('state.needYou is set: ' + s.needYou);
  if (s.paused) stopAt('the flow is paused');
  if (press && (!s.answered || s.askedAt !== press.askedAt)) stopAt('the questions stop is asked again after the press (answered ' + s.answered + ', asked at ' + s.askedAt + ', first at ' + press.askedAt + ')');
}
/** One step of the run, timed; a step may be async (then the caller awaits it). */
function step(name, fn) {
  current = name; const t = Date.now();
  const end = () => {
    current = name; const ms = Date.now() - t; steps.push([name, ms]);
    if (ms > STEP_MS) stopAt('STALL: the step took ' + Math.round(ms / 1000) + ' s (limit ' + STEP_MS / 1000 + ' s)');
    if (Date.now() - t0 > RUN_MS) stopAt('STALL: the run passed ' + RUN_MS / 60000 + ' minutes');
    if (dir && fs.existsSync(L.statePath(dir))) stateAsks();
  };
  const r = fn();
  return r && typeof r.then === 'function' ? r.then(end) : end();
}
/** A command or hook answer that must have gone through: exit code 0. */
const good = (r, what) => { if (r.code !== 0) stopAt(what + ' did not go through (exit ' + r.code + ')', r.err + '\n' + r.out); return seen(r); };
const STATE = (...a) => good(cli(dir, ...a), 'STATE ' + a.join(' '));
/** A write by a tool: the real PreToolUse hook says whether it may happen (an agent's own: sub-agent id and type), then the file lands. */
function write(rel, text, agent) {
  const file = dir + '/' + rel; fs.mkdirSync(path.dirname(file), { recursive: true });
  const r = launch('PreToolUse', dir, Object.assign({ tool_name: 'Write', tool_input: { file_path: file, content: text } }, agent ? { agent_id: 'agent-' + agent + '-1', agent_type: agent } : {}));
  good(r, 'writing ' + rel); fs.writeFileSync(file, text);
}
const bash = (command) => good(launch('PreToolUse', dir, { tool_name: 'Bash', tool_input: { command } }), 'the command ' + command);
const page = (kind) => { const r = cp.spawnSync(process.execPath, [BUILD, kind, '--dir', dir], { cwd: dir, encoding: 'utf8', env: Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: dir }) }); if (r.status !== 0) stopAt('the ' + kind + ' page was not built', r.stderr + r.stdout); };
/** The agent's turn ends: the Stop hook may hold it for red checks, never for a request to the user. */
const endTurn = () => { const r = stop(dir); if (r.code !== 0) stopAt('the Stop hook held the turn', r.err); return seen(r); };

/** The toy project on branch feat/hello, its origin a bare repo that has main and develop; develop is auto mode's trunk. */
function toy() {
  const origin = TMP.make('nostops-origin-').replace(/\\/g, '/'); git(origin, 'init -q --bare');
  const d = project(); fs.writeFileSync(d + '/.gitignore', '.flow/\n'); fs.rmSync(d + '/check.js');
  fs.writeFileSync(d + '/package.json', JSON.stringify({ name: 'toy', scripts: { test: 'node --test src/_tests/hello.test.js' } }));
  fs.writeFileSync(d + '/agentio.config.json', JSON.stringify({ branches: { main: 'main', develop: 'develop' } }));
  gitInit(d); git(d, 'remote add origin "' + origin + '"');
  assert.equal(git(d, 'push -q origin main').status, 0); assert.equal(git(d, 'push -q origin main:develop').status, 0);
  assert.equal(git(d, 'switch -q -c feat/hello').status, 0);
  return { d, origin };
}

const QUESTIONS = JSON.parse(fs.readFileSync(path.join(PAGES, 'test', 'fixtures', 'questions.json'), 'utf8'));
const TEST_JS = "const test = require('node:test'); const assert = require('node:assert');\ntest('hello greets by name', () => assert.equal(require('../hello.js')('Ada'), 'Hello, Ada!'));\n";
const CODE_JS = "module.exports = (name) => 'Hello, ' + name + '!';\n";
const TASK = [{ id: 'T1', title: 'Greet by name', files: ['src/hello.js'], tests: ['src/_tests/hello.test.js'] }];
const planJson = () => { const p = JSON.parse(fs.readFileSync(path.join(PAGES, 'test', 'fixtures', 'plan.json'), 'utf8')); p.tasks = [Object.assign(p.tasks[0], { id: 'T1', needs: [], files: TASK[0].files.concat(TASK[0].tests), model: 'Sonnet · high', does: 'Greets a person by name.' })]; p.spec.delivers = p.tasks[0].covers; p.spec.canBreak = ['Old logins from a stale session → the login test in CI fails', 'A slow query on the users table → the 200 ms timing test turns red', 'The reset email link → the email snapshot test changes']; return p; };

test('An Auto task runs from STATE start to its merged pull request with no stop', async () => {
  const { d, origin } = toy(); dir = d;

  step('1 the owner types the task', () => { good(say(d, 'add a hello function that greets a person by name'), 'the task prompt'); });
  step('2 STATE start', () => { STATE('start', 'feature', 'add a hello function'); assert.equal(state(d).phase, 'questions'); });

  step('3 the questions page is built and shown (STATE asked)', () => {
    write('.flow/questions.json', JSON.stringify(QUESTIONS, null, 1)); page('questions');
    STATE('asked'); assert.equal(state(d).asked, true); assert.match(state(d).pageStamp || '', /^[0-9a-f]{8,64}$/, 'the page carries its stamp');
  });

  step('4 a plain question at the stop is a message, not the answers', () => {
    const r = good(say(d, 'what does this cost?'), 'the typed question');
    assert.equal(state(d).answered, false, 'a plain question is no answer'); assert.equal(state(d).asked, true);
    assert.match(r.out, /question, not the answers/);
  });

  step('5 the owner presses Auto: read from the comments tool', () => {
    const stamp = state(d).pageStamp;
    const at = new Date().toISOString().slice(0, 16);
    const out = fs.readFileSync(path.join(FIXTURES, 'press-tool-output.txt'), 'utf8')
      .replace(/Page: [0-9a-f]{8,64}$/m, 'Page: ' + stamp).replace(/(\[the user \(owner\), posted by the artifact, sent to you — )[0-9T:-]+\]/, '$1' + at + ']');
    assert.ok(out.includes('Page: ' + stamp) && out.includes(at), 'the fixture was stamped');
    const r = good(launch('PostToolUse', d, { tool_name: 'ArtifactComments', tool_response: out }), 'the press');
    const s = state(d);
    if (!s.answered) stopAt('the press was not read as the answers (the interview stop stays)', r.out + r.err);
    assert.equal(s.mode, 'auto', 'the press picks Auto'); assert.equal(s.asked, true); press = { askedAt: s.askedAt };
    // The questions stop is not asked again: the press has been counted once; a second read of the same comments changes nothing.
    good(launch('PostToolUse', d, { tool_name: 'ArtifactComments', tool_response: out }), 'the same press read again'); assert.equal(state(d).answered, true);
  });

  step('6 leave the interview', () => { write('.flow/DECISIONS.md', '# Decisions\n\n## Owner answers\n- The owner took the agent\'s picks; Auto mode.\n'); STATE('next'); assert.equal(state(d).phase, 'plan'); });

  step('7 the plan: page, a fresh critic signs it, STATE auto-ok approves it', () => {
    write('.flow/plan.json', JSON.stringify(planJson(), null, 1)); write('.flow/tasks.json', JSON.stringify(TASK, null, 1));
    page('plan'); assert.match(fs.readFileSync(d + '/.flow/plan.html', 'utf8'), /flow-plan/);
    write('.flow/PLAN-CRITIC.md', 'Reviewer: definition-checker\nModel: test\nI did not write this.\nReviewed: plan ' + L.planHash(d) + '\n- no finding\n', 'definition-checker');
    const r = STATE('auto-ok'); assert.equal(state(d).approvals.plan, true, r.out + r.err);
    endTurn(); STATE('next'); assert.equal(state(d).phase, 'tests');
  });

  step('8 tests first: the test is written and runs red', () => {
    write('src/_tests/hello.test.js', TEST_JS);
    const r = STATE('red'); assert.match(r.out, /Red recorded/); STATE('next'); assert.equal(state(d).phase, 'build');
  });

  step('9 build: the code is written, the turn ends green', () => {
    write('src/hello.js', CODE_JS); endTurn(); STATE('next'); assert.equal(state(d).phase, 'simplify');
  });

  step('10 simplify, then verify (the full run)', () => { STATE('next'); assert.equal(state(d).phase, 'verify'); STATE('verify'); STATE('next'); assert.equal(state(d).phase, 'review'); });

  step('11 review: a fresh reviewer signs a PASS', () => {
    write('.flow/REVIEW.md', 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: code ' + L.treeHash(d) + '\n\nRESULT: PASS\n', 'codebase-owner');
    STATE('next'); assert.equal(state(d).phase, 'retro'); assert.equal(state(d).reviewMode, 'strong');
  });

  step('12 retro: its lesson opens an issue through GitHub; the decision is kept; no pace record', () => {
    write('.flow/RETRO.md', '- Keep the greeting text in one place.\n- Issue: Greet by the name the person signed up with\n');
    const r = STATE('decision', '--none', 'a one-function task: nothing new was decided'); assert.match(r.out, /Retro issues opened: #\d+ Greet by the name/);
    assert.ok(FAKE.items(GHDIR).some((i) => i.kind === 'issue' && /Greet by the name/.test(i.title) && i.labels.includes('Backlog')), 'the issue is open in the stand-in');
    const retro = fs.readdirSync(d + '/docs/retro').filter((f) => /^\d{4}-/.test(f)); assert.match(fs.readFileSync(d + '/docs/retro/' + retro[0], 'utf8'), /Greet by the name the person signed up with \(#\d+\)/);
    STATE('pace', '--none', 'a one-function task: nothing to learn about its pace');
    STATE('verify'); STATE('next'); assert.equal(state(d).phase, 'explain');
  });

  step('13 explain: the page is built, STATE auto-ok approves the result', () => {
    fs.copyFileSync(path.join(PAGES, 'test', 'fixtures', 'explain.json'), d + '/.flow/explain.json'); page('explain');
    const r = STATE('auto-ok'); assert.match(r.out, /Auto mode approved the result/);
    const s = state(d); assert.equal(s.active, false); assert.equal(s.approvals.explain, true); assert.match(s.runDir, /^docs\/flow-runs\//);
    endTurn();
  });

  step('14 the work and its records are committed', () => { bash('git add -A'); assert.equal(git(d, 'add -A').status, 0); bash('git commit -m "add hello"'); assert.equal(git(d, 'commit -qm "add hello"').status, 0); });

  step('15 STATE ship: the branch is pushed, the pull request opened, the label put on', () => {
    const r = STATE('ship'); assert.match(r.out, /Merges when green/, r.out); assert.match(r.out, /develop/);
    assert.equal(git(origin, 'rev-parse -q --verify refs/heads/feat/hello').status, 0, 'the branch is on origin');
    const pr = FAKE.items(GHDIR).find((i) => i.kind === 'pr'); assert.ok(pr, 'a pull request was opened'); assert.equal(pr.base, 'develop'); assert.deepEqual(pr.labels, ['auto-merge']);
    endTurn();
  });

  await step('16 the auto-merge Action merges the labeled, green pull request', async () => {
    const acted = await FAKE.actionMerge(GHDIR, 'develop');
    if (!acted.merged.length) stopAt('the Action did not merge the pull request: ' + acted.said.join('; '));
  });

  const pr = FAKE.items(GHDIR).find((i) => i.kind === 'pr');
  assert.equal(pr.merged, true, 'the pull request is merged'); assert.equal(FAKE.checks(GHDIR), 'success', 'its checks are green');
  const unknown = FAKE.calls(GHDIR).filter((c) => c.unknown); assert.deepEqual(unknown, [], 'every GitHub call the flow made was one the stand-in knows');
  assert.ok(Date.now() - t0 < RUN_MS, 'the run took under 5 minutes');
  process.stderr.write('# no-stops: ' + steps.map(([n, ms]) => n.split(' ')[0] + ':' + ms + 'ms').join(' ') + ' total ' + (Date.now() - t0) + 'ms\n');
});

test('The detector: each kind of stop is caught and named with its step; a quiet answer and a free interview line are not', () => {
  const was = [dir, current]; dir = null; // no flow: the interview's standing line is not let through
  try {
    for (const text of ['🔴 Need you: check the plan', 'NEED YOU: answer the questions page (.flow/questions.html). Paste it here.', 'Type `/flow ok` to approve', 'the user types scope ok', 'it waits for the user (/flow ok)']) {
      current = 'a step'; assert.throws(() => seen({ out: text, err: '' }), (e) => /STOP at step "a step"/.test(e.message), text);
    }
    assert.doesNotThrow(() => seen({ out: 'Nothing waits for the user. Keep going alone.', err: '' }));
    assert.throws(() => step('slow', () => { current = 'x'; stopAt('STALL: the step took 31 s'); }), /STOP at step "x": STALL/);
  } finally { [dir, current] = was; }
});
