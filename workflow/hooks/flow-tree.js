'use strict';
// The tree hash (flow-lib.js treeHash): a fingerprint of the project files, .flow/ excluded, that decides whether a green run, a signed
// review or the push gate's record still holds. git is run so that no setting the agent can write changes what it reads (as
// scripts/install/waiting.js and flow-script.js committed): GIT_* cleaned from the environment, no replace refs, no lazy fetch, no
// fsmonitor, the stat checks at full strength; the diff with no external diff, no textconv, binary files in full. A file git is told not
// to look at (assume-unchanged, skip-worktree) is hashed from its bytes with its tag, and so is every tracked file whose filter attribute
// names a filter while a clean or process filter is configured (git check-attr), so such a file can neither hide a change nor make a hash equal one taken without the tag.
const fs = require('fs');
const cp = require('child_process');
const crypto = require('crypto');

/** The environment for git: no GIT_* variable of the caller's (GIT_DIR, GIT_INDEX_FILE, GIT_CONFIG_* ...). */
function env() {
  const e = {}; for (const [k, v] of Object.entries(process.env)) if (!/^GIT_/i.test(k)) e[k] = v;
  return Object.assign(e, { GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1', GIT_OPTIONAL_LOCKS: '0' });
}
const SAFE = ['--no-replace-objects', '-c', 'core.fsmonitor=false', '-c', 'core.ignoreStat=false', '-c', 'core.trustctime=true', '-c', 'core.checkStat=default'];
/** One git call in dir, read-only and with SAFE settings. */
const git = (dir, args, input) => cp.spawnSync('git', SAFE.concat(args), { cwd: dir, encoding: 'utf8', env: env(), input, maxBuffer: 64 * 1024 * 1024 });
const DIFF = ['diff', '--no-ext-diff', '--no-textconv', '--binary', '--full-index', '--no-color'];

/** The fingerprint. The content of the last commit (dir's entries in HEAD's tree: content ids, never the commit id, so an empty commit
 *  or an amend of the message keeps it), git diffs plus size and time of untracked files; without git, every file. With skip (flow-home
 *  outsideHash's fallback) the commit is left out, as before. */
function treeHash(dir, skip) {
  const L = require('./flow-lib'); const h = crypto.createHash('sha1'); skip = skip || [];
  const spec = ['--', '.', ':(exclude).flow'].concat(skip.map((s) => ':(exclude)' + s));
  const run = (args) => git(dir, args.concat(spec));
  const diff = run(DIFF.concat('HEAD'));
  const diff2 = diff.status === 0 ? diff : run(DIFF); // a repo with no commit yet
  const others = run(['ls-files', '-o', '--exclude-standard']);
  // A plain folder that an outer repo ignores (a project in a home's gitignored projects/) shows nothing to git: walk it instead.
  const ignored = git(dir, ['check-ignore', '-q', '.']).status === 0;
  const stat = (g) => { try { const st = fs.statSync(dir + '/' + g); h.update(g + ':' + st.size + ':' + st.mtimeMs + '\n'); } catch (e) { /* gone */ } };
  if (diff2.status === 0 && others.status === 0 && !ignored) {
    // A commit after a green run is a change: HEAD's tree (one level, .flow left out); no commit yet: nothing, as before.
    const head = skip.length ? null : git(dir, ['ls-tree', '-z', 'HEAD']);
    if (head && head.status === 0) h.update('HEAD\0' + head.stdout.split('\0').filter((l) => l && l.split('\t')[1] !== '.flow').join('\0') + '\0');
    h.update(diff2.stdout);
    // ls-files -v: a lower-case tag is assume-unchanged, "S" skip-worktree. Those files, and the files a clean filter applies to, by their bytes.
    const tags = run(['ls-files', '-v', '-z']); const entries = tags.status === 0 ? tags.stdout.split('\0').filter(Boolean) : [];
    const filtered = filteredFiles(dir, entries.map((e) => e.slice(2)));
    if (tags.status !== 0) h.update('\0tags unreadable\0');
    else for (const e of entries) {
      const tag = e[0]; const f = e.slice(2); if (!(filtered === true || filtered.has(f) || /[a-z]/.test(tag) || tag === 'S')) continue;
      let b = null; try { b = fs.readFileSync(dir + '/' + f); } catch (x) { b = null; }
      h.update('\0tagged ' + tag + ' ' + f + ' ' + (b ? crypto.createHash('sha1').update(b).digest('hex') : 'gone') + '\0');
    }
    // A nested repo shows as "x/" and a submodule as one gitlink entry: git sees neither's files, so they are walked.
    const subs = String(git(dir, ['ls-files', '-s', '--', '.']).stdout || '').split(/\r?\n/).filter((l) => /^160000 /.test(l)).map((l) => l.split('\t')[1] + '/');
    for (const f of others.stdout.split(/\r?\n/).filter(Boolean).concat(subs)) {
      if (f.endsWith('/') && L.worktreeOf(dir, dir + '/' + f + 'x')) continue; // a worktree of this repository inside it is its own project (decision 0021)
      for (const g of f.endsWith('/') ? L.walkFiles(dir + '/' + f.slice(0, -1), '', []).map((x) => f + x) : [f]) stat(g);
    }
    return h.digest('hex');
  }
  for (const f of L.walkFiles(dir, '', []).filter((x) => !skip.some((s) => x === s || x.startsWith(s + '/'))).sort()) stat(f);
  return h.digest('hex');
}
/** The tracked files a clean or process filter applies to: a Set of paths (their filter attribute is set, and some filter is configured),
 *  or true (every file) when the attributes cannot be read. No filter configured: none. git-lfs configures one on most machines, so only
 *  the files whose attribute names a filter are read, not the whole tree. */
function filteredFiles(dir, files) {
  const filters = git(dir, ['config', '--get-regexp', '^filter\\..*\\.(clean|process)$']);
  if (!(filters.status === 0 && String(filters.stdout).trim()) || !files.length) return new Set();
  const ca = git(dir, ['check-attr', '-z', 'filter', '--stdin'], files.join('\0') + '\0');
  if (ca.status !== 0) return true;
  const out = new Set(); const p = ca.stdout.split('\0'); // <path> NUL filter NUL <value> NUL, per file
  for (let i = 0; i + 2 < p.length; i += 3) if (p[i + 2] !== 'unspecified' && p[i + 2] !== 'unset') out.add(p[i]);
  return out;
}
module.exports = { treeHash, git, env, SAFE, filteredFiles };
