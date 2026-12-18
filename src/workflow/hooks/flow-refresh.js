'use strict';
// STATE ship's first step in a home (issue 107): the committed installed copy (.claude/) is refreshed from the sources and committed
// alone before ship's checks and the push, so the pull request opens green with no install by hand. It runs only where ship runs: after
// the final approval, never while a flow is open. And only while no flow at all is open in the home (a project's too): install.js
// rewrites the copy every flow there runs on.
//  - The flow's own first ship: the branch must be the code that passed the last green check (flow-home.js outsideHash), or, for a
//    lower part of a split plan, an ancestor of a local branch whose tree is. A re-ship (a fix after the pull request opened) has no
//    green check to compare: it refreshes too, and GitHub's checks are the gate.
//  - Part N first takes part N-1's branch (its own refresh commit with it), so the stacked pull requests do not clash in .claude/.
//    Anything else that merge would bring (a fix only part N-1 has) refuses the ship and the merge is undone.
//  - A failed install puts .claude/ back as committed and undoes the merge.
const fs = require('fs');
const cp = require('child_process');
const path = require('path');
const H = require('./flow-home');
const INSTALL_SEC = 180;
const SUBJECT = 'Installed copy (.claude/) refreshed';
const inCopy = (f) => f === '.claude' || f.startsWith('.claude/');
const list = (r) => (r.ok ? r.out.split(/\r?\n/).filter(Boolean) : []);

/** Why the branch is not the code of the last green check, or null. git: flow-ship's runner ({ ok, out, why }). */
function unverified(dir, git, state) {
  const was = state.verifiedOutside;
  if (!was) return 'No green check is recorded for this flow: ship refreshes .claude/ only from code that passed the checks. Nothing was pushed. Way on: open a flow for this work and run its checks there.';
  if (H.outsideHash(dir) === was) return null;
  // A lower part: outside .claude/ its branch is a commit of the branch that was checked (the last part's). Compared by content,
  // so a refresh commit left by a failed earlier ship (it changes .claude/ only) does not count.
  const me = git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']).out;
  const mine = H.outsideHash(dir, 'HEAD');
  for (const tip of list(git(dir, ['for-each-ref', '--format=%(refname:short)', 'refs/heads']))) {
    if (tip === me || H.outsideHash(dir, tip) !== was) continue;
    const base = git(dir, ['merge-base', 'HEAD', tip]).out;
    if (base && mine && H.outsideHash(dir, base) === mine) return null;
  }
  return 'Files changed since the last green check (outside .claude/): ship refuses to refresh .claude/ until the tree is as verified. Nothing was pushed. Way on: take that change off this branch (it ships later, in a flow of its own), or open a flow for it and run its checks there.';
}

/** The open flows that run on this copy or on a home's copy above it. For the shipped folder and every folder above it (the folder a
 *  command names is the agent's to choose, so a home above counts): that folder, its projects when it is a home, and every git
 *  worktree of its repo with the worktree's projects (a session there runs the same hooks). Named "<project>" or "<worktree>[/<p>]". */
function openFlows(dir, git) {
  const out = new Set();
  const seen = new Set();
  const real = (p) => { try { return fs.realpathSync(p); } catch (e) { return null; } };
  const at = (folder, name) => {
    const r = real(folder);
    if (!r || seen.has(r)) return;
    seen.add(r);
    for (const p of H.isHome(folder) ? H.projects(folder) : [folder]) if (H.isOpen(p)) out.add(H.same(p, folder) ? name : H.same(folder, dir) ? H.nameOf(dir, p) : name + '/' + path.basename(p));
  };
  for (let up = dir; ; up = path.dirname(up)) {
    at(up, H.same(up, dir) ? 'home' : up);
    const wts = list(git(up, ['worktree', 'list', '--porcelain'])).filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9));
    for (const wt of wts) at(wt, path.basename(wt));
    if (up === path.dirname(up)) break;
  }
  return Array.from(out);
}

/** { lines } (what it did, maybe nothing) or { stop } (the reason; nothing committed, the tree as it was).
 *  o: { git, state, part, recs, again, flowId, root } as flow-ship.js has them (root: the folder this session opened). */
function refresh(dir, o) {
  const { git, state, part, recs, again, flowId, root } = o;
  // Only the home whose hooks run this session: a project that calls itself a home (its own config and install.js) gets no install.
  const real = (p) => { try { return fs.realpathSync(p); } catch (e) { return null; } };
  if (!root || !real(root) || !H.same(real(dir), real(root))) return { lines: [] };
  if (!H.isHome(dir) || !fs.existsSync(dir + '/install.js')) return { lines: [] };
  const open = openFlows(dir, git);
  if (open.length) return { stop: 'a flow is open in this home (' + open.join(', ') + '): install.js rewrites the copy every flow here runs on, so ship refreshes .claude/ only when none is open. Nothing was pushed.' };
  // Untracked files already in .claude/ (a settings.local.json, a Claude Code worktree) are the user's: never staged, never cleaned.
  // Ignored ones too: the install can drop an ignore rule (the packs' block in .git/info/exclude) and leave such a file untracked.
  const own = new Set(list(git(dir, ['ls-files', '-o', '--', '.claude'])));
  if (!again) { const why = unverified(dir, git, state); if (why) return { stop: why }; }
  let merging = false;
  let below = null;
  // Restore first, then abort: git refuses to abort a merge whose staged files the install has rewritten (MERGE_HEAD would stay).
  const undo = (more) => {
    git(dir, ['restore', '--source=HEAD', '--staged', '--worktree', '--', '.claude'].concat(more || []));
    const made = added();
    if (made.length) git(dir, ['clean', '-fq', '--'].concat(made));
    if (merging) git(dir, ['merge', '--abort']);
  };
  const added = () => list(git(dir, ['ls-files', '-o', '--exclude-standard', '--', '.claude'])).filter((f) => !own.has(f));
  if (part > 1) {
    below = Object.keys(recs).find((k) => recs[k] && recs[k].flow === flowId && recs[k].part === part - 1) || null;
    const ref = !below ? null : git(dir, ['rev-parse', '-q', '--verify', 'refs/heads/' + below]).ok ? below : git(dir, ['rev-parse', '-q', '--verify', 'refs/remotes/origin/' + below]).ok ? 'origin/' + below : null;
    if (ref) { // gone from both (merged and deleted): its work is on the trunk already; the refresh alone
      const m = git(dir, ['merge', '--no-commit', '--no-ff', ref], 60);
      merging = git(dir, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']).ok;
      if (!m.ok && !merging) { undo(); return { stop: 'part ' + part + ' could not take part ' + (part - 1) + '\'s branch ' + below + ': ' + m.why.slice(0, 200) + '. Nothing was pushed.' }; }
      const clash = list(git(dir, ['diff', '--name-only', '--diff-filter=U']));
      const more = clash.filter((f) => !inCopy(f)).concat(list(git(dir, ['diff', '--cached', '--name-only', 'HEAD'])).filter((f) => !inCopy(f) && !clash.includes(f)));
      if (more.length) { undo(); return { stop: 'part ' + (part - 1) + '\'s branch ' + below + ' has changes part ' + part + ' lacks outside .claude/ (' + more.slice(0, 3).join(', ') + '): bring them into this branch and check it again. The merge was undone; nothing was pushed.' }; }
      if (clash.length) git(dir, ['checkout', '--ours', '--'].concat(clash)); // .claude/ only: the install below writes it fresh
    }
  }
  // A home installed for cloud sessions (its setup script in .claude/, hooks kept out of the settings) is installed the same way again.
  const cloud = fs.existsSync(dir + '/.claude/agentio-cloud-setup.sh') ? ['--cloud'] : [];
  const r = cp.spawnSync(process.execPath, ['install.js', '--home'].concat(cloud, '.'), { cwd: dir, encoding: 'utf8', timeout: INSTALL_SEC * 1000, windowsHide: true });
  if (r.error || r.status !== 0) {
    undo();
    const said = ((r.stderr || '') + '\n' + (r.stdout || '')).split(/\r?\n/).filter((l) => /\S/.test(l) && !/^Warning:/.test(l))[0];
    return { stop: '`node install.js --home .` ' + (r.error && r.error.code === 'ETIMEDOUT' ? 'did not end within ' + INSTALL_SEC + ' s' : 'failed: ' + String(said || 'exit ' + r.status).trim().slice(0, 300)) + '. .claude/ is back as committed; nothing was pushed.' };
  }
  const elsewhere = list(git(dir, ['diff', '--name-only', 'HEAD'])).filter((f) => !inCopy(f));
  if (elsewhere.length) { undo(elsewhere); return { stop: 'install.js --home changed files outside .claude/ (' + elsewhere.slice(0, 3).join(', ') + '): put back; commit them yourself if they belong, then ship again. Nothing was pushed.' }; }
  git(dir, ['add', '-u', '--', '.claude']);
  const made = added();
  if (made.length) git(dir, ['add', '--'].concat(made));
  const staged = git(dir, ['diff', '--cached', '--quiet']).ok === false;
  if (!staged && !merging) return { lines: [] };
  const subject = SUBJECT + (state && state.issue ? ' (#' + state.issue + ')' : '');
  const c = git(dir, ['commit', '-q', '-m', subject + (merging ? '\n\nTakes part ' + (part - 1) + ' (' + below + ') first.' : '')]);
  if (!c.ok) { undo(); return { stop: 'the refreshed .claude/ could not be committed: ' + c.why.slice(0, 200) + '. Nothing was pushed.' }; }
  return { lines: ['.claude/ refreshed from the sources and committed (' + git(dir, ['rev-parse', '--short', 'HEAD']).out + ')' + (merging ? ', on top of part ' + (part - 1) + '\'s branch ' + below : '') + '.'] };
}
module.exports = { refresh, unverified, SUBJECT };
