'use strict';
// The workflow engine at the end of a turn (workflow/hooks/flow-proof.js): no stop while tests, typecheck or lint are red, seals hold.
// SubagentStart/SubagentStop keep its ledger of helper agents still at work (flow-helpers.js): recorded once no rule blocked, never a block.
module.exports = {
  id: 'flow-proof',
  covers: ['src/workflow/skills/flow', 'src/guides/testing'],
  event: ['Stop', 'SubagentStart', 'SubagentStop'], applies: 'any task', defaultOn: true,
  what: 'No end of turn while the checks are red, a seal is broken or files changed outside the task',
  run(input, ctx) {
    if (ctx.event !== 'Stop') return { commit: () => ctx.engine('flow-helpers').onEvent(ctx.event, input) };
    const r = ctx.engine('flow-proof').run(input); return r.code === 2 ? { block: r.err } : r.note ? { context: r.note } : null;
  },
};
