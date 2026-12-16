'use strict';
// Check once, never wait in a loop: no sleep over 30 seconds, no sleep inside a while/until/for loop. Off by default.
const C = require('../cmd');
const MAX_SLEEP_SECONDS = 30;
module.exports = {
  id: 'no-poll', event: 'PreToolUse', applies: 'any task', defaultOn: false,
  what: 'sleep over 30 s, or a sleep inside a loop (off by default)',
  run(input) {
    if (input.tool_name !== 'Bash' && input.tool_name !== 'PowerShell') return null;
    const cmd = C.withoutHeredocs((input.tool_input || {}).command); const m = /\bsleep\s+(\d+)/.exec(cmd);
    if (!m || (Number(m[1]) <= MAX_SLEEP_SECONDS && !/\b(while|until|for)\b/.test(cmd))) return null;
    return { block: 'waiting in a loop or sleeping over ' + MAX_SLEEP_SECONDS + ' s. Run the long command in the background instead (run_in_background, or Monitor with an until-condition): you are told when it ends, so go on with other work meanwhile.' };
  },
};
