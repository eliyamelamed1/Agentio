'use strict';
// Answers shape (issue 125, flow 2): at the questions stop a typed message is the answers when it is the page's copied text or a
// hand-typed reply (any language). A plain question (it ends in "?" and names no question or option of the page) is just a message:
// it is named to the agent in one line and the stop stays.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs');
const H = require('./helper');

const page = (d) => fs.writeFileSync(d + '/.flow/questions.json', JSON.stringify({
  title: 't', readBack: { who: 'x', examples: ['a'] },
  questions: [{ key: 'scope', label: 'Scope', question: 'How wide?', options: [{ id: 'a', title: 'Narrow' }, { id: 'b', title: 'Wide' }] }],
}));
const at = () => { const d = H.project(); H.at(d, 'questions', { asked: true, answered: false }); page(d); return d; };

test('Answers shape: when a plain question arrives at the questions stop, should not record answers and should keep the stop', () => {
  for (const q of ['what does this cost?', 'how long will it take ?', '\u05de\u05d4 \u05d6\u05d4?']) {
    const d = at(); const r = H.say(d, q);
    assert.equal(H.state(d).answered, false, q + '\n' + r.out);
    assert.match(r.out, /not the answers/i, 'named to the agent in one line');
  }
});

test('Answers shape: when a hand-typed reply or the page\'s copied text arrives, should record the answers', () => {
  for (const a of ['Read-back: right · Scope: Narrow', 'narrow one please', '\u05e8\u05d7\u05d1', 'Narrow?', 'is Wide better? take it']) {
    const d = at(); const r = H.say(d, a);
    assert.equal(H.state(d).answered, true, a + '\n' + r.out);
  }
});
