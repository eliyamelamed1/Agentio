'use strict';
// T8, beside the locked docs-loose-way.test.js: the other docs name the two ways and the safety list; the flow skill tells the agent
// what to do in the loose way; the README names every kind of record in plain words, the system-written list, the time limit, the
// review rounds per way and the honest limits; the older decision records say they were changed without touching their heads.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const missing = (text, list) => list.filter((p) => !text.includes(p));
const LO = require(path.join(ROOT, 'workflow', 'hooks', 'flow-loose.js'));

test('workflow/README.md, workflow/INSTALL.md and guards/README.md name both typed messages and the safety list', () => {
  for (const f of ['workflow/README.md', 'workflow/INSTALL.md', 'guards/README.md']) {
    const t = read(f); assert.deepEqual(missing(t, ['flow trust', 'flow strict', 'the loose way', 'the strict way', 'safety list']), [], f);
    assert.match(t, /reviewer reviewing its own work/, f);
  }
});
test('the flow skill tells the agent what to do in the loose way: act and go on, never ask mid-flow, keep what only the user can give', () => {
  const t = read('workflow/skills/flow/SKILL.md');
  assert.deepEqual(missing(t, ['do the thing and go on', 'Never ask the user mid-flow', 'for the final approval', 'you never switch it', 'name those files to the user in the same reply', 'STATE replan` makes the changed plan ready at once']), []);
  assert.match(t, /3 user stops/, 'the three stops stay');
});
test('README.md names every kind of record in plain words, the system-written list, the time limit, the rounds per way and the honest limits', () => {
  const t = read('README.md');
  const WORDS = { 'tests-red': 'tests red at the end', 'no-tests': 'no test command', 'not-local': 'no test file of the flow\'s own to run locally', 'test-changed': 'a test the agent changed', 'test-setting': 'test settings edited', 'after-review': 'changes after the review',
    unreadable: 'commands the system could not read', 'outside-task': 'files outside the task or the plan', 'tests-first': 'code written before its test failed', need: 'questions kept for the end', 'plan-change': 'plan changes from your words',
    'no-flow': 'edits with no flow open', 'review-open': 'a review still failing after its last round', cut: 'text cut to fit a page', pace: 'pace notes the agent wrote itself', 'time-limit': 'the time limit raised' };
  assert.deepEqual(LO.KINDS.map((k) => k[0]).filter((k) => !WORDS[k]), [], 'a new kind of record needs its plain words in the README');
  assert.deepEqual(missing(t, Object.values(WORDS)), []);
  assert.deepEqual(missing(t, ['What I did past a rule (written by the system)', '240 to 900 seconds', '4 rounds', '2 review rounds', 'weaken a test', 'not a sandbox']), []);
});
test('the older decision records say they were changed, after their head, and the index is unchanged', () => {
  const D = require(path.join(ROOT, 'workflow', 'hooks', 'flow-decisions.js'));
  for (const n of ['0002', '0016', '0018', '0019', '0022', '0023']) {
    const f = fs.readdirSync(path.join(ROOT, 'docs', 'decisions')).find((x) => x.startsWith(n + '-')); const t = read('docs/decisions/' + f);
    assert.match(t, /\n## Amended later\n\n(?:Amended by 0024 \(the loose way|Replaced in the loose way by 0024)/, f);
    assert.ok(t.indexOf('- **Date:**') < t.indexOf('## Amended later'), f + ': the note comes after the record\'s head');
  }
  assert.deepEqual(D.check(path.join(ROOT, 'docs', 'decisions')), []);
});
test('modules.json and the chat skill: the flow box names both ways; a chat keeps its rounds', () => {
  const m = read('modules.json'); assert.doesNotThrow(() => JSON.parse(m)); assert.deepEqual(missing(m, ['flow trust', 'flow strict', 'What I did past a rule']), []);
  const c = read('workflow/skills/flow-chat/SKILL.md'); assert.match(c, /A chat has none, so it keeps the rounds below/); assert.match(c, /4 rounds/);
});
