'use strict';
// Answers shape (issue 125, flow 2): at the questions stop a typed message is the answers when it is the page's copied text or a
// hand-typed reply (any language). A plain question (it ends in "?" and names no question or option of the page) is just a message:
// it is named to the agent in one line and the stop stays.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs');
const H = require('./helper');

const page = (d) => fs.writeFileSync(d + '/.flow/questions.json', JSON.stringify({
  title: 't', readBack: { who: 'x', examples: ['a'] },
  questions: [{ key: 'scope', label: 'Scope', question: 'How wide?', options: [{ id: 'fail', title: 'Narrow' }, { id: 'list', title: 'Wide' }] }],
}));
const at = () => { const d = H.project(); H.at(d, 'questions', { asked: true, answered: false }); page(d); return d; };

test('Answers shape: when a plain question arrives at the questions stop, should not record answers and should keep the stop', () => {
  // A hidden option id or key ("fail", "list") inside a word or as a word is no name the page shows (review round 1).
  for (const q of ['what does this cost?', 'how long will it take ?', '\u05de\u05d4 \u05d6\u05d4?', 'why did the last run fail?', 'is the list ready?', 'how narrowly is it scoped?']) {
    const d = at(); const r = H.say(d, q);
    assert.equal(H.state(d).answered, false, q + '\n' + r.out);
    assert.match(r.out, /not the answers/i, 'named to the agent in one line');
  }
});

test('Answers shape: when a typed question names an option the page shows in Hebrew or in a follow-up, should record the answers (review round 2)', () => {
  const shown = (d) => fs.writeFileSync(d + '/.flow/questions.json', JSON.stringify({
    title: 't', readBack: { who: 'x', examples: ['a'] },
    questions: [{ key: 'scope', label: 'Scope', question: 'How wide?', options: [{ id: 'n', title: 'Narrow' }, { id: 'w', title: 'Wide' }] }],
    followUps: [{ key: 'speed', label: 'Speed', question: 'How fast?', options: [{ id: 'f', title: 'Fast' }, { id: 's', title: 'Slow' }] }],
    he: { questions: [{ label: '\u05d4\u05d9\u05e7\u05e3', options: [{ title: '\u05e6\u05e8' }, { title: '\u05e8\u05d7\u05d1' }] }] },
  }));
  for (const a of ['\u05e6\u05e8 \u05d1\u05d1\u05e7\u05e9\u05d4?', 'Fast, is that ok?']) {
    const d = H.project(); H.at(d, 'questions', { asked: true, answered: false }); shown(d);
    const r = H.say(d, a); assert.equal(H.state(d).answered, true, a + '\n' + r.out);
  }
});

test('Answers shape: when a hand-typed reply or the page\'s copied text arrives, should record the answers', () => {
  for (const a of ['Read-back: right · Scope: Narrow', 'narrow one please', '\u05e8\u05d7\u05d1', 'Narrow?', 'is Wide better? take it']) {
    const d = at(); const r = H.say(d, a);
    assert.equal(H.state(d).answered, true, a + '\n' + r.out);
  }
});
