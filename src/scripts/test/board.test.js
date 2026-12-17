'use strict';
const test = require('node:test'); const assert = require('node:assert'); const B = require('../board.js');

const issue = (n, labels, o = {}) => ({ number: n, title: 'T' + n, state: 'open', body: 'Body ' + n, labels: labels.map((name) => ({ name })), ...o });

test('A card gets its column from the label, its type from "type: X", and the rest are tags', () => {
  const [c] = B.deriveItems([issue(5, ['Todo', 'type: Bug', 'feature: x'])]);
  assert.deepEqual([c.c, c.type, c.tags], ['Todo', 'Bug', ['feature: x']]);
});
test('An issue with no column label, a pull request, and a closed task outside Staging are not cards', () => {
  const r = B.deriveItems([issue(1, ['type: Bug']), issue(2, ['Todo'], { pull_request: {} }), issue(3, ['Todo'], { state: 'closed' }), issue(4, ['Staging'], { state: 'closed' })]);
  assert.deepEqual(r.map((x) => x.n), [4]);
});
test('Waiting for the owner counts only in Task enrichment, Approved (Result) and Staging, and only with a known reason', () => {
  const s = { wait: { 1: 'approve plan', 2: 'approve plan', 3: 'because', 4: 'approve result' } };
  const r = B.deriveItems([issue(1, ['Task enrichment']), issue(2, ['Todo']), issue(3, ['Task enrichment']), issue(4, ['Staging'])], s);
  assert.deepEqual(r.map((x) => [x.n, x.wait]).sort((a, b) => a[0] - b[0]), [[1, 'approve plan'], [2, undefined], [3, undefined], [4, 'approve result']]);
});
test('A running task carries run; the description loses the attribution lines and is cut at 500 characters', () => {
  const long = 'x'.repeat(600) + '\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n\nhttps://claude.ai/code/session_1';
  const [c] = B.deriveItems([issue(7, ['In progress'], { body: long })], { run: { 7: { name: 'Build' } } });
  assert.deepEqual(c.run, { name: 'Build' }); assert.ok(c.d.endsWith('…') && c.d.length === 501 && !/Generated/.test(c.d));
});
test('Staging keeps every open card and only the six newest closed ones (merged work is in Staging)', () => {
  const r = B.deriveItems(Array.from({ length: 9 }, (_, i) => issue(i + 1, ['Staging'], { state: 'closed' })).concat([issue(20, ['Staging'])]));
  assert.deepEqual(r.map((x) => x.n), [20, 9, 8, 7, 6, 5, 4]);
});
test('The page is the template with the data in it, and "<" cannot close the script', () => {
  const p = B.buildPage('const D=__DATA__;', { items: [{ t: '</script>' }] });
  assert.ok(!p.includes('</script>') && p.startsWith('const D={'));
  assert.throws(() => B.buildPage('nothing', {}), /__DATA__/);
});
test('A new task: two labels, Why and What in the body; refused without a type, with a bad column, or without why and what', () => {
  const t = B.taskIssue({ title: 'Fix it', type: 'Bug', why: 'W', what: 'X' });
  assert.deepEqual(t.labels, ['Backlog', 'type: Bug']); assert.match(t.body, /## Why\nW\n\n## What\nX/);
  assert.throws(() => B.taskIssue({ title: 'a', type: 'Nope', why: 'w', what: 'x' }), /type must be/);
  assert.throws(() => B.taskIssue({ title: 'a', type: 'Bug', column: 'Approved (task)', why: 'w', what: 'x' }), /only the owner/);
  assert.throws(() => B.taskIssue({ title: 'a', type: 'Bug', why: '', what: 'x' }), /--why and --what/);
});
test('A feature part gets the feature label and "part N of M" in the title, once', () => {
  const t = B.taskIssue({ title: 'Size gate', type: 'Feature', feature: 'size-gate', part: '1/2', why: 'w', what: 'x' });
  assert.equal(t.title, 'Size gate · part 1 of 2'); assert.ok(t.labels.includes('feature: size-gate'));
  assert.equal(B.taskIssue({ title: 'Size gate · part 1 of 2', type: 'Feature', feature: 'size-gate', part: '1/2', why: 'w', what: 'x' }).title, 'Size gate · part 1 of 2');
  assert.throws(() => B.taskIssue({ title: 'a', type: 'Feature', feature: 'x', why: 'w', what: 'x' }), /N\/M/);
});
test('The stage is the newest of "## Enriched plan" (plan) and "## Enrichment" (interview); in Task enrichment the owner waits on it', () => {
  const c = (body) => ({ body, html_url: 'u/' + body.length });
  assert.equal(B.stageOf([c('## Enriched plan'), c('## Enrichment: questions')]).stage, 'interview');
  assert.equal(B.stageOf([c('## Enrichment: questions'), c('## Enriched plan')]).stage, 'plan');
  assert.equal(B.stageOf([c('just a note')]), null);
  const [a] = B.deriveItems([issue(1, ['Task enrichment'])], {}, { 1: [c('## Enriched plan')] });
  assert.deepEqual([a.stage, a.wait], ['plan', 'approve plan']);
  const [b] = B.deriveItems([issue(2, ['Task enrichment'])], {}, { 2: [c('## Enrichment: q')] });
  assert.deepEqual([b.stage, b.wait], ['interview', 'answer interview']);
  const [d] = B.deriveItems([issue(3, ['Task enrichment'])], { wait: { 3: 'browser handoff' } }, { 3: [c('## Enriched plan')] });
  assert.equal(d.wait, 'browser handoff');
});
test('The data names the repo, so the page holds no owner name of its own', () => {
  assert.equal(B.boardData([], {}, 1, {}, 'o/r').repo, 'o/r');
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', '..', '..', 'docs', 'design', 'board', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /github\.com\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/issues/);
});
test('A card in In progress opens its build page (stage build, no GitHub link); every other column keeps the newest comment stage', () => {
  const c = (body) => ({ body, html_url: 'u/' + body.length });
  const [b, a] = B.deriveItems([issue(1, ['In progress']), issue(2, ['Task enrichment'])], {}, { 1: [c('## Enriched plan')], 2: [c('## Enriched plan')] });
  assert.deepEqual([a.stage, a.stageUrl], ['build', undefined]);
  assert.deepEqual([b.stage, b.stageUrl], ['plan', 'u/' + '## Enriched plan'.length]);
  const [n] = B.deriveItems([issue(3, ['In progress'])]);
  assert.equal(n.stage, 'build');
  const [t] = B.deriveItems([issue(4, ['Todo'])]);
  assert.equal(t.stage, undefined);
});

test('a card Claude is working on in Task enrichment shows the work, not a chip asking the owner', () => {
  const plan = { 1: [{ body: '## Enriched plan', html_url: 'u' }], 2: [{ body: '## Enriched plan', html_url: 'u' }] };
  const r = B.deriveItems([issue(1, ['Task enrichment']), issue(2, ['Task enrichment'])], { run: { 1: { name: 'Interview' } } }, plan);
  assert.equal(r.find((x) => x.n === 1).wait, undefined); assert.equal(r.find((x) => x.n === 2).wait, 'approve plan');
});

test('a card never shows the pointers block of its issue: the text starts at the task itself', () => {
  const body = '<!-- task-links -->\n**Interview · Plan**\n<details><summary>For Claude</summary>\n- x\n</details>\n<!-- /task-links -->\n\n### Why\nReal text.';
  const [it] = B.deriveItems([{ number: 1, title: 'T', labels: [{ name: 'Todo' }], body }], {}, {});
  assert.equal(it.d, '### Why\nReal text.');
  const [old] = B.deriveItems([{ number: 2, title: 'T', labels: [{ name: 'Todo' }], body: '<!-- task-links -->\nold\n</details>\nKept' }], {}, {});
  assert.equal(old.d, 'Kept');
});

test('a build that stopped for the owner shows it: a card In progress may wait, a card in Todo never does', () => {
  const r = B.deriveItems([{ number: 1, title: 'T', labels: [{ name: 'In progress' }], body: '' }, { number: 2, title: 'T', labels: [{ name: 'Todo' }], body: '' }], { wait: { 1: 'approve look', 2: 'approve look' } }, {});
  assert.equal(r.find((x) => x.n === 1).wait, 'approve look'); assert.equal(r.find((x) => x.n === 2).wait, undefined);
});
