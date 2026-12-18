'use strict';
// Never get around a check: no --no-verify, no git commit -n, no git hooks turned off (HUSKY=0, core.hooksPath, SKIP_HOOKS, HUSKY_SKIP_HOOKS).
// The same on GitHub's side: no merge past the required checks as an admin (gh pr merge --admin), no write to a branch's protection or to
// the rulesets through the API (gh api). Reading them is not touched. No raw `gh pr merge` at all, in any form: a pull request merges
// only through STATE ship (workflow/hooks/flow-ship.js: it runs gh from node, never through the agent's shell, and decides when
// auto-merge may be on). Turning auto-merge off (--disable-auto) stays free.
const C = require('../cmd'); const { engine, HOOKS } = require('../common');
const OFF = 'turning the git hooks off';
const MERGE = 'a raw gh pr merge is not the way: a pull request merges only through STATE ship (node "' + engine('flow-lib').norm(HOOKS) + '/flow-state.js" ship) and GitHub\'s required checks. It turns auto-merge on when the rules allow it.';
// --no-verify and the abbreviations git takes for it (--no-veri, --no-verif); the loose way's text check uses it too (flow-loose-guard.js).
const NO_VERIFY = '--no-veri(?:fy?)?';
// gh api: the flags that take the next word as their value (it is not the path), and the ones that carry a field (a write, unless GET is asked).
const GH_VALUE = /^(-[XfFHqtp]|--(method|raw-field|field|header|input|jq|template|hostname|cache|preview))$/;
const GH_FIELD = /^(-[fF]|--(raw-field|field|input))(=|$)|^-[fF]./;
const PROTECTED = /\/branches\/[^/]+\/protection|\/rulesets/;
// The owner's own acts on a task's issue (workflow/hooks/flow-board-ok.js, issue 122): the comment "approved" lets the task run in Auto
// mode, and taking the "On hold" label off releases a held task. The agent's shell may do neither. A tripwire, not a sandbox
// (docs/decisions/0018): a body read from a file, graphql, curl, or a comment tool that is not the shell are not seen.
const APPROVE = 'the comment "approved" on an issue is the owner\'s own act: it lets the task run alone, so only the owner writes it. Tell the owner the task is ready.';
const RELEASE = 'taking the On hold label off a task is the owner\'s own act: only the owner releases a held task. Leave the task and take another.';
const ALIAS = 'a gh alias hides what a later command does (it could write the owner\'s approval of a task, or release a held one). Write the gh command out in full.';
const OWN = [APPROVE, RELEASE, ALIAS];
const WORD = /^\s*approved[.!]?\s*$/i;
const HOLD = /^on(?:%20|\+|\s)hold$/i;
const TEXT_FLAG = /^(?:--body|-b|--comment|-c)$/;
const UNLABEL = /^--remove-label$/;
/** a: the words after `gh`. The owner's own act it would do, or null. */
function ownerAct(a) {
  for (let i = 0; i < a.length; i++) {
    const w = a[i];
    const eq = /^(--[a-z-]+)=([\s\S]*)$/.exec(w);
    const flag = eq ? eq[1] : w;
    const value = eq ? eq[2] : a[i + 1];
    if (TEXT_FLAG.test(flag) && WORD.test(value || '')) return APPROVE;
    const short = /^-[bc]=?([\s\S]+)$/.exec(w); // -bapproved, -b=approved
    if (short && WORD.test(short[1])) return APPROVE;
    if (/(?:^|=|^-[fF])body=\s*approved[.!]?\s*$/i.test(w)) return APPROVE; // gh api -f body=approved, --field=body=approved, -fbody=approved
    if (UNLABEL.test(flag) && String(value || '').split(',').some((l) => HOLD.test(l.trim()))) return RELEASE;
  }
  // A gh alias runs later under a name that says nothing, with words added at its end: no new alias from the agent's shell.
  const alias = a.indexOf('alias');
  if (alias >= 0 && /^(set|import)$/.test(a[alias + 1] || '')) return ALIAS;
  const label = a.indexOf('label');
  if (label >= 0 && /^(delete|edit)$/.test(a[label + 1] || '') && a.slice(label + 2).some((w) => HOLD.test(w))) return RELEASE;
  return null;
}
/** a: the words after `gh`. */
function ghWhy(a) {
  const own = ownerAct(a);
  if (own) return own;
  const pr = a.indexOf('pr'); if (pr >= 0 && a[pr + 1] === 'merge' && a.some((w) => /^--admin(=|$)/.test(w))) return 'gh pr merge --admin';
  if (pr >= 0 && a[pr + 1] === 'merge' && !a.includes('--disable-auto')) return MERGE;
  const at = a.findIndex((w) => !/^-/.test(w)); if (a[at] !== 'api') return null;
  let path = null; let method = null; let fields = false;
  for (let i = at + 1; i < a.length; i++) {
    const w = a[i]; const m = /^(?:-X|--method)(?:=?(.+))?$/.exec(w);
    if (m) { method = String(m[1] || a[++i] || '').toUpperCase(); continue; }
    if (GH_FIELD.test(w)) fields = true;
    if (GH_VALUE.test(w)) i++; else if (path === null && !/^-/.test(w)) path = w;
  }
  const writes = method ? /^(PUT|PATCH|POST|DELETE)$/.test(method) : fields; // gh sends POST once a field is given
  if (writes && /\/pulls\/[^/]+\/merge$/.test(path || '')) return MERGE; // the same merge, through the API
  // The On hold label taken off through the API: that one label, every label of the issue (DELETE or a PUT that replaces them), or the
  // label itself.
  if (/^(DELETE|PATCH)$/.test(method || '') && HOLD.test(decodeURIComponent(String(path || '').split('/labels/')[1] || ''))) return RELEASE;
  if (/^(DELETE|PUT)$/.test(method || '') && /\/issues\/[^/]+\/labels$/.test(path || '')) return RELEASE;
  if (writes && /\/issues\/[^/]+$/.test(path || '') && a.some((w) => /(?:^|=|^-[fF])labels(?:\[\])?=/.test(w))) return RELEASE; // an issue update that sets all its labels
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
/** `STATE start ... --issue N` is about to run: this hook, in Claude Code's own environment, reads the owner's board approval of
 *  that issue from GitHub and keeps it for the start (flow-board-ok.js). The start itself never reads GitHub: its PATH is the agent's.
 *  Read for the folder the command runs in, the session's, and the project a --project names; one read per GitHub repo. */
function witnessStart(c, input) {
  try {
    const w = c.words;
    const at = w.indexOf('--issue');
    const n = at >= 0 ? Number(String(w[at + 1] || '').replace(/^#/, '')) : NaN;
    if (!(n >= 1) || !w.includes('start') || !w.some((x) => C.base(x) === 'flow-state.js')) return;
    const path = require('path');
    const I = engine('flow-issue');
    const root = engine('flow-lib').projectDir(input);
    const named = w[w.indexOf('--project') + 1];
    const dirs = [c.here, input.cwd, root].concat(w.includes('--project') && named ? [path.join(root, 'projects', named)] : []);
    const seen = new Set();
    for (const d of dirs) { const repo = d ? I.repoOf(d) : null; if (!repo || seen.has(repo)) continue; seen.add(repo); engine('flow-board-ok').witness(d, n); }
  } catch (e) { /* nothing kept: the start grants nothing */ }
}
module.exports = {
  id: 'no-bypass', NO_VERIFY,
  covers: ['src/guides/git'],
  event: 'PreToolUse', applies: 'any task', defaultOn: true,
  what: '--no-verify, commit -n, HUSKY=0, core.hooksPath, a raw gh pr merge (only STATE ship merges), gh api writes to branch protection or rulesets. The owner\'s own acts: the comment "approved", On hold off',
  run(input) {
    if (input.tool_name !== 'Bash' && input.tool_name !== 'PowerShell') return null;
    const cmds = C.commands((input.tool_input || {}).command, input.cwd);
    for (const c of cmds) { const w = why(c); if (w) return { block: w === MERGE || OWN.includes(w) ? w : w + ' skips the checks. Fix what the check found, or report it.' }; }
    for (const c of cmds) witnessStart(c, input);
    return null;
  },
};
