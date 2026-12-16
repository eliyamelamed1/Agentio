'use strict';
// The result check ("camera") behind flow-guard. The guard blocks what it can read BEFORE a command runs; this module catches,
// AFTER the fact, any change to a sealed file, whichever command made it (git revert, npx prettier --write ., a script ...).
// A seal is a fingerprint (sha256 per file, with size and mtime as a cache) kept in the out-of-repo state, never in the repo:
//   tests  each locked test file, sealed when its red is recorded (STATE red). A deleted file counts as changed.
//   tree   the whole project while no project file may change (questions, plan, reproduce), sealed at phase entry.
//          Tracked + untracked files that git does not ignore; .flow/, the skill's .md text and, in a home, projects/ are left out.
//   plan   plan.json + tasks.json after the user approved them (state.approvedPlan, from flow-lib planHash).
//   scope  from build entry on (code tasks, in a git project): every file of the tree. A file that changes, appears or goes and is
//          in no task, no test, no snapshot and not ignored is "changed outside the task" (git, a formatter, a script made it). The
//          agent reverts it, or the user's own "scope ok" accepts it. A missing scope record is taken again at the next check. In the
//          loose way it is recorded and taken in, no "scope ok" (flow-loose-guard.js), but for the safety list (.git/, CI ...).
// Nested repos and submodules inside a project are walked like its own folders, each with its own .gitignore.
// Checked by flow-turn (every prompt), flow-proof (every stop) and the flow-state commands that move on or record red/verify.
// Dependency lockfiles are left out of the tree seal: a plain install writes them. A seal record that is missing counts as broken.
// A broken seal heals by itself when the file is back to its sealed bytes; else only the user's own "seal ok" re-seals. A locked test
// that holds exactly the text the supervisor signed (STATE unlock, flow-unlock.js), or the agent's own fix the loose way recorded
// (flow-loose-guard.js), is sealed again with it.
// Known limit: a file is hashed again only when its size or mtime changed, so an edit that keeps both (touch -r, same length)
// is not seen. Commands that do this on purpose are rare; the guard still blocks the obvious ones before they run.
const fs = require('fs'); const cp = require('child_process'); const crypto = require('crypto');
const L = require('./flow-lib'); const M = require('./flow-match');

const TREE_PHASES = ['questions', 'plan', 'reproduce'];
const SKIP = /^(\.flow|\.git|node_modules)(\/|$)/;
const SKILL_TEXT = /^(\.claude|src\/workflow)\/skills\/flow\/[^/]+\.md$/i; // the retro edits it in every phase
const SCRATCH = /\.(log|txt|out)$/i; // a NEW one is the guard's allowed scratch output ("npm test > out.txt")
const LOCKFILE = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb|bun\.lock)$/; // a plain install writes these, and the guard says it is fine
const SHOWN = 3;
const TEXT_PROBE = 8192; // a file with no NUL byte in its first 8k is text

/** sha256 of the bytes. Text is hashed with \r\n read as \n, so git's autocrlf (LF in the repo, CRLF on disk) is not a change. */
function sha(buf) {
  const text = !buf.subarray(0, TEXT_PROBE).includes(0);
  return crypto.createHash('sha256').update(text && buf.includes(13) ? Buffer.from(buf.toString('latin1').replace(/\r\n/g, '\n'), 'latin1') : buf).digest('hex');
}
const sealPath = (dir) => L.statePath(dir).replace(/\.json$/, '.seal.json');
const read = (dir) => L.readJson(sealPath(dir), null) || {};
function write(dir, seal) {
  fs.mkdirSync(L.stateHome(), { recursive: true });
  const f = sealPath(dir); const tmp = f + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(seal)); fs.renameSync(tmp, f);
}
const drop = (dir) => fs.rmSync(sealPath(dir), { force: true });
const treePhase = (state) => TREE_PHASES.includes(state.phase);
const isHome = (dir) => !!(L.readJson(dir + '/agentio.config.json', {}) || {}).home;

/** One file now: { s, m, h } or null when it is gone. Hashes only when size or mtime moved since `old`. */
function look(abs, old) {
  let st; try { st = fs.statSync(abs); } catch (e) { return null; }
  if (st.isDirectory()) return { s: -1, m: 0, h: 'dir' };
  if (old && old.s === st.size && old.m === st.mtimeMs) return old;
  return { s: st.size, m: st.mtimeMs, h: sha(fs.readFileSync(abs)) };
}
/** The project's files the tree seal covers, relative, forward slashes. Git lists them when the project is its own repo. */
function treeFiles(dir) {
  const home = isHome(dir); let files = null;
  if (fs.existsSync(dir + '/.git')) {
    const r = cp.spawnSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: dir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    // git lists a nested repo as "x/" and a submodule as one entry: their files are walked, with their own .gitignore.
    if (r.status === 0) files = r.stdout.split('\0').filter(Boolean).flatMap((f) => (isRepo(dir + '/' + f.replace(/\/$/, '')) ? (L.worktreeOf(dir, dir + '/' + f.replace(/\/$/, '') + '/x') ? [] : walk(dir, f.replace(/\/$/, ''), [], dir + '/' + f.replace(/\/$/, ''))) : [f])); // a worktree of this repository inside it is its own project (decision 0021): not this tree's files
  }
  if (!files) files = walk(dir, '', []);
  // What the guard lets change in every phase is left out: build output, .env files, ignored files, the skill's text.
  // The factory's cards are its working records, edited in every phase like .flow/ (the tier and acceptance that count are kept in the state).
  const cards = L.cardsDir(dir); const isCard = (f) => !!cards && (f === cards || f.startsWith(cards + '/')); const mods = L.modulesRel(dir);
  return files.filter((f) => !SKIP.test(f) && !SKILL_TEXT.test(f) && L.lower(f) !== mods && !LOCKFILE.test(f) && !(home && /^projects\//.test(f)) && !/(^|\/)LESSONS\.md$/.test(f) && !isCard(f) && !M.localOnly(dir, f));
}
const isRepo = (p) => { try { return fs.statSync(p).isDirectory() && fs.existsSync(p + '/.git'); } catch (e) { return false; } };
/** Without git: every file, minus build output, local-only files and what the project's .gitignore ignores. A nested repo inside
 *  (root: its folder) is walked with its own .gitignore; no .git folder is ever walked. */
function walk(dir, rel, acc, root) {
  const base = root || dir;
  let entries = []; try { entries = fs.readdirSync(rel ? dir + '/' + rel : dir, { withFileTypes: true }); } catch (e) { return acc; }
  for (const e of entries) {
    const r = rel ? rel + '/' + e.name : e.name; const inner = L.rel(base, dir + '/' + r);
    if (e.name === '.git' || SKIP.test(r) || M.localOnly(base, inner)) continue;
    if (e.isDirectory()) walk(dir, r, acc, isRepo(dir + '/' + r) ? dir + '/' + r : base); else acc.push(r);
  }
  return acc;
}
function fingerprint(dir, files, old) {
  const out = {};
  for (const f of files) { const x = look(dir + '/' + f, old && old[f]); if (x) out[f] = x; }
  return out;
}
/** Locked test files of a task, as they exist now. */
function testFilesOf(dir, task) {
  const globs = task.tests || []; const plain = globs.filter((g) => !/[*?{[]/.test(g)).map((g) => L.norm(g).replace(/^\.\//, ''));
  const found = plain.filter((g) => fs.existsSync(dir + '/' + g) && !fs.statSync(dir + '/' + g).isDirectory());
  const rest = globs.length > plain.length || found.length < plain.length ? walk(dir, '', []).filter((r) => L.matchAny(globs, r)) : [];
  return Array.from(new Set(found.concat(rest)));
}

/** Seal the tree now (phase entry). */
function sealTree(dir, state) { const s = read(dir); s.tree = { phase: state.phase, files: fingerprint(dir, treeFiles(dir)) }; write(dir, s); }
/** Seal a task's test files now (red recorded). */
function sealTests(dir, task) { const s = read(dir); s.tests = s.tests || {}; s.tests[task.id] = fingerprint(dir, testFilesOf(dir, task)); write(dir, s); }
/** After a phase change: a tree phase gets a seal if it has none (only when `create`: a hook that only checks never makes one,
 *  or a deleted seal file would turn the seal off); any other phase drops it. */
function sync(dir, state, create) {
  if (!L.isOn(state)) return;
  const s = read(dir);
  if (treePhase(state) && !s.tree) { if (create) sealTree(dir, state); }
  else if (!treePhase(state) && s.tree) { delete s.tree; write(dir, s); }
  const s2 = read(dir);
  if (scopePhase(dir, state) && !s2.scope) { if (create) rescope(dir, state); }
  else if (!scopePhase(dir, state) && s2.scope) { delete s2.scope; write(dir, s2); }
}
// ---- scope: files changed outside the task, from build entry on ----
const SCOPE_PHASES = ['build', 'verify', 'simplify', 'review', 'retro', 'explain'];
const scopePhase = (dir, state) => state.type !== 'research' && SCOPE_PHASES.includes(state.phase) && fs.existsSync(dir + '/.git');
const SNAPSHOT = /(^|\/)__snapshots__\/|\.snap$/;
/** The user said "scope ok" (or build begins): the tree as it is now is the scope's base. */
function rescope(dir, state) { const s = read(dir); s.scope = { files: fingerprint(dir, treeFiles(dir)) }; write(dir, s); void state; }
/** Files changed, new or gone since the scope's base that belong to no task, test or snapshot. */
function outside(dir, state, s) {
  if (!s.scope || !s.scope.files) return { list: [], dirty: false };
  const globs = (state.tasks || []).flatMap((t) => [].concat(t.files || [], t.tests || []));
  const own = (f) => L.matchAny(globs, f) || L.isTestFile(f) || SNAPSHOT.test(f);
  const sealed = s.scope.files; const list = []; let dirty = false;
  for (const [f, old] of Object.entries(sealed)) {
    if (own(f)) continue; const now = look(dir + '/' + f, old);
    if (!now || now.h !== old.h) list.push(f); else if (now !== old) { sealed[f] = now; dirty = true; }
  }
  for (const f of treeFiles(dir)) if (!sealed[f] && !own(f) && !SCRATCH.test(f)) list.push(f);
  return { list, dirty };
}

const SAME = (a, b) => (L.nocase() ? a.toLowerCase() === b.toLowerCase() : a === b);
const planApproved = (state) => { const pi = state.phases.indexOf('plan'); return pi >= 0 && state.phases.indexOf(state.phase) > pi && !!(state.approvals && state.approvals.plan && state.approvedPlan); };
/** What is broken now: a list of names (relative paths, ".flow/plan.json or tasks.json" or "seal record for ..."); the array's
 *  `kinds` says per name: changed, deleted, new or missing. Empty = every seal holds. */
function check(dir, state) {
  const bad = []; Object.defineProperty(bad, 'kinds', { value: {}, enumerable: false });
  if (!L.isOn(state)) return bad;
  if (scopePhase(dir, state) && !read(dir).scope) rescope(dir, state); // a missing scope record is taken again (see the header)
  const s = read(dir); let dirty = false;
  const add = (f, kind) => { if (!(f in bad.kinds)) { bad.push(f); bad.kinds[f] = kind; } };
  const compare = (sealed) => {
    for (const [f, old] of Object.entries(sealed)) {
      const now = look(dir + '/' + f, old);
      if (!now) add(f, 'deleted'); else if (now.h !== old.h) add(f, 'changed');
      else if (now !== old) { sealed[f] = now; dirty = true; } // same bytes, new mtime: cache it so the next check is a stat only
    }
  };
  if (treePhase(state)) {
    if (!s.tree || !s.tree.files) add('seal record for the tree', 'missing');
    else { compare(s.tree.files); for (const f of treeFiles(dir)) if (!s.tree.files[f] && !SCRATCH.test(f)) add(f, 'new'); }
  }
  for (const t of state.tasks || []) if (t.locked) { if (s.tests && s.tests[t.id]) { dirty = fixed(dir, state, t.id, s.tests[t.id]) || dirty; dirty = looseTest(dir, state, s.tests[t.id]) || dirty; compare(s.tests[t.id]); } else add('seal record for the tests of ' + t.id, 'missing'); }
  if (planApproved(state)) {
    if (!s.plan) add('seal record for the plan', 'missing');
    else if (L.planHash(dir) !== state.approvedPlan) add('.flow/plan.json or tasks.json', 'changed');
  }
  if (scopePhase(dir, state)) {
    const o = outside(dir, state, s); const LG = require('./flow-loose-guard');
    // The loose way: a file changed outside the task is recorded and taken into the scope (no "scope ok"); the safety list stays an alarm.
    const alarm = o.list.length && require('./flow-loose').loose() ? LG.outsideSeen(dir, state, o.list) : o.list;
    for (const f of o.list) if (!alarm.includes(f)) { const x = look(dir + '/' + f, null); if (x) s.scope.files[f] = x; else delete s.scope.files[f]; dirty = true; }
    for (const f of alarm) add(f, 'outside'); dirty = dirty || o.dirty;
  }
  if (s.blind) { require('./flow-loose-guard').blindSeen(dir, state, blindDone(dir, s)); dirty = true; } // the loose way: what an unreadable command changed
  if (dirty) { try { write(dir, s); } catch (e) { /* the cache only saves time */ } }
  return bad;
}
/** A signed unlock (flow-unlock.js) whose test now holds exactly the signed text: from now on that text is the test's seal, so the
 *  fix needs no "seal ok". Only the signed sha256 is taken; any other text stays a broken seal. */
function fixed(dir, state, id, sealed) {
  let dirty = false; const on = require('./flow-unlock').on(dir); // off (the owner's switch): a signed unlock seals nothing; my own loose-way fix still does (flow-loose-guard.js)
  // A test two tasks list is in the seal of each: its one unlock (recorded for the task that locked it) counts in every seal that
  // holds the file, whichever task is current. `id` only names the seal.
  void id;
  for (const u of (state.unlocks || []).filter((x) => (on || x.loose) && sealed[x.test] && sealed[x.test].h !== x.sha)) {
    const now = look(dir + '/' + u.test, null); if (now && now.h === u.sha) { sealed[u.test] = now; dirty = true; }
  }
  return dirty;
}
/** The loose way (plan pull request 6): a locked test a command changed (not the Edit tool, which records its own lines) is no stop. Its
 *  new bytes become the seal and the result page lists it under "Tests I changed". A deleted test still breaks the seal. */
function looseTest(dir, state, sealed) {
  const LG = require('./flow-loose-guard'); if (!LG.open(state)) return false; let dirty = false;
  for (const [f, old] of Object.entries(sealed)) {
    const now = look(dir + '/' + f, old); if (!now || now.h === old.h) continue;
    sealed[f] = now; dirty = true;
    LG.persist(dir, state, (st) => { require('./flow-loose').loosened(dir, st, { kind: 'test-changed', what: f, detail: 'a locked test changed by a command, not the Edit tool, so its old and new lines were not recorded; see git diff' }); });
  }
  return dirty;
}
/** The loose way, before a command the guard cannot read runs (flow-loose-guard.js): the tree as it is now, kept (the last 5) until the
 *  next check names what changed. `what`: the command as its record holds it. */
function blindStart(dir, what) {
  const s = read(dir); const base = (s.scope && s.scope.files) || null;
  s.blind = (Array.isArray(s.blind) ? s.blind : []).concat({ what, files: fingerprint(dir, treeFiles(dir), base) }).slice(-5); write(dir, s);
}
/** What each kept command changed since it ran ([{ what, changed: [files] }]); the snapshots leave `s` (the caller writes it). */
function blindDone(dir, s) {
  const files = treeFiles(dir); const has = new Set(files); const out = [];
  for (const b of Array.isArray(s.blind) ? s.blind : []) {
    const old = (b && b.files) || {}; const changed = files.filter((f) => { const x = look(dir + '/' + f, old[f]); return !old[f] || !x || x.h !== old[f].h; });
    out.push({ what: b && b.what, changed: changed.concat(Object.keys(old).filter((f) => !has.has(f))) });
  }
  delete s.blind; return out;
}
/** Files the tree seal reports as new (not there when it was taken). Only these may be deleted in a tree-sealed phase. */
function newFiles(dir, state) {
  if (!L.isOn(state) || !treePhase(state)) return [];
  const s = read(dir); if (!s.tree || !s.tree.files) return [];
  const old = Object.keys(s.tree.files);
  return treeFiles(dir).filter((f) => !SCRATCH.test(f) && !old.some((o) => SAME(o, f)));
}
/** The plan was approved: its hash is recorded here too (a missing record is a broken seal). */
function sealPlan(dir, state) { const s = read(dir); s.plan = { h: state.approvedPlan }; write(dir, s); }
/** The user said "seal ok": every seal of this flow is taken again from the files as they are now. */
function reseal(dir, state) {
  const s = read(dir);
  if (treePhase(state)) s.tree = { phase: state.phase, files: fingerprint(dir, treeFiles(dir)) };
  for (const t of state.tasks || []) if (t.locked) { s.tests = s.tests || {}; s.tests[t.id] = fingerprint(dir, testFilesOf(dir, t)); }
  if (state.approvals && state.approvals.plan && state.approvedPlan) { state.approvedPlan = L.planHash(dir); s.plan = { h: state.approvedPlan }; }
  write(dir, s);
}
/** Files the engine itself just wrote (the decision record and its index): taken into the tree and scope seals as they are now,
 *  so the flow's own write is not reported as a change outside the task. */
function accept(dir, files) {
  const s = read(dir); let dirty = false;
  for (const part of [s.tree, s.scope]) if (part && part.files) for (const f of files) { const x = look(dir + '/' + f, null); if (x) { part.files[f] = x; dirty = true; } }
  if (dirty) write(dir, s);
}
const list = (files) => files.slice(0, SHOWN).join(', ') + (files.length > SHOWN ? ' and ' + (files.length - SHOWN) + ' more' : '');
/** The one loud line. The advice fits each case: a changed or deleted file is restored, a new one deleted, a missing record is the user's. */
function loudLine(name, files) {
  const kinds = files.kinds || {}; const of = (...k) => files.filter((f) => k.includes(kinds[f] || 'changed'));
  const out = of('outside'); const scope = out.length ? 'CHANGED OUTSIDE THE TASK in ' + name + ': ' + list(out) + '. Revert ' + (out.length > 1 ? 'them' : 'it') + ' (git checkout/restore), or the user must say "scope ok". Run the formatter only on task files.' : '';
  if (out.length === files.length) return scope;
  return sealLine(name, files, of) + (scope ? ' ' + scope : '');
}
function sealLine(name, files, of) {
  const ch = of('changed', 'deleted'); const nw = of('new'); const ms = of('missing'); const parts = []; const advice = [];
  if (ch.length) { parts.push(list(ch) + ' changed after it was locked'); advice.push('Restore it (git checkout/restore)'); }
  if (nw.length) { parts.push(list(nw) + (nw.length > 1 ? ' are' : ' is') + ' new since it was locked'); advice.push('Delete ' + (nw.length > 1 ? 'them' : 'it') + ' (rm ' + nw.slice(0, SHOWN).join(' ') + ')'); }
  if (ms.length) parts.push('seal record missing (' + ms.map((m) => m.replace(/^seal record for /, '')).join(', ') + ')');
  const tail = advice.length ? advice.join(', ') + ' or the user must say "seal ok".' : 'Only the user can fix that: they must say "seal ok".';
  return 'SEAL BROKEN in ' + name + ': ' + parts.join('; ') + '. ' + tail;
}

module.exports = { accept, sha, TREE_PHASES, sealPath, sealTree, sealTests, sealPlan, sync, check, newFiles, reseal, rescope, drop, loudLine, treeFiles, blindStart };
