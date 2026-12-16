'use strict';
// weekly-check: the kit remembers when it last looked at what is new for coding agents, and offers the look again after a week.
// No scheduler: a rule on the user's prompt (guards/rules/weekly-check.js) reads one record kept out of the repo, per home (or per
// repo when there is no home): ~/.claude/flow-state/weekly-check-<id>.json { since, lastRun, lastOffered, lastOfferedSession,
// skippedUntil }. Due when everyDays passed since the last run (or since the record was first made). When due and no flow is open
// in the active project: ONE line, at most once a day and once a session. Not due: no text at all.
//   done    (cli.js weekly-check done)  lastRun = now
//   failed  (cli.js weekly-check failed) nothing recorded: offered again next session, at most once a day
//   skip    the user's "weekly skip" or "skip weekly", as the whole message: postponed everyDays, with a receipt (a bare "skip" is
//           an ordinary message: it may answer anything else)
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const DAY_MS = 24 * 60 * 60 * 1000;
const EVERY_DAYS = 7;
const OTHER = 4; // priority of the line: the lowest (guards/launch.js cap)
const SKIP = /^(?:weekly\s+skip|skip\s+weekly)[\s.!]*$/i;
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
const LINE = (rec) => '[weekly-check] Weekly check is due (last: ' + (rec.lastRun ? day(rec.lastRun) : 'never') + '). Run the weekly-check skill in the background, then report.';
/** The rule on a prompt. ctx: the launcher's (root, home, dir, config, L, H). Returns null (no text) or { context, commit }. */
function prompt(input, ctx, now) {
  const t = now === undefined ? Date.now() : now; const L = ctx.L; const root = rootOf(ctx.root); const every = everyDays(ctx.config);
  const rec = read(L, root); const typed = String(input.prompt || '').trim(); const R = L.guard('receipts');
  if (SKIP.test(typed)) {
    const next = Object.assign({}, rec || {}, { skippedUntil: iso(t + every * DAY_MS) });
    const proj = ctx.dir || root; // the receipt sits with the project the user is in, like every other approval
    return { context: [{ text: R.record(proj, input, 'postponing the weekly check ' + every + ' days'), priority: 1 }, { text: '[weekly-check] Postponed until ' + day(t + every * DAY_MS) + '.', priority: 1 }], commit: () => write(L, root, next) };
  }
  const d = decide(rec, { now: t, every, session: input.session_id });
  if (d.write) return { commit: () => write(L, root, d.write) };
  if (!d.offer || flowOpen(ctx, input)) return null;
  return { context: [{ text: LINE(rec), priority: OTHER }], commit: () => write(L, root, Object.assign({}, rec, { lastOffered: iso(t), lastOfferedSession: input.session_id || null })) };
}
/** A flow is open in the active project (in a home: when the active project cannot be told, it waits too). */
function flowOpen(ctx, input) {
  const L = ctx.L;
  if (!ctx.home) return L.isOn(L.readState(ctx.root));
  const active = ctx.H.activeProject(ctx.home, input.cwd);
  return !active || L.isOn(L.readState(active));
}
/** `cli.js weekly-check done|failed|status`: the answer lines. */
function command(L, root, verb, cfg, now) {
  const t = now === undefined ? Date.now() : now; const every = everyDays(cfg); const rec = read(L, root) || {};
  if (verb === 'done') { write(L, root, Object.assign({}, rec, { lastRun: iso(t), skippedUntil: null })); return 'Weekly check recorded: ' + day(t) + '. Next one due ' + day(t + every * DAY_MS) + '.'; }
  if (verb === 'failed') return 'Not recorded: the weekly check is offered again next session (at most once a day).';
  if (verb === 'status') { const from = Date.parse(rec.lastRun || rec.since || iso(t)); return 'Weekly check: last run ' + (rec.lastRun ? day(rec.lastRun) : 'never') + '; due ' + day(Math.max(from + every * DAY_MS, rec.skippedUntil ? Date.parse(rec.skippedUntil) : 0)) + ' (every ' + every + ' days).'; }
  return null;
}
/** What the kit reads from Claude Code, found in its own code: hook events, hook input fields, settings keys, frontmatter keys.
 *  The skill's depends-on.md must name each (a test checks), so a platform change to one of them is looked for every week. */
function dependsOn(kitRoot) {
  const js = []; const walk = (d) => { let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; } for (const e of es) { if (e.isDirectory() && !['test', 'vendor', 'node_modules'].includes(e.name)) walk(path.join(d, e.name)); else if (e.name.endsWith('.js')) js.push(fs.readFileSync(path.join(d, e.name), 'utf8')); } };
  for (const d of ['src/workflow/hooks', 'src/guards', 'src/factory']) walk(path.join(kitRoot, d));
  const all = js.join('\n'); const found = (re) => Array.from(new Set(Array.from(all.matchAll(re), (m) => m[1]))).sort();
  const settings = fs.readFileSync(path.join(kitRoot, 'src', 'workflow', 'hooks', 'agentio-user-hooks.js'), 'utf8');
  return {
    events: Array.from(/^const EVENTS = \[([^\]]*)\]/m.exec(settings)[1].matchAll(/'(\w+)'/g), (m) => m[1]).sort(),
    inputFields: found(/\binput\.([a-z]+_[a-z_]+|prompt|cwd)\b/g),
    settingsKeys: ['matcher', 'timeout', 'onFailure', 'disableAllHooks'].filter((k) => settings.includes(k)),
    frontmatter: ['name', 'description', 'tools', 'model', 'effort'],
  };
}
module.exports = { file, read, write, rootOf, decide, prompt, command, dependsOn, everyDays, EVERY_DAYS, DAY_MS };
