'use strict';
// The board approval (issue 122): the owner's own comment "approved" on the issue lets its flow start in Auto. decide() is the whole
// rule, on data shaped like GitHub's answers: every way that is not provably the owner's own act gives no grant, with the reason.
const test = require('node:test'); const assert = require('node:assert');
const path = require('path');
const B = require(path.join(__dirname, '..', 'flow-board-ok.js'));

const OWNER = { login: 'owner', type: 'User' };
const T = (min) => new Date(Date.parse(B.SINCE) + min * 60000).toISOString();
const comment = (body, min, o) => Object.assign({ id: min + 1000, body, user: OWNER, performed_via_github_app: null, created_at: T(min), updated_at: T(min), html_url: 'https://github.com/o/r/issues/5#issuecomment-' + min }, o);
const APP = { slug: 'claude' };
/** An issue the owner approved: answers and plan written by an agent (the owner's login, through the app), then the owner's comment. */
const good = (o) => Object.assign({
  repo: { owner: OWNER, permissions: { admin: true, push: true } },
  issue: { state: 'open', title: 'Add login', labels: [{ name: 'Approved (task)' }] },
  comments: [comment('## Interview answers\n\n1. **Lock?** 15 minutes', 10, { performed_via_github_app: APP }), comment('## Enriched plan (full, for any agent)\n\n**T1:** lock', 20, { performed_via_github_app: APP }), comment('approved', 30)],
  complete: true,
}, o);
const no = (d, re) => { const r = B.decide(d); assert.equal(r.ok, false, JSON.stringify(r)); assert.match(r.why, re); return r; };

test('the owner\'s own comment "approved", after the answers and the plan, grants: its link, its time, the title and both texts come back', () => {
  const r = B.decide(good());
  assert.equal(r.ok, true, r.why);
  assert.equal(r.url, 'https://github.com/o/r/issues/5#issuecomment-30'); assert.equal(r.at, T(30)); assert.equal(r.title, 'Add login');
  assert.match(r.answers, /Lock\?/); assert.match(r.plan, /T1/);
  for (const body of ['Approved', ' approved. ', 'APPROVED!']) assert.equal(B.decide(good({ comments: good().comments.slice(0, 2).concat(comment(body, 30)) })).ok, true, body);
});

test('a comment made through an app, by another account, by a bot, or with no app field at all is not the owner\'s own', () => {
  const two = good().comments.slice(0, 2);
  no(good({ comments: two.concat(comment('approved', 30, { performed_via_github_app: APP })) }), /no comment "approved"/);
  no(good({ comments: two.concat(comment('approved', 30, { user: { login: 'someone', type: 'User' } })) }), /no comment "approved"/);
  no(good({ comments: two.concat(comment('approved', 30, { user: { login: 'owner', type: 'Bot' } })) }), /no comment "approved"/);
  const bare = comment('approved', 30); delete bare.performed_via_github_app;
  no(good({ comments: two.concat(bare) }), /no comment "approved"/);
});

test('an edited comment, one with more words, and one from before the rule existed do not count', () => {
  const two = good().comments.slice(0, 2);
  no(good({ comments: two.concat(comment('approved', 30, { updated_at: T(31) })) }), /no comment "approved"/);
  for (const body of ['approved, but wait', 'not approved', 'ok', '']) no(good({ comments: two.concat(comment(body, 30)) }), /no comment "approved"/);
  no(good({ comments: [comment('## Interview answers', -30), comment('## Enriched plan', -20), comment('approved', -10)] }), /no comment "approved"/);
});

test('the answers and the plan must both be there, and both older than the approval: written or edited later, nothing is granted', () => {
  const [answers, plan, ok] = good().comments;
  no(good({ comments: [plan, ok] }), /no "Interview answers" comment/);
  no(good({ comments: [answers, ok] }), /no "Enriched plan" comment/);
  no(good({ comments: [answers, plan, ok, comment('## Enriched plan\n\nanother plan', 40)] }), /"Enriched plan" comment changed after the approval/);
  no(good({ comments: [Object.assign({}, answers, { updated_at: T(35) }), plan, ok] }), /"Interview answers" comment changed after the approval/);
  no(good({ comments: [answers, plan, ok, comment('Enriched plan (full, for any agent)\n\nno heading marks', 40)] }), /"Enriched plan" comment changed after the approval/);
  // Two plans, both older than the approval: the newest is the one that comes back.
  assert.match(B.decide(good({ comments: [answers, comment('## Enriched plan\n\nthe first plan', 5), plan, ok] })).plan, /T1/);
  assert.match(B.decide(good({ comments: [answers, plan, comment('## Enriched plan\n\nthe second plan', 25), ok] })).plan, /the second plan/);
  // Another account's "plan" or "answers" is never the task's: not picked, and it neither stands in for a missing one nor blocks.
  const other = { user: { login: 'someone', type: 'User' } };
  assert.match(B.decide(good({ comments: [answers, plan, comment('## Enriched plan\n\na stranger\'s plan', 25, other), ok] })).plan, /T1/);
  assert.equal(B.decide(good({ comments: [answers, plan, ok, comment('## Enriched plan\n\na stranger\'s plan', 40, other)] })).ok, true);
  no(good({ comments: [answers, comment('## Enriched plan\n\na stranger\'s plan', 20, other), ok] }), /no "Enriched plan" comment/);
  // A newer approval covers what was written before it.
  assert.equal(B.decide(good({ comments: [answers, plan, ok, comment('## Enriched plan\n\nanother plan', 40), comment('approved', 50)] })).ok, true);
});

test('On hold stops everything and says so; a label alone is never an approval', () => {
  const r = no(good({ issue: { state: 'open', title: 'x', labels: [{ name: 'Approved (task)' }, { name: 'on hold' }] } }), /On hold/);
  assert.equal(r.held, true);
  assert.equal(no(good({ comments: good().comments.slice(0, 2) }), /no comment "approved"/).held, undefined);
});

test('a closed issue, a pull request, a repo of an organisation, and comments that could not all be read give nothing', () => {
  no(good({ issue: { state: 'closed', title: 'x', labels: [] } }), /closed/);
  no(good({ issue: { state: 'open', title: 'x', labels: [], pull_request: {} } }), /pull request/);
  no(good({ repo: { owner: { login: 'owner', type: 'Organization' }, permissions: { admin: true } } }), /one user/);
  // A clone of someone else's project: its owner's "approved" is theirs, not this user's.
  no(good({ repo: { owner: OWNER, permissions: { admin: false, push: true } } }), /does not run the repository/); no(good({ repo: { owner: OWNER } }), /does not run the repository/);
  no(good({ complete: false }), /too many comments/);
  no({}, /could not be read/); no(null, /could not be read/);
});
