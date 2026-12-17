'use strict';
// The drift check (issue 108): an open issue whose Flow state says Running, last changed over 15 minutes ago, must sit in the column
// of its step. One that does not is named and the run fails; matching, finished, stopped, fresh and comment-less issues pass.
const test = require('node:test'); const assert = require('node:assert');
const { drift, expected, check } = require('../board/drift');
const MARKER = '<!-- agentio-flow-state -->';
const MIN = 60000; const NOW = Date.parse('2026-12-17T14:00:00Z');
const flow = (head, step, extra) => MARKER + '\n## Flow state · ' + head + '\n\n- **Step:** ' + step + '\n' + (extra || '');
const issue = (number, labels, body, ago) => ({ number, title: 'Task ' + number, labels, flow: body === null ? null : { body, updated_at: new Date(NOW - ago).toISOString() } });

test('drift: step Build but label Approved (task) is named; the matching issues pass', () => {
  const out = drift([
    issue(7, ['Approved (task)', 'type: Feature'], flow('Running', 'Build (4 of 9)'), 30 * MIN),
    issue(8, ['In progress'], flow('Running', 'Build (4 of 9)'), 30 * MIN),
    issue(9, ['Task enrichment (interview + plan)'], flow('Running', 'Interview (1 of 9)'), 30 * MIN),
  ], NOW);
  assert.equal(out.length, 1); assert.equal(out[0].number, 7);
  assert.match(out[0].line, /#7/); assert.match(out[0].line, /In progress/); assert.match(out[0].line, /Approved \(task\)/);
});

test('drift: the plan step wants Approved (task) once approved, Task enrichment before', () => {
  assert.equal(expected(flow('Running', 'Plan (2 of 9)', '### Approvals\n- Plan approved: 2026-12-17 12:43 UTC\n')), 'Approved (task)');
  assert.equal(expected(flow('Running', 'Plan (2 of 9)')), 'Task enrichment (interview + plan)');
  assert.equal(expected(flow('Running', 'Reproduce (2 of 8)')), 'In progress');
});

test('drift: finished, stopped, changed under 15 minutes, or no Flow state: skipped', () => {
  assert.deepEqual(drift([
    issue(1, ['Todo'], flow('Finished 2026-12-17', 'Explain (9 of 9)'), 60 * MIN),
    issue(2, ['Todo'], flow('Stopped 2026-12-17', 'Build (4 of 9)'), 60 * MIN),
    issue(3, ['Todo'], flow('Running', 'Build (4 of 9)'), 10 * MIN),
    issue(4, ['Todo'], null, 0),
  ], NOW), []);
});

test('drift: the check reads open issues (not pull requests) and their marked comment, and exits 1 naming the drift', () => {
  const gets = {
    'repos/o/r/issues?state=open&per_page=100&page=1': [{ number: 7, title: 'A', labels: [{ name: 'Approved (task)' }] }, { number: 11, title: 'PR', pull_request: {}, labels: [] }],
    'repos/o/r/issues/7/comments?per_page=100&page=1': [{ id: 1, body: 'hello', updated_at: '2026-12-17T13:00:00Z' }, { id: 2, body: flow('Running', 'Build (4 of 9)'), updated_at: '2026-12-17T13:00:00Z' }],
  };
  const seen = []; const get = (p) => { seen.push(p); return gets[p] || []; };
  const r = check('o/r', get, NOW);
  assert.equal(r.code, 1); assert.match(r.out, /#7/);
  assert.ok(!seen.some((p) => p.includes('/issues/11/')), 'pull requests are not read');
  const ok = check('o/r', (p) => (p.includes('/comments') ? [] : gets[p] || []), NOW);
  assert.equal(ok.code, 0); assert.match(ok.out, /no drift/i);
});

test('drift: a stranger\'s marked comment is not read', () => {
  const gets = {
    'repos/o/r/issues?state=open&per_page=100&page=1': [{ number: 7, title: 'A', labels: [{ name: 'Approved (task)' }] }],
    'repos/o/r/issues/7/comments?per_page=100&page=1': [{ id: 2, body: flow('Running', 'Build (4 of 9)'), updated_at: '2026-12-17T13:00:00Z', author_association: 'NONE' }],
  };
  assert.equal(check('o/r', (p) => gets[p] || [], NOW).code, 0);
});
