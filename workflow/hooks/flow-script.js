'use strict';
// Script files for flow-guard: running one is allowed in every form (./x, bash x, source x, node x, python x, npm run x), and the
// seals catch what it changes, unless what the file says reaches the kit: a kit hook, the launcher, the flow state folder or the
// Claude settings. Such a script could feed a hook a made-up prompt (an approval) or change its state, so it is blocked, with or
// without a flow open. The kit's own scripts (flow-state.js, the page builders ...) are trusted by path; flow-guard adds that check.
const fs = require('fs');
const L = require('./flow-lib');
// The launcher (guards/launch.js) runs them all: known by its folder, since "launch.js" alone is a common name.
const LAUNCHER = /(^|[\\/])guards[\\/]+launch(\.[cm]?js)?$/i;
const HOOK_TEXT = /flow-(turn|proof|guard|lib|kit|seal|home)\b|agentio-(user-hooks|packs(-run|-lib)?)|\.claude[\\/]+(hooks|guards)|flow[\\/]+hooks|guards[\\/]+launch\b/i;
const MAX_SCRIPT = 64 * 1024; // a bigger file is not read
const REACH = [
  [/guards[\\/]+launch\b|\.claude[\\/]+guards/i, 'the launcher'],
  [HOOK_TEXT, 'a kit hook'],
  [/flow-state[\\/]/i, 'the state folder'],
  [/\.claude[\\/]+settings/i, '.claude/settings'],
];
/** Checks the kit trusts by path (its own scripts: flow-state.js, the page builders, guides/lib.js ...); flow-guard adds them. */
const trusted = [];
const reachOf = (text) => { const hit = REACH.find(([re]) => re.test(text)); return hit ? hit[1] : null; };
/** The file a word names, if it is a script the guard reads: it exists, it is under MAX_SCRIPT, and the kit does not trust it. */
function scriptFile(word, here, R) {
  const p = word && !/^-/.test(word) && here ? R.dir(word, here) : null; if (!p) return null;
  let st; try { st = fs.statSync(p); } catch (e) { return null; }
  if (!st.isFile() || st.size > MAX_SCRIPT || trusted.some((f) => f(p))) return null;
  return p;
}
/** Why running this file reaches the kit ("evil.sh mentions the launcher"), or null. */
function scriptReach(word, here, R) {
  const p = scriptFile(word, here, R); if (!p) return null;
  const what = reachOf(fs.readFileSync(p, 'utf8')); return what ? base(word) + ' mentions ' + what : null;
}
const SCRIPT_RUNTIME = /^(node|nodejs|bun|deno|tsx|ts-node|python[0-9.]*|py|ruby|perl|php)(\.exe)?$/i;
const SHELLS = /^(bash|sh|zsh|dash|ksh|fish|ash|mksh|csh|tcsh|yash|hush)(\.exe)?$/i;
/** Why this simple command runs a script that reaches the kit, or null: ./x, a runtime or a shell with a file, npm/pnpm/yarn run <script>. */
function scriptRun(ws, here, R, kitInstaller) {
  const v = base(ws[0]).toLowerCase(); const plain = (from) => ws.slice(from).find((a) => !/^-/.test(a));
  if (/[\\/]/.test(ws[0] || '')) return scriptReach(ws[0], here, R);
  if (SCRIPT_RUNTIME.test(v) || SHELLS.test(v)) { const f = plain(1); return f && !(/^install/i.test(base(f)) && kitInstaller && kitInstaller(f, here, R)) ? scriptReach(f, here, R) : null; }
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
module.exports = { LAUNCHER, HOOK_TEXT, SHELLS, trusted, scriptRun, scriptReach };
