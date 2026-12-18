'use strict';
// The board approval (issue 122): the owner's own comment "approved" on a task's issue lets its flow start in Auto mode with the
// interview done, with no typed line in the session (flow-state.js start --issue). The proof is what GitHub itself records about a
// comment: its author is the repository's owner, it was not made through an app (an agent's cloud session writes through one), and
// it was never edited. A label is never a proof: agents, and the engine, set labels with the owner's login.
// All or nothing: no "On hold" label, and the issue's "Interview answers" and "Enriched plan" comments both older than the approval
// (the owner approved what was written then). Anything else, GitHub unreadable included, grants nothing and says why.
// Not a sandbox (docs/decisions/0018): on the owner's own computer an agent holding the owner's login can still forge the comment
// by a way the shell rule (guards/rules/no-bypass.js) does not see; the receipt names the comment so a forged one shows.
// decide() is the rule; read() asks GitHub; witness() and taken() pass the reading from the hook to the start (below).
const SINCE = '2026-12-18T00:00:00Z'; // an "approved" written before this rule existed never meant "run alone"
const HOLD = 'On hold';
const WORD = /^approved[.!]?$/i; // the whole comment
const KINDS = [['Interview answers', /^\s*#*\s*Interview answers\b/i], ['Enriched plan', /^\s*#*\s*Enriched plan\b/i]]; // the heading, with or without its # marks
const PAGE_SIZE = 100;
const PAGES_MAX = 5;
const LIMIT_S = 20;
const time = (iso) => Date.parse(String(iso || ''));
/** The owner's own act: their login, a person, through no app (the field must be there and empty), never edited, after SINCE. */
const byHand = (c, owner) => !!c && !!c.user && c.user.login === owner && c.user.type === 'User' && 'performed_via_github_app' in c && c.performed_via_github_app === null
  && c.created_at === c.updated_at && time(c.created_at) >= time(SINCE) && WORD.test(String(c.body || '').trim());
/** d: { repo, issue, comments, complete } as GitHub gives them. Returns { ok: true, at, url, title, answers, plan }, or
 *  { ok: false, why } (held: true when the owner's On hold label is what stops it). */
function decide(d) {
  const no = (why, held) => Object.assign({ ok: false, why }, held ? { held: true } : {});
  if (!d || !d.repo || !d.issue || !Array.isArray(d.comments)) return no('the issue could not be read');
  const owner = d.repo.owner;
  if (!owner || owner.type !== 'User' || !owner.login) return no('the repository is not owned by one user, so no one account is its owner');
  // The account that reads must run the repository: in a clone of someone else's project, that owner's "approved" is not this user's.
  if (!d.repo.permissions || d.repo.permissions.admin !== true) return no('this GitHub account does not run the repository, so its owner\'s approval is not this user\'s');
  if (d.issue.pull_request) return no('it is a pull request, not a task');
  if (d.issue.state !== 'open') return no('the issue is closed');
  if ((d.issue.labels || []).some((l) => String((l && l.name) || l).toLowerCase() === HOLD.toLowerCase())) return no('the owner put it On hold (the label "' + HOLD + '"); only the owner releases it, by taking the label off', true);
  if (!d.complete) return no('the issue has too many comments to read them all');
  const ok = d.comments.filter((c) => byHand(c, owner.login)).sort((a, b) => time(b.created_at) - time(a.created_at))[0];
  if (!ok) return no('no comment "approved" written by the owner\'s own hand (the repository owner, through no app, never edited)');
  const got = {};
  for (const [name, re] of KINDS) {
    const all = d.comments.filter((c) => !!c && !!c.user && c.user.login === owner.login && re.test(String(c.body || ''))); // the owner's account only: on a public repo anyone can post one
    if (!all.length) return no('the issue has no "' + name + '" comment');
    if (all.some((c) => !(time(c.created_at) < time(ok.created_at) && time(c.updated_at) < time(ok.created_at)))) return no('a "' + name + '" comment changed after the approval, so the owner did not approve this one');
    got[name] = String(all.sort((a, b) => time(b.created_at) - time(a.created_at))[0].body);
  }
  return { ok: true, at: ok.created_at, url: String(ok.html_url || ''), title: String(d.issue.title || ''), answers: got['Interview answers'], plan: got['Enriched plan'] };
}
/** Reads issue n of the project's GitHub repo and decides; every call shares one limit. Never throws. */
function read(dir, n) {
  try {
    if (process.env.AGENTIO_ISSUE_MIRROR === '0') return { ok: false, why: 'GitHub is switched off for this project' };
    const name = require('./flow-issue').repoOf(dir);
    if (!name) return { ok: false, why: 'the project is not on GitHub' };
    const until = Date.now() + LIMIT_S * 1000;
    const api = (p) => { const r = require('./flow-report-send').gh(['api', p], '', until, { limit: LIMIT_S }); if (!r.ok) return r; try { return { ok: true, json: JSON.parse(r.out || 'null') }; } catch (e) { return { ok: false, why: 'the GitHub tool gave no JSON' }; } };
    const repo = api(`repos/${name}`);
    if (!repo.ok) return { ok: false, why: repo.why };
    const issue = api(`repos/${name}/issues/${n}`);
    if (!issue.ok) return { ok: false, why: issue.why };
    const comments = [];
    let complete = false;
    for (let page = 1; page <= PAGES_MAX && !complete; page++) {
      const r = api(`repos/${name}/issues/${n}/comments?per_page=${PAGE_SIZE}&page=${page}`);
      if (!r.ok) return { ok: false, why: r.why };
      const list = Array.isArray(r.json) ? r.json : [];
      comments.push(...list);
      complete = list.length < PAGE_SIZE;
    }
    return decide({ repo: repo.json, issue: issue.json, comments, complete });
  } catch (e) { return { ok: false, why: 'the issue could not be read (' + String((e && e.message) || e).slice(0, 80) + ')' }; }
}
// Who reads GitHub: never the agent's own command. `STATE start --issue` runs in the agent's shell, where the PATH (and so which
// "gh" answers) is the agent's to set. The read is done by the PreToolUse hook that guards that command (guards/rules/no-bypass.js),
// in Claude Code's own environment, and kept for the start in the hooks' state folder, which the agent cannot write.
const KEPT_MS = 5 * 60000;
const keptFile = (repo, n) => require('./flow-lib').stateHome() + '/board-ok-' + require('crypto').createHash('sha1').update(String(repo).toLowerCase() + '#' + n).digest('hex').slice(0, 16) + '.json';
/** The hook's part: reads issue n for the project in dir and keeps the answer for the start that follows. Never throws. */
function witness(dir, n) {
  try {
    const fs = require('fs');
    const repo = require('./flow-issue').repoOf(dir);
    if (!repo || !(n >= 1)) return;
    const f = keptFile(repo, n);
    fs.mkdirSync(require('path').dirname(f), { recursive: true });
    const tmp = f + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ repo, issue: n, at: Date.now(), result: read(dir, n) }));
    fs.renameSync(tmp, f);
  } catch (e) { /* nothing kept: the start gets no grant */ }
}
/** The start's part: the answer the hook kept for this repo and issue, used once; none or an old one grants nothing. */
function taken(dir, n) {
  const none = { ok: false, why: 'the hook that guards this command kept no reading of the issue (run STATE start with the Bash tool, as one plain command)' };
  try {
    const fs = require('fs');
    const repo = require('./flow-issue').repoOf(dir);
    if (!repo) return { ok: false, why: 'the project is not on GitHub' };
    const f = keptFile(repo, n);
    const k = JSON.parse(fs.readFileSync(f, 'utf8'));
    fs.rmSync(f, { force: true });
    return k && k.repo === repo && k.issue === n && Date.now() - k.at < KEPT_MS && k.result && typeof k.result.ok === 'boolean' ? k.result : none;
  } catch (e) { return none; }
}
module.exports = { decide, read, witness, taken, keptFile, SINCE, HOLD, KEPT_MS };
