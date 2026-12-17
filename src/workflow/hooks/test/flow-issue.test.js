'use strict';
// flow-issue render(): the text of the one "Flow state" comment a flow keeps on its GitHub issue (issue 108).
// Pure: state and the decisions text in, markdown out. Nothing here reaches GitHub.
const test = require('node:test'); const assert = require('node:assert'); const path = require('path');
const I = require(path.join(__dirname, '..', 'flow-issue.js'));

const state = (over) => Object.assign({
  active: true, type: 'feature', task: 'Mirror the state (#108)', issue: 108,
  phases: ['questions', 'plan', 'tests', 'build', 'simplify', 'verify', 'review', 'retro', 'explain'], phase: 'build',
  approvals: { plan: true, explain: false }, mode: 'auto',
  receipts: { answers: { at: '2026-12-17T12:28:59.000Z', session: 's1' }, plan: { at: '2026-12-17T12:45:00.000Z', session: 's1' } },
  tasks: [{ id: 'T1', title: 'Comment text', doneAt: '2026-12-17T13:00:00.000Z' }, { id: 'T2', title: 'GitHub write' }],
  current: 'T2', started: '2026-12-17T12:21:00.000Z',
}, over || {});
const DECISIONS = ['# Decisions', '', '## Owner answers (17 Dec)', '1. Flow ends → keep the comment.', '2. Claim → free after 3 hours.', '',
  '## My calls', ...Array.from({ length: 20 }, (_, i) => '- Call ' + (i + 1) + ' ' + 'x'.repeat(i === 0 ? 300 : 5))].join('\n');
const NOW = '2026-12-17T13:10:00.000Z';

test('render: the marker comes first, then the status, step, branch, PR and tasks', () => {
  const t = I.render(state(), { decisions: DECISIONS, branch: 'claude/x', pr: 'https://github.com/o/r/pull/7', now: NOW });
  assert.equal(t.split('\n')[0], I.MARKER);
  assert.match(t, /Running/);
  assert.match(t, /Step:\*\* Build \(4 of 9\)/);
  assert.match(t, /claude\/x/);
  assert.match(t, /pull\/7/);
  assert.match(t, /- \[x\] T1 Comment text/);
  assert.match(t, /- \[ \] T2 GitHub write \(current\)/);
  assert.match(t, /Last seen:\*\* 2026-12-17 13:10 UTC/);
});

test('render: the mode, each approval with its time, and the owner\'s answers', () => {
  const t = I.render(state(), { decisions: DECISIONS, now: NOW });
  assert.match(t, /Mode:\*\* Auto/);
  assert.match(t, /Answers:? 2026-12-17 12:28 UTC/);
  assert.match(t, /Plan approved:? 2026-12-17 12:45 UTC/);
  assert.match(t, /1\. Flow ends → keep the comment\./);
  assert.match(t, /2\. Claim → free after 3 hours\./);
});

test('sections: list lines before any heading are decisions, never the owner\'s answers', () => {
  const s = I.sections('- Early call\n## Owner answers\n1. Yes\n## My calls\n- Later call\n');
  assert.deepEqual(s.answers, ['1. Yes']); assert.deepEqual(s.other, ['- Early call', '- Later call']);
});

test('render: decisions are a short list, at most 15 lines of at most 160 characters', () => {
  const t = I.render(state(), { decisions: DECISIONS, now: NOW });
  const calls = t.split('\n').filter((l) => /Call \d+/.test(l));
  assert.equal(calls.length, 15);
  for (const l of calls) assert.ok(l.length <= 162, l.length + ': ' + l);
  assert.doesNotMatch(t, /Call 16/);
});

test('render: the claim line names the session and its time; no claim, no line', () => {
  const claimed = I.render(state({ claim: { session: 'sess-abc', at: '2026-12-17T12:50:00.000Z' } }), { now: NOW });
  assert.match(claimed, /Claimed by:\*\* sess-abc since 2026-12-17 12:50 UTC/);
  assert.doesNotMatch(I.render(state(), { now: NOW }), /Claimed by/);
});

test('render: a finished or stopped flow says so first, with the date', () => {
  const fin = I.render(state({ active: false, done: '2026-12-18T09:00:00.000Z', approvals: { plan: true, explain: true } }), { now: NOW });
  assert.match(fin.split('\n').slice(0, 3).join('\n'), /Finished 2026-12-18/);
  const stop = I.render(state({ active: false, stopped: '2026-12-18T10:00:00.000Z' }), { now: NOW });
  assert.match(stop.split('\n').slice(0, 3).join('\n'), /Stopped 2026-12-18/);
});

test('render: with no decisions file and no tasks it still builds', () => {
  const t = I.render(state({ tasks: [], current: null, receipts: {} }), {});
  assert.match(t, /Step:\*\*/);
  assert.match(t, /no tasks yet/);
});
