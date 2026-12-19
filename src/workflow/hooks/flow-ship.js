'use strict';
// STATE ship: the one way a flow's work reaches the branch work lands on (targetOf: branches.develop, else main). After the final approval it pushes the work
// branch, opens the pull request and turns auto-merge on: into a develop branch that has the auto-merge Action, the `auto-merge` label,
// which the Action (src/scripts/board/auto-merge.js) merges once GitHub reports the pull request clean, from any session; elsewhere
// (main, a project without the Action) GitHub's own auto-merge. GitHub's required checks are the gate. Where GraphQL is refused (a cloud
// session) every call is REST. Nothing here waits for the checks.
//  - Allowed after the flow's final approval (the closed state, out of the repo), or again for a pull request it opened before: the
//    ship record beside the state (<state>.ship.json: per branch the pull request, the commit it shipped and the flow).
//  - Auto-merge is NOT turned on when the branch changes what checks the work (CHECKER: the owner merges that one), when the main
//    branch has no required checks, or on a re-ship whose fix changed a test or a checker file: that needs a reviewer's PASS, and the
//    independence check (team/INDEPENDENCE.md) sees writes only while a flow is open, so for now the owner merges that one.
//  - A failure of the GitHub tool is one line "not merged: <why>" and exit 0: never a stop, never a retry.
// The GitHub tool is called from here, never through the agent's shell: a raw `gh pr merge` is blocked (guards/rules/no-bypass.js),
// and a plain `git push` to a shipped branch turns auto-merge off first (guards/rules/prepush.js, off()).
//  - A split plan (docs/decisions/0037, flow-parts.js): each part ships from its own branch with --part N, in order. Part 1's pull
// request goes to the branch work lands on; part N's to part N-1's branch while that branch is on origin, else to that same branch. A part
//    based on another part's branch gets no auto-merge: it merges after the part below it (then GitHub retargets it).
// STATE start also asks here for what is red on GitHub (startLines).
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const L = require('./flow-lib');
const CHECK_SEC = 120; const PUSH_SEC = 240; const GH_SEC = 60; const OFF_SEC = 10; const START_SEC = 10;
const CMD = 'node "' + L.norm(__dirname) + '/flow-state.js" ship';
/** A file only the owner merges (what checks the work, the kit, its merge rules): its pull request gets no auto-merge. */
const CHECKER = (f) => L.ownerMerges(f); // the one owner-only list the auto-merge Action reads too (flow-owner.js)
// The kit's files: its installed copy, and in the kit's own repo its sources. A kit change merges by itself when green (issue 139), so
// the body names each kit file the merge touches: the owner sees it after the fact.
const KIT = /^(\.claude\/|src\/(workflow|guards|guides|team|factory|scripts|evals)\/|run-tests\.js$)/;
const KIT_MAX = 40;
const kitLines = (files) => { const k = [].concat(files || []).filter((f) => KIT.test(f)); return k.length ? ['', 'Kit files this merge changes (' + k.length + '):'].concat(k.slice(0, KIT_MAX).map((f) => '- ' + f), k.length > KIT_MAX ? ['- … and ' + (k.length - KIT_MAX) + ' more'] : []) : []; };
// The checks that would turn GitHub red at once, each run only where its files are (the kit's own repo).
const CHEAP = [
  { files: ['install.js', 'modules.json', 'src/workflow/hooks/flow-state.js'], args: ['install.js', '--home', '--check', '.'] },
  { files: ['src/scripts/guide.js', 'docs/guide.html'], args: ['src/scripts/guide.js', '--check'] },
];
const RED = /^(FAILURE|TIMED_OUT|CANCELLED|ACTION_REQUIRED|STARTUP_FAILURE|ERROR)$/i;
// Auto-merge is this label on the pull request (the auto-merge Action merges labeled green pull requests, issue 125).
const AUTO_LABEL = 'auto-merge';
const LABELS = (n) => 'repos/{owner}/{repo}/issues/' + n + '/labels';
// A cloud session refuses GraphQL (gh pr ...); REST (gh api) still works there.
const NO_GRAPHQL = /GraphQL/i;

function git(dir, args, sec) {
  const r = cp.spawnSync('git', args, { cwd: dir, encoding: 'utf8', timeout: (sec || 20) * 1000, windowsHide: true, env: Object.assign({}, process.env, { GIT_TERMINAL_PROMPT: '0' }) });
  const said = String(r.stderr || '').trim().split(/\r?\n/).filter((l) => /\S/.test(l));
  return { ok: !r.error && r.status === 0, out: String(r.stdout || '').trim(), why: r.error && r.error.code === 'ETIMEDOUT' ? 'no answer within ' + (sec || 20) + ' s' : said.find((l) => /^(fatal|error|remote: error| ! )/i.test(l)) || said.pop() || 'exit ' + r.status };
}
const names = (r) => (r.ok ? r.out.split(/\r?\n/).filter(Boolean).map((f) => L.norm(f)) : null);
/** A branch named in branches.<key>: the project's own config, else the root's (a home), else the default. */
function branchOf(dir, root, key, dflt) {
  const read = (d) => ((L.readJson(d + '/agentio.config.json', null) || {}).branches || {})[key];
  const m = read(dir) || (root && read(root));
  return typeof m === 'string' && m ? m : dflt;
}
/** The main branch, else "main". */
const mainOf = (dir, root) => branchOf(dir, root, 'main', 'main');
/** The branch work lands on: branches.develop when a config names it, else the main branch (fallback: the ship says so). The one
 *  place that decides where a pull request goes and which branch's last run counts. */
function targetOf(dir, root) {
  const named = branchOf(dir, root, 'develop', null);
  return { branch: named || mainOf(dir, root), fallback: !named };
}
const NO_DEVELOP = 'No branches.develop in agentio.config.json: shipping to main.';
/** The develop branch (Staging), auto mode's trunk, else "develop". */
const developOf = (dir, root) => branchOf(dir, root, 'develop', 'develop');
// A branch name that may be auto mode's trunk: plain characters (no leading "-": it would reach `git fetch origin <name>` as an option).
const SAFE_BRANCH = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
/** Why this name cannot be auto mode's develop branch (the trunk it merges into), or null. Never main, never "main"/"master". */
function trunkWhy(dir, name, main) {
  const bad = typeof name !== 'string' || !SAFE_BRANCH.test(name) || /\.\.|\/\/|\.lock$|[./]$/.test(name) || !git(dir, ['check-ref-format', '--branch', name]).ok;
  if (bad) return 'branches.develop ("' + String(name).slice(0, 60) + '") is not a safe branch name (letters, digits, . _ / -, no leading "-"): auto mode ships nothing until the owner fixes it.';
  if (name === main || name === 'main' || name === 'master') return 'branches.develop ("' + name + '") is the main branch: auto mode merges into a develop branch only, never into main (the owner alone releases to production). Set branches.develop to its own branch; nothing was shipped.';
  return null;
}
/** Why a stopped auto flow may not push this branch (the branches work is released from), or null: main, master, develop (the
 *  configured names too) and origin's own default branch. */
function protectedWhy(dir, branch, main, develop) {
  const head = git(dir, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
  const dflt = head.ok ? head.out.replace(/^origin\//, '') : null;
  const hit = [main, develop, 'main', 'master', 'develop', dflt].filter(Boolean).includes(branch);
  return hit ? 'this is ' + branch + (dflt === branch ? ', origin\'s default branch' : ', a main or develop branch') + ': a stopped auto flow pushes a work branch only. Move the work (git switch -c <type>/<name>), then ship again.' : null;
}
/** Why an auto run's result folder (flow-stats.js writeRun) is not committed as it is, or null. */
function runWhy(dir, state) {
  if (!state.runDir) return 'auto mode keeps its result in the repo (docs/flow-runs/<id>/), but this flow has none.';
  const files = require('./flow-stats').runFiles(state); // a file the facts scan dropped is not asked for (#150)
  if (!files.length) return null;
  const t = git(dir, ['ls-files', '--error-unmatch', '--'].concat(files.map((f) => state.runDir + '/' + f)));
  const s = git(dir, ['status', '--porcelain', '--', state.runDir]);
  return t.ok && s.ok && !s.out ? null : state.runDir + '/ (the result page and log of this auto run) is not committed: commit it with the work, then ship again.';
}
const file = (dir) => L.statePath(dir).replace(/\.json$/, '.ship.json');
/** The ship records of a project: { <branch>: { pr, url, sha, flow, at } }. */
function records(dir) { const j = L.readJson(file(dir), null); return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; }
function keep(dir, recs) { fs.mkdirSync(L.stateHome(), { recursive: true }); const t = file(dir) + '.' + process.pid + '.tmp'; fs.writeFileSync(t, JSON.stringify(recs)); fs.renameSync(t, file(dir)); }
const ghIn = (dir, sec) => { const { gh } = require('./flow-report-send'); const until = Date.now() + sec * 1000; return (args, input) => gh(args, input || '', until, { cwd: dir, limit: sec }); };
const json = (text, d) => { try { return JSON.parse(text); } catch (e) { return d; } };
/** Whether GitHub requires checks on a branch: { has, why }. It keeps them in two places and either counts: branch protection, and
 *  the rulesets (asked only when protection gave none; GitHub lists enforced rules only). `why` is set when nothing was found and a
 *  read failed, so "none" is not known: "Branch not protected" is an answer, any other failure is not. */
function requiredChecks(G, branch) {
  const at = 'repos/{owner}/{repo}/';
  const b = encodeURIComponent(branch);
  const p = G(['api', at + 'branches/' + b + '/protection']);
  const rsc = (p.ok && (json(p.out, {}) || {}).required_status_checks) || {};
  if ([].concat(rsc.contexts || [], rsc.checks || []).length) return { has: true };
  const r = G(['api', at + 'rules/branches/' + b + '?per_page=100']);
  const rules = r.ok ? json(r.out, null) : null;
  const has = Array.isArray(rules) && rules.some((x) => x && x.type === 'required_status_checks' && ((x.parameters || {}).required_status_checks || []).length > 0);
  const failed = !p.ok && !/Branch not protected/i.test(p.why || '') ? p : !r.ok ? r : null;
  return { has, why: has || !failed ? null : failed.why };
}

/** STATE ship [--part N]. { code, out (the lines), err (the reason of a refusal) }. */
function ship(dir, root, state, args) {
  const stop = (why) => ({ code: 1, out: [], err: why });
  const a = [].concat(args || []); const pi = a.indexOf('--part'); const asked = pi >= 0 ? a[pi + 1] : null;
  if (pi >= 0 && !/^[1-9]\d?$/.test(String(asked))) return stop('--part takes the part number: STATE ship --part 2.');
  if (state && state.active) return stop('a flow is open ("' + state.task + '", phase ' + state.phase + '): ship works after the final approval. Finish the flow first.');
  const b = git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']); if (!b.ok) return stop('this folder is not a git repository with a commit: nothing to ship.');
  const branch = b.out;
  const main = mainOf(dir, root);
  const develop = developOf(dir, root);
  const target = targetOf(dir, root);
  // Auto mode (flow-mode.js, the user's pick) ships to develop; a stopped auto flow (STATE auto-stop) pushes its own branch only.
  // Implement (the plan page's press) ships like Auto: to develop, after the owner's own ok at the result stop.
  const auto = require('./flow-mode').mode(state) === 'auto' || !!(state && state.mode === 'implement');
  const stopped = !!(auto && !state.active && state.autoStop && !state.done);
  // The develop branch is the one named when the flow closed (state.trunk): the config can change after the close (flow-guard guards it
  // only while a flow is open), and a changed, unsafe or main-like name pushes nothing.
  if (auto && !stopped) {
    if (state.trunk && state.trunk !== develop) return stop('branches.develop changed since the flow closed ("' + state.trunk + '" then, "' + develop + '" now): auto mode ships to the branch named at the close only. Nothing was pushed. Put it back, or ship this work by hand.');
    const bad = trunkWhy(dir, state.trunk || develop, main);
    if (bad) return stop(bad);
  }
  if (branch === 'HEAD') return stop('no branch is checked out. Ship works from a work branch.');
  if (branch === main) return stop('this is ' + main + ', the main branch: ship works from a work branch only. Move the work to a branch (git switch -c <type>/<name>), then ship.');
  if (auto && branch === develop) return stop('this is ' + develop + ', the develop branch: auto mode ships from a work branch only. Move the work to a branch (git switch -c <type>/<name>), then ship.');
  if (branch === target.branch) return stop('this is ' + branch + ', the branch work lands on: ship works from a work branch only. Move the work to a branch (git switch -c <type>/<name>), then ship.');
  const recs = records(dir); const rec = recs[branch] || null;
  const ready = () => { // the push would reach origin and take every change with it
    if (!git(dir, ['remote', 'get-url', 'origin']).ok) return 'this repository has no remote named origin: nothing to push to.';
    const dirty = names(git(dir, ['status', '--porcelain', '--untracked-files=no']));
    return dirty && dirty.length ? dirty.length + ' changed file(s) are not committed (' + dirty[0].replace(/^\S+\s+/, '') + '): the push would leave them out. Commit them, then ship again.' : null;
  };
  if (stopped) {
    const prot = protectedWhy(dir, branch, main, develop);
    if (prot) return stop(prot);
    if (rec) return stop('branch ' + branch + ' has pull request #' + rec.pr + ' (its auto-merge may be on): a stopped auto flow pushes to a branch of its own. Move the work (git switch -c <type>/<name>), then ship again.');
    const not = ready();
    if (not) return stop(not);
    const p = git(dir, ['push', '-u', 'origin', branch], PUSH_SEC);
    if (!p.ok) return stop('not pushed: the push of ' + branch + ' failed: ' + p.why.slice(0, 300));
    return { code: 0, out: ['Pushed ' + branch + ' to origin: branch only (no pull request, no merge).', 'Auto mode stopped "' + state.task + '": ' + state.autoStop.why], err: '' };
  }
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
  const not = ready();
  if (not) return stop(not);
  // The trunk: the record's for a re-ship (none kept: main, where it went), develop for an auto flow's own ship, else the branch work
  // lands on. An auto flow's run folder must be committed.
  // A config names develop (the installer's example does) but origin has no such branch: the pull request could not open there, so
  // this ship goes to main and says so. An origin that cannot be asked keeps the named branch.
  const absent = !again && !auto && !target.fallback && (() => { const on = git(dir, ['ls-remote', '--heads', 'origin', 'refs/heads/' + target.branch], GH_SEC); return on.ok && !on.out; })();
  const trunk = again ? again.trunk || main : auto ? develop : absent ? main : target.branch;
  const notice = trunk !== main ? [] : target.fallback ? [NO_DEVELOP] : absent ? ['origin has no ' + target.branch + ' branch (branches.develop in agentio.config.json): shipping to ' + main + '.'] : [];
  const own = closed && auto && (!again || again.flow === state.started);
  if (own) {
    // The folder is written at the close (flow-approve.js); a failed write, or a close by the user's own ok before this fix, leaves none:
    // write it here.
    if (require('./flow-stats').runStale(dir, state)) {
      try { state.runDir = require('./flow-stats').writeRun(dir, state); L.writeState(dir, state); } catch (e) { return stop('the result folder of this auto run could not be written: ' + String(e.message || e).split('\n')[0] + '. Nothing was shipped.'); }
    }
    const w = runWhy(dir, state);
    if (w) return stop(w);
  }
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
      let r;
      let v = [];
      if (again.via !== 'label') r = autoOff(G, again.pr, again.via); // a record with no way (an older kit's) is GitHub's own auto-merge
      else { r = G(['api', LABELS(again.pr)]); v = r.ok ? json(r.out, null) : null; if (Array.isArray(v) && v.some((l) => l && l.name === AUTO_LABEL)) r = labelOff(G, again.pr); }
      if (!r.ok || !Array.isArray(v)) return { code: 0, out: ['not merged: the fix changes ' + hit + ' and auto-merge of pull request #' + again.pr + ' could not be turned off first (' + (r.why || 'no answer') + '), so nothing was pushed.'], err: '' };
    }
  }
  // The base: part N stacks on part N-1's branch while it is on origin; when it is gone (merged and deleted) the trunk.
  const flowId = again ? again.flow : state.started;
  let base = trunk;
  if (part > 1) {
    const below = Object.keys(recs).find((k) => recs[k] && recs[k].flow === flowId && recs[k].part === part - 1);
    if (!below) return stop('part ' + part + ' stacks on part ' + (part - 1) + ', which was not shipped yet: ship part ' + (part - 1) + ' first, from its branch.');
    const on = git(dir, ['ls-remote', '--heads', 'origin', below], GH_SEC); if (on.ok && on.out) base = below;
  }
  // b. the push
  const p = git(dir, ['push', '-u', 'origin', branch], PUSH_SEC); if (!p.ok) return stop('not shipped: the push of ' + branch + ' failed: ' + p.why.slice(0, 300));
  const out = notice.concat('Pushed ' + branch + ' to origin.');
  const done = (line) => ({ code: 0, out: out.concat(line), err: '' });
  // c. the pull request
  // gh pr (GraphQL) first; where GraphQL is refused (a cloud session) the same through REST.
  let r = G(['pr', 'list', '--head', branch, '--base', base, '--state', 'open', '--json', 'number,url', '--limit', '1']);
  const rest = !r.ok && NO_GRAPHQL.test(r.why || '');
  if (rest) {
    r = G(['api', 'repos/{owner}/{repo}/pulls?state=open&base=' + encodeURIComponent(base) + '&per_page=100']);
    if (r.ok) r = { ok: true, out: JSON.stringify([].concat(json(r.out, [])).filter((x) => x && x.head && x.head.ref === branch).map((x) => ({ number: x.number, url: x.html_url }))) };
  }
  if (!r.ok) return done('not merged: ' + r.why + '.');
  let pr = [].concat(json(r.out, [])).filter((x) => x && Number.isInteger(x.number))[0] || null; const reused = !!pr;
  if (!pr) {
    if (!closed || (!fresh && rec.flow !== state.started)) return done('not merged: pull request #' + rec.pr + ' of this branch is no longer open, and no approved flow stands behind a new one.');
    // The flow's task as the title, when this ship is the flow's own; characters a Windows shell would read are left out (gh.cmd runs through it).
    const title = fresh && typeof state.task === 'string' ? state.task.replace(/["%!^&|<>`$\\\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) + (part ? ' · part ' + part + ' of ' + parts.length : '') : '';
    // Auto mode's body (on stdin, never through a shell): where it goes, its result folder and the parked points it decided itself;
    // a card taken from Approved (task) had no interview, so the choices the agent made in its place follow (flow-state approvedChoices).
    const choices = Array.isArray(state.choices) && state.choices.length ? ['', 'Choices made with no interview (the card was approved on the board):'].concat(state.choices) : [];
    const dropped = Array.isArray(state.autoDropped) && state.autoDropped.length ? ['', 'Files the work was blocked on, dropped by Auto (the final work never needed them):'].concat(state.autoDropped.map((f) => '- ' + f)) : [];
    const kit = own ? kitLines(names(git(dir, ['diff', '--name-only', 'origin/' + trunk + '...HEAD']))) : []; // a kit change merges by itself: named here
    const told = own ? [(state.mode === 'implement' ? 'Implement (the user\'s press; the user approved the result)' : 'Auto mode (the user\'s pick)') + ': merges into ' + trunk + ' (Staging) when green; the owner releases it to ' + main + '.', '',
      require('./flow-stats').runLine(state), '', 'Parked points auto mode decided:'].concat(require('./flow-approve').decided(state).length ? require('./flow-approve').decided(state) : ['- none'], choices, dropped, kit).join('\n') + '\n'
      : fresh && choices.length ? choices.slice(1).join('\n') + '\n' : null; // Plan mode: the approved card's choices still go in the body
    if (rest) { // REST needs a title: the flow's task, else the last commit's subject (what --fill would take)
      const t = title || git(dir, ['log', '-1', '--format=%s']).out || branch;
      r = G(['api', '-X', 'POST', 'repos/{owner}/{repo}/pulls', '--input', '-'], JSON.stringify({ title: t, head: branch, base, body: told || '' }));
      if (r.ok) { const made = json(r.out, {}) || {}; r = { ok: true, out: made.html_url || '' }; }
    } else r = G(['pr', 'create', '--base', base, '--head', branch, '--fill'].concat(title ? ['--title', title] : [], told ? ['--body-file', '-'] : []), told);
    if (!r.ok) return done('not merged: ' + r.why + '.');
    const url = (/https?:\/\/\S+\/pull\/(\d+)/.exec(r.out) || [])[0]; if (!url) return done('not merged: the GitHub tool gave no pull request number.');
    pr = { number: Number(/(\d+)$/.exec(url)[1]), url };
  }
  out.push('Pull request #' + pr.number + (reused ? ' (open already)' : ' opened') + (base !== main ? ' on ' + base : '') + ': ' + pr.url);
  if (own) out.push((state.runDropped && state.runDropped.length ? require('./flow-stats').runLine(state) : 'Result page: ' + state.runDir + '/result.html') + ' (in this pull request).');
  // d. auto-merge. The shipped commit moves on only when the re-ship rule passed: a test change that waits for its reviewer still waits at the next ship.
  let via = again && again.via ? again.via : null; // how auto-merge was turned on for this pull request: 'label' (the Action) or 'native'
  const save = (sha) => { recs[branch] = Object.assign({ pr: pr.number, url: pr.url, sha, flow: flowId, at: new Date().toISOString() }, part ? { part } : {}, trunk !== main ? { trunk } : {}, via ? { via } : {}); keep(dir, recs); };
  save(again ? again.sha : head);
  if (base !== trunk) return done('Auto-merge not turned on: part ' + part + ' stacks on ' + base + '. Once that merges and this pull request goes to ' + trunk + ', run STATE ship --part ' + part + ' again.');
  let all = names(git(dir, ['diff', '--name-only', 'origin/' + trunk + '...HEAD']));
  if (!all && git(dir, ['fetch', 'origin', trunk], GH_SEC).ok) all = names(git(dir, ['diff', '--name-only', 'origin/' + trunk + '...HEAD']));
  if (!all) return done('not merged: the branch cannot be compared with origin/' + trunk + '.');
  const checker = all.find(CHECKER);
  if (checker) return done('You merge this one: only the owner merges a change to ' + checker + ' (what checks the work, the kit or its merge rules). Auto-merge not turned on.');
  // Auto closed around owner-only files it kept (flow-approve autoSettle): the work is in the pull request, the merge is the owner's.
  const waits = own && Array.isArray(state.ownerWaits) ? state.ownerWaits : [];
  if (waits.length) return done('Waits for you: only the owner may change ' + waits.join(', ') + '. Auto-merge not turned on; add it and merge.');
  if (own && state.reviewWaits) return done('Waits for you: ' + state.reviewWaits + ' (findings first on the result page). Auto-merge not turned on.');
  if (hit) return done('Needs a reviewer\'s PASS: not turned on. The fix since the last ship changes ' + hit + ', and a review outside a flow is not checked yet: the owner merges this one.');
  save(head);
  const req = requiredChecks(G, trunk);
  if (!req.has) return done('Auto-merge not turned on: ' + (req.why ? 'GitHub did not answer which checks ' + trunk + ' requires (' + req.why + '). Run STATE ship again.' : trunk + ' has no required checks.'));
  // Into develop where the auto-merge Action is on that branch (.github/workflows/auto-merge.yml): the auto-merge label. The Action
  // merges a labeled pull request once GitHub reports it clean, also one green before this ship (GitHub's own auto-merge refuses those)
  // and from any session. Elsewhere (into main, a project without the Action): GitHub's own auto-merge, as before.
  via = trunk !== main && G(['api', 'repos/{owner}/{repo}/contents/.github/workflows/auto-merge.yml?ref=' + encodeURIComponent(trunk)]).ok ? 'label' : 'native';
  save(head);
  if (via === 'label') {
    r = G(['api', '-X', 'POST', LABELS(pr.number), '-f', 'labels[]=' + AUTO_LABEL]);
    if (!r.ok) return done('not merged: ' + r.why + '.');
    return done('Merges when green: auto-merge is on (the auto-merge Action merges it). It goes to ' + trunk + ' (Staging); the owner releases it to ' + main + '.');
  }
  r = G(['pr', 'merge', String(pr.number), '--auto', '--merge']);
  if (!r.ok) return done(NO_GRAPHQL.test(r.why || '') ? 'Auto-merge not turned on: GitHub\'s own auto-merge needs GraphQL, which this session cannot reach, and ' + trunk + ' has no auto-merge Action. The owner merges it.' : 'not merged: ' + r.why + '.');
  return done('Merges when green: auto-merge is on.' + (trunk !== main ? ' It goes to ' + trunk + ' (Staging); the owner releases it to ' + main + '.' : ''));
}
/** Auto-merge off the way it was turned on: the label, or GitHub's own (via 'native'). */
function autoOff(G, n, via) {
  if (via === 'label') return labelOff(G, n); // anything else, a record with no way included (an older kit's), is GitHub's own
  // Read it through REST first: off already (never turned on, a stacked part, no required checks) is off, also where GraphQL is refused.
  const now = G(['api', 'repos/{owner}/{repo}/pulls/' + n]);
  const p = now.ok ? json(now.out, null) : null;
  if (p && typeof p === 'object' && 'auto_merge' in p && !p.auto_merge) return { ok: true };
  const r = G(['pr', 'merge', String(n), '--disable-auto']);
  return r.ok || /not enabled|auto-merge is not/i.test(r.why || '') ? { ok: true } : r; // GraphQL refused: not known to be off, so it is no ok
}
/** The auto-merge label off a pull request; a label already gone is off. */
function labelOff(G, n) {
  const r = G(['api', '-X', 'DELETE', LABELS(n) + '/' + AUTO_LABEL]);
  return r.ok || /HTTP 404|Label does not exist/i.test(r.why || '') ? { ok: true } : r;
}

/** A push that is not STATE ship's own (guards/rules/prepush.js): auto-merge of the pushed branches' pull requests is turned off first.
 *  branches: the names, or '*' for every one. One line per pull request; a GitHub tool that cannot be reached never stops the push. */
function off(dir, branches) {
  const recs = records(dir); const out = [];
  for (const b of Object.keys(recs).filter((k) => recs[k] && Number.isInteger(recs[k].pr) && (branches.includes('*') || branches.includes(k)))) {
    const r = autoOff(ghIn(dir, OFF_SEC), recs[b].pr, recs[b].via);
    out.push(r.ok ? 'Auto-merge of pull request #' + recs[b].pr + ' (' + b + ') is turned off: this push is not from STATE ship. After the push run: ' + CMD
      : 'Auto-merge of pull request #' + recs[b].pr + ' (' + b + ') could not be turned off (' + r.why + '). The push goes on; after it run: ' + CMD);
  }
  return out;
}

/** STATE start: what is red on GitHub, in at most 5 lines (open pull requests with a red check, a red last run on the branch work lands on).
 *  Nothing red, or no origin: nothing. The GitHub tool missing or slow: one line. Never a failure. */
function startLines(dir, root) {
  try {
    if (!git(dir, ['config', '--get', 'remote.origin.url'], 5).ok) return [];
    const G = ghIn(dir, START_SEC);
    const target = targetOf(dir, root);
    const main = mainOf(dir, root);
    // A config names develop but this clone knows origin's main and no such branch on origin (a fresh install): work lands on main.
    const known = (b) => git(dir, ['rev-parse', '-q', '--verify', 'refs/remotes/origin/' + b], 5).ok;
    const landing = !target.fallback && !known(target.branch) && known(main) ? main : target.branch;
    const out = [];
    const p = G(['pr', 'list', '--state', 'open', '--json', 'number,title,url,statusCheckRollup', '--limit', '30']); if (!p.ok) return ['Could not read GitHub: ' + p.why + '.'];
    for (const x of [].concat(json(p.out, []))) {
      const bad = x && [].concat(x.statusCheckRollup || []).find((c) => c && (RED.test(c.conclusion || '') || RED.test(c.state || '')));
      if (bad) out.push('Red pull request #' + x.number + ' "' + String(x.title || '').slice(0, 60) + '" (' + (bad.name || bad.context || 'a check') + '): ' + x.url);
    }
    const m = G(['run', 'list', '--branch', landing, '--status', 'completed', '--limit', '1', '--json', 'conclusion,workflowName,url']);
    const last = m.ok ? [].concat(json(m.out, []))[0] : null;
    if (last && RED.test(last.conclusion || '')) out.unshift('The last run on ' + landing + ' is red (' + (last.workflowName || 'a workflow') + '): ' + last.url);
    return out.slice(0, 5);
  } catch (e) { return []; }
}
module.exports = { ship, off, startLines, records, mainOf, developOf, CHECKER, CMD, kitLines };
