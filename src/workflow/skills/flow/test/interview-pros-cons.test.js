'use strict';
// T8 (locked, kept small): an interview option shows its advantages and disadvantages as two short lists, and an option with
// advantages but no disadvantages is refused. Every other case is in interview-pros-cons-more.test.js.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const H = require('../../../hooks/test/helper');
const BUILD = path.join(__dirname, '..', 'build-page.js');

const page = () => ({
  title: 'Lock an account after failed logins',
  readBack: { who: 'People who log in', examples: ['When a user fails 5 times → the account locks', 'When locked → they see the minutes left', 'When 15 minutes pass → login works again'] },
  questions: [{ key: 'limit', label: 'Limit', question: 'How many failed tries before the lock?', pick: 'five', pickWhy: 'Rarely hit by a typo.',
    options: [{ id: 'five', title: '5 tries', pros: ['Few real users locked out', 'Easy to explain'], cons: ['A script gets 5 guesses'] },
      { id: 'three', title: '3 tries', pros: ['Fewer guesses for a script'], cons: ['More real users locked out'] }] }],
});
function build(data) {
  const d = H.project(); fs.mkdirSync(d + '/.flow', { recursive: true }); fs.writeFileSync(d + '/.flow/questions.json', JSON.stringify(data));
  const r = cp.spawnSync(process.execPath, [BUILD, 'questions', '--dir', d], { encoding: 'utf8' });
  const f = d + '/.flow/questions.html';
  return { code: r.status, err: r.stderr, html: fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '' };
}

test('an option with pros and cons builds, and the page shows every line (T7: the new look reads them as one "+ ... − ..." line per option)', () => {
  const r = build(page()); assert.equal(r.code, 0, r.err);
  assert.ok(r.html.includes('+ Few real users locked out; Easy to explain. − A script gets 5 guesses.'), 'one line: the advantages after +, the disadvantages after −');
  for (const w of ['Few real users locked out', 'Easy to explain', 'A script gets 5 guesses', 'Fewer guesses for a script', 'More real users locked out']) assert.ok(r.html.includes(w), w);
});

test('an option with pros but no cons is refused, naming the question and the option', () => {
  const d = page(); delete d.questions[0].options[1].cons;
  const r = build(d); assert.equal(r.code, 1, 'built, but should be refused'); assert.equal(r.html, '', 'no page');
  assert.match(r.err, /question 1, option "three": cons /);
  assert.doesNotMatch(r.err, /option "five"/, 'the option with both lists is fine');
});
