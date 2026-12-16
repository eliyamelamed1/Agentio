'use strict';
// T8, the cases beside the locked interview-pros-cons.test.js: a question told as a short real example ("What happened"), the limits
// of pros and cons, the older gives/costs shape, kit words refused in plain-word fields (and flow.plainWords), the "What was unclear"
// box at the end of the page and its part of the copied line, and how the turn hook passes that part to the agent.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const cp = require('child_process'); const vm = require('vm');
const H = require('../../../hooks/test/helper');
const ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');
const BUILD = path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'build-page.js'); const B = require(BUILD);
const TPL = fs.readFileSync(path.join(ROOT, 'src', 'workflow', 'skills', 'flow', 'page-template.html'), 'utf8');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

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
/** Runs the page's script against a small stand-in DOM (as workflow/skills/flow/test/review-fixes.test.js does): { ctx, el(id) }. */
function open(html) {
  const script = /<script>([\s\S]*)<\/script>/.exec(html)[1];
  const els = {};
  const el = (id) => els[id] || (els[id] = { id, textContent: '', innerHTML: '', className: '', value: '', style: { display: '', setProperty() {} }, dataset: {}, attrs: {}, listeners: {},
    addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }, setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; },
    querySelectorAll() { return []; }, querySelector() { return null; }, focus() {} });
  const document = { getElementById: el, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, documentElement: { getAttribute: () => null, style: { setProperty() {} } } };
  const ctx = { document, window: { innerWidth: 390 }, localStorage: { getItem: () => null, setItem() {} }, MutationObserver: class { observe() {} }, navigator: {} };
  vm.createContext(ctx); vm.runInContext(script, ctx);
  return { ctx, el };
}

// ---- the page ----
test('a question with an example shows it under "What happened", above the question', () => {
  const r = build(page()); assert.equal(r.code, 0, r.err);
  const qs = open(r.html).el('qs').innerHTML;
  const at = qs.indexOf('What happened'); assert.ok(at >= 0, 'the label');
  assert.ok(qs.indexOf(EXAMPLE) > at, 'the example after its label'); assert.ok(qs.indexOf('Next time that happens') > qs.indexOf(EXAMPLE), 'the question after the example');
  assert.equal((qs.match(/What happened/g) || []).length, 1, 'only the question that has one');
});
test('the two shapes on one page: pros/cons as two lists, gives/costs as today', () => {
  const r = build(page()); assert.equal(r.code, 0, r.err);
  const qs = open(r.html).el('qs').innerHTML;
  const q1 = qs.slice(0, qs.indexOf('What does a locked user see?')); const q2 = qs.slice(qs.indexOf('What does a locked user see?'));
  assert.match(q1, /Advantages/); assert.match(q1, /Disadvantages/); assert.doesNotMatch(q1, /Gives you|Costs you/);
  for (const w of ['Few real users locked out', 'Easy to explain', 'A script gets 5 guesses']) assert.match(q1, new RegExp('>' + w + '<'), 'one line each: ' + w);
  assert.match(q2, /Gives you:/); assert.match(q2, /Costs you:/); assert.doesNotMatch(q2, /Advantages|Disadvantages/);
  assert.match(qs, /My pick/);
});
test('the lists use the green and red tokens of DESIGN.md, never a literal colour', () => {
  assert.match(TPL, /\.pl\.ok[^{]*\{[^}]*var\(--ok\)/); assert.match(TPL, /\.pl\.no[^{]*\{[^}]*var\(--no\)/);
  const design = read('src/workflow/skills/flow/DESIGN.md'); const tokens = new Set([...design.matchAll(/"(#[0-9a-fA-F]{6})"/g)].map((m) => m[1].toLowerCase()));
  const hex = (TPL.match(/#[0-9a-fA-F]{6}\b/g) || []).map((h) => h.toLowerCase());
  assert.deepEqual([...new Set(hex.filter((h) => !tokens.has(h)))], []);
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
test('the page\'s own words are plain: the read-back block is "What I understood" with Right and Fix it', () => {
  const r = build(page()); const rb = open(r.html).el('rb').innerHTML;
  assert.match(rb, /<h2>What I understood<\/h2>/); assert.match(rb, /<b>Right<\/b>/); assert.match(rb, /<b>Fix it<\/b>/);
  assert.doesNotMatch(TPL, /This is what I understood/);
  const ans = /var ANS=(.*);\n/.exec(r.html)[1]; assert.doesNotMatch(ans, /read-back/i, 'the line under the title');
});

// ---- the "What was unclear" box ----
test('every questions page ends with the "What was unclear" box, before the answer bar', () => {
  const r = build(page()); assert.equal(r.code, 0, r.err);
  assert.match(r.html, /<label for="unclear">What was unclear on this page\? \(optional\)<\/label>/);
  assert.match(r.html, /<textarea[^>]*id="unclear"/);
  assert.ok(TPL.indexOf('<div id="qs"></div>') < TPL.indexOf('id="unclear"') && TPL.indexOf('id="unclear"') < TPL.indexOf('<div class="out">'), 'after the last question, above the bar');
});
test('its text is the last part of the copied line, " · Unclear: ...", on one line; empty, there is no part', () => {
  const p = open(build(page()).html); const box = p.el('unclear'); const type = (v) => { box.value = v; box.listeners.input.forEach((f) => f.call(box)); return p.el('ans').textContent; };
  assert.doesNotMatch(p.el('ans').textContent, /Unclear/);
  assert.match(type('The "steps" line\nwas · too long'), / · Unclear: The 'steps' line was, too long$/);
  assert.match(p.el('ans').textContent, /^Read-back: NOT ANSWERED · Limit: NOT ANSWERED · Message: NOT ANSWERED · Unclear: /);
  assert.doesNotMatch(type('   \n '), /Unclear/, 'blank: no part');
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
