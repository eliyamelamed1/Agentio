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
const HOOK_TEXT = /flow-(turn|proof|guard|lib|kit|seal|home|helpers)\b|agentio-(user-hooks|packs(-run|-lib)?)|\.claude[\\/]+(hooks|guards)|flow[\\/]+hooks|guards[\\/]+launch\b/i;
const MAX_SCRIPT = 64 * 1024; // a bigger file is not read
const REACH = [
  [/guards[\\/]+launch\b|\.claude[\\/]+guards/i, 'the launcher'],
  [HOOK_TEXT, 'a kit hook'],
  [/flow-state[\\/]/i, 'the state folder'],
  [/\.claude[\\/]+settings/i, '.claude/settings'],
];
/** Checks the kit trusts by path (its own scripts: flow-state.js, the page builders, guides/lib.js ...); flow-guard adds them.
 *  Each gets the file and, when the command runs it plainly (node <file> or <file> as the command), the arguments after it. */
const trusted = [];
const reachOf = (text) => { const hit = REACH.find(([re]) => re.test(text)); return hit ? hit[1] : null; };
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
  const what = reachOf(fs.readFileSync(p, 'utf8')); return what ? base(word) + ' mentions ' + what : null;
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
const FEEDS = (t) => (/flow-(turn|proof|guard|state)\b|agentio-user-hooks|\blaunch(\.[cm]?js)?\b/i.test(t) && /prompt|hook_event_name/i.test(t)) || /flow-state[\\/]|\.claude[\\/]+(settings|hooks|guards)/i.test(t);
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
  return !!named || committed(root, r, now);
}
/** The file's text equals its blob at HEAD, line ends aside (no lazy fetch, no replace refs, no fsmonitor: as flow-guard's worktree check). */
function committed(root, r, now) {
  const env = require('./flow-tree').env(); // no GIT_* of the caller's (a GIT_DIR would read another repo's blob), no lazy fetch, no replace refs
  const g = require('child_process').spawnSync('git', ['--no-replace-objects', '-c', 'core.fsmonitor=false', '-C', root, 'cat-file', 'blob', 'HEAD:./' + r], { encoding: 'utf8', env, timeout: 10000, maxBuffer: 4 * MAX_SCRIPT });
  const lf = (s) => String(s).replace(/\r\n/g, '\n'); return g.status === 0 && lf(g.stdout) === lf(now);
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
module.exports = { LAUNCHER, HOOK_TEXT, SHELLS, trusted, scriptRun, scriptReach, KIT_SCRIPTS, kitScript, committed }; // committed: also build-page.js (the plan page's test map)
