'use strict';
// No force-push: it rewrites the remote's history (--force, -f, --force-with-lease, +ref, --mirror).
const C = require('../cmd');
module.exports = {
  id: 'force-push',
  covers: ['src/guides/git'],
  event: 'PreToolUse', applies: 'any task', defaultOn: true,
  what: 'git push --force, -f, --force-with-lease, +ref or --mirror',
  run(input) {
    if (input.tool_name !== 'Bash' && input.tool_name !== 'PowerShell') return null;
    for (const g of C.gitCalls((input.tool_input || {}).command, input.cwd)) {
      if (g.sub !== 'push') continue;
      const hit = g.args.find((a) => /^(--force(-with-lease|-if-includes)?(=.*)?|-[a-zA-Z]*f[a-zA-Z]*|--mirror)$/.test(a) || /^\+/.test(a));
      if (hit) return { block: 'force-pushing rewrites the remote\'s history (' + hit + '). Push without it; if the remote must be rewritten, ask the user to do it.' };
    }
    return null;
  },
};
