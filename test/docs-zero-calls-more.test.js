'use strict';
// T10: the docs say the rules of the zero-calls flow in plain words. The two locked cases are in docs-zero-calls.test.js.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const missing = (text, phrases) => phrases.filter((p) => !text.includes(p));

test('guards/README.md names the two helper events and the unlock by the supervisor (T11)', () => {
  const text = read('guards/README.md');
  assert.deepEqual(missing(text, ['SubagentStart', 'SubagentStop', 'STATE unlock', 'supervisor', 'flow.supervisor']), []);
});

test('the chat skill shows advantages and disadvantages, and its checklist no longer asks for gives and costs', () => {
  const text = read('workflow/skills/flow-chat/SKILL.md') + read('workflow/skills/flow-chat/pages.md');
  assert.match(text, /advantages and disadvantages|Advantages and Disadvantages/);
  const list = read('workflow/skills/flow-chat/checklists.md');
  assert.match(list, /advantages and disadvantages/i);
  assert.doesNotMatch(list, /gives and costs/i);
});

const DOCS = ['README.md', 'workflow/README.md', 'workflow/INSTALL.md', 'guards/README.md', 'factory/README.md'];
for (const f of DOCS) {
  test(f + ': the user\'s /flow add and /flow unlock come with the agent\'s own STATE extra and STATE unlock', () => {
    const text = read(f);
    if (text.includes('/flow add')) assert.ok(text.includes('STATE extra'), f + ' names /flow add but not STATE extra');
    if (text.includes('/flow unlock')) assert.ok(text.includes('STATE unlock'), f + ' names /flow unlock but not STATE unlock');
    assert.doesNotMatch(text, /only (the user|you) (can )?(adds?|unlocks?) /i);
  });
}

test('README.md names the new rules: unlock, park, plan misses, interview, helper agents', () => {
  const text = read('README.md');
  assert.deepEqual(missing(text, ['STATE unlock', 'STATE need', 'plan-missed.json', 'advantages and disadvantages', 'What was unclear', 'helper agent', 'run-tests.js --only']), []);
});

test('workflow/INSTALL.md says a commit after a green check counts as a change, and the agent\'s own ways', () => {
  const text = read('workflow/INSTALL.md');
  assert.deepEqual(missing(text, ['empty commit', 'STATE extra', 'STATE unlock']), []);
});

test('modules.json is valid JSON and its review box says 4 rounds', () => {
  const text = read('modules.json');
  assert.doesNotThrow(() => JSON.parse(text));
  assert.match(text, /4 (review )?rounds/);
});

test('agentio.config.example.json _help names flow.checkFiles, flow.generated and flow.plainWords', () => {
  const help = JSON.parse(read('agentio.config.example.json'))._help;
  assert.deepEqual(missing(help, ['flow.checkFiles', 'flow.generated', 'flow.plainWords']), []);
});
