'use strict';
// Never get around a check: no --no-verify, no git commit -n, no git hooks turned off (HUSKY=0, core.hooksPath, SKIP_HOOKS, HUSKY_SKIP_HOOKS).
// The same on GitHub's side: no merge past the required checks as an admin (gh pr merge --admin), no write to a branch's protection or to
// the rulesets through the API (gh api). Reading them is not touched. No raw `gh pr merge` at all, in any form: a pull request merges
// only through STATE ship (workflow/hooks/flow-ship.js: it runs gh from node, never through the agent's shell, and decides when
// auto-merge may be on). Turning auto-merge off (--disable-auto, or removing the auto-merge label) stays free; ship's label and the
// auto-merge Action merge (issue 125), so putting that label on from the shell (gh pr/issue edit --add-label, a gh api write to an
// issue's labels) and GitHub's own auto-merge (gh api .../ccr/auto_merge) are refused like a merge.
const C = require('../cmd'); const { engine, HOOKS } = require('../common');
const OFF = 'turning the git hooks off';
const MERGE = 'a raw gh pr merge is not the way: a pull request merges only through STATE ship (node "' + engine('flow-lib').norm(HOOKS) + '/flow-state.js" ship) and GitHub\'s required checks. It turns auto-merge on when the rules allow it.';
// --no-verify and the abbreviations git takes for it (--no-veri, --no-verif); the loose way's text check uses it too (flow-loose-guard.js).
const NO_VERIFY = '--no-veri(?:fy?)?';
// gh api: the flags that take the next word as their value (it is not the path), and the ones that carry a field (a write, unless GET is asked).
const GH_VALUE = /^(-[XfFHqtp]|--(method|raw-field|field|header|input|jq|template|hostname|cache|preview))$/;
const GH_FIELD = /^(-[fF]|--(raw-field|field|input))(=|$)|^-[fF]./;
const PROTECTED = /\/branches\/[^/]+\/protection|\/rulesets/;
const AUTO_LABEL = /(^|[,=\]\s"'])auto-merge($|[,\s"'])/; // the label name in a value: "auto-merge", "bug,auto-merge", labels[]=auto-merge
/** a: the words after `gh`. */
function ghWhy(a) {
  const pr = a.indexOf('pr'); if (pr >= 0 && a[pr + 1] === 'merge' && a.some((w) => /^--admin(=|$)/.test(w))) return 'gh pr merge --admin';
  if (pr >= 0 && a[pr + 1] === 'merge' && !a.includes('--disable-auto')) return MERGE;
  // The auto-merge label is auto-merge (the auto-merge Action merges a labeled pull request): only STATE ship puts it on, from node.
  const ed = a.findIndex((w, k) => (w === 'pr' || w === 'issue') && a[k + 1] === 'edit');
  if (ed >= 0 && a.some((w, k) => (w === '--add-label' && AUTO_LABEL.test(a[k + 1] || '')) || (/^--add-label=/.test(w) && AUTO_LABEL.test(w.slice(12))))) return MERGE;
  const at = a.findIndex((w) => !/^-/.test(w)); if (a[at] !== 'api') return null;
  let path = null;
  let method = null;
  let fields = false;
  let input = false;
  const values = [];
  for (let i = at + 1; i < a.length; i++) {
    const w = a[i]; const m = /^(?:-X|--method)(?:=?(.+))?$/.exec(w);
    if (m) { method = String(m[1] || a[++i] || '').toUpperCase(); continue; }
    if (GH_FIELD.test(w)) { fields = true; if (/^--input(=|$)/.test(w)) input = true; values.push(/^-[fF]./.test(w) ? w.slice(2) : /=/.test(w) && /^--/.test(w) ? w.slice(w.indexOf('=') + 1) : a[i + 1] || ''); }
    if (GH_VALUE.test(w)) i++; else if (path === null && !/^-/.test(w)) path = w;
  }
  const writes = method ? /^(PUT|PATCH|POST|DELETE)$/.test(method) : fields; // gh sends POST once a field is given
  if (writes && /\/pulls\/[^/]+\/merge$/.test(path || '')) return MERGE; // the same merge, through the API
  if (writes && method !== 'DELETE' && /\/pulls\/[^/]+\/ccr\/auto_merge\/?$/.test(path || '')) return MERGE; // GitHub's own auto-merge
  if (writes && method !== 'DELETE' && /\/issues\/[^/]+\/labels\/?$/.test(path || '') && (input || values.some((v) => AUTO_LABEL.test(v)))) return MERGE; // the label, through the API (a file's labels cannot be read: refused)
  return writes && PROTECTED.test(path || '') ? 'changing the branch protection or the rulesets with gh api' : null;
}
function why(c) {
  if (c.env && ('HUSKY' in c.env && c.env.HUSKY === '0' || 'SKIP_HOOKS' in c.env || 'SKIP_HOOK' in c.env || 'HUSKY_SKIP_HOOKS' in c.env)) return OFF;
  if (/^gh(\.exe)?$/.test(C.base(c.words[0]))) return ghWhy(c.words.slice(1));
  if (!/^git(\.exe)?$/.test(C.base(c.words[0]))) return null;
  if (c.words.some((w) => /core\.hookspath/i.test(w))) return OFF;
  if (c.words.some((w) => new RegExp('^' + NO_VERIFY + '$').test(w))) return '--no-verify';
  const i = c.words.indexOf('commit'); if (i > 0 && c.words.slice(i + 1).some((w, k, a) => /^-[a-zA-Z]*n[a-zA-Z]*$/.test(w) && !/^-[a-zA-Z]*m$/.test(a[k - 1] || ''))) return 'git commit -n';
  return null;
}
module.exports = {
  id: 'no-bypass', NO_VERIFY,
  covers: ['src/guides/git'],
  event: 'PreToolUse', applies: 'any task', defaultOn: true,
  what: '--no-verify, git commit -n, HUSKY=0, core.hooksPath, gh pr merge --admin, a gh api write to branch protection or rulesets: skipping the checks. A raw gh pr merge (only STATE ship merges)',
  run(input) {
    if (input.tool_name !== 'Bash' && input.tool_name !== 'PowerShell') return null;
    for (const c of C.commands((input.tool_input || {}).command, input.cwd)) { const w = why(c); if (w) return { block: w === MERGE ? w : w + ' skips the checks. Fix what the check found, or report it.' }; }
    return null;
  },
};
