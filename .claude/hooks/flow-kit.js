'use strict';
// The tamper check: the safety net behind flow-guard. When a flow opens, a fingerprint of the live kit (the hook scripts, the
// launcher and its rules (guards/), the factory's code, the evals' scripts, build-page.js and the page parts, and our hook entries in the
// Claude settings) goes into the flow's out-of-repo state.
// flow-turn (every user prompt), flow-proof (every stop) and STATE next compare it with the kit as it is now. A change that
// slipped past the guard voids approval and proof until the user's own prompt says "kit ok".
// It cannot help when the hooks are removed or disabled outright: then nothing runs at all. Blocking that is the guard's job.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto'); const os = require('os');
const L = require('./flow-lib'); const U = require('./agentio-user-hooks'); const H = require('./flow-home');

const KIT = path.resolve(__dirname, '..'); // .claude/ in an install, workflow/ in the sources: hooks/ and skills/flow/ sit under both
// The kit's sources beside it: src/ holds workflow/, guards/, team/ ... (a home's own sources sit under <home>/src/, beside the installed copy).
const SIB = path.basename(KIT) === 'workflow' ? path.join(KIT, '..') : H.isHome(path.join(KIT, '..')) ? path.join(KIT, '..', 'src') : path.join(KIT, '..');
const sha = (x) => crypto.createHash('sha1').update(x).digest('hex').slice(0, 16);
const label = (abs) => L.norm(path.relative(KIT, abs));

/** The kit's files: every hook script, the page builders and their templates. */
function kitFiles() {
  let hooks = []; try { hooks = fs.readdirSync(__dirname).filter((f) => f.endsWith('.js')).sort(); } catch (e) { /* none */ }
  // The independence guard and the model table: installed under .claude/ (hooks/, team/); in the kit's sources (and a home) beside workflow/.
  const more = ['team/lib.js', 'team/models.json', 'team/roles.json'].map((f) => path.join(KIT, f)).concat(['guards/independence.js', 'team/lib.js', 'team/models.json', 'team/roles.json'].map((f) => path.join(SIB, f))).filter((f) => fs.existsSync(f));
  // The launcher, its rules and the guards it loads: .claude/guards/ installed, guards/ beside workflow/ in the sources.
  const guards = [path.join(KIT, 'guards'), path.join(SIB, 'guards')].flatMap((d) => jsUnder(d));
  // The factory's code (.claude/factory/ installed; factory/ beside workflow/ in the sources only: a project's own factory/ is not ours).
  const fac = [path.join(KIT, 'factory')].concat(path.basename(KIT) === 'workflow' ? [path.join(SIB, 'factory')] : []).flatMap((d) => jsUnder(d));
  // The evals' scripts and baseline (evals/ beside workflow/ in the sources only): the retro gate runs them.
  const ev = path.basename(KIT) === 'workflow' ? jsUnder(path.join(SIB, 'evals')).concat([path.join(SIB, 'evals', 'baseline.json')].filter((f) => fs.existsSync(f))) : [];
  // The installed roles and their manifest (.claude/agents/, .claude/agentio-installed.json): the supervisor's role is checked against them.
  let ag = []; try { ag = fs.readdirSync(path.join(KIT, 'agents')).filter((f) => f.endsWith('.md')).sort().map((f) => path.join(KIT, 'agents', f)); } catch (e) { /* none */ }
  ag = ag.concat([path.join(KIT, 'agentio-installed.json')].filter((f) => fs.existsSync(f)));
  return Array.from(new Set(hooks.map((f) => path.join(__dirname, f)).concat(L.PAGE_FILES.map((f) => path.join(KIT, 'skills', 'flow', f)), more, guards, fac, ev, ag)));
}
function jsUnder(dir) {
  let out = []; let entries = []; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const e of entries.sort((x, y) => (x.name < y.name ? -1 : 1))) {
    if (e.isDirectory() && e.name !== 'test') out = out.concat(jsUnder(path.join(dir, e.name))); else if (e.isFile() && e.name.endsWith('.js')) out.push(path.join(dir, e.name));
  }
  return out;
}
// Hashes are cached by mtime and size, out of the repo, so a prompt costs about ten stat calls.
const cacheFile = () => L.stateHome() + '/kit-cache.json';
function fileHashes() {
  const cache = L.readJson(cacheFile(), {}) || {}; let dirty = false; const out = {};
  for (const f of kitFiles()) {
    let st; try { st = fs.statSync(f); } catch (e) { out[label(f)] = 'missing'; continue; }
    const c = cache[f];
    if (c && c.m === st.mtimeMs && c.s === st.size) { out[label(f)] = c.h; continue; }
    const h = sha(fs.readFileSync(f)); out[label(f)] = h; cache[f] = { m: st.mtimeMs, s: st.size, h }; dirty = true;
  }
  if (dirty) { try { fs.mkdirSync(L.stateHome(), { recursive: true }); const tmp = cacheFile() + '.' + process.pid; fs.writeFileSync(tmp, JSON.stringify(cache)); fs.renameSync(tmp, cacheFile()); } catch (e) { /* the cache only saves time */ } }
  return out;
}
/** Our hook entries and disableAllHooks in every settings file that can carry them: the repo's, its local one, the user's. */
function settingsDigest(root) {
  const parts = [];
  const files = { repo: root + '/.claude/settings.json', local: root + '/.claude/settings.local.json', user: L.norm(os.homedir()) + '/.claude/settings.json' };
  for (const [f, file] of Object.entries(files)) { // by role, not by path: the same kit seen from a home or from its project is one kit
    const r = U.readSettings(file);
    if (r.error) { parts.push(f + ': unreadable'); continue; }
    const ours = U.EVENTS.map((ev) => (((r.s.hooks || {})[ev]) || []).map((g) => ({ m: g.matcher, h: (g.hooks || []).filter((h) => h && U.OURS.test(h.command || '')).map((h) => [h.command, h.timeout, h.onFailure || null]) })).filter((g) => g.h.length));
    parts.push(JSON.stringify([f, r.s.disableAllHooks === true, ours]));
  }
  return sha(parts.join('\n'));
}
let memo = null;
/** The kit as it is now: { '<file>': hash, settings: hash }. Computed once per hook run. */
function snapshot(root) { if (!memo) memo = Object.assign(fileHashes(), { 'Claude settings (hooks)': settingsDigest(root) }); return memo; }
/** The names that differ between two snapshots. */
function diff(a, b) { return Array.from(new Set(Object.keys(a).concat(Object.keys(b)))).filter((k) => a[k] !== b[k]).sort(); }

// The home's own flow builds the kit (H.homePlanFile): in an installed kit (KIT = <home>/.claude) the sources beside it, ../guards/
// and ../team/, may change when its approved plan names them. Those few, and only those, are left out of the compare; the fingerprint
// itself keeps every file, so the one taken when the flow opened (before any plan) and the one "kit ok" takes stay whole. A plan file
// changed before the approval is still caught: every prompt audits before it takes an approval (flow-turn), with nothing left out while
// the plan is not approved, an approval waits while the kit changed, and kitChanged is sticky. The live copy is never left out.
// A replan (flow-replan.js) takes the approval back while the plan changes, but state.tasks still holds the approved plan's tasks
// until the user's ok applies the new ones: their sources stay left out, and a task the replan adds counts only once approved.
// Any doubt (the sources' own workflow/, not a home, state unreadable, flow closed or paused, plan never approved): nothing is left out.
function planSources(root) {
  const none = () => false;
  try {
    if (path.basename(KIT) === 'workflow' || !H.isHome(root) || !H.same(L.real(path.dirname(KIT)), L.real(root))) return none;
    const st = L.readState(root);
    const approved = (st && st.approvals && st.approvals.plan === true) || !!(st && st.replan && typeof st.approvedPlan === 'string' && st.approvedPlan);
    if (!L.isOn(st) || !approved || !Array.isArray(st.tasks)) return none;
    const globs = st.tasks.flatMap((t) => [].concat(t.files || [], t.tests || []));
    return (k) => /^\.\.\/src\/(guards|team)\//.test(k) && L.matchAny(globs, k.slice(3));
  } catch (e) { return none; }
}
const loudLine = (what) => 'KIT CHANGED DURING A FLOW: ' + what + '. Approval and proof are void until the user says `kit ok`.';
/** Compares the flow's fingerprint with the kit now. Sets state.kitChanged (sticky: only the user's "kit ok" clears it) and
 *  returns true when the state needs writing. A flow opened before this check existed gets its fingerprint now. */
function audit(state, root) {
  if (!L.isOn(state)) return false;
  if (!state.kitBase) { state.kitBase = snapshot(root); return true; }
  if (state.kitChanged) return false;
  const plan = planSources(root); const d = diff(state.kitBase, snapshot(root)).filter((k) => !plan(k));
  if (!d.length) return false;
  state.kitChanged = d.join(', '); return true;
}
/** The user said "kit ok": the kit as it is now is the new fingerprint. */
function accept(state, root) { state.kitBase = snapshot(root); delete state.kitChanged; }

module.exports = { kitFiles, snapshot, audit, accept, loudLine, diff };
