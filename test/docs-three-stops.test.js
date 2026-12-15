'use strict';
// The docs say what the flow does now: 3 calls to the user, fix rounds, a block's way out, replan, option cards, no reply-format check.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const DOCS = {
  'README.md': ['3 times', '4 rounds', '6 fix rounds', 'LATER.md', 'replan', 'gives', 'No hook checks the reply'],
  'workflow/README.md': ['3 times', 'pick'],
  'guards/README.md': ['LATER.md'],
  'workflow/skills/flow-chat/SKILL.md': ['4 rounds', 'pick'],
  'workflow/skills/flow-chat/pages.md': ['"gives"', '"costs"', '"pick"', '"pickWhy"'],
};
const OLD = [/\b2 rounds\b/i, /two rounds at most/i, /then ask the user/i, /tell the user/i, /no default/i];

for (const [file, phrases] of Object.entries(DOCS)) {
  test(file + ' names the current rules', () => {
    const text = read(file);
    assert.deepEqual(phrases.filter((p) => !text.includes(p)), [], file + ' misses these phrases');
  });
  test(file + ' no longer states an old rule', () => {
    const text = read(file);
    assert.deepEqual(OLD.filter((re) => re.test(text)).map(String), [], file + ' still says an old rule');
  });
}
