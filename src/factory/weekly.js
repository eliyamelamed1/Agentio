'use strict';
// weekly-check: the kit remembers when it last looked at what is new for coding agents. No scheduler and no hook: the weekly-check
// skill runs when the owner asks, and records its end with `cli.js weekly-check done|failed|status`. One record kept out of the
// repo, per home (or per repo when there is no home): ~/.claude/agentio-state/weekly-check-<id>.json { since, lastRun, lastOffered,
// lastOfferedSession, skippedUntil }. Due when everyDays passed since the last run (or since the record was first made).
//   done    lastRun = now          failed  nothing recorded          status  when it is due
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const DAY_MS = 24 * 60 * 60 * 1000;
const EVERY_DAYS = 7;
const iso = (t) => new Date(t).toISOString(); const day = (t) => iso(t).slice(0, 10);
const norm = (p) => String(p).replace(/\\/g, '/');
/** The record file of a home (or repo) root. */
function file(L, root) { return L.stateHome() + '/weekly-check-' + crypto.createHash('sha1').update(L.lower(norm(path.resolve(root)))).digest('hex').slice(0, 16) + '.json'; }
const read = (L, root) => L.readJson(file(L, root), null);
function write(L, root, rec) { fs.mkdirSync(L.stateHome(), { recursive: true }); const f = file(L, root); const tmp = f + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(rec)); fs.renameSync(tmp, f); }
/** The root the record belongs to: the nearest home above start (agentio.config.json with "home": true), else the repo (.git). */
function rootOf(start) {
  let d = path.resolve(start); let repo = null;
  for (;;) {
    try { if (JSON.parse(fs.readFileSync(path.join(d, 'agentio.config.json'), 'utf8')).home === true) return norm(d); } catch (e) { /* not a home */ }
    if (!repo && fs.existsSync(path.join(d, '.git'))) repo = d;
    const up = path.dirname(d); if (up === d) return norm(repo || path.resolve(start)); d = up;
  }
}
const everyDays = (cfg) => { const n = Number(((cfg && cfg.factory) || {}).weeklyCheck && cfg.factory.weeklyCheck.everyDays); return Number.isFinite(n) && n >= 1 ? n : EVERY_DAYS; };
/** Pure: { due, offer, write? } for a record at time now. ctx: { now, every (days), session }. */
function decide(rec, ctx) {
  if (!rec) return { due: false, write: { since: iso(ctx.now) } };
  const from = Date.parse(rec.lastRun || rec.since || iso(ctx.now));
  const due = ctx.now >= Math.max(from + ctx.every * DAY_MS, rec.skippedUntil ? Date.parse(rec.skippedUntil) : 0);
  const offered = !!rec.lastOffered && (day(rec.lastOffered) === day(ctx.now) || (ctx.session && rec.lastOfferedSession === ctx.session));
  return { due, offer: due && !offered };
}
/** `cli.js weekly-check done|failed|status`: the answer lines. */
function command(L, root, verb, cfg, now) {
  const t = now === undefined ? Date.now() : now; const every = everyDays(cfg); const rec = read(L, root) || {};
  if (verb === 'done') { write(L, root, Object.assign({}, rec, { lastRun: iso(t), skippedUntil: null })); return 'Weekly check recorded: ' + day(t) + '. Next one due ' + day(t + every * DAY_MS) + '.'; }
  if (verb === 'failed') return 'Not recorded: the weekly check stays due.';
  if (verb === 'status') { const from = Date.parse(rec.lastRun || rec.since || iso(t)); return 'Weekly check: last run ' + (rec.lastRun ? day(rec.lastRun) : 'never') + '; due ' + day(Math.max(from + every * DAY_MS, rec.skippedUntil ? Date.parse(rec.skippedUntil) : 0)) + ' (every ' + every + ' days).'; }
  return null;
}
module.exports = { file, read, write, rootOf, decide, command, everyDays, EVERY_DAYS, DAY_MS };
