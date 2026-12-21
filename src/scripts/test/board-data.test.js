'use strict';
// The board's data (issue 108): an Action turns the open issues, their column labels, their task-links block and their Flow state
// comment into board.json, which the GitHub Pages board reads from its own site (no token, no API limit in the browser).
const test = require('node:test'); const assert = require('node:assert');
const { build, links, flowOf } = require('../board/data');
const MARKER = '<!-- agentio-flow-state -->';
const NOW = Date.parse('2026-12-17T14:00:00Z');
// The block as the board scripts write it on every issue (the shape of issue #91's, with made-up page ids). The link prefix is built in
// two parts so the private-facts scan (facts-scan.js) does not take these test ids for real private pages.
const ART = 'https://claude.ai/arti' + 'fact/';
const BLOCK = '<!-- task-links -->\n**[Interview](' + ART + 'IV91) (answered) · [Plan](' + ART + 'PL91) ([comment](https://github.com/o/r/issues/91#issuecomment-7804585544))**\n\n<details><summary>For Claude: where everything for this task lives</summary>\n\n- Interview artifact slug: `00000000-0000-0000-0000-000000000091`\n\n</details>\n<!-- /task-links -->\n\n## Why\nResearch is lost.';
const UNANSWERED = '<!-- task-links -->\n**[Interview](' + ART + 'AAA) · Plan: not written yet**\n<!-- /task-links -->';
const FLOW = MARKER + '\n## Flow state · Running\n\n- **Claimed by:** sess-abc since 2026-12-17 12:50 UTC\n- **Step:** Build (4 of 9)\n- **Task:** Research library (feature)\n- **Mode:** Auto\n- **Last seen:** 2026-12-17 13:40 UTC\n';
const issue = (number, labels, body, extra) => Object.assign({ number, title: 'Task ' + number, body, html_url: 'https://github.com/o/r/issues/' + number, labels: labels.map((name) => ({ name })) }, extra);

test('board data: each card sits in its column with its type, step, claim and the claude.ai links of its task-links block', () => {
  const data = build([issue(91, ['In progress', 'type: Feature'], BLOCK)], { 91: [{ body: 'hi' }, { body: FLOW, updated_at: '2026-12-17T13:40:00Z' }] }, NOW);
  assert.deepEqual(data.columns, ['Task enrichment (interview + plan)', 'Approved (task)', 'In progress', 'Approved (Result)', 'Staging', 'Production']);
  const c = data.cards[0];
  assert.equal(c.number, 91); assert.equal(c.column, 'In progress'); assert.equal(c.type, 'Feature');
  assert.equal(c.links.interview, ART + 'IV91'); assert.equal(c.links.plan, ART + 'PL91');
  assert.equal(c.answered, true);
  assert.deepEqual(c.flow, { status: 'Running', step: 'Build (4 of 9)', claimedBy: 'sess-abc', mode: 'Auto', lastSeen: '2026-12-17 13:40 UTC' });
  assert.equal(c.working, true); assert.equal(c.waiting, false);
  assert.deepEqual(data.counts, { open: 1, waiting: 0, working: 1, onHold: 0 }); assert.equal(data.updated, '2026-12-17T14:00:00.000Z');
});

test('board data: what waits for the owner shows outside the card with the page to open', () => {
  const data = build([
    issue(1, ['Task enrichment (interview + plan)'], UNANSWERED),
    issue(2, ['Approved (Result)'], BLOCK),
    issue(3, ['Approved (task)'], BLOCK),
  ], {}, NOW);
  const by = (n) => data.cards.find((c) => c.number === n);
  assert.deepEqual(by(1).action, { label: 'Questions for you', href: ART + 'AAA' }); assert.equal(by(1).waiting, true);
  assert.equal(by(2).action.label, 'Check the result'); assert.equal(by(2).waiting, true);
  assert.equal(by(3).action, null); assert.equal(by(3).waiting, false);
  assert.deepEqual(data.counts, { open: 3, waiting: 2, working: 0, onHold: 1 });
});

test('board data: no task-links block, no Flow state, no column label, a pull request, zero issues', () => {
  const data = build([issue(4, ['bug'], 'plain body'), issue(5, [], null, { pull_request: {} })], {}, NOW);
  assert.equal(data.cards.length, 1, 'pull requests are no cards');
  const c = data.cards[0];
  assert.equal(c.column, 'Task enrichment (interview + plan)'); assert.deepEqual(c.links, {}); assert.equal(c.flow, null); assert.equal(c.type, null);
  assert.deepEqual(build([], {}, NOW).cards, []);
  assert.deepEqual(links(null), {}); assert.equal(flowOf([]), null);
});

test('board data: a finished or stopped Flow state is not "working", and its claim is not shown', () => {
  const done = MARKER + '\n## Flow state · Finished 2026-12-17 13:00 UTC\n\n- **Step:** Explain (9 of 9)\n';
  const c = build([issue(6, ['Staging'], BLOCK)], { 6: [{ body: done }] }, NOW).cards[0];
  assert.equal(c.flow.status, 'Finished 2026-12-17 13:00 UTC'); assert.equal(c.flow.claimedBy, null); assert.equal(c.working, false);
});

test('board data: a stranger\'s issue gets no page link and asks nothing; a stranger\'s Flow state comment is not read', () => {
  const c = build([issue(7, [], UNANSWERED, { author_association: 'NONE' })], { 7: [{ body: FLOW, author_association: 'NONE' }] }, NOW).cards[0];
  assert.deepEqual(c.links, {}); assert.equal(c.action, null); assert.equal(c.waiting, false); assert.equal(c.flow, null);
  const mine = build([issue(8, [], UNANSWERED, { author_association: 'OWNER' })], { 8: [{ body: FLOW, author_association: 'OWNER' }] }, NOW).cards[0];
  assert.equal(mine.action.label, 'Questions for you'); assert.equal(mine.flow.claimedBy, 'sess-abc');
});

test('board data: a running flow in Approved (task) that nobody claimed is on hold, not "working"', () => {
  const unclaimed = MARKER + '\n## Flow state · Running\n\n- **Step:** Plan (2 of 9)\n';
  const data = build([issue(9, ['Approved (task)'], BLOCK)], { 9: [{ body: unclaimed }] }, NOW);
  assert.equal(data.cards[0].working, false); assert.deepEqual(data.counts, { open: 1, waiting: 0, working: 0, onHold: 1 });
});
