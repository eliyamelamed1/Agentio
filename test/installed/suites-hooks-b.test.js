'use strict';
// the second half of the hook suites (workflow/hooks/test), run once against the INSTALLED tree (helper.js suites): a file the installer leaves out fails here, not only in a flow.
// The three suites-*.test.js files together are the old single test (more than 200 tests); split so the runner runs them in parallel.
const test = require('node:test'); const assert = require('node:assert');
const K = require('./helper');
const MIN = K.FLOORS['hooks-b']; // the floors together keep the old "more than 200" (kit.test.js checks the sum)

test('Installed kit: the second half of the hook suites (workflow/hooks/test) pass against the installed tree', { timeout: 600000 }, () => {
  const r = K.suites(K.suiteFiles('src/workflow/hooks/test', 1));
  assert.ok(r.tests > MIN, 'ran ' + r.tests);
  assert.equal(r.fail, 0, r.failures);
});
