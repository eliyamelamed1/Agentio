'use strict';
// T6: what only the user can settle is parked (STATE park) and the flow goes on; at most 3 points per flow.
// More cases (the refusals, the parked task, the stop, the result page, status): park-more.test.js.
const test = require('node:test'); const assert = require('node:assert');
const { project, cli, state, at } = require('./helper');

const WHAT = 'the password of the staging database';
const WHY = 'only you hold the staging database password';

test('park in build records the point and sets no question for the user', () => {
  const d = project(); at(d, 'build');
  const r = cli(d, 'park', WHAT, '--why', WHY);
  assert.equal(r.code, 0, r.err);
  const p = state(d).parked;
  assert.equal(p.length, 1);
  assert.equal(p[0].what, WHAT);
  assert.equal(p[0].why, WHY);
  assert.equal(p[0].task, 'T1');
  assert.ok(!state(d).needYou);
});

test('a 4th park is refused: three points are parked already', () => {
  const d = project(); at(d, 'build');
  for (const what of [WHAT, 'an access key for the mail service', 'your pick of the invoice layout']) assert.equal(cli(d, 'park', what, '--why', WHY).code, 0);
  const r = cli(d, 'park', 'the name of the production bucket', '--why', WHY);
  assert.notEqual(r.code, 0);
  assert.match(r.err, /three points are parked already: finish, and bring them at the final approval/);
  assert.equal(state(d).parked.length, 3);
});
