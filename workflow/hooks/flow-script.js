'use strict';
// Script files for flow-guard: running one is allowed in every form (./x, bash x, source x, node x, python x, npm run x), and the
// seals catch what it changes, unless what the file says reaches the kit: a kit hook, the launcher, the flow state folder or the
// Claude settings. Such a script could feed a hook a made-up prompt (an approval) or change its state, so it is blocked, with or
// without a flow open. The kit's own scripts (flow-state.js, the page builders ...) are trusted by path; flow-guard adds that check,
// and kitScript below (KIT_SCRIPTS: the read-and-generate scripts, by exact path and arguments). One test file: node run-tests.js --only <file>.
const fs = require('fs');
const L = require('./flow-lib');
// The launcher (guards/launch.js) runs them all: known by its folder, since "launch.js" alone is a common name.
const LAUNCHER = /(^|[\\/])guards[\\/]+launch(\.[cm]?js)?$/i;
// Every kit module by name (flow-state, flow-supervisor ...: the files beside this one), and the guards that keep the hooks' records
// (independence: who wrote what, the supervisor's verdicts; receipts: the user's approvals). In any script only by the kit's path
// (guards/independence, hooks/flow-stats, 'guards', 'receipts'): a project's own receipts.js or "independence" is not the kit's. By bare
// name (./receipts, 'independence', flow-stats) only in a script that sits in a kit folder, and in the kit's own scripts (FEEDS).
const MODULES = (() => { try { return fs.readdirSync(__dirname).filter((f) => /^flow-[\w-]+\.js$/.test(f) && f !== 'flow-state.js').map((f) => f.slice(5, -3)); } catch (e) { return []; } })(); // flow-state.js: the agent's own command
const MOD = '(' + (MODULES.length ? MODULES.join('|') : 'turn') + ')';
const RECORDS_PATH = 'guards[\\\\/]+(independence|receipts)\\b|guard\\(\\s*[\'"`](independence|receipts)|guards[\\\\/]*[\'"`]\\s*,\\s*[\'"`](independence|receipts)';
const RECORDS_BARE = '\\.{1,2}[\\\\/](independence|receipts)(\\.[cm]?js)?[\'"`]|\\b(independence|receipts)\\.[cm]?js\\b|[\'"`]independence[\'"`]';
const RECORDS_TEXT = RECORDS_PATH + '|' + RECORDS_BARE; // FEEDS: the kit's own scripts
const MOD_PATH = 'hooks[\\\\/]+flow-' + MOD + '\\b|hooks[\\\\/]*[\'"`]\\s*,\\s*[\'"`]flow-' + MOD + '\\b';
const HOOK_TEXT = new RegExp('(?<![\\w-])flow-(turn|proof|guard|lib|kit|seal|home|helpers)\\b|agentio-(user-hooks|packs(-run|-lib)?)|\\.claude[\\\\/]+(hooks|guards)|flow[\\\\/]+hooks|guards[\\\\/]+launch\\b|'
  + RECORDS_PATH + '|' + MOD_PATH, 'i');
const IN_KIT = new RegExp(RECORDS_BARE + '|(?<![\\w-])flow-' + MOD + '\\b', 'i'); // read only in a script that sits in a kit folder
/** A kit folder: .claude/hooks or .claude/guards, or workflow/hooks or guards/ of a kit repo (it holds workflow/hooks/flow-lib.js). */
const kitDir = (d) => { const m = /^(.*)[\\/](\.claude[\\/]+(hooks|guards)|workflow[\\/]+hooks|guards)$/i.exec(String(d)); return !!m && (/^\.claude/i.test(m[2]) || fs.existsSync(m[1] + '/workflow/hooks/flow-lib.js')); };
const MAX_SCRIPT = 64 * 1024; // a bigger file is not read
const REACH = [
  [/guards[\\/]+launch\b|\.claude[\\/]+guards/i, 'the launcher'],
  [HOOK_TEXT, 'a kit hook'],
  [/flow-state[\\/]/i, 'the state folder'],
  [/\.claude[\\/]+settings/i, '.claude/settings'],
];
// While a flow is open only: Claude Code itself (a nested session, the Agent SDK, which could resume this flow's session and sign as its
// supervisor) and the pieces a script would build the records' path from. A tripwire: the supervisor's run ledger is the real check.
const NESTED = 'Claude Code or its Agent SDK (a nested session)'; const PIECES = 'the hooks\' records (by pieces of their path)';
const CLAUDE_TEXT = /claude-code|claude[-_]agent[-_]sdk|\bclaude\b[^\n]*?\s(-p|--print|--agents?|-c|--continue|-r|--resume|--session-id)\b/i;
const REACH_FLOW = [[CLAUDE_TEXT, NESTED], [/authors\.jsonl|flow-['"`]\s*\+|['"`]\.claude['"`]|\.claude[\\/]+flow-|\.claude[\\/]*['"`]\s*\+/i, PIECES]];
/** Is this why (scriptRun's) a reach that blocks only while a flow is open? */
const flowOnly = (why) => [NESTED, PIECES].some((l) => String(why).endsWith(l));
/** Checks the kit trusts by path (its own scripts: flow-state.js, the page builders, guides/lib.js ...); flow-guard adds them.
 *  Each gets the file and, when the command runs it plainly (node <file> or <file> as the command), the arguments after it. */
const trusted = [];
const reachOf = (text) => { const hit = REACH.concat(REACH_FLOW).find(([re]) => re.test(text)); return hit ? hit[1] : null; };
/** The text with its comments taken out (// and /* *\/, or # with hash), and its string literals emptied unless keepStrings: what a
 *  pattern count or a tripwire reads, so `// assert` or a quoted word does not count as code. A scanner, not a parser. */
function codeOnly(text, keepStrings, hash) {
  const s = String(text); const n = s.length; let out = ''; let i = 0;
  while (i < n) {
    const c = s[i]; const d = s[i + 1];
    if (!hash && c === '/' && (d === '/' || d === '*')) { const j = d === '/' ? s.indexOf('\n', i) : s.indexOf('*/', i + 2); i = j < 0 ? n : d === '/' ? j : j + 2; out += ' '; continue; }
    if (hash && c === '#') { const j = s.indexOf('\n', i); i = j < 0 ? n : j; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const q = hash && s.startsWith(c + c + c, i) ? c + c + c : c; let j = i + q.length;
      while (j < n && !s.startsWith(q, j)) { if (s[j] === '\\') j++; else if (q.length === 1 && c !== '`' && s[j] === '\n') break; j++; }
      const end = Math.min(n, s.startsWith(q, j) ? j + q.length : j); out += keepStrings ? s.slice(i, end) : q + q; i = end; continue;
    }
    out += c; i++;
  }
  return out;
}
/** The file a word names, if it is a script the guard reads: it exists, it is under MAX_SCRIPT, and the kit does not trust it. */
function scriptFile(word, here, R, args) {
  const p = word && !/^-/.test(word) && here ? R.dir(word, here) : null; if (!p) return null;
  let st; try { st = fs.statSync(p); } catch (e) { return null; }
  if (!st.isFile() || st.size > MAX_SCRIPT || trusted.some((f) => f(p, args))) return null;
  return p;
}
/** Why running this file reaches the kit ("evil.sh mentions the launcher"), or null. */
function scriptReach(word, here, R, args) {
  const p = scriptFile(word, here, R, args); if (!p) return null;
  const text = fs.readFileSync(p, 'utf8'); let what = reachOf(text) || (kitDir(require('path').dirname(p)) && IN_KIT.test(text) ? 'a kit hook' : null);
  if ((what === 'a kit hook' || what === 'the launcher') && L.isTestFile(L.norm(p)) && !testFeeds(text)) what = null; // a test that only loads a hook runs
  return what ?base(word) + ' mentions ' + what + (CHANGED.has(p) ? '; ' + ONCE_COMMITTED : '') : null;
}
// The kit's own read-and-generate scripts. Their text names the hooks (they read the kit), so the rule above would block them. Trusted
// here by exact path in the kit's root (it holds workflow/hooks/flow-lib.js), separate from KIT_SOURCE (which also locks what it names),
// with the arguments listed only: no folder argument, no seal or vendored-file write; a script's own refusals stay (evals/check.js
// --update-baseline with a flow open). Only while the file is as committed at HEAD or the current task names it (a task may change it),
// and never when its text feeds a hook a prompt or reaches the live kit or the state folder. Any doubt: read like any other script.
const REF = /^[\w./~^@{}][\w./~^@{}-]*$/;
const KIT_SCRIPTS = {
  'scripts/decisions.js': { flags: ['--write', '--check'] }, 'scripts/guide.js': { flags: ['--check', '--json'] },
  'scripts/test-map.js': { flags: ['--json'], valued: { '--base': REF } }, 'scripts/test-times.js': { flags: ['--last'], valued: { '--top': /^\d{1,3}$/ } },
  'scripts/facts-scan.js': { flags: [] }, 'scripts/vendor.js': { flags: ['--check'] }, 'factory/contents.js': { flags: ['--write', '--check'] },
  'evals/check.js': { flags: ['--compare', '--no-record', '--json'] },
};
// Read on the text without its comments: a hook fed a prompt, the state folder, the settings, the records' guards (independence,
// receipts) or Claude Code itself. Any of them, committed or not: never trusted.
const FEEDS = (raw) => { const t = codeOnly(raw, true); return (/(?<![\w-])flow-(turn|proof|guard|state)\b|agentio-user-hooks|\blaunch(\.[cm]?js)?\b/i.test(t) && /prompt|hook_event_name/i.test(t)) || /(?<![\w-])flow-state[\\/]|\.claude[\\/]+(settings|hooks|guards)|authors\.jsonl/i.test(t) || new RegExp(RECORDS_TEXT, 'i').test(t) || CLAUDE_TEXT.test(t); };
// A test file (L.isTestFile) that names a kit hook runs, both ways, unless it feeds one: a prompt or an event name, stdin, a pipe into a
// runtime (feeding through a file), or what FEEDS reads (the live kit, the state folder, the records, Claude Code). Any other script that
// names a hook stays blocked as before.
const testFeeds = (raw) => FEEDS(raw) || /prompt|hook_event_name|\bstdin\b|\binput\s*:|\|\s*(node|nodejs|bun|deno)\b|(?<![\w-])(flow-[\w-]+|launch)(\.[cm]?js)?['"`]?\s*<(?!<)/i.test(codeOnly(raw, true));
// A script trusted only because the current task names it (changed since HEAD) loads nothing of the kit: no hook module, no guard.
const LOADS_KIT = /workflow[\\/'"`, ]+hooks|['"`]hooks['"`]|guards|(?<![\w-])flow-[a-z]|independence|receipts/i;
// Such a script, refused for that alone, runs as committed (committed() below): the block names the way on.
const CHANGED = new Set(); const ONCE_COMMITTED = 'a kit script changed by this task runs once committed (git commit it, then run it again)';
const argsOk = (spec, a) => { for (let i = 0; i < a.length; i++) { if (spec.flags.includes(a[i])) continue; const v = spec.valued && spec.valued[a[i]]; if (v && v.test(a[i + 1] || '')) { i++; continue; } return false; } return true; };
/** Is `abs`, run with `args`, one of the kit's trusted scripts in `root` (flow-guard passes the project root)? */
function kitScript(root, abs, args) {
  if (!root || !Array.isArray(args) || !fs.existsSync(root + '/workflow/hooks/flow-lib.js')) return false;
  const r = L.rel(L.real(root), L.real(abs)); const spec = r !== null && Object.prototype.hasOwnProperty.call(KIT_SCRIPTS, r) ? KIT_SCRIPTS[r] : null;
  if (!spec || !argsOk(spec, args)) return false;
  let now; try { if (fs.lstatSync(abs).isSymbolicLink()) return false; now = fs.readFileSync(abs, 'utf8'); } catch (e) { return false; }
  if (FEEDS(now)) return false;
  const st = L.readState(root); const cur = L.isOn(st) && st.approvals && st.approvals.plan ? L.currentTask(st) : null;
  const named = cur && ['tests', 'build'].includes(st.phase) ? L.matchAny([].concat(cur.files || [], cur.tests || []), r) : L.isOn(st) && st.approvals && st.approvals.plan && ['verify', 'simplify'].includes(st.phase) && !!L.taskOf(st, r);
  if (committed(root, r, now)) return true;
  if (named && LOADS_KIT.test(codeOnly(now, true))) { CHANGED.add(abs); return false; }
  return !!named;
}
// The kit these hooks run from (<kit>/.claude/hooks or <kit>/workflow/hooks): its committed scripts are the baseline a clone's are read against.
const RUNNING_KIT = (() => { const p = require('path'); return L.real(L.norm(p.resolve(__dirname, '..', '..'))); })();
/** A kit script in a clone of the kit outside the project (a cloud session's project is the home folder; the clone sits in /tmp): its
 *  root, the script's folder or the one above, holds workflow/hooks/flow-lib.js and .git. Anyone can make such a folder and commit in it,
 *  so the clone's own HEAD proves nothing: the script is read against the RUNNING kit's committed copy of the same path. Trusted (its
 *  listed arguments, no symlink) only when every line it has that the running kit's copy lacks reaches nothing (reachOf) and feeds no
 *  hook (testFeeds: a prompt, stdin, `input:`, a pipe or `<` into a hook), and the whole text feeds nothing (FEEDS). A wholly foreign
 *  script is all new lines, read like any other. A clone inside the project or the running kit is not one: kitScript's rules hold there.
 *  A tripwire as shallow as the read of any script: lines are compared as a set (order is not), and the files a kit script loads from
 *  its own clone (guards/, workflow/hooks/) are not read, as no file an ordinary script loads is. */
function kitCloneScript(root, abs, args) {
  const path = require('path'); const lf = (s) => String(s).replace(/\r\n/g, '\n');
  if (!Array.isArray(args) || !fs.existsSync(RUNNING_KIT + '/workflow/hooks/flow-lib.js')) return false;
  for (let d = L.norm(path.dirname(abs)), i = 0; i < 2; i++, d = L.norm(path.dirname(d))) {
    if (!fs.existsSync(d + '/workflow/hooks/flow-lib.js') || !fs.existsSync(d + '/.git')) continue;
    if ((root && L.rel(L.real(root), L.real(d)) !== null) || L.rel(RUNNING_KIT, L.real(d)) !== null) return false;
    const r = L.rel(L.real(d), L.real(abs)); const spec = r !== null && Object.prototype.hasOwnProperty.call(KIT_SCRIPTS, r) ? KIT_SCRIPTS[r] : null;
    if (!spec || !argsOk(spec, args)) return false;
    let now; try { if (fs.lstatSync(abs).isSymbolicLink()) return false; now = fs.readFileSync(abs, 'utf8'); } catch (e) { return false; }
    if (FEEDS(now)) return false;
    const base = headBlob(RUNNING_KIT, r, 4 * MAX_SCRIPT); if (base === null) return false;
    const old = new Set(lf(base).split('\n')); const added = lf(now).split('\n').filter((l) => !old.has(l)).join('\n');
    return !reachOf(added) && !testFeeds(added);
  }
  return false;
}
/** The file's text equals its blob at HEAD, line ends aside (no lazy fetch, no replace refs, no fsmonitor: as flow-guard's worktree check). */
function committed(root, r, now) { const h = headBlob(root, r, 4 * MAX_SCRIPT); const lf = (s) => String(s).replace(/\r\n/g, '\n'); return h !== null && lf(h) === lf(now); }
/** The file's text at HEAD, or null (not tracked, no repo, bigger than max). */
function headBlob(root, r, max) {
  const env = require('./flow-tree').env(); // no GIT_* of the caller's (a GIT_DIR would read another repo's blob), no lazy fetch, no replace refs
  const g = require('child_process').spawnSync('git', ['--no-replace-objects', '-c', 'core.fsmonitor=false', '-C', root, 'cat-file', 'blob', 'HEAD:./' + r], { encoding: 'utf8', env, timeout: 10000, maxBuffer: max || 64 * 1024 * 1024 });
  return g.status === 0 ? g.stdout : null;
}
const SCRIPT_RUNTIME = /^(node|nodejs|bun|deno|tsx|ts-node|python[0-9.]*|py|ruby|perl|php)(\.exe)?$/i;
const SHELLS = /^(bash|sh|zsh|dash|ksh|fish|ash|mksh|csh|tcsh|yash|hush)(\.exe)?$/i;
/** Why this simple command runs a script that reaches the kit, or null: ./x, a runtime or a shell with a file, npm/pnpm/yarn run <script>. */
function scriptRun(ws, here, R, kitInstaller) {
  const v = base(ws[0]).toLowerCase(); const plain = (from) => ws.slice(from).find((a) => !/^-/.test(a));
  if (/[\\/]/.test(ws[0] || '')) return scriptReach(ws[0], here, R, ws.slice(1));
  if (SCRIPT_RUNTIME.test(v) || SHELLS.test(v)) { const f = plain(1); return f && !(/^install/i.test(base(f)) && kitInstaller && kitInstaller(f, here, R)) ? scriptReach(f, here, R, /^node(js)?(\.exe)?$/i.test(v) && ws[1] === f ? ws.slice(2) : null) : null; }
  if (/^(npm|pnpm|yarn|bun)$/.test(v)) {
    const sub = (ws[1] || '').toLowerCase(); const name = /^(run|run-script)$/.test(sub) ? plain(2) : /^(test|start)$/.test(sub) ? sub : null;
    if (!name || !here) return null;
    const pkg = L.readJson(here + '/package.json', null); const text = pkg && pkg.scripts && typeof pkg.scripts[name] === 'string' ? pkg.scripts[name] : null;
    if (!text) return null;
    const what = reachOf(text); if (what) return 'npm script "' + name + '" mentions ' + what;
    for (const w of text.split(/[\s;&|()]+/).filter(Boolean)) { const why = scriptReach(w.replace(/^["']|["']$/g, ''), here, R); if (why) return 'npm script "' + name + '" runs ' + why.replace(' mentions ', ', which mentions '); }
  }
  return null;
}
const base = (w) => String(w || '').replace(/^.*[\\/]/, '');
/** flow-guard: a kit source (KIT_SOURCE) run as a script is trusted by its path unless the lines it has that HEAD's copy lacks (all of
 *  them for a new file) feed a hook, or reach the records' guards or Claude Code (FEEDS): one a task changed to do that is read. */
function kitSourceOk(root, abs, r) {
  let now; try { now = fs.readFileSync(abs, 'utf8'); } catch (e) { return false; }
  if (!FEEDS(now)) return true; const head = headBlob(root, r); if (head === null) return false;
  const lf = (s) => String(s).replace(/\r\n/g, '\n'); const old = new Set(lf(head).split('\n'));
  return !FEEDS(lf(now).split('\n').filter((l) => !old.has(l)).join('\n'));
}
/** The checkout a file sits in, when it is a git worktree of root's own repository (its .git file points into root/.git/worktrees/). */
function worktreeOf(root, abs) {
  const into = L.lower(L.real(root) + '/.git/worktrees/'); const path = require('path');
  for (let d = L.norm(path.dirname(abs)); ;) {
    let st = null; try { st = fs.statSync(d + '/.git'); } catch (e) { /* not this folder */ }
    if (st) {
      if (!st.isFile()) return null; // a repository of its own, not a worktree
      const m = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(d + '/.git', 'utf8')); if (!m) return null;
      const gd = L.real(L.norm(path.resolve(d, m[1]))); if (!L.lower(gd + '/').startsWith(into)) return null;
      // The back-link: root's repository names this checkout as its worktree (a .git file alone can be written by anyone).
      let back = ''; try { back = fs.readFileSync(gd + '/gitdir', 'utf8').trim(); } catch (e) { return null; }
      return L.lower(L.real(L.norm(path.resolve(gd, back)))) === L.lower(L.real(d + '/.git')) ? d : null;
    }
    const up = L.norm(path.dirname(d)); if (up === d) return null; d = up;
  }
}
/** Each worktree is its own project (docs/decisions/0021). A kit script in a worktree of root's repository is trusted like root's own
 *  when that worktree has no open flow and the file is exactly as committed there: an edit, or a new file, is read like any script. */
function worktreeKitScript(root, abs, isKit) {
  const wt = worktreeOf(root, abs); if (!wt) return false;
  const r = L.rel(L.real(wt), abs); if (!r || !isKit(r)) return false;
  if (L.isOn(L.readState(wt))) return false;
  // The file's text against the committed blob, line ends aside: the index can lie (assume-unchanged, skip-worktree, a put-back mtime),
  // and reading a blob runs no filter or fsmonitor of the worktree's config. No lazy fetch: a promisor remote's uploadpack would run a
  // command the agent set in .git/config inside this hook. No replace refs: `git replace` would hand back edited, uncommitted bytes.
  const env = Object.assign({}, process.env, { GIT_NO_LAZY_FETCH: '1', GIT_NO_REPLACE_OBJECTS: '1' });
  const g = require('child_process').spawnSync('git', ['--no-replace-objects', '-c', 'core.fsmonitor=false', '-C', wt, 'cat-file', 'blob', 'HEAD:' + r], { encoding: 'utf8', env, timeout: 10000, maxBuffer: 64 * 1024 * 1024 });
  let now = null; try { now = fs.readFileSync(abs, 'utf8'); } catch (e) { return false; }
  const lf = (s) => s.replace(/\r\n/g, '\n');
  return g.status === 0 && lf(g.stdout) === lf(now);
}
/** Inline code of a runtime (node -e, python -c ...): why it reaches the kit or Claude Code, or null. */
function inlineReach(ws) {
  const v = base(ws[0]); if (!SCRIPT_RUNTIME.test(v)) return null;
  const k = ws.findIndex((a, i) => i > 0 && /^(-[a-zA-Z]*[eEcpr]|--eval|--print|eval)$/.test(a)); if (k < 0) return null;
  const what = reachOf(ws.slice(k + 1).join(' ')); return what ? 'inline code of ' + v + ' mentions ' + what : null;
}
module.exports = { LAUNCHER, HOOK_TEXT, SHELLS, trusted, scriptRun, scriptReach, inlineReach, flowOnly, codeOnly, KIT_SCRIPTS, kitScript, kitCloneScript, kitSourceOk, committed, worktreeKitScript, ONCE_COMMITTED }; // committed: also build-page.js (the plan page's test map)
