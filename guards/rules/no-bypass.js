'use strict';
// Never get around a check: no --no-verify, no git commit -n, no git hooks turned off (HUSKY=0, core.hooksPath, SKIP_HOOKS, HUSKY_SKIP_HOOKS).
const C = require('../cmd');
const OFF = 'turning the git hooks off';
// --no-verify and the abbreviations git takes for it (--no-veri, --no-verif); the loose way's text check uses it too (flow-loose-guard.js).
const NO_VERIFY = '--no-veri(?:fy?)?';
function why(c) {
  if (c.env && ('HUSKY' in c.env && c.env.HUSKY === '0' || 'SKIP_HOOKS' in c.env || 'SKIP_HOOK' in c.env || 'HUSKY_SKIP_HOOKS' in c.env)) return OFF;
  if (!/^git(\.exe)?$/.test(C.base(c.words[0]))) return null;
  if (c.words.some((w) => /core\.hookspath/i.test(w))) return OFF;
  if (c.words.some((w) => new RegExp('^' + NO_VERIFY + '$').test(w))) return '--no-verify';
  const i = c.words.indexOf('commit'); if (i > 0 && c.words.slice(i + 1).some((w, k, a) => /^-[a-zA-Z]*n[a-zA-Z]*$/.test(w) && !/^-[a-zA-Z]*m$/.test(a[k - 1] || ''))) return 'git commit -n';
  return null;
}
module.exports = {
  id: 'no-bypass', NO_VERIFY,
  covers: ['guides/git'],
  event: 'PreToolUse', applies: 'any task', defaultOn: true,
  what: '--no-verify, git commit -n, HUSKY=0, core.hooksPath: skipping the checks',
  run(input) {
    if (input.tool_name !== 'Bash' && input.tool_name !== 'PowerShell') return null;
    for (const c of C.commands((input.tool_input || {}).command, input.cwd)) { const w = why(c); if (w) return { block: w + ' skips the checks. Fix what the check found, or report it.' }; }
    return null;
  },
};
