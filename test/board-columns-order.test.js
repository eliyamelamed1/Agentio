'use strict';
// The board's column order counts: a closed issue goes to the done column unless it sits at or after it (closedMove), so a board
// whose columns are the same names in another order must also fail the sync run, by name.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { COLUMNS, columnDiff } = require(path.join(__dirname, '..', '.github', 'scripts', 'board-sync.js'));

test('Same column names in another order: the run fails and shows the board order', () => {
  const swapped = COLUMNS.filter((c) => c !== 'Staging');
  swapped.splice(swapped.indexOf('Approved (Result)'), 0, 'Staging');
  assert.match(columnDiff(swapped), /order differs.*Staging → Approved \(Result\)/);
  assert.equal(columnDiff(COLUMNS.slice()), null);
});
