'use strict';
// T8, the cases beside the locked interview-pros-cons.test.js: a question told as a short real example ("What happened"), the limits
// of pros and cons, the older gives/costs shape, kit words refused in plain-word fields (and flow.plainWords), the "What was unclear"
// box at the end of the page and its part of the copied line, and how the turn hook passes that part to the agent.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const H = require('../../../hooks/test/helper');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');
const BUILD = path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js'); const B = require(BUILD);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const { englishData } = require('./live-page.js');

const EXAMPLE = 'Yesterday a user typed a wrong password 6 times and was locked out for an hour.';
const page = () => ({
  title: 'Lock an account after failed logins',
  readBack: { who: 'People who log in', examples: ['When a user fails 5 times → the account locks', 'When locked → they see the minutes left', 'When 15 minutes pass → login works again'] },
  questions: [
    { key: 'limit', label: 'Limit', question: 'Next time that happens, what do you want?', example: EXAMPLE, pick: 'five', pickWhy: 'Rarely hit by a typo.',
      options: [{ id: 'five', title: '5 tries', pros: ['Few real users locked out', 'Easy to explain'], cons: ['A script gets 5 guesses'] },
        { id: 'three', title: '3 tries', pros: ['Fewer guesses for a script'], cons: ['More real users locked out'] }] },
    { key: 'message', label: 'Message', question: 'What does a locked user see?', pick: 'minutes', pickWhy: 'Clear.',
      options: [{ id: 'minutes', title: 'Try again in N minutes', gives: 'The user knows when to come back.', costs: 'Says the account exists.' },
        { id: 'generic', title: 'Same as a wrong password', gives: 'Hides the lock.', costs: 'The user keeps trying.' }] },
  ],
});
function build(data, config) {
  const d = H.project(); fs.mkdirSync(d + '/.flow', { recursive: true }); fs.writeFileSync(d + '/.flow/questions.json', JSON.stringify(data));
  if (config) fs.writeFileSync(d + '/agentio.config.json', JSON.stringify(config));
  const r = cp.spawnSync(process.execPath, [BUILD, 'questions', '--dir', d], { encoding: 'utf8' });
  const f = d + '/.flow/questions.html';
  return { code: r.status, err: r.stderr, html: fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '' };
}
const refused = (r, ...want) => { assert.equal(r.code, 1, 'built, but should be refused'); assert.equal(r.html, '', 'no page'); for (const w of want) assert.match(r.err, w); };
/** The page's own data (the `const D = {...}` of its script), and the page's first question as drawn on the server (the current one). */
// (the live look, every page since 18 Dec, holds it as `const D = <lang is he> ? D_HE : {...}`: the English one is the `{...}`)
const dataOf = (html) => englishData(html);

// ---- the page (T7: the new look; the page's data holds each question and option as the page's script draws them) ----
test('a question with an example shows it under the question, in its hint line; only the question that has one', () => {
  const r = build(page()); assert.equal(r.code, 0, r.err);
  const D = dataOf(r.html); assert.equal(D.q[0].hint, EXAMPLE); assert.equal(D.q[1].hint, '', 'the question without an example has no hint');
  const hint = r.html.indexOf('id="qhint"'); assert.ok(hint > r.html.indexOf('id="qtitle"') && r.html.indexOf(EXAMPLE, hint) > hint && r.html.indexOf(EXAMPLE, hint) < r.html.indexOf('id="opts"'), 'the example sits between the question and its options');
  assert.equal(D.q.filter((q) => q.hint).length, 1);
});
test('the two shapes on one page: pros/cons and gives/costs both read "+ ... − ...", the pick is Recommended with its reason', () => {
  const r = build(page()); assert.equal(r.code, 0, r.err);
  const D = dataOf(r.html); const [five, three] = D.q[0].opts; const [minutes, generic] = D.q[1].opts;
  assert.equal(five.d, '+ Few real users locked out; Easy to explain. − A script gets 5 guesses. Rarely hit by a typo.', 'pros and cons, one line each, then why it is the pick');
  assert.equal(three.d, '+ Fewer guesses for a script. − More real users locked out.');
  assert.equal(minutes.d, '+ The user knows when to come back. − Says the account exists. Clear.', 'the older gives/costs read the same way');
  assert.equal(generic.d, '+ Hides the lock. − The user keeps trying.');
  assert.deepEqual([five.rec, three.rec, minutes.rec, generic.rec], [true, false, true, false], 'the pick is marked'); assert.match(r.html, /<span class="rec">Recommended<\/span>/);
});

// ---- the builder ----
test('limits: 3 pros or cons of 90 characters, an example of 200', () => {
  let d = page(); d.questions[0].options[0].pros = ['a', 'b', 'c', 'd']; refused(build(d), /question 1, option "five": pros/, /3/);
  d = page(); d.questions[0].options[1].cons = ['x'.repeat(91)]; refused(build(d), /question 1, option "three": cons/, /90/);
  d = page(); d.questions[0].options[1].cons = []; refused(build(d), /question 1, option "three": cons/);
  d = page(); d.questions[0].example = 'x'.repeat(201); refused(build(d), /question 1: example/, /200/);
  d = page(); d.questions[0].options[0].pros = ['p'.repeat(90), 'q', 'r']; d.questions[0].options[0].cons = ['c'.repeat(90), 'd', 'e']; d.questions[0].example = 'e'.repeat(200);
  assert.equal(build(d).code, 0, 'at the limits it builds');
});
test('an option with neither shape, or with both, is refused naming the question and the option', () => {
  let d = page(); d.questions[0].options[0] = { id: 'five', title: '5 tries' }; refused(build(d), /question 1, option "five": .*pros.*cons/);
  d = page(); Object.assign(d.questions[1].options[0], { pros: ['Clear'], cons: ['Long'] }); refused(build(d), /question 2, option "minutes": .*either/);
  d = page(); delete d.questions[0].options[0].pros; refused(build(d), /question 1, option "five": pros /);
});
test('a question label "Unclear" is refused: that part of the copied line is the feedback box', () => {
  for (const l of ['Unclear', 'unclear']) { const d = page(); d.questions[1].label = l; refused(build(d), /question 2: label/, /Unclear/i); }
});

const KIT = ['read-back', 'readback', 'guard', 'seal', 'replan', 'hook', 'kit', 'plan file', 'tasks.json', 'plan.json', 'locked test', 'red test', 'stop hook'];
const FIELDS = {
  question: (d, w) => { d.questions[0].question = 'What should the ' + w + ' do?'; },
  example: (d, w) => { d.questions[0].example = 'Yesterday the ' + w + ' stopped me.'; },
  label: (d, w) => { d.questions[0].label = 'The ' + w; },
  title: (d, w) => { d.questions[0].options[0].title = 'Keep the ' + w; },
  pros: (d, w) => { d.questions[0].options[0].pros[1] = 'Uses the ' + w; },
  cons: (d, w) => { d.questions[0].options[1].cons[0] = 'Needs a ' + w + ' first'; },
  gives: (d, w) => { d.questions[1].options[0].gives = 'The ' + w + ' is quiet.'; },
  costs: (d, w) => { d.questions[1].options[1].costs = 'The ' + w + ' is loud.'; },
  pickWhy: (d, w) => { d.questions[1].pickWhy = 'The ' + w + ' agrees.'; },
};
test('kit words are refused in every plain-word field, naming the field and the word', () => {
  for (const w of KIT) for (const [f, put] of Object.entries(FIELDS)) {
    const d = page(); put(d, w); const p = B.validate('questions', d).join('\n');
    assert.match(p, new RegExp('\\b' + f + ' uses "' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '": say it in plain words', 'i'), f + ' / ' + w + '\n' + p);
  }
  for (const w of ['Hooks', 'GUARD', 'Read-Back']) { const d = page(); FIELDS.question(d, w); assert.ok(B.validate('questions', d).length, w + ': any case, and a plural'); }
  const d = page(); d.questions[0].question = 'Then run STATE next?'; assert.match(B.validate('questions', d).join('\n'), /question uses "STATE": say it in plain words/);
});
test('whole words only: kitchen, hooked, the state of an order, a guardian are plain words', () => {
  const d = page(); d.questions[0].question = 'Is the kitchen hooked to the guardian, and what state is the order in?';
  d.questions[0].options[0].pros[0] = 'A kitbag and a sealant'; assert.deepEqual(B.validate('questions', d), []);
  assert.equal(build(d).code, 0);
});
test('a project adds its own words with flow.plainWords', () => {
  const d = page(); d.questions[0].options[1].pros[0] = 'Fits the next sprint';
  assert.equal(build(d).code, 0, 'a plain word without the setting');
  refused(build(d, { flow: { plainWords: ['sprint'] } }), /question 1, option "three": pros uses "sprint": say it in plain words/);
});
test('the page\'s own words are plain: the left column is "Understand" with the Who line, and the page never says "read-back"', () => {
  const r = build(page()); assert.equal(r.code, 0, r.err);
  assert.match(r.html, />Understand</); assert.ok(r.html.includes('People who log in'), 'the who line');
  const visible = r.html.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<script>[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(visible, /read-back|readback|This is what I understood/i, 'the words the user did not understand stay off the page');
});

// ---- the "What was unclear" box: replaced by the page marks (flow page unclear: ...), which the same hook path keeps; since the phone
// layout B (owner, 18 Dec) the marks are typed in the chat only, the page shows no line to copy ----
test('every questions page carries no marks and no "unclear:" line to copy; the buttons that send the answer stay', () => {
  const r = build(page()); assert.equal(r.code, 0, r.err);
  assert.doesNotMatch(r.html, /<code>flow page unclear:<\/code>|id="marks"/); assert.ok(r.html.includes('id="auto"'));
  assert.doesNotMatch(r.html, /id="unclear"/, 'the old box is gone: one way to say what was unclear');
});

// ---- the turn hook ----
const ask = () => { const d = H.project(); H.cli(d, 'start', 'feature', 'x'); fs.writeFileSync(d + '/.flow/questions.html', '<html>'); assert.equal(H.cli(d, 'asked').code, 0); return d; };
const LINE = (t) => '[flow] The user said what was unclear on the interview page: ' + t + '. Write it to .flow/DECISIONS.md under "Interview feedback", and fix the page before asking again.';
test('the hook passes the Unclear part to the agent as one line, and the answers still count', () => {
  const d = ask(); const r = H.say(d, 'Read-back: right · Limit: 5 tries · Message: Try again in N minutes · Unclear: the word lock was odd');
  assert.ok(r.out.includes(LINE('the word lock was odd')), r.out);
  assert.equal(H.state(d).answered, true); assert.match(r.out, /The user answered the questions/);
});
test('the Unclear part is never an answer: not "your picks", and its own NOT ANSWERED does not count', () => {
  let d = ask(); let r = H.say(d, 'Read-back: right · Limit: NOT ANSWERED · Unclear: your picks');
  assert.equal(H.state(d).answered, false, 'still asked'); assert.match(r.out, /NOT ANSWERED/); assert.ok(r.out.includes(LINE('your picks')), r.out);
  d = ask(); r = H.say(d, 'Read-back: right · Limit: 5 tries · Unclear: NOT ANSWERED looked like an error');
  assert.equal(H.state(d).answered, true, 'the box text is not a question left open'); assert.doesNotMatch(r.out, /ask those again/);
  d = ask(); r = H.say(d, 'Read-back: right · Limit: 5 tries'); assert.doesNotMatch(r.out, /was unclear/, 'no box text, no line');
});

// ---- the texts ----
test('the skills say it: a real example, advantages and disadvantages, plain words, the unclear box to DECISIONS.md', () => {
  const s = read('src/workflow/skills/flow/SKILL.md'); for (const w of [/real example/i, /pros/, /cons/, /plain words/i, /What was unclear/, /Interview feedback/]) assert.match(s, w, 'flow/SKILL.md ' + w);
  const p = read('src/workflow/skills/flow/pages.md'); for (const w of ['"example"', '"pros"', '"cons"', 'What happened', 'Advantages', 'Disadvantages', 'flow.plainWords', 'Unclear']) assert.ok(p.includes(w), 'flow/pages.md ' + w);
  for (const f of ['src/workflow/skills/flow-chat/SKILL.md', 'src/workflow/skills/flow-chat/pages.md']) { const t = read(f); for (const w of [/pros/, /cons/, /example/]) assert.match(t, w, f + ' ' + w); }
});
