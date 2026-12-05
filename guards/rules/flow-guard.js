'use strict';
// The workflow engine before a tool call (workflow/hooks/flow-guard.js): plan lock, test lock, task files, kit protection.
module.exports = {
  id: 'flow-guard',
  covers: ['workflow/skills/flow', 'workflow/hooks', 'guides/testing', 'docs/decisions/0002-two-layers-guard-before-seals-after.md'],
  event: 'PreToolUse', applies: 'any task', defaultOn: true,
  what: 'Plan lock, test lock, task files, the kit and Claude\'s transcripts; hooks or kit scripts run by hand',
  run(input, ctx) { const r = ctx.engine('flow-guard').run(input, { record: false }); ctx.written = r.written || []; return r.block ? { block: r.block } : null; },
};
