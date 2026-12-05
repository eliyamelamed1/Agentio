'use strict';
// A rule switched off in a project's agentio.config.json ("rules": { "<id>": false }) takes effect only once the USER accepts it: a
// message that is exactly "rules ok" (in a home with several projects waiting: "rules ok <name>"). Until then the rule stays on and
// every prompt carries one line naming what waits. The guard on the file (rules/config-rules.js) cannot read every shell spelling
// (agentio.conf""ig.json, $F.json, agentio.confi?.json); this checks the RESULT instead. Switching a rule back on needs nothing.
// The accepted set is kept out of the repo, per project, with the receipt of the message that accepted it (guards/receipts.js):
// ~/.claude/flow-state/rules-off-<id>.json { rulesOff: [ids], receipt: { at, prompt, session } }. The guard protects that folder.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const R = require('./receipts');
const RULES_OK = /^rules\s+ok(?:[\s,:;-]+([^\s,.!?]+))?[\s.!]*$/i;
const LINE_MAX = 140; // the one line naming the switches that wait
const has = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
const fileOf = (L, dir) => L.stateHome() + '/rules-off-' + crypto.createHash('sha1').update(L.lower(L.norm(path.resolve(dir)))).digest('hex').slice(0, 16) + '.json';
/** The ids the user accepted as off for project dir. */
function accepted(L, dir) { const j = L.readJson(fileOf(L, dir), null); return j && Array.isArray(j.rulesOff) ? j.rulesOff.filter((x) => typeof x === 'string') : []; }
function save(L, dir, ids, receipt) {
  fs.mkdirSync(L.stateHome(), { recursive: true });
  const old = L.readJson(fileOf(L, dir), null) || {};
  fs.writeFileSync(fileOf(L, dir), JSON.stringify({ rulesOff: ids.slice().sort(), receipt: receipt || old.receipt || null }) + '\n');
}
/** The default-on rules the config says false for (rules: the switchable ones). */
const wanted = (cfg, rules) => rules.filter((r) => r.defaultOn && has(cfg.rules, r.id) && cfg.rules[r.id] === false).map((r) => r.id);
/** The accepted set of dir, with any id the config no longer switches off taken out (so a later switch-off asks again). */
function current(L, dir, cfg, rules) {
  const want = wanted(cfg, rules); const acc = accepted(L, dir); const keep = acc.filter((id) => want.includes(id));
  if (keep.length !== acc.length) { try { save(L, dir, keep); } catch (e) { /* read-only home: the stricter answer still holds */ } }
  return keep;
}
const pending = (cfg, rules, acc) => wanted(cfg, rules).filter((id) => !acc.includes(id));
/** Is rule r on, given the config and the accepted set: a default-on rule set false is off only once accepted. */
function isOn(r, cfg, acc, switchable) {
  if (!switchable(r)) return true;
  if (!has(cfg.rules, r.id)) return r.defaultOn;
  if (cfg.rules[r.id] !== false) return true;
  return !r.defaultOn ? false : acc.includes(r.id) ? false : true;
}
/** The one line for a prompt while switches wait; how to say it in a home names the project. */
function line(ids, ask) {
  const head = '[guards] agentio.config.json switches off: '; const tail = '. Say `' + ask + '` to accept (or restore the file).';
  let names = ids.join(', ');
  for (let k = ids.length - 1; head.length + names.length + tail.length > LINE_MAX && k > 0; k--) names = ids.slice(0, k).join(', ') + ' +' + (ids.length - k);
  return head + names + tail;
}
/** The user's "rules ok" on a prompt. ctx: { L, H, root, home, dir, input, configOf, rules }. Returns the answer texts, or null when the
 *  message is not "rules ok". Accepting writes the receipt and the set. */
function answer(ctx) {
  const m = RULES_OK.exec(String(ctx.input.prompt || '').trim()); if (!m) return null;
  const { L, H, root, home } = ctx; const nameOf = (d) => (home ? H.nameOf(home, d) : path.basename(d));
  const waits = (d) => { const cfg = ctx.configOf(root, d); return pending(cfg, ctx.rules, current(L, d, cfg, ctx.rules)); };
  let target = null;
  if (m[1]) {
    target = home ? H.byName(home, m[1]) : m[1].toLowerCase() === path.basename(root).toLowerCase() ? root : null;
    if (!target) return ['[guards] rules ok: no project "' + m[1] + '"' + (home ? ' (projects: ' + ['home'].concat(H.names(home)).join(', ') + ')' : ' (this project is ' + path.basename(root) + ')') + '. Nothing was accepted.'];
  } else if (home) {
    const all = H.projects(home).filter((d) => waits(d).length);
    if (all.length > 1) return ['[guards] rules ok: more than one project waits (' + all.map(nameOf).join(', ') + '). Nothing was accepted. The user must name one: "rules ok <name>".'];
    target = all[0] || ctx.dir;
  } else target = root;
  const ids = waits(target);
  if (!ids.length) return ['[guards] rules ok: no rule waits to be switched off in agentio.config.json' + (home ? ' of ' + nameOf(target) : '') + '. Nothing changed.'];
  const rec = R.record(target, ctx.input, 'rules switched off in agentio.config.json of ' + nameOf(target) + ': ' + ids.join(', '));
  save(L, target, accepted(L, target).concat(ids), { at: new Date().toISOString(), prompt: String(ctx.input.prompt || '').trim().slice(0, R.PROMPT_MAX), session: ctx.input.session_id || null });
  return [rec, '[guards] The user accepted the rules agentio.config.json switches off: ' + ids.join(', ') + (home ? ' (' + nameOf(target) + ')' : '') + '.'];
}
module.exports = { RULES_OK, fileOf, accepted, current, pending, isOn, line, answer };
