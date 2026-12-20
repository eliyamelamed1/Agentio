'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { project, say } = require('./helper');

test('no flow open: the line tells the agent to start with --tier (the flow skill holds the rules), and keeps its old phrases', () => {
  const r = say(project(), 'add a login page that touches several files');
  assert.match(r.out, /start <type> "<task in one line>" --tier N/);
  assert.match(r.out, /No flow is open/); assert.match(r.out, /start the flow by yourself/); assert.match(r.out, /one-file tweak: just do it, no flow/);
});
test('/flow typed: the forced start line also names the tier rules and --tier', () => {
  const r = say(project(), '/flow add a login page');
  assert.match(r.out, /You MUST start the flow/); assert.match(r.out, /tier <files> <risk yes\|no> <clear yes\|no>/); assert.match(r.out, /--tier <N> --why/);
});
test('the tier step is for a task that needs planning: a one-file tweak is still told to just do it', () => {
  const out = say(project(), 'rename a variable in one file').out;
  assert.match(out, /A quick question or a one-file tweak: just do it, no flow\./);
});
