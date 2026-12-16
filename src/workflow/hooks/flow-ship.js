'use strict';
// STATE ship: the one way a flow's work reaches the main branch (docs/decisions/0027). After the final approval it pushes the work
// branch, opens the pull request and turns GitHub's auto-merge on: GitHub's required checks are the gate, and a green pull request
// merges by itself. Nothing here waits for the checks or asks again.
//  - Allowed after the flow's final approval (the closed state, out of the repo), or again for a pull request it opened before: the
//    ship record beside the state (<state>.ship.json: per branch the pull request, the commit it shipped and the flow).
//  - Auto-merge is NOT turned on when the branch changes what checks the work (CHECKER: the owner merges that one), when the main
//    branch has no required checks, or on a re-ship whose fix changed a test or a checker file: that needs a reviewer's PASS, and the
//    independence check (team/INDEPENDENCE.md) sees writes only while a flow is open, so for now the owner merges that one.
//  - A failure of the GitHub tool is one line "not merged: <why>" and exit 0: never a stop, never a retry.
// The GitHub tool is called from here, never through the agent's shell: a raw `gh pr merge` is blocked (guards/rules/no-bypass.js),
// and a plain `git push` to a shipped branch turns auto-merge off first (guards/rules/prepush.js, off()).
//  - A split plan (docs/decisions/0037, flow-parts.js): each part ships from its own branch with --part N, in order. Part 1's pull
//    request goes to the main branch; part N's to part N-1's branch while that branch is on origin, else to the main branch. A part
//    based on another part's branch gets no auto-merge: it merges after the part below it (then GitHub retargets it to main).
// STATE start also asks here for what is red on GitHub (startLines).
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const L = require('./flow-lib');
const CHECK_SEC = 120; const PUSH_SEC = 240; const GH_SEC = 60; const OFF_SEC = 10; const START_SEC = 10;
const CMD = 'node "' + L.norm(__dirname) + '/flow-state.js" ship';
/** A file that decides what checks the work: a change to it is merged by the owner. */
const CHECKER = (f) => f === 'run-tests.js' || f === 'src/scripts/test-map.js' || f.startsWith('.github/');
// The checks that would turn GitHub red at once, each run only where its files are (the kit's own repo).
const CHEAP = [
  { files: ['install.js', 'modules.json', 'src/workflow/hooks/flow-state.js'], args: ['install.js', '--home', '--check', '.'] },
  { files: ['src/scripts/guide.js', 'docs/guide.html'], args: ['src/scripts/guide.js', '--check'] },
];
const RED = /^(FAILURE|TIMED_OUT|CANCELLED|ACTION_REQUIRED|STARTUP_FAILURE|ERROR)$/i;

function git(dir, args, sec) {
  const r = cp.spawnSync('git', args, { cwd: dir, encoding: 'utf8', timeout: (sec || 20) * 1000, windowsHide: true, env: Object.assign({}, process.env, { GIT_TERMINAL_PROMPT: '0' }) });
  const said = String(r.stderr || '').trim().split(/\r?\n/).filter((l) => /\S/.test(l));
  return { ok: !r.error && r.status === 0, out: String(r.stdout || '').trim(), why: r.error && r.error.code === 'ETIMEDOUT' ? 'no answer within ' + (sec || 20) + ' s' : said.find((l) => /^(fatal|error|remote: error| ! )/i.test(l)) || said.pop() || 'exit ' + r.status };
}
const names = (r) => (r.ok ? r.out.split(/\r?\n/).filter(Boolean).map((f) => L.norm(f)) : null);
/** The main branch: the project's own config, else the root's (a home), else "main". */
function mainOf(dir, root) {
  const read = (d) => ((L.readJson(d + '/agentio.config.json', null) || {}).branches || {}).main;
  const m = read(dir) || (root && read(root)); return typeof m === 'string' && m ? m : 'main';
}
const file = (dir) => L.statePath(dir).replace(/\.json$/, '.ship.json');
/** The ship records of a project: { <branch>: { pr, url, sha, flow, at } }. */
function records(dir) { const j = L.readJson(file(dir), null); return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; }
function keep(dir, recs) { fs.mkdirSync(L.stateHome(), { recursive: true }); const t = file(dir) + '.' + process.pid + '.tmp'; fs.writeFileSync(t, JSON.stringify(recs)); fs.renameSync(t, file(dir)); }
const ghIn = (dir, sec) => { const { gh } = require('./flow-report-send'); const until = Date.now() + sec * 1000; return (args) => gh(args, '', until, { cwd: dir, limit: sec }); };
const json = (text, d) => { try { return JSON.parse(text); } catch (e) { return d; } };

/** STATE ship [--part N]. { code, out (the lines), err (the reason of a refusal) }. */
function ship(dir, root, state, args) {
  const stop = (why) => ({ code: 1, out: [], err: why });
  const a = [].concat(args || []); const pi = a.indexOf('--part'); const asked = pi >= 0 ? a[pi + 1] : null;
  if (pi >= 0 && !/^[1-9]\d?$/.test(String(asked))) return stop('--part takes the part number: STATE ship --part 2.');
  if (state && state.active) return stop('a flow is open ("' + state.task + '", phase ' + state.phase + '): ship works after the final approval. Finish the flow first.');
  const b = git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']); if (!b.ok) return stop('this folder is not a git repository with a commit: nothing to ship.');
  const branch = b.out; const main = mainOf(dir, root);
  if (branch === 'HEAD') return stop('no branch is checked out. Ship works from a work branch.');
  if (branch === main) return stop('this is ' + main + ', the main branch: ship works from a work branch only. Move the work to a branch (git switch -c <type>/<name>), then ship.');
  const recs = records(dir); const rec = recs[branch] || null;
  const closed = !!(state && !state.active && state.approvals && state.approvals.explain && state.done);
  // The part: the one asked, else the one this branch shipped before. A closed flow with parts ships one part per branch.
  const parts = closed && Array.isArray(state.parts) && state.parts.length ? state.parts : null;
  const part = pi >= 0 ? Number(asked) : rec && rec.part ? rec.part : null;
  if (part && !parts && !(rec && rec.part)) return stop('--part: the approved plan has no parts. Run STATE ship without it.');
  if (parts && !part && !(rec && rec.flow !== state.started)) return stop('the approved plan has ' + parts.length + ' parts: ship each from its own branch, in order, with STATE ship --part N (1 to ' + parts.length + ').');
  if (parts && part > parts.length) return stop('--part ' + part + ': the approved plan has ' + parts.length + ' parts.');
  const elsewhere = closed ? Object.keys(recs).find((k) => k !== branch && recs[k] && recs[k].flow === state.started && (recs[k].part || null) === (part || null)) : null;
  // fresh: the approved flow's own first ship of this branch; else a re-ship of the record's pull request.
  const fresh = closed && !elsewhere && (!rec || rec.flow !== state.started); const again = fresh ? null : rec;
  if (!rec && !closed) return stop('ship works after a flow\'s final approval, or again for a pull request it opened: no flow was approved here and branch ' + branch + ' was never shipped.');
  if (!rec && elsewhere) return stop('the approved flow' + (part ? '\'s part ' + part : '') + ' was shipped from branch ' + elsewhere + '. Branch ' + branch + ' has no approved flow of its own.');
  if (!git(dir, ['remote', 'get-url', 'origin']).ok) return stop('this repository has no remote named origin: nothing to push to.');
  const dirty = names(git(dir, ['status', '--porcelain', '--untracked-files=no']));
  if (dirty && dirty.length) return stop(dirty.length + ' changed file(s) are not committed (' + dirty[0].replace(/^\S+\s+/, '') + '): the push would leave them out. Commit them, then ship again.');
  // a. the cheap checks
  for (const c of CHEAP.filter((x) => x.files.every((f) => fs.existsSync(dir + '/' + f)))) {
    const r = cp.spawnSync(process.execPath, c.args, { cwd: dir, encoding: 'utf8', timeout: CHECK_SEC * 1000, windowsHide: true });
    if (r.error || r.status !== 0) return stop('not shipped: `node ' + c.args.join(' ') + '` ' + (r.error && r.error.code === 'ETIMEDOUT' ? 'did not end within ' + CHECK_SEC + ' s.' : 'fails: ' + (((r.stderr || '') + '\n' + (r.stdout || '')).split(/\r?\n/).filter((l) => /\S/.test(l) && !/^Warning:/.test(l))[0] || 'exit ' + r.status).trim().slice(0, 300)));
  }
  // A re-ship whose fix changes a test or a checker file must not merge by itself: auto-merge, on since the last ship, goes off BEFORE
  // the fix is pushed. When that cannot be done the fix stays here.
  const head = git(dir, ['rev-parse', 'HEAD']).out; const G = ghIn(dir, GH_SEC); let hit = null;
  if (again && again.sha !== head) {
    const since = names(git(dir, ['diff', '--name-only', again.sha, 'HEAD'])); hit = since ? since.find((f) => CHECKER(f) || L.isTestFile(f)) || null : 'the shipped commit is gone';
    if (hit) {
      let r = G(['pr', 'view', String(again.pr), '--json', 'state,autoMergeRequest']); const v = r.ok ? json(r.out, null) : null;
      if (v && v.autoMergeRequest) r = G(['pr', 'merge', String(again.pr), '--disable-auto']);
      if (!r.ok || !v) return { code: 0, out: ['not merged: the fix changes ' + hit + ' and auto-merge of pull request #' + again.pr + ' could not be turned off first (' + (r.why || 'no answer') + '), so nothing was pushed.'], err: '' };
    }
  }
  // The base: part N stacks on part N-1's branch while it is on origin; when it is gone (merged and deleted) the main branch.
  const flowId = again ? again.flow : state.started; let base = main;
  if (part > 1) {
    const below = Object.keys(recs).find((k) => recs[k] && recs[k].flow === flowId && recs[k].part === part - 1);
    if (!below) return stop('part ' + part + ' stacks on part ' + (part - 1) + ', which was not shipped yet: ship part ' + (part - 1) + ' first, from its branch.');
    const on = git(dir, ['ls-remote', '--heads', 'origin', below], GH_SEC); if (on.ok && on.out) base = below;
  }
  // b. the push
  const p = git(dir, ['push', '-u', 'origin', branch], PUSH_SEC); if (!p.ok) return stop('not shipped: the push of ' + branch + ' failed: ' + p.why.slice(0, 300));
  const out = ['Pushed ' + branch + ' to origin.']; const done = (line) => ({ code: 0, out: out.concat(line), err: '' });
  // c. the pull request
  let r = G(['pr', 'list', '--head', branch, '--base', base, '--state', 'open', '--json', 'number,url', '--limit', '1']); if (!r.ok) return done('not merged: ' + r.why + '.');
  let pr = [].concat(json(r.out, [])).filter((x) => x && Number.isInteger(x.number))[0] || null; const reused = !!pr;
  if (!pr) {
    if (!closed || (!fresh && rec.flow !== state.started)) return done('not merged: pull request #' + rec.pr + ' of this branch is no longer open, and no approved flow stands behind a new one.');
    // The flow's task as the title, when this ship is the flow's own; characters a Windows shell would read are left out (gh.cmd runs through it).
    const title = fresh && typeof state.task === 'string' ? state.task.replace(/["%!^&|<>`$\\\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) + (part ? ' · part ' + part + ' of ' + parts.length : '') : '';
    r = G(['pr', 'create', '--base', base, '--head', branch, '--fill'].concat(title ? ['--title', title] : [])); if (!r.ok) return done('not merged: ' + r.why + '.');
    const url = (/https?:\/\/\S+\/pull\/(\d+)/.exec(r.out) || [])[0]; if (!url) return done('not merged: the GitHub tool gave no pull request number.');
    pr = { number: Number(/(\d+)$/.exec(url)[1]), url };
  }
  out.push('Pull request #' + pr.number + (reused ? ' (open already)' : ' opened') + (base !== main ? ' on ' + base : '') + ': ' + pr.url);
  // d. auto-merge. The shipped commit moves on only when the re-ship rule passed: a test change that waits for its reviewer still waits at the next ship.
  const save = (sha) => { recs[branch] = Object.assign({ pr: pr.number, url: pr.url, sha, flow: flowId, at: new Date().toISOString() }, part ? { part } : {}); keep(dir, recs); };
  save(again ? again.sha : head);
  if (base !== main) return done('Auto-merge not turned on: part ' + part + ' stacks on ' + base + '. Once that merges and this pull request goes to ' + main + ', run STATE ship --part ' + part + ' again.');
  let all = names(git(dir, ['diff', '--name-only', 'origin/' + main + '...HEAD']));
  if (!all && git(dir, ['fetch', 'origin', main], GH_SEC).ok) all = names(git(dir, ['diff', '--name-only', 'origin/' + main + '...HEAD']));
  if (!all) return done('not merged: the branch cannot be compared with origin/' + main + '.');
  const checker = all.find(CHECKER); if (checker) return done('You merge this one: it changes what checks the work (' + checker + ').');
  if (hit) return done('Needs a reviewer\'s PASS: not turned on. The fix since the last ship changes ' + hit + ', and a review outside a flow is not checked yet: the owner merges this one.');
  save(head);
  r = G(['api', 'repos/{owner}/{repo}/branches/' + encodeURIComponent(main) + '/protection']); const rsc = (r.ok && (json(r.out, {}) || {}).required_status_checks) || {};
  if (![].concat(rsc.contexts || [], rsc.checks || []).length) return done('Auto-merge not turned on: ' + main + ' has no required checks.');
  r = G(['pr', 'merge', String(pr.number), '--auto', '--merge']); if (!r.ok) return done('not merged: ' + r.why + '.');
  return done('Merges when green: auto-merge is on.');
}

/** A push that is not STATE ship's own (guards/rules/prepush.js): auto-merge of the pushed branches' pull requests is turned off first.
 *  branches: the names, or '*' for every one. One line per pull request; a GitHub tool that cannot be reached never stops the push. */
function off(dir, branches) {
  const recs = records(dir); const out = [];
  for (const b of Object.keys(recs).filter((k) => recs[k] && Number.isInteger(recs[k].pr) && (branches.includes('*') || branches.includes(k)))) {
    const r = ghIn(dir, OFF_SEC)(['pr', 'merge', String(recs[b].pr), '--disable-auto']);
    out.push(r.ok ? 'Auto-merge of pull request #' + recs[b].pr + ' (' + b + ') is turned off: this push is not from STATE ship. After the push run: ' + CMD
      : 'Auto-merge of pull request #' + recs[b].pr + ' (' + b + ') could not be turned off (' + r.why + '). The push goes on; after it run: ' + CMD);
  }
  return out;
}

/** STATE start: what is red on GitHub, in at most 5 lines (open pull requests with a red check, a red last run on the main branch).
 *  Nothing red, or no origin: nothing. The GitHub tool missing or slow: one line. Never a failure. */
function startLines(dir, root) {
  try {
    if (!git(dir, ['config', '--get', 'remote.origin.url'], 5).ok) return [];
    const G = ghIn(dir, START_SEC); const main = mainOf(dir, root); const out = [];
    const p = G(['pr', 'list', '--state', 'open', '--json', 'number,title,url,statusCheckRollup', '--limit', '30']); if (!p.ok) return ['Could not read GitHub: ' + p.why + '.'];
    for (const x of [].concat(json(p.out, []))) {
      const bad = x && [].concat(x.statusCheckRollup || []).find((c) => c && (RED.test(c.conclusion || '') || RED.test(c.state || '')));
      if (bad) out.push('Red pull request #' + x.number + ' "' + String(x.title || '').slice(0, 60) + '" (' + (bad.name || bad.context || 'a check') + '): ' + x.url);
    }
    const m = G(['run', 'list', '--branch', main, '--status', 'completed', '--limit', '1', '--json', 'conclusion,workflowName,url']);
    const last = m.ok ? [].concat(json(m.out, []))[0] : null;
    if (last && RED.test(last.conclusion || '')) out.unshift('The last run on ' + main + ' is red (' + (last.workflowName || 'a workflow') + '): ' + last.url);
    return out.slice(0, 5);
  } catch (e) { return []; }
}
module.exports = { ship, off, startLines, records, mainOf, CHECKER, CMD };
