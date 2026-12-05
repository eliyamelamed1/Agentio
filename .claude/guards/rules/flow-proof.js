'use strict';
// The workflow engine at the end of a turn (workflow/hooks/flow-proof.js): no stop while tests, typecheck or lint are red, seals hold.
module.exports = {
  id: 'flow-proof',
  covers: ['workflow/skills/flow', 'guides/testing'],
  event: 'Stop', applies: 'any task', defaultOn: true,
  what: 'No end of turn while the checks are red, a seal is broken or files changed outside the task',
  run(input, ctx) { const r = ctx.engine('flow-proof').run(input); return r.code === 2 ? { block: r.err } : r.note ? { context: r.note } : null; },
};
