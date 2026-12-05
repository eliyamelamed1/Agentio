'use strict';
// the timing suites (product time budgets), run once against the INSTALLED tree (helper.js suites): a file the installer leaves out fails here, not only in a flow.
// The suites-*.test.js files together are the old single test (more than 200 tests). This one holds the files with time budgets:
// run-tests.js runs it alone after the parallel pool (SERIAL), so CPU contention does not eat the budget.
const test = require('node:test'); const assert = require('node:assert');
const K = require('./helper');
const MIN = K.FLOORS['timing']; // the floors together keep the old "more than 200" (kit.test.js checks the sum)

test('Installed kit: the timing suites (product time budgets) pass against the installed tree', { timeout: 600000 }, () => {
  const r = K.suites(K.suiteFiles('timing'));
  assert.ok(r.tests > MIN, 'ran ' + r.tests);
  assert.equal(r.fail, 0, r.failures);
});
