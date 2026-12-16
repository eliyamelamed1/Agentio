'use strict';
// The workflow engine before a tool call (workflow/hooks/flow-guard.js): plan lock, test lock, task files, kit protection.
module.exports = {
  id: 'flow-guard',
  covers: ['src/workflow/skills/flow', 'src/workflow/hooks', 'src/guides/testing', 'docs/decisions/0002-two-layers-guard-before-seals-after.md'],
  event: 'PreToolUse', applies: 'any task', defaultOn: true,
  what: 'Plan lock, test lock, task files, the kit and Claude\'s transcripts; hooks or kit scripts run by hand',
  // The loose way's records (flow-loose-guard.js) are saved in the commit: only when no rule blocked the call.
  run(input, ctx) { const r = ctx.engine('flow-guard').run(input, { record: false }); ctx.written = r.written || []; return r.block ? { block: r.block } : r.loose && r.loose.length ? { commit: () => ctx.engine('flow-loose-guard').commit(r.loose) } : null; },
};
