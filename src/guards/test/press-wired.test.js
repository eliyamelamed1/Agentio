'use strict';
// Press hook wired (issue 125, flow 2): every install runs the launcher on PostToolUse for the comments and notifications tools, and
// the launcher hands that event to flow-press.js, so a press read with those tools is recorded.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const path = require('path');
const U = require('../../workflow/hooks/agentio-user-hooks');
const { EVENTS } = require('../launch'); const GH = require('./helper'); // GH.launch: its own process, as Claude Code runs it
const FH = require('../../workflow/hooks/test/helper');

const OUT = fs.readFileSync(path.join(__dirname, '..', '..', 'workflow', 'hooks', 'test', 'fixtures', 'press-tool-output.txt'), 'utf8');

test('Press hook wired: when a project is installed, should run the launcher on PostToolUse for the comments and notifications tools', () => {
  const w = U.wanted('${CLAUDE_PROJECT_DIR}/.claude');
  assert.ok(w.PostToolUse, 'the settings name PostToolUse');
  const m = new RegExp('^(?:' + w.PostToolUse.matcher + ')$');
  assert.ok(m.test('ArtifactComments'));
  for (const t of ['Bash', 'Edit', 'Read', 'ReadNotifications', 'mcp__claude-code-remote__ReadNotifications']) assert.ok(!m.test(t), t + ' is not watched (it relays other sessions\' messages)');
  assert.match(w.PostToolUse.hooks[0].command, /launch\.js" PostToolUse$/);
  assert.ok(U.EVENTS.includes('PostToolUse') && EVENTS.includes('PostToolUse'));
  assert.ok(U.HOOK_TIMEOUT.PostToolUse > 0);
});

test('Press hook wired: when the comments tool returns a press, should run the launcher on PostToolUse and record it', () => {
  const d = FH.project(); FH.at(d, 'questions', { asked: true, answered: false, pageStamp: 'abc123def456', askedAt: '2026-12-18T18:00:00.000Z' });
  const r = GH.launch('PostToolUse', d, { session_id: 'test-session', transcript_path: FH.TRANSCRIPT, tool_name: 'ArtifactComments', tool_input: { action: 'read' }, tool_response: OUT });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /"hookEventName":"PostToolUse"/);
  assert.equal(FH.state(d).answered, true); assert.equal(FH.state(d).mode, 'auto');
  // Any other tool's output: nothing, never a block.
  const o = FH.project(); FH.at(o, 'questions', { asked: true, answered: false, pageStamp: 'abc123def456', askedAt: '2026-12-18T18:00:00.000Z' });
  const ro = GH.launch('PostToolUse', o, { tool_name: 'Bash', tool_response: OUT });
  assert.equal(ro.code, 0); assert.equal(FH.state(o).answered, false);
});
