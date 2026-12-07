'use strict';
// The factory: an add-on on top of the flow. A card goes in, the flow builds it, the stops decide, a decision record stays.
// Off unless agentio.config.json has "factory": { "enabled": true }; then a flow may carry a card (flow-state.js start --card <id>).
// This file holds what the engine calls at each stop, so the engine itself stays card-agnostic:
//   start          the card has a tier (refused otherwise); a type without a questions stop needs a ready card
//   questions out  the card passes its check (no open question): status ready        (the intake round)
//   plan ok        status building; the tier and the acceptance lines are kept in the flow state (Gate A)
//   review out     each review lens the tier names: its own record, one reviewer, a different agent per lens (risk-tiers.md)
//   explain in     status gate-b; explain ok: status done, only with the user's approval receipt          (Gate B)
// No auto-pass: the result is always shown to the user (docs/decisions/0011).
// Card status is the engine's: building, gate-b and done are set here only, on the user's approvals, and kept out of the repo in a
// ledger (~/.claude/flow-state/<project id>.cards.json) with the receipt behind each. A card file that claims one of them without the
// ledger is put back on the next command, with one line; sync sends a status to the tracker only when the ledger justifies it.
// Every status change waits on the card for the tracker (trackerPending) until `cli.js sync` sends it.
const fs = require('fs'); const path = require('path');
const K = require('./kit'); const C = require('./cards'); const T = require('./trackers');
const L = K.engine('flow-lib');

const OFF = 'The factory is off for this project: set "factory": { "enabled": true } in agentio.config.json. Plain /flow works without it.';
const CLI = L.norm(path.join(__dirname, 'cli.js'));
const today = () => new Date().toISOString().slice(0, 10);
const cfgOf = (dir) => L.factoryConfig(dir);
const enabled = (dir) => cfgOf(dir).enabled === true;
// The review lenses (risk-tiers.md): each its own record, signed by one reviewer of the named role, with its checklist in review.md.
const LENS = {
  code: { file: '.flow/REVIEW.md', role: 'codebase-owner', research: 'research-auditor' },
  security: { file: '.flow/REVIEW-security.md', role: 'codebase-owner', research: 'research-auditor' },
  second: { file: '.flow/REVIEW-second.md', role: 'codebase-owner', research: 'research-auditor' },
  page: { file: '.flow/REVIEW-page.md', role: 'user-advocate', research: 'user-advocate' },
};
const TIER_LENSES = ['code', 'security', 'second']; // what a tier may name; page is added by the plan ("lenses": ["page"])
const LENS_RULE = 'Rule "different lens, different agent" (factory/risk-tiers.md)';
const AUTO_WARN = '[factory] autoPassLowestTier is not supported: the result is always shown to the user.';
/** The tiers, lowest first: the project's "factory.tiers", else templates/risk-tiers.json. Each { name, means, lenses }. */
function tiers(dir) {
  const own = cfgOf(dir).tiers;
  const ok = (t) => Array.isArray(t) && t.length && t.every((x) => x && typeof x.name === 'string' && Array.isArray(x.lenses) && x.lenses.includes('code') && x.lenses.every((l) => TIER_LENSES.includes(l)));
  return ok(own) ? own : JSON.parse(fs.readFileSync(path.join(__dirname, 'templates', 'risk-tiers.json'), 'utf8')).tiers;
}
/** What is wrong with the project's factory settings (refused at every command and at start), and the one warning line, if any. */
function configProblems(dir) {
  const t = cfgOf(dir).tracker; const p = [];
  if (t && typeof t === 'object') {
    const gh = t.type === 'github'; const env = t.tokenEnv || (gh ? 'GITHUB_TOKEN' : 'JIRA_API_TOKEN');
    for (const k of ['token', 'apiToken', 'password']) if (Object.prototype.hasOwnProperty.call(t, k)) p.push('factory.tracker has a "' + k + '" key: never put a token in agentio.config.json. Remove the key and set the environment variable ' + env + '.');
    if (typeof t.baseUrl === 'string' && !safeUrl(t.baseUrl)) p.push('factory.tracker.baseUrl must start with https:// (plain http only for localhost or 127.0.0.1), got "' + t.baseUrl + '".');
    if (gh) {
      const parts = String(t.repo || '').split('/');
      if (!/^[\w.-]+\/[\w.-]+$/.test(String(t.repo || '')) || parts.some((x) => /^\.+$/.test(x))) p.push('factory.tracker.repo must be "owner/name" (e.g. "acme/widgets"), got "' + (t.repo === undefined ? '' : t.repo) + '".');
      if (t.apiUrl !== undefined && !(typeof t.apiUrl === 'string' && safeUrl(t.apiUrl))) p.push('factory.tracker.apiUrl must start with https:// (plain http only for localhost or 127.0.0.1), got "' + t.apiUrl + '".');
      if (t.board !== undefined && !(typeof t.board === 'string' && t.board.trim())) p.push('factory.tracker.board must be a name (text), got "' + t.board + '".');
    }
  }
  return p;
}
const safeUrl = (u) => /^https:\/\//i.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(u);
const warnings = (dir) => (Object.prototype.hasOwnProperty.call(cfgOf(dir), 'autoPassLowestTier') ? [AUTO_WARN] : []);
const tierNames = (dir) => tiers(dir).map((t) => t.name);
const rank = (dir, name) => tierNames(dir).indexOf(name);
/** The cards folder: { rel, abs }, or an error text when the setting points outside the project. */
function folder(dir) {
  const raw = cfgOf(dir).cardsDir; const rel = L.cardsDir(dir);
  if (!rel) return { error: 'factory.cardsDir must be a folder inside the project (not .flow/ or .claude/), got "' + raw + '"' };
  return { rel, abs: path.join(dir, rel) };
}
const cards = (dir) => { const f = folder(dir); return f.error ? [] : C.list(f.abs); };
const find = (dir, id) => C.find(cards(dir), id);
const relFile = (dir, card) => L.norm(path.relative(dir, card.file));
const q = (p) => '"' + p + '"';
const setTierCmd = (dir, id) => 'node ' + q(CLI) + ' set ' + C.pad(id) + ' tier <' + tierNames(dir).join('|') + '>';
const checkCard = (dir, card) => C.check(card, { tiers: tierNames(dir), setTier: setTierCmd(dir, card.meta.id) });
const tracked = (dir) => !!(cfgOf(dir).tracker && cfgOf(dir).tracker.type && cfgOf(dir).tracker.type !== 'none');
// ---- the ledger: the card statuses the engine (or an allowed set) gave, out of the repo ----
const ENGINE = ['building', 'gate-b', 'done']; // set only by the engine, on the user's approvals
const SETTABLE = ['intake', 'ready', 'dropped']; // what `cli.js set <id> status` may set
const ledgerPath = (dir) => L.statePath(dir).replace(/\.json$/, '.cards.json');
const readLedger = (dir) => L.readJson(ledgerPath(dir), null) || {};
function writeLedger(dir, led) { fs.mkdirSync(L.stateHome(), { recursive: true }); const f = ledgerPath(dir); const tmp = f + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(led, null, 2)); fs.renameSync(tmp, f); }
/** Sets a card's status and keeps it in the ledger; with a tracker the change also waits on the card until it is sent.
 *  proof: what justifies an engine status (the receipt of the approval behind it). extra: more card fields. Returns the card or null. */
function setStatus(dir, id, status, proof, extra) {
  const c = find(dir, id); if (!c) return null;
  const led = readLedger(dir); const e = led[c.meta.id] || { proof: {} };
  e.status = status; e.at = new Date().toISOString(); if (proof) e.proof = Object.assign({}, e.proof, { [status]: proof });
  led[c.meta.id] = e; writeLedger(dir, led);
  return C.update(c, Object.assign({ status }, extra || {}, tracked(dir) ? { trackerPending: status } : {}), today());
}
/** The tier the engine holds for a card: the open (or last) flow's, once its plan was approved; else the ledger's; else null. */
function heldTier(dir, id, led) {
  const st = L.readState(dir);
  if (st && !st.corrupt && st.card && Number(st.card.id) === Number(id) && st.approvals && st.approvals.plan) return st.card.tier;
  return (led[C.pad(id)] || {}).tier || null;
}
/** Puts back what a hand edit of a card file claims and the engine never gave: an engine status, a tier other than the held one, a
 *  waiting tracker change the ledger does not justify. Returns one line per correction. */
function reconcile(dir) {
  const led = readLedger(dir); const out = [];
  for (const c of cards(dir)) {
    const id = c.meta.id; const e = led[id]; const ch = {};
    if (ENGINE.includes(c.meta.status) && (!e || e.status !== c.meta.status)) { ch.status = e ? e.status : 'intake'; out.push('[factory] Card ' + id + ' said status ' + c.meta.status + ', which only the engine sets on the user\'s approvals: put back to ' + ch.status + '.'); }
    const t = heldTier(dir, id, led); if (t && c.meta.tier !== t) { ch.tier = t; out.push('[factory] Card ' + id + ' said tier ' + (c.meta.tier || '(none)') + '; the approved plan holds ' + t + ': rewritten.'); }
    const p = c.meta.trackerPending; if (p && !justified(e, p)) { ch.trackerPending = null; out.push('[factory] Card ' + id + ': the tracker change to ' + p + ' is not backed by the engine (no receipt): dropped, not sent.'); }
    if (Object.keys(ch).length) C.update(c, ch, today());
  }
  return out;
}
/** May status p go to the tracker? An engine status needs the ledger's proof of it (done: the user's approval of the explain page). */
function justified(e, p) {
  if (!ENGINE.includes(p)) return true;
  const proof = e && e.proof && e.proof[p];
  return !!proof && (p !== 'done' || (typeof proof.prompt === 'string' && typeof proof.at === 'string'));
}
/** The flow type a card runs as, from its kind. */
function typeOf(kind) {
  const k = String(kind || '').toLowerCase();
  return ['research', 'docs'].includes(k) ? 'research' : k === 'bug' || k === 'debug' ? 'bug' : ['refactor', 'rename', 'move', 'mechanical'].includes(k) ? 'refactor' : 'feature';
}
const NO_TIER = (dir, id) => 'A card with no risk tier is refused at intake. Set it: ' + setTierCmd(dir, id) + ' (risk-tiers.md says which).';

// ---- what the engine calls ----
/** flow-state start --card: checks and returns { card } (the state's card part) or { error }. phases: the flow type's phases. */
function prepareStart(dir, id, phases) {
  if (!enabled(dir)) return { error: OFF };
  const bad = configProblems(dir); if (bad.length) return { error: bad.join(' ') };
  const f = folder(dir); if (f.error) return { error: f.error };
  const c = find(dir, id); if (!c) return { error: 'no card ' + id + '. Cards: ' + (cards(dir).map((x) => x.meta.id).join(', ') || 'none') + '.' };
  if (!c.meta.tier) return { error: NO_TIER(dir, c.meta.id) };
  if (rank(dir, c.meta.tier) < 0) return { error: 'card ' + c.meta.id + ' has an unknown tier "' + c.meta.tier + '": one of ' + tierNames(dir).join(', ') + '.' };
  if (!['intake', 'ready'].includes(c.meta.status)) return { error: 'card ' + c.meta.id + ' is ' + c.meta.status + '; only an intake or ready card starts a flow.' };
  if (!phases.includes('questions')) { const p = checkCard(dir, c); if (p.length) return { error: 'card ' + c.meta.id + ' is not ready, and a ' + 'flow of this type has no question round: ' + p.join('; ') }; }
  return { card: { id: c.meta.id, title: c.meta.title, file: relFile(dir, c), tier: c.meta.tier }, warn: warnings(dir) };
}
/** After the flow opened: a type with no questions stop starts ready. */
function onStart(dir, state) { if (!state.phases.includes('questions')) setStatus(dir, state.card.id, 'ready'); }
/** Leaving the questions stop: the card must pass its check. Returns why not, or null (and the card is ready). */
function leaveQuestions(dir, state) {
  const c = find(dir, state.card.id); if (!c) return 'card ' + state.card.id + ' is gone from ' + state.card.file + '.';
  const p = checkCard(dir, c); if (p.length) return 'card ' + c.meta.id + ' is not ready to plan: ' + p.join('; ');
  setStatus(dir, c.meta.id, 'ready'); return null;
}
/** Gate A approved: the card is being built; its tier (never lowered) and acceptance lines are kept in the state. */
function onPlanApproved(dir, state) {
  const c = find(dir, state.card.id); if (!c) return;
  if (rank(dir, c.meta.tier) > rank(dir, state.card.tier)) state.card.tier = c.meta.tier; // the user may raise it; nobody lowers it
  state.card.acceptance = C.acceptance(c);
  setStatus(dir, c.meta.id, 'building', (state.receipts || {}).plan || { at: new Date().toISOString(), by: 'plan approval' }, { tier: state.card.tier });
  const led = readLedger(dir); led[c.meta.id].tier = state.card.tier; writeLedger(dir, led); // from here the state's tier is the truth
}
/** The lenses this flow's review needs: the tier's, plus what the approved plan adds ("lenses": ["page"] in .flow/plan.json). */
function lensesFor(dir, state) {
  const t = tiers(dir).find((x) => x.name === state.card.tier) || tiers(dir)[0];
  const plan = L.readJson(L.flowDir(dir) + '/plan.json', null); const add = plan && Array.isArray(plan.lenses) ? plan.lenses.filter((l) => LENS[l]) : [];
  return { tier: t, lenses: Array.from(new Set(t.lenses.concat(add))) };
}
/** What a lens record must hold besides its signature: one reviewer, its lens named right under the header, a finding line or an
 *  explicit "no findings", and a RESULT line. Returns why not, or null. */
function lensShape(text, lens, IND) {
  const sigs = IND.headers(text); if (sigs.length !== 1) return 'it is signed by ' + sigs.length + ' reviewers; a lens record is signed by ONE reviewer (another lens is another file).';
  const rest = String(text).replace(/^\uFEFF/, '').replace(/^(?:[ \t]*\r?\n)+/, '').slice(sigs[0][0].length).replace(/^(?:[ \t]*\r?\n)+/, '');
  const named = (/^Lens:[ \t]*([\w-]+)[ \t]*(?:\r?\n|$)/.exec(rest) || [])[1];
  if (named !== lens) return 'the line right under the header must be "Lens: ' + lens + '"' + (named ? ' (it says "' + named + '")' : '') + '.';
  if (!/^\s*[-*] \S/m.test(rest) && !/^no findings\.?[ \t]*$/im.test(rest)) return 'it has no finding line ("- ...") and no line "no findings".';
  if (!/^RESULT: (PASS|FAIL)[ \t]*$/m.test(rest)) return 'it needs one line that is exactly "RESULT: PASS" or "RESULT: FAIL".';
  return null;
}
/** The review gate of a card: every lens record present, of the right shape, through the independence check (one file at a time,
 *  unchanged), and in strong mode each lens signed by a different agent (the writer of its final content). Returns 'FAIL' when a
 *  valid lens record says FAIL, else why not, else null. */
function reviewWhy(dir, state, IND) {
  const { tier, lenses } = lensesFor(dir, state); const bad = []; const writers = {}; let failed = false;
  for (const lens of lenses) {
    const key = IND.LENSES[lens]; const file = LENS[lens].file; const role = state.type === 'research' ? LENS[lens].research : LENS[lens].role;
    let text; try { text = fs.readFileSync(path.join(dir, file), 'utf8'); } catch (e) { bad.push(file + ' (' + lens + ' lens) is missing: spawn a fresh ' + role + ' with the ' + lens + ' lens of review.md; it writes that file with the Write tool.'); continue; }
    const shape = lensShape(text, lens, IND); if (shape) { bad.push(file + ' (' + lens + ' lens) is refused: ' + shape); continue; }
    const ind = IND.check(dir, state, key); if (!ind.ok) { bad.push(file + ' (' + lens + ' lens) is refused: ' + ind.why); continue; }
    writers[lens] = IND.writersOf(dir, key); if (/^RESULT: FAIL[ \t]*$/m.test(text)) failed = true;
  }
  if (IND.strong(dir)) {
    const done = Object.keys(writers);
    for (let i = 0; i < done.length; i++) for (let j = i + 1; j < done.length; j++) {
      const both = writers[done[i]].filter((w) => writers[done[j]].includes(w));
      if (both.length) bad.push(LENS_RULE + ': ' + both.map(IND.who).join(' and ') + ' signed both the ' + done[i] + ' and the ' + done[j] + ' lens. Spawn a different fresh agent for the ' + done[j] + ' lens; it writes ' + LENS[done[j]].file + ' again.');
    }
  }
  if (failed) return 'FAIL';
  if (bad.length) return 'tier ' + tier.name + ' needs the review lenses ' + lenses.join(', ') + ', each its own record by a different agent. ' + bad.join(' ');
  for (const lens of lenses.filter((l) => l !== 'code')) {
    const text = fs.readFileSync(path.join(dir, LENS[lens].file), 'utf8');
    const skipped = (/^## Skipped[ \t]*$([\s\S]*?)(?=^## )/m.exec(text + '\n## ') || [, ''])[1].split(/\r?\n/).filter((l) => /^\s*[-*] /.test(l));
    if (skipped.some((l) => !/reason:/i.test(l))) return LENS[lens].file + ': every skipped finding needs a reason ("- finding — reason: ...").';
  }
  return null;
}
/** The lens records of a failed round, renamed with the round (REVIEW-security.md → REVIEW-security-<n>.md). REVIEW.md is the flow's. */
function archiveLenses(dir, round) {
  for (const lens of Object.keys(LENS).filter((l) => l !== 'code')) { const f = path.join(dir, LENS[lens].file); if (fs.existsSync(f)) fs.renameSync(f, f.replace(/\.md$/, '-' + round + '.md')); }
}
const onExplain = (dir, state) => { setStatus(dir, state.card.id, 'gate-b', { at: new Date().toISOString(), by: 'engine: review passed, explain page next' }); };
/** Gate B approved: the card is done, only with the user's approval receipt in the state. Returns the line to the agent, or null. */
function onDone(dir, state) {
  const r = state.receipts && state.receipts.explain;
  if (!(state.approvals && state.approvals.explain === true && r)) return '[factory] Card ' + state.card.id + ' stays ' + ((find(dir, state.card.id) || { meta: {} }).meta.status || '?') + ': no approval receipt of the explain page.';
  setStatus(dir, state.card.id, 'done', r);
  return tracked(dir) ? '[factory] Card ' + state.card.id + ': done. Run: node ' + q(CLI) + ' sync (moves its ticket).' : null;
}

/** The user stopped the flow (/flow stop, /flow reset): a card the engine had at building (or gate-b) goes back to ready, in the ledger and
 *  in the file, so it is not left claiming a build nobody runs. With a tracker the move waits for `sync`; `stopped` tells sync to note
 *  on the card when the status map cannot move the ticket back. Returns the one line to say, or null (no card, or not yet built). */
function onStopped(dir, state) {
  if (!state || !state.card) return null;
  const c = find(dir, state.card.id); if (!c || !['building', 'gate-b'].includes(c.meta.status)) return null;
  setStatus(dir, c.meta.id, 'ready', null, tracked(dir) ? { stopped: c.meta.status } : {});
  return '[factory] Card ' + c.meta.id + ' was ' + c.meta.status + '; the flow was stopped, so it is back to ready.';
}

/** Sends every waiting change to the tracker (creates the ticket first when the card has none). A failure is one line and stays
 *  on the card for the next sync; it never throws. deps: { fetch, env, say }. Returns { sent, failed }. */
async function sync(dir, deps) {
  const d = deps || {}; const say = d.say || ((l) => process.stdout.write(l + '\n')); const out = { sent: 0, failed: 0 };
  if (!tracked(dir)) { say('No tracker in agentio.config.json: the cards are the record.'); return out; }
  const bad = configProblems(dir); if (bad.length) { for (const b of bad) say('[factory] ' + b); out.failed = 1; return out; }
  for (const l of reconcile(dir)) say(l); // a waiting change the engine never made is dropped here, before anything is sent
  const led = readLedger(dir);
  for (const c0 of cards(dir).filter((x) => x.meta.trackerPending)) {
    if (!justified(led[c0.meta.id], c0.meta.trackerPending)) continue; // reconcile dropped it
    let c = c0;
    try {
      const a = T.adapter(cfgOf(dir).tracker, d);
      if (!c.meta.tracker) { const key = await a.create(c); if (key) { c = C.update(c, { tracker: key }, today()); say((a.name === 'github' ? 'Issue #' : 'Ticket ') + key + (a.link(c) ? ': ' + a.link(c) : '') + ' for card ' + c.meta.id + '.'); } }
      const line = await a.update(c, { status: c.meta.trackerPending }); if (line) say(line);
      const after = { trackerPending: null, trackerRetry: null };
      if (c.meta.stopped) { // a stopped card: the ticket goes back with it, or the card says why it did not
        after.stopped = null; const why = line === null ? 'no status for ' + c.meta.trackerPending + ' in factory.tracker.statusMap' : /no transition/.test(line) ? line : null;
        if (why && c.meta.tracker) after.trackerNote = 'ticket ' + c.meta.tracker + ' was not moved back to ' + c.meta.trackerPending + ': ' + why;
      }
      C.update(c, after, today()); out.sent += 1;
    } catch (e) {
      const msg = String((e && e.message) || e).split('\n')[0].slice(0, 160); out.failed += 1;
      C.update(c, { trackerRetry: new Date().toISOString() + ' ' + msg }, today());
      say('[factory] tracker: card ' + c.meta.id + ': ' + msg + '. Kept on the card; the next sync retries.');
    }
  }
  return out;
}
module.exports = { LENS, LENS_RULE, AUTO_WARN, ENGINE, SETTABLE, configProblems, warnings, readLedger, ledgerPath, reconcile, justified, lensesFor, archiveLenses, OFF, CLI, enabled, tiers, tierNames, folder, cards, find, setStatus, checkCard, typeOf, setTierCmd, tracked, relFile, today,
  prepareStart, onStart, leaveQuestions, onPlanApproved, reviewWhy, onExplain, onDone, onStopped, sync };
