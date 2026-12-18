'use strict';
// install.js --home --check while the home's own flow is open with an approved plan: a difference in a file the plan's tasks name, whose
// live copy in .claude/ is as it was at the commit the flow opened on (state.openedAt; HEAD for an older flow), waits for the flow to close
// (then STATE ship runs
// node install.js --home itself and commits .claude/, workflow/hooks/flow-refresh.js). Any doubt (no state, unreadable, another folder's
// flow, plan not approved or changed, git fails) gives null,
// and every difference fails as before.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const { ROOT, KIT, fwd } = require('./util');
const L = require(path.join(KIT, 'hooks', 'flow-lib.js'));

/** The folder the flow state lives under: the user's real home (os.userInfo: tests run the installer with a temp HOME). A test points
 *  it elsewhere with AGENTIO_FLOW_STATE_HOME, honoured only with AGENTIO_TEST=1. */
function stateHome() {
  if (process.env.AGENTIO_TEST === '1' && process.env.AGENTIO_FLOW_STATE_HOME) return process.env.AGENTIO_FLOW_STATE_HOME;
  try { return os.userInfo().homedir || null; } catch (e) { return null; }
}
const realOf = (p) => { try { return L.keyLower(L.norm(fs.realpathSync(p))); } catch (e) { return null; } };

/** The file globs of the tasks of dir's own open flow whose approved plan is the one in .flow/ now, and the commit the flow opened on
 *  ({ globs, base }; base null for a flow opened before it was recorded), else null. */
function planGlobs(dir) {
  const home = stateHome(); if (!home) return null;
  const s = L.readState(dir, home);
  if (!L.isOn(s) || !s.approvals || s.approvals.plan !== true || typeof s.approvedPlan !== 'string' || s.approvedPlan !== L.planHash(dir)) return null;
  const key = (p) => L.keyLower(L.norm(path.resolve(p)));
  if (typeof s.project !== 'string' || key(s.project) !== key(dir) || !Array.isArray(s.tasks)) return null;
  const globs = s.tasks.flatMap((t) => (t && Array.isArray(t.files) ? t.files.filter((g) => typeof g === 'string' && g.trim()) : []));
  // openedAt goes to git: only a commit hash as flow-state.js stores it, checked again here; anything else counts as absent (HEAD).
  return globs.length ? { globs, base: typeof s.openedAt === 'string' && /^[0-9a-f]{40,64}$/.test(s.openedAt) ? s.openedAt : null } : null;
}

/** (live) => true when <dir>/<live> ('.claude/...') is as it was at `base`, the commit the flow opened on (state.openedAt; HEAD for
 *  a flow opened before it was recorded): tracked as-is (no assume-unchanged or skip-worktree flag) and no difference between base
 *  and the tree, or absent from both. So a hand edit committed during the flow still counts as a change. Null when git cannot tell,
 *  base is no commit, or dir is not the repo's root. */
function liveUnchanged(dir, base) {
  const env = Object.assign({}, process.env, { GIT_OPTIONAL_LOCKS: '0' }); // read only: git may not refresh the index
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_CEILING_DIRECTORIES']) delete env[k];
  const git = (args) => cp.spawnSync('git', args, { cwd: dir, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
  const top = git(['rev-parse', '--show-toplevel']);
  if (top.status !== 0 || !realOf(dir) || realOf(top.stdout.trim()) !== realOf(dir)) return null;
  const at = git(['rev-parse', '--verify', '-q', (base || 'HEAD') + '^{commit}']); const commit = at.stdout.trim();
  if (at.status !== 0 || !commit) return null;
  const st = git(['diff', '--name-only', '-z', '--no-renames', commit, '--', '.claude']);
  const ls = git(['ls-files', '-z', '-v', '--', '.claude']);
  const head = git(['ls-tree', '-r', '-z', '--name-only', commit, '--', '.claude']);
  if (st.status !== 0 || ls.status !== 0 || head.status !== 0) return null;
  const list = (out) => out.split('\0').filter(Boolean);
  const changed = new Set(list(st.stdout));
  const tag = new Map(list(ls.stdout).map((e) => [e.slice(2), e[0]]));
  const inHead = new Set(list(head.stdout));
  return (live) => {
    if (changed.has(live)) return false;
    if (!fs.existsSync(path.join(dir, live))) return !inHead.has(live) && !tag.has(live);
    return inHead.has(live) && tag.get(live) === 'H';
  };
}

/** Null when nothing may wait in dir; else { wait(srcs, live), unchanged(live) }: wait is true when one of the source files (absolute
 *  paths in the kit) matches a task's files and the live copy is unchanged. The sources must be dir's own: the kit checks itself. */
function waiter(dir) {
  if (realOf(ROOT) !== realOf(dir)) return null;
  const plan = planGlobs(dir); if (!plan) return null; const globs = plan.globs;
  const unchanged = liveUnchanged(dir, plan.base); if (!unchanged) return null;
  const named = (src) => { const r = fwd(path.relative(ROOT, src)); return !!r && !/^\.\.(\/|$)/.test(r) && !path.isAbsolute(r) && L.matchAny(globs, r); };
  return { unchanged, wait: (srcs, live) => [].concat(srcs).some(named) && unchanged(live) };
}

/** The source files a managed output (a guide, a role, a vendored skill: set and rel as copy.js managedOutputs names them) comes from. */
function managedSources(set, rel) {
  if (set === 'guides') return [path.join(require(path.join(ROOT, 'src', 'guides', 'lib.js')).GUIDES_DIR, rel)];
  if (set === 'agents') return [path.join(ROOT, 'src', 'team', 'roles', rel)];
  const [n, ...rest] = rel.split('/');
  const s = require(path.join(ROOT, 'src', 'scripts', 'vendor.js')).loadSources(ROOT).skills.find((x) => x.name === n);
  if (!s) return [];
  // A LICENSE, NOTICE or SOURCE.md the skill lacks comes from its owner's folder (scripts/vendor.js optInOutputs).
  return [path.join(ROOT, 'src', 'vendor', s.owner, n, ...rest)].concat(rest.length === 1 ? [path.join(ROOT, 'src', 'vendor', s.owner, rest[0])] : []);
}

/** The hook events the sources wire that the installed copy does not know yet (its .claude/hooks/agentio-user-hooks.js EVENTS): the
 *  flow added them, so the installed settings cannot have them before the flow closes. [] on any doubt (no file, no plain list). */
function newEvents(dir) {
  let text = ''; try { text = fs.readFileSync(path.join(dir, '.claude', 'hooks', 'agentio-user-hooks.js'), 'utf8'); } catch (e) { return []; }
  const m = /^const EVENTS = \[((?:\s*'[A-Za-z]+',?)+)\s*\];/m.exec(text); if (!m) return [];
  const live = Array.from(m[1].matchAll(/'([A-Za-z]+)'/g), (x) => x[1]);
  return require('./util').U.EVENTS.filter((e) => !live.includes(e));
}
/** The flow widened the PreToolUse matcher (the sources' MATCHER is not in the installed agentio-user-hooks.js): the installed settings
 *  cannot have it before the flow closes. false on any doubt (no file). */
function newMatcher(dir) {
  let text = ''; try { text = fs.readFileSync(path.join(dir, '.claude', 'hooks', 'agentio-user-hooks.js'), 'utf8'); } catch (e) { return false; }
  const want = require('./util').U.MATCHER; return typeof want === 'string' && !text.includes("'" + want + "'");
}
const line = (live) => 'waiting  ' + live + ' (refreshed when the flow closes)';
module.exports = { waiter, managedSources, line, stateHome, planGlobs, newEvents, newMatcher };
