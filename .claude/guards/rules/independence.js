'use strict';
// Who wrote it does not review it (team/INDEPENDENCE.md): records who wrote each file once every rule has let the call through.
// Its checks run inside the engine: at the user's ok on the plan (flow-turn) and when a review is recorded (flow-state).
module.exports = {
  id: 'independence',
  covers: ['src/team/roles', 'src/workflow/skills/flow', 'docs/decisions/0005-independence-by-agent-id.md'],
  event: 'PreToolUse', applies: 'any task', defaultOn: true,
  what: 'Records who wrote what, so a review by its own author is refused',
  run(input, ctx) { const w = ctx.written || []; return w.length ? { commit: () => ctx.engine('flow-guard').record(w, input) } : null; },
};
