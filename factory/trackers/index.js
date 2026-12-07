'use strict';
// The tracker adapter: { name, create(card) → key|null, update(card, { status }) → line|null, link(card) → url|null }.
// Chosen by "factory": { "tracker": { "type": ... } } in agentio.config.json; none when unset. Network calls go through deps.fetch
// (global fetch by default), secrets through deps.env (process.env by default), github's `gh auth token` through deps.gh and its notes through deps.say, so tests inject both and nothing else changes.
const TYPES = { none: require('./none'), jira: require('./jira'), github: require('./github') };
function adapter(cfg, deps) {
  const type = cfg && cfg.type ? String(cfg.type) : 'none';
  if (!TYPES[type]) throw new Error('factory.tracker.type must be one of: ' + Object.keys(TYPES).join(', ') + ' (got "' + type + '")');
  const d = deps || {};
  return TYPES[type](cfg || {}, { fetch: d.fetch || globalThis.fetch, env: d.env || process.env, say: d.say, gh: d.gh });
}
module.exports = { adapter, TYPES: Object.keys(TYPES) };
