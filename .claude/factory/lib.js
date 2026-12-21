'use strict';
// The factory: cards, risk tiers and tracker sync. Off unless agentio.config.json has "factory": { "enabled": true }.
// A card is one file; its status is a plain field on it (intake, ready, building, done, dropped), set with `cli.js set` or by
// `cli.js start` (building). Every status change waits on the card for the tracker (trackerPending) until `cli.js sync` sends it.
const fs = require('fs'); const path = require('path');
const K = require('./kit'); const C = require('./cards'); const T = require('./trackers');

const OFF = 'The factory is off for this project: set "factory": { "enabled": true } in agentio.config.json. Plain /flow works without it.';
const CLI = K.norm(path.join(__dirname, 'cli.js'));
const today = () => new Date().toISOString().slice(0, 10);
const cfgOf = (dir) => K.factoryConfig(dir);
const enabled = (dir) => cfgOf(dir).enabled === true;
const TIER_LENSES = ['code', 'security', 'second']; // what a tier may name (risk-tiers.md)
const AUTO_WARN = '[factory] autoPassLowestTier is not supported: the result is always shown to the user.';
const SETTABLE = ['intake', 'ready', 'building', 'done', 'dropped']; // what `cli.js set <id> status` may set
/** The tiers, lowest first: the project's "factory.tiers", else templates/risk-tiers.json. Each { name, means, lenses }. */
function tiers(dir) {
  const own = cfgOf(dir).tiers;
  const ok = (t) => Array.isArray(t) && t.length && t.every((x) => x && typeof x.name === 'string' && Array.isArray(x.lenses) && x.lenses.includes('code') && x.lenses.every((l) => TIER_LENSES.includes(l)));
  return ok(own) ? own : JSON.parse(fs.readFileSync(path.join(__dirname, 'templates', 'risk-tiers.json'), 'utf8')).tiers;
}
const safeUrl = (u) => /^https:\/\//i.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(u);
/** What is wrong with the project's factory settings (refused at every command). */
function configProblems(dir) {
  const t = cfgOf(dir).tracker; const p = [];
  if (t && typeof t === 'object') {
    for (const k of ['token', 'apiToken', 'password']) if (Object.prototype.hasOwnProperty.call(t, k)) p.push('factory.tracker has a "' + k + '" key: never put a token in agentio.config.json. Remove the key and set the environment variable ' + (t.tokenEnv || 'JIRA_API_TOKEN') + '.');
    if (typeof t.baseUrl === 'string' && !safeUrl(t.baseUrl)) p.push('factory.tracker.baseUrl must start with https:// (plain http only for localhost or 127.0.0.1), got "' + t.baseUrl + '".');
  }
  return p;
}
const warnings = (dir) => (Object.prototype.hasOwnProperty.call(cfgOf(dir), 'autoPassLowestTier') ? [AUTO_WARN] : []);
const tierNames = (dir) => tiers(dir).map((t) => t.name);
/** The cards folder: { rel, abs }, or an error text when the setting points outside the project. */
function folder(dir) {
  const raw = cfgOf(dir).cardsDir; const rel = K.cardsDir(dir);
  if (!rel) return { error: 'factory.cardsDir must be a folder inside the project (not .flow/, .agentio/ or .claude/), got "' + raw + '"' };
  return { rel, abs: path.join(dir, rel) };
}
const cards = (dir) => { const f = folder(dir); return f.error ? [] : C.list(f.abs); };
const find = (dir, id) => C.find(cards(dir), id);
const relFile = (dir, card) => K.norm(path.relative(dir, card.file));
const setTierCmd = (dir, id) => 'node "' + CLI + '" set ' + C.pad(id) + ' tier <' + tierNames(dir).join('|') + '>';
const checkCard = (dir, card) => C.check(card, { tiers: tierNames(dir), setTier: setTierCmd(dir, card.meta.id) });
const tracked = (dir) => !!(cfgOf(dir).tracker && cfgOf(dir).tracker.type && cfgOf(dir).tracker.type !== 'none');
/** Sets a card's status; with a tracker the change also waits on the card until it is sent. extra: more card fields. Returns the card or null. */
function setStatus(dir, id, status, extra) {
  const c = find(dir, id); if (!c) return null;
  return C.update(c, Object.assign({ status }, extra || {}, tracked(dir) ? { trackerPending: status } : {}), today());
}

/** Sends every waiting change to the tracker (creates the ticket first when the card has none). A failure is one line and stays
 *  on the card for the next sync; it never throws. deps: { fetch, env, say }. Returns { sent, failed }. */
async function sync(dir, deps) {
  const d = deps || {}; const say = d.say || ((l) => process.stdout.write(l + '\n')); const out = { sent: 0, failed: 0 };
  if (!tracked(dir)) { say('No tracker in agentio.config.json: the cards are the record.'); return out; }
  const bad = configProblems(dir); if (bad.length) { for (const b of bad) say('[factory] ' + b); out.failed = 1; return out; }
  for (const c0 of cards(dir).filter((x) => x.meta.trackerPending)) {
    let c = c0;
    try {
      const a = T.adapter(cfgOf(dir).tracker, d);
      if (!c.meta.tracker) { const key = await a.create(c); if (key) { c = C.update(c, { tracker: key }, today()); say('Ticket ' + key + (a.link(c) ? ': ' + a.link(c) : '') + ' for card ' + c.meta.id + '.'); } }
      const line = await a.update(c, { status: c.meta.trackerPending }); if (line) say(line);
      C.update(c, { trackerPending: null, trackerRetry: null }, today()); out.sent += 1;
    } catch (e) {
      const msg = String((e && e.message) || e).split('\n')[0].slice(0, 160); out.failed += 1;
      C.update(c, { trackerRetry: new Date().toISOString() + ' ' + msg }, today());
      say('[factory] tracker: card ' + c.meta.id + ': ' + msg + '. Kept on the card; the next sync retries.');
    }
  }
  return out;
}
module.exports = { AUTO_WARN, SETTABLE, OFF, CLI, configProblems, warnings, enabled, tiers, tierNames, folder, cards, find, setStatus, checkCard, setTierCmd, tracked, relFile, today, sync };
