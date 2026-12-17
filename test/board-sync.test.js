'use strict';
// The board action (.github/scripts/board-sync.js): which column an issue goes to from its labels.
const test = require('node:test'); const assert = require('node:assert'); const path = require('path');
const { pick, closedMove } = require(path.join(__dirname, '..', '.github', 'scripts', 'board-sync.js'));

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
test('A closed issue: done goes to Staging (merged to develop is on staging) unless already there or later; not planned comes off; open stays', () => {
  assert.equal(closedMove({ state: 'closed', state_reason: 'completed' }, ['In progress'], ALL), 'Staging');
  assert.equal(closedMove({ state: 'closed', state_reason: 'completed' }, ['bug'], ALL), 'Staging');
  assert.equal(closedMove({ state: 'closed', state_reason: 'completed' }, ['Staging'], ALL), null);
  assert.equal(closedMove({ state: 'closed', state_reason: 'completed' }, ['Approved (Result)'], ALL), 'Staging', 'a result that waited for the owner moves on when it closes');
  assert.equal(closedMove({ state: 'closed', state_reason: 'completed' }, ['Production'], ALL), null);
  assert.equal(closedMove({ state: 'closed', state_reason: 'not_planned' }, ['Backlog'], ALL), 'remove');
  assert.equal(closedMove({ state: 'open', state_reason: null }, ['In progress'], ALL), null);
  assert.equal(closedMove({ state: 'closed', state_reason: 'completed' }, ['In progress'], ['Todo', 'In progress']), null, 'no done column: nothing');
});
