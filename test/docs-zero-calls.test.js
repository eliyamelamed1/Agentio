'use strict';
// T10 (locked, kept small): the READMEs name the agent's own way past a missed file and what it parks; no doc says the old 2 review rounds.
// Every other case is in docs-zero-calls-more.test.js.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('README.md and workflow/README.md name STATE extra and STATE park', () => {
  for (const f of ['README.md', 'workflow/README.md']) {
    const text = read(f);
    assert.deepEqual(['STATE extra', 'STATE park'].filter((p) => !text.includes(p)), [], f + ' misses these phrases');
  }
});

test('modules.json no longer says "2 rounds at most"', () => {
  assert.doesNotMatch(read('modules.json'), /2 rounds at most/i);
});
