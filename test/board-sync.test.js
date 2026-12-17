'use strict';
// The board action (.github/scripts/board-sync.js): which column an issue goes to from its labels.
const test = require('node:test'); const assert = require('node:assert'); const path = require('path');
const fs = require('fs');
const { pick, closedMove, COLUMNS, columnDiff } = require(path.join(__dirname, '..', '.github', 'scripts', 'board-sync.js'));

// The bug of 17 Dec: the guide said `Task enrichment`, the board's column is "Task enrichment (interview + plan)", and the sync
// skipped the label without a word. One list of column names; the guide and the live board must match it.
test('The board guide names only real columns, in board order', () => {
  const guide = fs.readFileSync(path.join(__dirname, '..', 'src', 'workflow', 'skills', 'flow', 'BOARD.md'), 'utf8');
  const line = guide.split('\n').find((l) => l.includes(' → ') && l.startsWith('Todo'));
  assert.ok(line, 'BOARD.md has the columns line (Todo → ...)');
  const named = line.split(' → ').map((s) => s.trim());
  for (const n of named) assert.ok(COLUMNS.includes(n), 'BOARD.md column "' + n + '" is not a board column: ' + COLUMNS.join(', '));
  assert.deepEqual(named, COLUMNS.filter((c) => named.includes(c)), 'BOARD.md columns follow the board order');
  const labels = [...guide.matchAll(/label `([^`]+)`/g)].map((m) => m[1]);
  assert.ok(labels.length > 0, 'BOARD.md names the labels to set');
  for (const l of labels) assert.ok(COLUMNS.includes(l), 'BOARD.md tells to set the label "' + l + '", which is not a board column');
});

test('The live board must have exactly the column list: anything missing or extra is named', () => {
  assert.equal(columnDiff(COLUMNS.slice()), null);
  const near = COLUMNS.map((c) => (c === 'Task enrichment (interview + plan)' ? 'Task enrichment' : c));
  assert.match(columnDiff(near), /missing on the board: Task enrichment \(interview \+ plan\).*not in the list: Task enrichment/);
  assert.match(columnDiff(COLUMNS.concat('Done')), /not in the list: Done/);
});

const COLS = ['Backlog', 'Todo', 'Task enrichment (interview + plan)', 'In progress', 'Production'];

test('The label just added names the column, and the other column labels come off; other labels stay', () => {
  assert.deepEqual(pick(['Todo', 'bug', 'In progress'], COLS, 'In progress'), { to: 'In progress', drop: ['Todo'] });
  assert.deepEqual(pick(['Task enrichment (interview + plan)'], COLS, 'Task enrichment (interview + plan)'), { to: 'Task enrichment (interview + plan)', drop: [] });
});

test('Without a column label just added: the only column label decides; none or several move nothing', () => {
  assert.deepEqual(pick(['bug', 'Backlog'], COLS, 'bug'), { to: 'Backlog', drop: [] });
  assert.deepEqual(pick(['bug'], COLS, null), { to: null, drop: [] });
  assert.deepEqual(pick(['Todo', 'Backlog'], COLS, null), { to: null, drop: [] });
  assert.deepEqual(pick(['todo'], COLS, 'todo'), { to: null, drop: [] }, 'names match exactly, case included');
});

const ALL = ['Backlog', 'Todo', 'In progress', 'Approved (Result)', 'Staging', 'Production'];
test('A closed issue: done goes to Approved (Result) unless already there or later; not planned comes off; open stays', () => {
  assert.equal(closedMove({ state: 'closed', state_reason: 'completed' }, ['In progress'], ALL), 'Approved (Result)');
  assert.equal(closedMove({ state: 'closed', state_reason: 'completed' }, ['bug'], ALL), 'Approved (Result)');
  assert.equal(closedMove({ state: 'closed', state_reason: 'completed' }, ['Staging'], ALL), null);
  assert.equal(closedMove({ state: 'closed', state_reason: 'completed' }, ['Approved (Result)'], ALL), null);
  assert.equal(closedMove({ state: 'closed', state_reason: 'not_planned' }, ['Backlog'], ALL), 'remove');
  assert.equal(closedMove({ state: 'open', state_reason: null }, ['In progress'], ALL), null);
  assert.equal(closedMove({ state: 'closed', state_reason: 'completed' }, ['In progress'], ['Todo', 'In progress']), null, 'no done column: nothing');
});
