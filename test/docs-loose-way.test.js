'use strict';
// T8 (locked, kept small): the README and the agent's flow skill name the two ways, the two typed messages that switch, and the safety
// list that blocks in both ways. Every other case is in docs-loose-way-more.test.js.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const FILES = ['README.md', 'workflow/skills/flow/SKILL.md'];

test('README.md and the flow SKILL.md name both ways and both typed messages', () => {
  for (const f of FILES) assert.deepEqual(['the loose way', 'the strict way', 'flow trust', 'flow strict'].filter((p) => !read(f).includes(p)), [], f + ' misses these phrases');
});
test('README.md and the flow SKILL.md name the safety list that blocks in both ways', () => {
  for (const f of FILES) {
    const text = read(f); assert.ok(text.includes('safety list'), f + ': no "safety list"');
    for (const re of [/secret/i, /push/i, /skip/i, /reviewer reviewing its own work/i]) assert.match(text, re, f);
  }
});
