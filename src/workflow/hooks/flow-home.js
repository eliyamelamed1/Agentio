'use strict';
// Home repo: Claude Code opens at the home (Agentio itself, its agentio.config.json has "home": true) and the projects live in
// <home>/projects/<name>/. Each project, and the home itself, keeps its own flow state, keyed by its own path like any repo.
// This file answers "which project is this?" (and, for the guard, which kit source the home's own task may change); the hooks then
// apply that project's rules exactly as in a plain repo.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const L = require('./flow-lib');

const same = (a, b) => L.lower(L.norm(a)) === L.lower(L.norm(b));
function isHome(dir) { const c = L.readJson(dir + '/agentio.config.json', null); return !!(c && typeof c === 'object' && c.home === true); }
/** A project name is one plain path segment: no separators, no drive, not only dots or spaces (Windows would drop those). */
const validName = (n) => typeof n === 'string' && !/[\\/:]/.test(n) && !/^[. ]*$/.test(n) && n === n.replace(/[. ]+$/, '');
// "home" (and ".") name the home itself in use/--project. A folder projects/home would be a second meaning of the same word,
// so it is not a project: its files count as the home's, and the commands that pick a project say so.
const RESERVED = /^home$/i;
function folders(home) {
  let entries = []; try { entries = fs.readdirSync(home + '/projects', { withFileTypes: true }); } catch (e) { return []; }
  return entries.filter((e) => e.isDirectory() && validName(e.name)).map((e) => e.name).sort();
}
/** Folders under <home>/projects/, by name. A file named like a project is not a project, nor a folder with a reserved name. */
const names = (home) => folders(home).filter((n) => !RESERVED.test(n));
/** Folders that cannot be projects because their name is reserved: a note for the user, never a project. */
const reserved = (home) => folders(home).filter((n) => RESERVED.test(n));
const reservedNote = (home) => reserved(home).map((n) => 'projects/' + n + ' is not a project: "' + n + '" is reserved for the home itself. Rename the folder to use it as a project.').join('\n');
/** The real spelling of a name on disk, so Windows case differences give one project, one state file. */
const spelled = (home, n) => names(home).find((x) => L.lower(x) === L.lower(n)) || n;
/** The project a path belongs to: <home>/projects/<name> for anything under it, the home for anything else under home, null outside. */
function projectOf(home, file) {
  const abs = L.clean(path.resolve(home, L.norm(String(file))));
  const r = L.rel(home, abs);
  if (r === null) return null;
  const m = /^projects\/([^/]+)/i.exec(r);
  if (!m || !L.lower(r).startsWith('projects/') || !validName(m[1]) || RESERVED.test(m[1])) return home;
  return home + '/projects/' + spelled(home, m[1]);
}
/** The home itself first, then every project folder. */
function projects(home) { return [home].concat(names(home).map((n) => home + '/projects/' + n)); }
const nameOf = (home, dir) => (same(dir, home) ? 'home' : path.basename(dir));
/** "." or "home" is the home; else a project folder that exists. Null when there is no such project. */
function byName(home, n) {
  if (n === '.' || RESERVED.test(String(n))) return home;
  if (!validName(n)) return null;
  const real = names(home).find((x) => L.lower(x) === L.lower(n));
  return real ? home + '/projects/' + real : null;
}
/** The reserved folder a path is in (projects/home/...), or null. */
function inReserved(home, file) {
  const r = L.rel(home, L.clean(path.resolve(home, L.norm(String(file)))));
  const m = r === null ? null : /^projects\/([^/]+)/i.exec(r);
  return m && RESERVED.test(m[1]) ? m[1] : null;
}
const isOpen = (dir) => L.isOn(L.readState(dir));
function openProjects(home) { return projects(home).filter(isOpen); }

// The "use" pointer sits next to the flow states, outside the repo, so nothing written in the repo can move it.
function pointerPath(home) { return L.stateHome() + '/use-' + crypto.createHash('sha1').update(L.keyLower(L.norm(path.resolve(home)))).digest('hex').slice(0, 16) + '.json'; }
function readPointer(home) { const p = L.readJson(pointerPath(home), null); return p && typeof p.project === 'string' ? byName(home, p.project) : null; }
function writePointer(home, n) { fs.mkdirSync(L.stateHome(), { recursive: true }); fs.writeFileSync(pointerPath(home), JSON.stringify({ home: L.norm(home), project: n }) + '\n'); }

/** The project a turn or a STATE call is about: the cwd when inside a project, else the use pointer, else the only open flow.
 *  The home when nothing is open. Null when several flows are open and nothing says which: the agent must pick. */
function activeProject(home, cwd) {
  const c = cwd ? projectOf(home, cwd) : null;
  if (c && !same(c, home)) return c;
  const p = readPointer(home); if (p) return p;
  const open = openProjects(home);
  if (open.length === 1) return open[0];
  return open.length ? null : home;
}

// The home's own flow builds the kit itself: a kit source its approved plan names may change. In tests and build only the current
// task's (the guard's pass 2 then holds it to that task, its red test first); in verify and simplify those of any task (a test for a
// surviving planted bug, dead code removed; pass 2 still wants a task whose test ran red, and no locked test). Review, retro and
// explain lock them again in the strict way; the loose way keeps them open there (lateOpen). The live copy (.claude/) and install.js
// stay locked in every phase, named or not: sources reach the running hooks only through install.js, which cannot run while a flow is
// open. The home's own agentio.config.json opens in tests and build for the current task that lists it (the user approved that plan);
// in every other case it stays locked, and a project's config is never the home task's file.
/** The kit source `it` writes, relative to the home, when the home's flow `st` has an approved plan; else null.
 *  config: the home's own agentio.config.json counts too (the current task's only, homePlanFile). */
function planSource(realHome, st, it, config) {
  if (!st || it.folder || it.glob || !(st.approvals && st.approvals.plan)) return null;
  const rs = L.rel(realHome, it.abs);
  // KIT_SOURCE lives in flow-guard.js (read lazily: the guard requires this file first).
  return rs !== null && !/^install\.js$/i.test(rs) && (require('./flow-guard').KIT_SOURCE.test(rs) || (!!config && HOME_CONFIG.test(rs))) ? rs : null;
}
const HOME_CONFIG = /^agentio\.config\.json$/i;
/** A file a task names that no plan opens: the installer and the live copy. A kit block does not list these as open. */
const staysLocked = (glob) => /^(install\.js$|\.claude(\/|$))/i.test(L.norm(String(glob)).replace(/^\.\//, ''));
/** Tests and build: true when the write `it` is a file of the current task. homeFlowState: the home's own open flow state, or null. */
function homePlanFile(realHome, homeFlowState, it) {
  const st = homeFlowState; const rs = planSource(realHome, st, it, true);
  const cur = rs && ['tests', 'build'].includes(st.phase) ? L.currentTask(st) : null;
  return !!cur && L.matchAny([].concat(cur.files || [], cur.tests || []), rs);
}
/** The loose way (flow-loose-review.js): the plan's files stay open in review (fixes in place) and after it (each change recorded). */
const lateOpen = (st) => !!st && ['review', 'retro', 'explain'].includes(st.phase) && require('./flow-loose').loose();
/** Verify and simplify (and lateOpen): true when the write `it` is a file of any task of the plan. */
function homePlanFileLate(realHome, homeFlowState, it) {
  const st = homeFlowState; const rs = planSource(realHome, st, it);
  return !!rs && (['verify', 'simplify'].includes(st.phase) || lateOpen(st)) && !!L.taskOf(st, rs);
}

// ---- each worktree is its own project (docs/decisions/0021) ----
// Claude Code names the main checkout as the project folder also for a session in a worktree of it (.claude/worktrees/<name>), so the
// worktree is read from the cwd (flow-lib.js projectDir): its flow state and .flow/ are its own.
/** The checkout a file sits in, when it is a git worktree of root's own repository (its .git file points into root/.git/worktrees/,
 *  and the repository names it back); else null. A folder is asked with a name under it (dir + '/x'). */
function worktreeOf(root, abs) {
  const into = L.lower(L.real(root) + '/.git/worktrees/');
  for (let d = L.norm(path.dirname(abs)); ;) {
    let st = null; try { st = fs.statSync(d + '/.git'); } catch (e) { /* not this folder */ }
    if (st) {
      if (!st.isFile()) return null; // a repository of its own, not a worktree
      let m = null; try { m = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(d + '/.git', 'utf8')); } catch (e) { return null; } if (!m) return null;
      const gd = L.real(L.norm(path.resolve(d, m[1]))); if (!L.lower(gd + '/').startsWith(into)) return null;
      // The back-link: root's repository names this checkout as its worktree (a .git file alone can be written by anyone).
      let back = ''; try { back = fs.readFileSync(gd + '/gitdir', 'utf8').trim(); } catch (e) { return null; }
      return L.lower(L.real(L.norm(path.resolve(gd, back)))) === L.lower(L.real(d + '/.git')) ? d : null;
    }
    const up = L.norm(path.dirname(d)); if (up === d) return null; d = up;
  }
}
/** For the guard: the open flows of the worktree `abs` is in (in a home: each of its projects'), once per worktree (`seen`). They guard
 *  the worktree's own files; the flows of the folder Claude Code opened leave those out. [{ dir, wt, name, state, corrupt? }] */
function worktreeFlows(root, abs, seen) {
  const wt = worktreeOf(root, abs + '/x'); if (!wt || seen.has(L.lower(wt))) return []; seen.add(L.lower(wt)); const out = [];
  for (const dir of isHome(wt) ? projects(wt) : [wt]) {
    const state = L.readState(dir); const name = path.basename(wt) + (same(dir, wt) ? '' : '/' + path.basename(dir));
    if (state && state.corrupt) out.push({ dir, wt, name, corrupt: L.damaged(dir, name, false), state: { active: true, type: 'feature', phase: 'questions', approvals: {}, tasks: [] } });
    else if (L.isOn(state)) out.push({ dir, wt, name, state });
  }
  return out;
}
/** The engine's own records in the repo: the decisions, the stats records, the guide page and the retro log (left out of the loose way's verified tree too). */
const records = (dir) => [require('./flow-decisions').relDir(dir), require('./flow-stats').relDir(dir), 'docs/flow-runs' /* an auto run's result, written at the close (flow-stats.js RUNS) */, 'docs/guide.html', require('./flow-retro-log').relDir(dir)];
/** The CONTENT of the files outside .claude/ (and .flow/, the decisions and stats records the flow writes, and the guide page the
 *  engine rebuilds with them) as a hash: each file's path and git blob id (git hash-object, nothing written), so a plain commit changes
 *  nothing. Kept at each green verify (state.verifiedOutside), compared when the home's own flow closes (installLine). The records are
 *  written in retro and verified before it is left (flow-state.js); the close only rewrites the stats record's numbers. No git, or a
 *  folder git ignores: L.treeHash. With `ref` (a branch: STATE ship's check of a lower part, flow-refresh.js): the files committed
 *  there, plus the untracked files on disk as they are, so a clean checkout of `ref` gives the same hash; null when git cannot say. */
function outsideHash(dir, ref) {
  const skip = ['.claude', '.flow'].concat(records(dir));
  const git = (args, input) => require('./flow-tree').git(dir, args, input); // no GIT_* of the caller's, no replace refs or fsmonitor (flow-tree.js)
  const ls = git(['ls-files', '-z'].concat(ref ? [] : ['-c'], ['-o', '--exclude-standard', '--', '.'], skip.map((s) => ':(exclude)' + s)));
  if (ls.status !== 0 || git(['check-ignore', '-q', '.']).status === 0) return ref ? null : L.treeHash(dir, skip);
  const files = Array.from(new Set(ls.stdout.split('\0').filter((f) => f && !/\n/.test(f)))).filter((f) => { try { return fs.statSync(dir + '/' + f).isFile(); } catch (e) { return false; } });
  // The blob id git would store (its clean filters and eol rules applied), so a file on disk and the same file committed on a branch
  // give the same id even where a checkout writes CRLF.
  const ids = files.length ? git(['hash-object', '--stdin-paths'], files.join('\n') + '\n') : { status: 0, stdout: '' };
  if (ids.status !== 0) return ref ? null : L.treeHash(dir, skip);
  const blob = new Map(files.map((f, i) => [f, ids.stdout.split('\n')[i]]));
  if (ref) { // "<mode> blob <id>\t<path>" for each file committed at ref
    const t = git(['ls-tree', '-r', '-z', '--full-tree', ref]);
    if (t.status !== 0) return null;
    for (const e of t.stdout.split('\0')) { const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(e); if (m && !skip.some((s) => m[2] === s || m[2].startsWith(s + '/'))) blob.set(m[2], m[1]); }
  }
  const all = Array.from(blob.keys()).sort();
  return crypto.createHash('sha1').update(all.map((f) => f + '\0' + blob.get(f)).join('\n')).digest('hex');
}
/** The home's own flow just closed: its plan's files waited in .claude/ (install.js --check). STATE ship installs and commits them
 *  itself (flow-refresh.js), only while nothing outside .claude/ changed since the last green verify: one line says which. */
function installLine(home, state) {
  if (!fs.existsSync(home + '/install.js')) return null;
  const was = state.verifiedOutside;
  if (!was) return '[flow] No green check is recorded: ship refuses to refresh .claude/ from the sources.';
  if (outsideHash(home) !== was) return '[flow] Files changed since the last green check: ship refuses to refresh .claude/ until the tree is as verified: take that change off the branch, or open a flow for it.';
  return '[flow] Ship refreshes .claude/ itself: it runs install.js --home, commits the copy and pushes. No install by hand.';
}

module.exports = { isOpen, isHome, validName, names, reserved, reservedNote, inReserved, projectOf, projects, nameOf, byName, openProjects, readPointer, writePointer, activeProject, same, worktreeOf, worktreeFlows, staysLocked, homePlanFile, homePlanFileLate, lateOpen, installLine, outsideHash, records };
