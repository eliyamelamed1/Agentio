'use strict';
// The auto-merge Action's work (issue 125, .github/workflows/auto-merge.yml): merges into develop every open pull request that STATE
// ship labeled `auto-merge` and GitHub reports clean, through REST only. Clean means mergeable and every required check of develop
// passed (develop is protected, admins too), so nothing merges past a red or running check. It never merges a draft, a fork, or a pull
// request that changes an owner-only file: the safety list (flow-lib SAFETY_FILES), the files that decide the checks, and this script
// with the board scripts beside it. After a merge it starts the workflows a merge by the Action's own token would not start: the board
// (Staging), the board page, the release pull request and ci on develop.
// Run by the Action from develop's own copy, never the pull request's (workflow_run, schedule, dispatch: no pull_request trigger).
const path = require('path');
const { SAFETY_FILES } = require(path.join(__dirname, '..', '..', 'workflow', 'hooks', 'flow-lib.js'));

const LABEL = 'auto-merge';
const FOLLOW_UP = ['board.yml', 'board-pages.yml', 'release.yml', 'ci.yml'];
// The files that decide what checks the work (flow-ship CHECKER), the merge script and the board scripts, and the safety-list source.
const CHECKS = /^(run-tests\.js|src\/scripts\/test-map\.js|src\/scripts\/board\/.+|src\/workflow\/hooks\/flow-lib\.js)$/;
/** Whether a changed file is the owner's to merge. */
const ownerOnly = (f) => SAFETY_FILES.test(f) || CHECKS.test(f);

/** One pull request: { action: merge | skip | wait, why }. files: the paths it changes; trunk: the branch merges go to. */
function decide(pr, files, trunk) {
  if (!pr || pr.base.ref !== trunk) return { action: 'skip', why: 'not into ' + trunk };
  if (!(pr.labels || []).some((l) => l && l.name === LABEL)) return { action: 'skip', why: 'no ' + LABEL + ' label' };
  if (pr.draft) return { action: 'skip', why: 'draft' };
  if (!pr.head.repo || pr.head.repo.full_name !== pr.base.repo.full_name) return { action: 'skip', why: 'from a fork' };
  const own = files.find(ownerOnly);
  if (own) return { action: 'skip', why: 'changes ' + own + ': the owner merges this one' };
  if (pr.mergeable_state !== 'clean') return { action: 'wait', why: 'not green yet (' + (pr.mergeable_state || 'unknown') + ')' };
  return { action: 'merge', why: 'green' };
}

/** Lists, decides and merges. api(method, path, body) → parsed JSON. Returns { merged: [numbers] }. */
async function run({ api, repo, trunk, log }) {
  const say = log || console.log;
  const merged = [];
  const open = await api('GET', 'repos/' + repo + '/pulls?state=open&base=' + encodeURIComponent(trunk) + '&per_page=100');
  for (const listed of [].concat(open || [])) {
    if (!(listed.labels || []).some((l) => l && l.name === LABEL)) continue;
    const pr = await api('GET', 'repos/' + repo + '/pulls/' + listed.number); // the list leaves mergeable_state out
    const files = [];
    for (let page = 1; page <= 30; page++) { // every page: an owner-only file past the first 100 must still stop the merge (GitHub lists up to 3000)
      const got = [].concat(await api('GET', 'repos/' + repo + '/pulls/' + listed.number + '/files?per_page=100&page=' + page) || []);
      for (const f of got) files.push(...[f.filename, f.previous_filename].filter(Boolean)); // a rename moves an owner-only file away: its old name counts
      if (got.length < 100) break;
    }
    const d = decide(pr, files, trunk);
    say('#' + listed.number + ': ' + d.action + ' (' + d.why + ')');
    if (d.action !== 'merge') continue;
    try { await api('PUT', 'repos/' + repo + '/pulls/' + listed.number + '/merge', { merge_method: 'merge', sha: pr.head.sha }); merged.push(listed.number); } catch (e) { say('#' + listed.number + ': not merged: ' + e.message); }
  }
  if (merged.length) for (const w of FOLLOW_UP) {
    try { await api('POST', 'repos/' + repo + '/actions/workflows/' + w + '/dispatches', { ref: trunk }); } catch (e) { say(w + ' not started: ' + e.message); }
  }
  return { merged };
}

/** The REST client of the Action: GITHUB_TOKEN, api.github.com. */
function client(token) {
  return async (method, p, body) => {
    const r = await fetch('https://api.github.com/' + p, { method, headers: { authorization: 'Bearer ' + token, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    if (!r.ok) throw new Error(r.status + ' ' + text.slice(0, 200));
    return text ? JSON.parse(text) : {};
  };
}

if (require.main === module) {
  run({ api: client(process.env.GITHUB_TOKEN), repo: process.env.GITHUB_REPOSITORY, trunk: process.env.TRUNK || 'develop' })
    .then((r) => console.log('merged: ' + (r.merged.length ? r.merged.map((n) => '#' + n).join(' ') : 'none')))
    .catch((e) => { console.error(e.message); process.exitCode = 1; });
}
module.exports = { decide, run, ownerOnly, LABEL, FOLLOW_UP };
