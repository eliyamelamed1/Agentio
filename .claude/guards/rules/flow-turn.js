'use strict';
// The workflow engine on a prompt (workflow/hooks/flow-turn.js): the step list, approvals, kit ok, seal ok, scope ok, /flow reset.
// Its texts carry their priority (the answer to an approval, an alarm, the phase text) for the launcher's cap.
module.exports = {
  id: 'flow-turn',
  covers: ['src/workflow/skills/flow', 'docs/decisions/0003-receipts-instead-of-refusing-approvals.md', 'docs/decisions/0011-the-result-is-always-shown-to-the-user.md'],
  event: 'UserPromptSubmit', applies: 'any task', defaultOn: true,
  what: 'The flow\'s step list and the user\'s approvals: an approval is the whole message, and each one leaves a receipt',
  run: (input, ctx) => ({ context: ctx.engine('flow-turn').parts(input) }),
};
