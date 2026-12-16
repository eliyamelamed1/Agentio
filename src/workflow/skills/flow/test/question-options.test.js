'use strict';
// T8: every interview option shows what it gives, what it costs, and my pick. Nothing is pre-selected: the user still picks every
// answer, "Take all picks" fills only the unanswered ones, and "your picks" is an answer the turn hook accepts.
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../hooks/test/helper');
const { fs, project, cli, say, state } = H;
const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');
const BUILD = path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js');
const TPL = fs.readFileSync(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'page-template.html'), 'utf8');
const FIRST = 'Pick one option per question, then press Copy my answer.';

const valid = () => ({
  title: 'Lock an account after failed logins',
  readBack: { who: 'People who log in', examples: ['When a user fails 5 times → the account locks', 'When locked → they see the minutes left', 'When 15 minutes pass → login works again'] },
  questions: [
    { key: 'limit', label: 'Limit', question: 'How many failed tries before the lock?', pick: 'five', pickWhy: 'Rarely hit by a typo, still stops guessing.',
      options: [{ id: 'five', title: '5 tries, 15 minutes', gives: 'Few real users locked out.', costs: 'A script gets 5 guesses per 15 minutes.' },
        { id: 'three', title: '3 tries, 30 minutes', gives: 'Fewer guesses for a script.', costs: 'More real users locked out.' }] },
    { key: 'message', label: 'Message', question: 'What does a locked user see?', pick: 'minutes', pickWhy: 'Clear, and the page already says the account exists.',
      options: [{ id: 'minutes', title: 'Try again in N minutes', gives: 'The user knows when to come back.', costs: 'Says the account exists.' },
        { id: 'generic', title: 'Same as a wrong password', gives: 'Hides the lock.', costs: 'The user keeps trying and stays locked.' }] },
  ],
});
/** Builds the questions page in a fresh folder; returns { code, err, html }. */
function build(data) {
  const d = H.project(); fs.mkdirSync(d + '/.flow', { recursive: true }); fs.writeFileSync(d + '/.flow/questions.json', JSON.stringify(data));
  const r = cp.spawnSync(process.execPath, [BUILD, 'questions', '--dir', d], { encoding: 'utf8' });
  const f = d + '/.flow/questions.html';
  return { code: r.status, err: r.stderr, html: fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '' };
}
const refused = (r, ...want) => { assert.equal(r.code, 1, 'built, but should be refused'); assert.match(r.err, /NOT built/); assert.equal(r.html, '', 'no page'); for (const w of want) assert.match(r.err, w); };

test('a valid page builds: Gives you, Costs you, My pick, Take all picks, and the first line says what to do', () => {
  const r = build(valid()); assert.equal(r.code, 0, r.err);
  const page = r.html;
  for (const w of ['Gives you', 'Costs you', 'My pick', 'Take all picks', 'Copy my answer']) assert.ok(page.includes(w), w);
  assert.match(page, new RegExp('var NOTE=' + JSON.stringify(FIRST).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'the first line of the page');
  for (const q of valid().questions) { assert.ok(page.includes(q.pickWhy), 'pickWhy shown: ' + q.key); for (const o of q.options) { assert.ok(page.includes(o.gives), o.id); assert.ok(page.includes(o.costs), o.id); } }
  assert.match(TPL, /<small>Q'\+\(i\+1\)\+'<\/small>/, 'questions are numbered Q1, Q2 ...');
});

test('an option with no costs is refused, naming the question and the option', () => {
  const d = valid(); delete d.questions[1].options[1].costs;
  refused(build(d), /question 2/, /generic/, /costs/);
});
test('an option with no gives is refused, naming the question and the option', () => {
  const d = valid(); delete d.questions[0].options[0].gives;
  refused(build(d), /question 1/, /five/, /gives/);
});
test('a question with no pick, or a pick that is no option id, is refused', () => {
  let d = valid(); delete d.questions[0].pick; refused(build(d), /question 1/, /pick/);
  d = valid(); d.questions[1].pick = 'nope'; refused(build(d), /question 2/, /pick/, /nope/);
  d = valid(); delete d.questions[0].pickWhy; refused(build(d), /question 1/, /pickWhy/);
});
test('too long: gives, costs, why, pickWhy and the question itself have limits', () => {
  let d = valid(); d.questions[0].options[1].gives = 'x'.repeat(141); refused(build(d), /question 1/, /three/, /gives/, /140/);
  d = valid(); d.questions[1].options[0].costs = 'x'.repeat(141); refused(build(d), /question 2/, /minutes/, /costs/, /140/);
  d = valid(); d.questions[1].options[0].why = 'x'.repeat(141); refused(build(d), /question 2/, /minutes/, /why/, /140/);
  d = valid(); d.questions[0].pickWhy = 'x'.repeat(121); refused(build(d), /question 1/, /pickWhy/, /120/);
  d = valid(); d.questions[1].question = 'x'.repeat(161); refused(build(d), /question 2/, /question/, /160/);
  d = valid(); d.questions[0].options[0].why = 'Optional, and short.'; assert.equal(build(d).code, 0, 'why is optional and may stay');
  d = valid(); d.questions[0].options[0].gives = 'x'.repeat(140); d.questions[0].pickWhy = 'y'.repeat(120); d.questions[0].question = 'z'.repeat(160); assert.equal(build(d).code, 0, 'at the limit builds');
});

test('nothing is pre-selected: the page data chooses no option, and an unpicked question is copied as NOT ANSWERED', () => {
  const page = build(valid()).html;
  const qs = JSON.parse(/var QS=(.*);\n/.exec(page)[1]);
  assert.equal(qs.length, 2);
  assert.deepEqual(qs.map((q) => q.p), ['five', 'minutes'], 'the pick is data, shown as a badge');
  assert.match(page, /var A=\{\}/, 'no answer at the start');
  assert.match(TPL, /function qcur\(q\)\{return A\[q\.k\]\|\|''\}/, 'the current answer is only what the user chose, never the pick');
  assert.match(TPL, /'NOT ANSWERED'/);
  // Take all picks fills only the questions still unanswered: an answer the user gave stays.
  assert.match(TPL, /if\(!A\[q\.k\]\)A\[q\.k\]=q\.p/);
});

test('"your picks" as the answer to the questions page is accepted: the agent records every pick in DECISIONS.md', () => {
  for (const words of ['your picks', 'Your picks.', 'Read-back: right · Limit: NOT ANSWERED · your picks for the rest']) {
    const d = project(); cli(d, 'start', 'feature', 'x'); fs.writeFileSync(d + '/.flow/questions.html', '<html>');
    assert.equal(cli(d, 'asked').code, 0);
    const r = say(d, words);
    assert.match(r.out, /pick of every question/, words); assert.match(r.out, /DECISIONS\.md/, words);
    assert.doesNotMatch(r.out, /ask those again/, words);
    assert.equal(state(d).answered, true, words);
  }
  // A plain NOT ANSWERED is still asked again.
  const d = project(); cli(d, 'start', 'feature', 'x'); fs.writeFileSync(d + '/.flow/questions.html', '<html>'); cli(d, 'asked');
  assert.match(say(d, 'Read-back: right · Limit: NOT ANSWERED').out, /NOT ANSWERED/); assert.equal(state(d).answered, false);
});
