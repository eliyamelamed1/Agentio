'use strict';
// The size gate (docs/decisions/0036): a plan over 60 min of agent work or 400 changed lines is refused until it is split into
// `parts`, each at most 60 min / 400 lines; the plan page shows the parts as a stack of pull requests. Real input: the plan fixture.
const test = require('node:test'); const assert = require('node:assert');
const { B, plan } = require('./plan-fixture');
const problems = (d) => B.validate('plan', d).join('|');
/** Three tasks of 30 min: 90 min in all. */
const big = (patch) => plan((d) => { d.tasks.forEach((t) => { t.estimate = 30; }); if (patch) patch(d); });
const twoParts = (d) => { d.parts = [{ title: 'The counter', tasks: ['T1'], estimate: 30, lines: 120 }, { title: 'The lock and its page', tasks: ['T2', 'T3'], estimate: 45, lines: 230 }]; };

test('A plan over 60 min with no parts is refused with the reason; split into two parts it is valid', () => {
  assert.match(problems(big()), /too big: split into parts of at most 60 min \/ 400 lines \(this plan: 90 min\)/);
  assert.match(problems(plan((d) => { d.estimate = 90; })), /too big/, 'the plan\'s own estimate counts');
  assert.deepEqual(B.validate('plan', big(twoParts)), []);
  assert.deepEqual(B.validate('plan', plan((d) => { d.tasks.forEach((t) => { t.estimate = 20; }); })), [], '60 min is not too big');
  assert.deepEqual(B.validate('plan', plan()), [], 'no estimate: nothing to judge');
});

test('Over 400 changed lines is too big too; lines must be a number', () => {
  assert.match(problems(plan((d) => { d.lines = 401; })), /too big.*401 lines/);
  assert.deepEqual(B.validate('plan', plan((d) => { d.lines = 400; })), []);
  assert.match(problems(plan((d) => { d.lines = 'many'; })), /plan: lines must be a number/);
});

test('A part over 60 min or 400 lines is refused, and so is a part with a task that is not in the plan or in two parts', () => {
  assert.match(problems(big((d) => { twoParts(d); d.parts[1].estimate = 61; })), /part 2: estimate must be minutes from 1 to 60/);
  assert.match(problems(big((d) => { twoParts(d); d.parts[0].lines = 401; })), /part 1: lines must be changed lines from 1 to 400/);
  assert.match(problems(big((d) => { twoParts(d); d.parts[0].tasks.push('T9'); })), /part 1: task T9 is not a task of this plan/);
  assert.match(problems(big((d) => { twoParts(d); d.parts[1].tasks.push('T1'); })), /part 2: task T1 is in part 1 already/);
  assert.match(problems(big((d) => { twoParts(d); d.parts[1].tasks = ['T2']; })), /T3: in no part/);
  assert.match(problems(big((d) => { d.parts = [d.parts]; })), /parts: a list of 2 parts or more/);
  assert.match(problems(big((d) => { twoParts(d); d.tasks[0].needs = ['T2']; })), /T1 \(part 1\) needs T2, which is built later in part 2/);
});

test('A research plan ships no pull request: it is never too big', () => {
  const d = big(); d.type = 'research'; assert.doesNotMatch(B.validate('plan', d, { type: 'research' }).join('|'), /too big/);
});

test('The plan page shows the parts in order as a stack: part 1 on main, part 2 on part 1', () => {
  const s = B.render('plan', big(twoParts));
  const rows = [...s.matchAll(/<li data-part="(\d)">([\s\S]*?)<\/li>/g)].map((m) => m[2]);
  assert.equal(rows.length, 2);
  assert.match(rows[0], /^Part 1 of 2 · base main: The counter <span class="muted">\(T1 · ~30 min · ~120 lines\)/);
  assert.match(rows[1], /^Part 2 of 2 · on part 1: The lock and its page <span class="muted">\(T2, T3 · ~45 min · ~230 lines\)/);
  assert.doesNotMatch(B.render('plan', plan()), /data-part=/, 'no parts: no stack');
});
