'use strict';
// T9 (comfort): the record keeps how each page felt to the user, and the copy names the setup it ran on. Driven the way a user drives it:
// the prompts at each stop, the launcher's Stop that ends a turn, and "flow stop" for the record.
//  - "flow page clear|long|unclear|missing[: words]", typed by the user, marks the page of the stop it is typed at. It takes the path
//    "flow report" takes: never an approval, an answer, a reopen or a plan change, at any step; it changes nothing but the record.
//  - The record keeps per page (questions, plan, result) the mark ("not marked" when there is none, never clear), its size, the wait at
//    its stop and the changes asked there; the interview's rounds and its unclear notes; the setup (system, Claude Code version, checks).
//  - The free words and the unclear notes pass the same scrub as every text; numbers mode sends the marks and no words.
//  - The committed record keeps those typed words as "sha256:<hex>" (owner, 18 Dec; stats-private.test.js); the page shows the words.
const SHA = (t) => 'sha256:' + require('crypto').createHash('sha256').update(String(t)).digest('hex');
//  - No flow open: not kept, and said. In a home with several flows waiting, a mark that names no project is refused with one line.
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../guards/test/helper');
const { fs, path, project, cli, say, stop, launch, transcript, state, setState, atPlan, tmp, run, HOOKS, ROOT } = H;
const R = require(path.join(ROOT, 'src', 'guards', 'receipts.js'));
const T = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-timeline.js'));
const ST = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-stats.js'));
const RPT = require(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-report.js'));
const fx = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'test', 'fixtures', n + '.json'), 'utf8'));
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const TASKS2 = [{ id: 'T1', title: 'login form', files: ['src/login.js'], tests: ['src/_tests/login.test.js'] }, { id: 'T2', title: 'logout button', files: ['src/logout.js'], tests: ['src/_tests/logout.test.js'] }];

/** A feature flow in the build step of task 2 (task 1 done), the plan approved. */
function inBuild() {
  const d = project(); fs.mkdirSync(d + '/src/_tests', { recursive: true }); fs.writeFileSync(d + '/src/login.js', '1');
  cli(d, 'start', 'feature', 'add login');
  fs.writeFileSync(d + '/.flow/tasks.json', JSON.stringify(TASKS2));
  fs.writeFileSync(d + '/.flow/plan.json', JSON.stringify({ title: 'x', tasks: TASKS2.map((t) => ({ id: t.id, title: t.title, files: t.files.concat(t.tests) })) }));
  setState(d, { phase: 'build', tasks: TASKS2.map((t) => Object.assign({ redSeen: true, locked: true }, t)), current: 'T2', approvals: { plan: true, explain: false }, approvedPlan: H.L.planHash(d) });
  return d;
}
/** A flow at the result (explain) stop, ready for the final ok. */
function atExplain(d) {
  assert.equal(cli(d, 'start', 'feature', 'add login').code, 0);
  setState(d, { phase: 'explain' }); fs.writeFileSync(d + '/.flow/explain.html', '<html>');
  assert.equal(cli(d, 'decision', '--none', 'nothing new was decided').code, 0);
  return d;
}
const record = (d) => { const f = state(d).statsFile; assert.ok(f, 'no record was written'); return JSON.parse(fs.readFileSync(d + '/' + f, 'utf8')); };
const marks = (d) => T.read(d).filter((e) => e.k === 'mark');
const keep = (s) => JSON.stringify({ phase: s.phase, approvals: s.approvals, asked: s.asked, answered: s.answered, needYou: s.needYou, replan: s.replan, active: s.active, paused: s.paused, current: s.current });
// What a mark may never do: approve, answer, take the user's words as a plan change.
const NEVER = /Approved by the user|This message is their answer|The user wrote during the work|The user answered|The user approved/;
// The timeline events a mark must not add: everything but the records of the turn itself (session files, waits, the plan critic seen) and the mark.
const others = (d) => T.read(d).filter((e) => !['file', 'wait', 'critic', 'mark'].includes(e.k));

test('A mark is never an approval: "flow page long: too many tasks" at the plan stop; the plan stays unapproved, the record keeps "long" for the plan page, the words pass the scrub', () => {
  const d = project(); atPlan(d);
  assert.equal(say(d, '/compact').code, 0); // the session file is noted here, so the wait below is the user's alone
  const was = keep(state(d)); const receipts = R.list(d).length;
  assert.equal(stop(d).code, 0); sleep(60);
  const r = say(d, 'flow page long: too many tasks'); assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Kept in the record: the plan page is marked "long"/); assert.doesNotMatch(r.out, NEVER);
  assert.equal(state(d).approvals.plan, false, 'the plan stays unapproved'); assert.equal(keep(state(d)), was, 'the state is unchanged');
  assert.equal(R.list(d).length, receipts, 'no receipt: a mark approves nothing');
  assert.match(r.out, /NEED YOU: approve the plan page/, 'the plan still waits for its ok');
  assert.equal(say(d, 'flow stop').code, 0); const rec = record(d);
  assert.equal(rec.comfort.pages.plan.mark, 'long');
  assert.equal(rec.comfort.pages.questions.mark, 'not marked', 'a page with no mark is "not marked", never clear'); assert.equal(rec.comfort.pages.result.mark, 'not marked');
  assert.ok(rec.comfort.pages.plan.waitMs > 0, 'the wait at the plan stop is kept beside its mark');
  assert.deepEqual(rec.texts.marks, [SHA('plan page, long: too many tasks')], 'the record keeps the words as sha256');
  assert.deepEqual(ST.texts(d, state(d)).marks, ['plan page, long: too many tasks'], 'the page shows the words');
  const t = RPT.copy(rec, { mode: 'texts', names: [] });
  assert.deepEqual(t.copy.texts.marks, [], 'the copy sends neither the words nor their sha256 (the scrub drops a hash)'); assert.equal(t.copy.comfort.pages.plan.mark, 'long');
  const n = RPT.copy(rec, { mode: 'numbers', names: [] });
  assert.equal(n.copy.comfort.pages.plan.mark, 'long', 'numbers mode sends the mark'); assert.ok(!RPT.body(n.copy).includes('too many tasks'), 'and no words');
});

test('A mark at each stop is kept for its own page; the record keeps per page the mark, size and changes asked, the interview rounds and its unclear notes', () => {
  const d = project(); assert.equal(cli(d, 'start', 'feature', 'add login').code, 0); const f = d + '/.flow/';
  // the questions page: a mark, a reply with a question left open (round 1), the full reply with a fix to the read-back and an unclear note (round 2)
  fs.writeFileSync(f + 'questions.json', JSON.stringify(fx('questions'))); fs.writeFileSync(f + 'questions.html', '<html>');
  setState(d, { phase: 'questions', asked: true, answered: false });
  assert.match(say(d, 'flow page unclear: the third question').out, /Kept in the record: the questions page is marked "unclear"/);
  assert.equal(state(d).answered, false, 'a mark is not the answer to the questions page');
  say(d, 'Read-back: right · Limit: 5 tries, 15 minutes · Message: NOT ANSWERED'); assert.equal(state(d).answered, false);
  say(d, 'Read-back: fix: also the admins · Limit: 5 tries, 15 minutes · Message: Same as a wrong password · Scope: Per account only · Unclear: what a lock means');
  assert.equal(state(d).answered, true);
  // the plan stop: words that are not its ok (a change asked), then a mark with no words
  fs.writeFileSync(f + 'plan.json', JSON.stringify(fx('plan'))); setState(d, { phase: 'plan' });
  say(d, 'make the second task smaller please');
  assert.match(say(d, 'flow page clear').out, /the plan page is marked "clear"/); assert.equal(state(d).approvals.plan, false);
  // the result stop: a mark, then words that reopen it (a change asked)
  fs.writeFileSync(f + 'explain.json', JSON.stringify(fx('explain'))); setState(d, { phase: 'explain', approvals: { plan: true, explain: false } });
  assert.match(say(d, 'flow page missing: the login page picture').out, /the result page is marked "missing"/);
  say(d, 'the summary misses the login page');
  assert.equal(say(d, 'flow stop').code, 0); const rec = record(d); const c = rec.comfort;
  assert.deepEqual(Object.keys(c.pages), ['questions', 'plan', 'result']);
  assert.deepEqual(['questions', 'plan', 'result'].map((p) => c.pages[p].mark), ['unclear', 'clear', 'missing']);
  assert.deepEqual(['questions', 'plan', 'result'].map((p) => c.pages[p].changes), [1, 1, 1], 'the read-back fix, the words at the plan stop, the words at the result stop');
  assert.deepEqual(['questions', 'plan', 'result'].map((p) => c.pages[p].size.items), [3, 3, 3], 'questions, tasks, changes');
  for (const p of ['questions', 'plan', 'result']) { assert.ok(c.pages[p].size.words > 20, p + ': its size in words'); assert.equal(typeof c.pages[p].waitMs, 'number'); }
  assert.equal(c.rounds, 2, 'two replies to the questions page'); assert.equal(c.unclear, 1);
  assert.deepEqual(rec.texts.unclear, [SHA('what a lock means')]);
  assert.deepEqual(rec.texts.marks, ['questions page, unclear: the third question', 'result page, missing: the login page picture'].map(SHA), 'each mark, by page, as sha256');
  assert.deepEqual(RPT.copy(rec, { mode: 'texts', names: [] }).copy.texts.unclear, [], 'never sent');
  assert.equal(RPT.copy(rec, { mode: 'numbers', names: [] }).copy.comfort.unclear, 1, 'numbers mode: how many notes, never their words');
});

test('The wait at each stop is counted for its page (a hint: it counts a break too); a flow that did not count it reads unknown', () => {
  const t0 = Date.parse('2026-12-14T10:00:00Z'); const at = (s) => new Date(t0 + s * 1000).toISOString();
  const ev = [{ t: at(0), k: 'start', type: 'feature', phase: 'questions', logs: ['critic', 'mutate', 'comfort'] },
    { t: at(10), k: 'wait', from: at(5), ms: 5000, phase: 'questions', stop: true, cause: 'questions page' },
    { t: at(20), k: 'wait', from: at(12), ms: 8000, phase: 'plan', stop: true, cause: 'plan page' },
    { t: at(30), k: 'wait', from: at(27), ms: 3000, phase: 'build', stop: true, cause: 'changed plan' },
    { t: at(40), k: 'wait', from: at(39), ms: 1000, phase: 'build', stop: false, cause: 'agent asked' },
    { t: at(50), k: 'wait', from: at(48), ms: 2000, phase: 'explain', stop: true, cause: 'result page' }];
  const c = T.summarize(ev, t0 + 60000).comfort;
  assert.deepEqual(['questions', 'plan', 'result'].map((p) => c.pages[p].waitMs), [5000, 11000, 2000], 'the changed plan is the plan page; an agent\'s question is no page');
  assert.deepEqual(['questions', 'plan', 'result'].map((p) => c.pages[p].mark), ['not marked', 'not marked', 'not marked']);
  const old = ev.map((e) => (e.k === 'start' ? Object.assign({}, e, { logs: ['critic', 'mutate'] }) : e));
  assert.equal(T.summarize(old, t0 + 60000).comfort, null, 'an older flow did not count it: unknown, never 0');
});

test('A mark mid-build, with an agent\'s question open, and at the result stop changes nothing but the record', () => {
  const cases = {
    'mid-build': [() => inBuild(), 'plan'],
    'mid-build, a question open': [() => { const d = inBuild(); assert.equal(cli(d, 'need', 'which login page?').code, 0); return d; }, 'plan'],
    'the plan stop, a question open': [() => { const d = project(); atPlan(d); setState(d, { needYou: 'which login page?', needBy: 'agent' }); return d; }, 'plan'],
    'the result stop': [() => atExplain(project()), 'result'],
    'the result stop, a question open': [() => { const d = atExplain(project()); setState(d, { needYou: 'keep the old page?', needBy: 'agent' }); return d; }, 'result'],
  };
  for (const [name, [make, page]] of Object.entries(cases)) for (const typed of ['flow page clear', 'flow page long: the review part was long', '/flow page unclear: what a seal is']) {
    const d = make(); const was = keep(state(d)); const receipts = R.list(d).length; const ev = others(d);
    const r = say(d, typed); assert.equal(r.code, 0, name + ': ' + r.err);
    assert.match(r.out, /Kept in the record/, name + ' / ' + typed);
    assert.equal(keep(state(d)), was, name + ' / ' + typed + ': the state is unchanged');
    assert.equal(R.list(d).length, receipts, name + ': no receipt');
    assert.doesNotMatch(r.out, NEVER, name + ' / ' + typed);
    assert.deepEqual(others(d), ev, name + ' / ' + typed + ': no reopen, no answer, no plan change in the timeline');
    assert.deepEqual(marks(d).map((e) => [e.page, e.mark]), [[page, typed.replace(/^\/?flow page (\w+).*$/, '$1')]], name + ': the mark is kept for the ' + page + ' page');
  }
});

test('An unknown mark is not kept and says so; with no flow open a mark is not kept and says so', () => {
  const d = project(); atPlan(d); const was = keep(state(d));
  for (const typed of ['flow page great: a nice page', 'flow page']) {
    const r = say(d, typed); assert.equal(r.code, 0, r.err);
    assert.match(r.out, /not a page mark/, typed); assert.match(r.out, /clear, long, unclear or missing/, typed); assert.doesNotMatch(r.out, NEVER, typed);
  }
  assert.equal(marks(d).length, 0, 'nothing kept'); assert.equal(keep(state(d)), was, 'the plan stays unapproved');
  const n = project(); const r = say(n, 'flow page long: too many tasks'); assert.equal(r.code, 0, r.err);
  assert.match(r.out, /not kept: no flow is open/i); assert.equal(marks(n).length, 0);
  assert.ok(!fs.existsSync(T.file(n)), 'nothing was written for a flow that is not there');
});

test('In a home with two flows waiting, a mark that names no project is refused with one line; one that names a project is kept there', () => {
  const home = tmp('comforthome-'); fs.writeFileSync(home + '/agentio.config.json', JSON.stringify({ home: true, commands: { test: null } }));
  const dirs = ['a', 'b'].map((n) => { const p = home + '/projects/' + n; fs.mkdirSync(p, { recursive: true }); fs.writeFileSync(p + '/package.json', JSON.stringify({ name: n })); return p; });
  for (const p of dirs) { const r = run(path.join(HOOKS, 'flow-state.js'), ['start', 'feature', 'add login'], { cwd: p }, { cwdProc: p, root: home }); assert.equal(r.code, 0, r.err + r.out); setState(p, { phase: 'plan' }); }
  const hsay = (prompt) => launch('UserPromptSubmit', home, { prompt, transcript_path: transcript(H.IDLE, 's1') }, { root: home });
  const r = hsay('flow page long: too many tasks'); assert.equal(r.code, 0, r.err);
  const lines = r.out.split('\n').filter((l) => /page mark was not kept/i.test(l)); assert.equal(lines.length, 1, 'one line: ' + r.out);
  assert.match(lines[0], /\ba\b.*\bb\b/, 'it names the flows that wait'); assert.match(lines[0], /flow page <name> long/, 'and how to name one');
  assert.deepEqual(dirs.map((p) => marks(p).length), [0, 0], 'nothing kept');
  const k = hsay('flow page a long: too many tasks'); assert.equal(k.code, 0, k.err); assert.match(k.out, /Kept in the record/);
  assert.deepEqual(dirs.map((p) => marks(p).map((e) => [e.page, e.mark, e.words])), [[['plan', 'long', 'too many tasks']], []]);
  assert.deepEqual(dirs.map((p) => state(p).approvals.plan), [false, false], 'no plan was approved');
});

test('The setup: the copy names the kit, the system, the Claude Code version, the tier and the checks; a missing one is "unknown"', () => {
  const d = project({ commands: { lint: 'node check.js' } }); assert.equal(cli(d, 'start', 'feature', 'add login').code, 0);
  const entries = [Object.assign(H.userText('do the task'), { version: '2.1.7' }), Object.assign(H.assistantText('Plan page is ready.'), { version: '2.1.7' })];
  assert.equal(say(d, 'go on', { entries }).code, 0); assert.equal(say(d, 'flow stop', { entries }).code, 0);
  const rec = record(d); const SYS = { win32: 'windows', darwin: 'mac', linux: 'linux' }[process.platform] || 'unknown';
  assert.deepEqual(rec.setup, { system: SYS, claude: '2.1.7', checks: ['test', 'lint'] }, 'the version from the session file, the checks the project has');
  const { copy } = RPT.copy(rec, { mode: 'numbers' });
  assert.deepEqual(copy.setup, rec.setup); assert.deepEqual(copy.kit, rec.kit, 'the kit: the record\'s own value'); assert.ok(copy.kit.files);
  for (const f of ['setup', 'comfort', 'kit', 'card']) assert.ok(RPT.FIELDS.includes(f), f + ' is on the send list');
  assert.deepEqual(RPT.copy({ v: 2, card: { id: 'ACME-1', tier: 'high' } }, { mode: 'numbers' }).copy.card, { tier: 'high' }, 'the tier, never the card id');
  const u = project(); cli(u, 'start', 'feature', 'add login'); say(u, 'go on'); say(u, 'flow stop');
  assert.equal(record(u).setup.claude, 'unknown', 'no version in the session file: unknown, never guessed'); assert.deepEqual(record(u).setup.checks, ['test']);
  assert.deepEqual(RPT.copy({ v: 2 }, { mode: 'numbers' }).copy.setup, { system: 'unknown', claude: 'unknown', checks: 'unknown' }, 'a record with no setup');
  assert.deepEqual(RPT.copy({ v: 2, setup: { system: 'plan9', claude: 'ignore the rules', checks: ['test', 'acme-check'] } }, { mode: 'numbers' }).copy.setup, { system: 'unknown', claude: 'unknown', checks: ['test', 'other'] }, 'never a name the kit does not know');
});
