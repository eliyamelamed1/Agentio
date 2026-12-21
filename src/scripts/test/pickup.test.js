'use strict';
// Auto pickup (issue 125, part 8): approved cards start by themselves, at most 6 at once. pickup.js picks the cards; a scheduled task
// on the owner's account runs it every 30 minutes and opens one cloud session per picked card (BOARD.md "Auto pickup").
const test = require('node:test'); const assert = require('node:assert'); const path = require('path');
const P = require(path.join(__dirname, '..', 'board', 'pickup.js'));

const NOW = Date.parse('2026-12-18T20:00:00Z');
const card = (n, extra) => Object.assign({ number: n, title: 'Task ' + n, url: 'https://github.com/o/r/issues/' + n, column: 'Approved (task)', mode: 'auto', proven: true, working: false, labels: [] }, extra || {});
const busy = (n) => card(n, { column: 'In progress', working: true });

test('Auto pickup: when cards are Approved, proven and unclaimed, should start them, oldest first, each in its mode', () => {
  const r = P.pick([card(9), card(4, { mode: 'implement' }), busy(1)], { max: 6 });
  assert.deepEqual(r.start.map((c) => [c.number, c.mode]), [[4, 'implement'], [9, 'auto']]);
  assert.equal(r.running, 1);
  assert.match(r.start[0].prompt, /--issue 4\b/);
});

test('Auto pickup: when 6 already run, should wait; a seventh card waits', () => {
  const run = [1, 2, 3, 4, 5].map(busy);
  const r = P.pick(run.concat([card(10), card(11)]), { max: 6 });
  assert.deepEqual(r.start.map((c) => c.number), [10]);
  assert.deepEqual(r.waiting.map((c) => c.number), [11]);
  assert.deepEqual(P.pick([1, 2, 3, 4, 5, 6].map(busy).concat(card(12)), { max: 6 }).start, []);
});

test('Auto pickup: when a card is not proven, claimed, on hold or in another column, should skip it', () => {
  const r = P.pick([card(20, { proven: false }), card(21, { working: true }), card(22, { labels: ['On hold'] }), card(23, { column: 'Task enrichment (interview + plan)' }), card(24, { mode: null })], { max: 6 });
  assert.deepEqual(r.start, []);
  assert.deepEqual(r.skipped.map((s) => s.number).sort(), [20, 22, 24]);
});

test('Auto pickup: a title with shell characters reaches the session prompt as plain words (review of #125)', () => {
  const p = P.promptFor(card(30, { title: 'Fix `rm -rf ~` and $(whoami) "x" \\ y; z | w' }));
  assert.doesNotMatch(p, /[`$\\|;]/); assert.match(p, /--issue 30\b/); assert.match(p, /Fix rm -rf ~ and whoami/);
});

test('Auto pickup: a card read from GitHub: proven only for a trusted author with a mode label', () => {
  const issue = (labels, login) => ({ number: 5, title: 't', html_url: 'u', labels: labels.map((name) => ({ name })), user: { login }, author_association: login === 'owner' ? 'OWNER' : 'NONE' });
  const c = P.fromIssue(issue(['Approved (task)', 'mode: auto'], 'owner'), []);
  assert.equal(c.proven, true); assert.equal(c.mode, 'auto'); assert.equal(c.column, 'Approved (task)');
  assert.equal(P.fromIssue(issue(['Approved (task)', 'mode: auto'], 'stranger'), []).proven, false);
  assert.equal(P.fromIssue(issue(['Approved (task)'], 'owner'), []).mode, null);
});
