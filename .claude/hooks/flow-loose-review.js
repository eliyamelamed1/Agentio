'use strict';
// The review in the loose way (flow-loose.js is the base). The strict way keeps today's loop: a FAIL goes back to build, then
// simplify and verify, for up to L.REVIEW_ROUNDS rounds.
//  - A FAIL is fixed in place: the flow stays in review, where the plan's files are open (in a home, the kit sources the plan names
//    too: flow-home.js homePlanFileLate). The changed code needs one full run (the review gate wants one on the code as it is), then a
//    fresh reviewer for each lens that failed (lensesOf its findings) reads it; a factory card's flow keeps its rule that every lens of
//    its tier signs the code as it is (factory/lib.js reviewWhy). Independence is unchanged (guards/independence.js): the reviewer is
//    never the author, every record is signed for the code as it is.
//  - ROUNDS rounds; after the last FAIL the flow goes on, the result page leads with the open findings (state.reviewOpen, build-page.js)
//    and the record says so ("review-open").
//  - A security fix: any change made after a round whose findings hold a security one ([sec-...] or "security:"), the last round
//    too. Review is not left after one until a fresh security reviewer has read the final code in its own record,
//    .flow/REVIEW-security.md (signed for the code as it is; its FAIL counts with the round's). After the review (retro, explain) a
//    security fix is read the same way before retro is left and before the result page is approved (lateSec); a FAIL there leads the page.
//  - After the review (retro, explain) the files the plan names stay open (flow-loose-guard.js late): each change is recorded
//    ("after-review", not reviewed) and voids "verified", so the full run repeats; the result page is not approved before it did (lateWhy).
const fs = require('fs');
const L = require('./flow-lib'); const LO = require('./flow-loose');

const ROUNDS = 2;
/** The review rounds before the flow goes on: ROUNDS in the loose way, L.REVIEW_ROUNDS in the strict way. */
const rounds = () => (LO.loose() ? ROUNDS : L.REVIEW_ROUNDS);
const SEC = /\[sec-[\w-]*\]|\bsecurity:/i;
const SEC_FILE = 'REVIEW-security.md';
/** The lenses the findings under "## Fix" fall under: security, second, page, else code. */
function lensesOf(text) {
  const fix = (/^## Fix[ \t]*$([\s\S]*?)(?=^## )/m.exec(String(text || '') + '\n## ') || [, ''])[1].split(/\r?\n/).filter((l) => /^\s*[-*] /.test(l));
  return Array.from(new Set(fix.map((l) => (SEC.test(l) ? 'security' : /\[second-/i.test(l) ? 'second' : /\[page-/i.test(l) ? 'page' : 'code'))));
}
const core = (dir) => require('./flow-loose-checks').core(dir);
/** A security re-read is owed: the code changed since a round with a security finding failed. */
const owed = (dir, state) => LO.loose() && !!state.secFix && core(dir) !== state.secFix.from;
const read = (dir, f) => { try { return fs.readFileSync(L.flowDir(dir) + '/' + f, 'utf8'); } catch (e) { return ''; } };
/** The review gate of a plain flow (a card's lenses are the factory's): 'FAIL', why review cannot be left, or null. verdict: the
 *  RESULT of REVIEW.md. */
function gate(dir, state, IND, verdict) {
  if (!owed(dir, state)) return verdict === 'FAIL' ? 'FAIL' : null;
  const why = 'a security fix changed the code after round ' + state.secFix.round + ' (a security finding), so a fresh security reviewer reads the final code once more: it writes .flow/' + SEC_FILE + ' with the Write tool, its header for the code as it is (STATE hash), then RESULT: PASS or FAIL, ## Fix, ## Skipped (review.md, Security review).';
  const text = read(dir, SEC_FILE); if (!text) return why;
  const ind = IND.check(dir, state, 'review-security'); if (!ind.ok) return ind.why + ' (' + why + ')';
  const m = /^RESULT: (PASS|FAIL)\s*$/m.exec(text); if (!m) return '.flow/' + SEC_FILE + ' needs one line that is exactly "RESULT: PASS" or "RESULT: FAIL".';
  state.secFix.from = core(dir); // read as it is now: owed again only after the next change
  return verdict === 'FAIL' || m[1] === 'FAIL' ? 'FAIL' : null;
}
const OPEN_SEC = '.flow/' + SEC_FILE;
/** After the review (retro, explain): a security fix made after the last round with a security finding is read by a fresh security
 *  reviewer before the result page. Why the flow cannot go on, or null. A fresh FAIL leads the page with its findings: with `mark` it is
 *  marked in the state (the caller saves it); unmarked, it is a why. */
function lateSec(dir, state, mark) {
  if (!state || state.type === 'research' || !owed(dir, state)) return null;
  const w = gate(dir, state, L.guard('independence'), 'PASS'); if (w !== 'FAIL') return w && w + ' (after the review: the result page waits for it)';
  if (state.reviewFindings === OPEN_SEC) return null;
  if (!mark) return 'the security re-read after the review fails (' + OPEN_SEC + '): run STATE next, so the result page leads with its findings';
  state.reviewOpen = true; state.reviewFindings = OPEN_SEC;
  LO.loosened(dir, state, { kind: 'review-open', what: 'the security re-read after the review', detail: 'it fails; the flow went on, its findings lead the page: ' + OPEN_SEC });
  return null;
}
/** STATE next, a review FAIL of round n (open: the last round). The loose way: a round with a security finding marked, the last one
 *  recorded. Returns the line for a fix in place, or null (the strict way, or the last round: the caller goes on as before). text: the
 *  round's records, before they are kept as REVIEW-<n>.md. */
function failed(dir, state, n, open, text) {
  if (!LO.loose()) return null;
  const lenses = lensesOf(text); const sec = lenses.includes('security') || /^RESULT: FAIL\s*$/m.test(read(dir, SEC_FILE));
  if (sec) state.secFix = { round: n, from: core(dir) }; // the last round too: a fix after it (retro, explain) is read again (lateSec)
  if (open) { LO.loosened(dir, state, { kind: 'review-open', what: 'the review, round ' + n + ' of ' + ROUNDS, detail: 'still failing; the flow went on, the open findings lead the page: .flow/REVIEW-' + n + '.md' }); return null; }
  return 'Review failed, round ' + n + ' of ' + ROUNDS + ' (the loose way). Fix it here, in review: the plan\'s files are open; the findings are under "## Fix" in .flow/REVIEW-' + n + '.md. Then one full run (STATE verify), then ' + (state.card ? 'a fresh agent for each lens the card\'s tier names (factory/risk-tiers.md: each lens record on the code as it is)' : 'a fresh reviewer for only the lens that failed (' + (lenses.length ? lenses.join(', ') : 'code') + ')') + ': it also reads REVIEW-' + n + '.md, lists what was fixed under "## Fixed" and writes .flow/REVIEW.md.'
    + (sec ? ' A security finding: the security reviewer also writes .flow/' + SEC_FILE + ' (required before review is left).' : '') + ' After round ' + ROUNDS + ' the flow goes on with what is still open.';
}
/** The security re-read of a failed round, kept beside REVIEW-<n>.md (a card's lens records: factory/lib.js archiveLenses). */
function archive(dir, n) { const f = L.flowDir(dir) + '/' + SEC_FILE; if (fs.existsSync(f)) fs.renameSync(f, f.replace(/\.md$/, '-' + n + '.md')); }
/** Why the result page cannot be approved: a file changed after the review and the code as it is had no full run since (flow-stamp.js
 *  stale). null otherwise. */
function lateWhy(dir, state) {
  const sec = lateSec(dir, state, false); if (sec) return sec;
  if (!state || state.type === 'research' || !(state.loosened || []).some((x) => x && x.kind === 'after-review')) return null;
  const LC = require('./flow-loose-checks');
  if ((state.verified && LC.sameTree(dir, state)) || LC.redOk(dir, state)) return null;
  return 'a file changed after the review and the code had no full run since: run STATE verify, then rebuild the page (PAGE explain)';
}
module.exports = { rounds, lensesOf, gate, failed, archive, lateSec, lateWhy, SEC_FILE };
