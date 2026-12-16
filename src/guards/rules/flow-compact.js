'use strict';
// The workflow engine at a compaction (workflow/hooks/flow-compact.js): before one (PreCompact: a typed /compact or an automatic one)
// its text tells the summary what to keep; after one (SessionStart, source "compact") it gives the flow's state back. Text only: on
// these two events the launcher never blocks, caps the text at 10,000 characters and logs it.
module.exports = {
  id: 'flow-compact',
  covers: ['src/workflow/skills/flow'],
  event: ['PreCompact', 'SessionStart'], applies: 'any task', defaultOn: true,
  what: 'At a compaction: tells the summary what to keep (step, task, decisions, notes) and gives the flow\'s state back after it; never blocks',
  run(input, ctx) { const t = ctx.engine('flow-compact').text(ctx.event, input, ctx); return t ? { context: t } : null; },
};
