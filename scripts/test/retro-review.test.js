'use strict';
// The weekly retro review: a dated summary of the entries no review read; its lessons become issues once (docs/decisions/0035).
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { start, openAll } = require('../retro-review');

const entry = (dir, name, title) => fs.writeFileSync(path.join(dir, name), '# ' + title + '\n\n- lesson\n');

test('a review reads only the entries no earlier review read; its Build and Issue lines open once, Build in Todo', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'retro-review-'));
  entry(dir, '2026-12-10-first.md', 'First'); entry(dir, '2026-12-12-second.md', 'Second');
  const one = start(dir, '2026-12-14');
  assert.equal(one.file, 'reviews/2026-12-14.md'); assert.deepEqual(one.entries.map((e) => e.file), ['2026-12-10-first.md', '2026-12-12-second.md']);
  assert.deepEqual(start(dir, '2026-12-15').entries, [], 'nothing new: no second summary');
  assert.ok(!fs.existsSync(path.join(dir, 'reviews', '2026-12-15.md')));
  entry(dir, '2026-12-14-third.md', 'Third'); // written the same day, after the review
  const two = start(dir, '2026-12-21');
  assert.deepEqual(two.entries.map((e) => e.file), ['2026-12-14-third.md']);

  const file = path.join(dir, one.file);
  fs.appendFileSync(file, '- Build: Split the slow test file\n- Issue: Maybe drop lens X\n');
  const opened = []; let fail = false;
  const open = (title, label) => { if (fail) throw new Error('offline'); opened.push(label + ':' + title); return 80 + opened.length; };
  assert.deepEqual(openAll(dir, open).map((d) => d.number), [81, 82]);
  assert.deepEqual(opened, ['Todo:Split the slow test file', 'Backlog:Maybe drop lens X']);
  assert.match(fs.readFileSync(file, 'utf8'), /^- Build: Split the slow test file \(#81\)$/m);
  fail = true; assert.deepEqual(openAll(dir, open), [], 'every line is linked: none opened again');
});
