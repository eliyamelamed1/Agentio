'use strict';
// No push to the main branch (branches.main in agentio.config.json, "main" when unset) or to the branch work lands on (branches.develop,
// when a config names it) unless the user asked: a message that is exactly "push ok" (in a home with the project unclear:
// "push ok <name>") allows ONE push to either of THAT project within 10 minutes.
// The consent is kept out of the repo per project; each accepted "push ok" leaves a receipt (guards/receipts.js).
const fs = require('fs'); const path = require('path'); const cp = require('child_process'); const crypto = require('crypto');
const C = require('../cmd'); const R = require('../receipts');
const VALID_MIN = 10; const VALID_MS = VALID_MIN * 60 * 1000;
const ANSWER = 1; // the answer to the user's own "push ok": never dropped from the turn's text (guards/launch.js cap)
const consentFile = (ctx, proj) => ctx.L.stateHome() + '/push-ok-' + crypto.createHash('sha1').update(ctx.L.lower(ctx.L.norm(path.resolve(proj)))).digest('hex').slice(0, 16) + '.json';
const PUSH_OK = /^push\s+ok(?:[\s,:;-]+([^\s,.!?]+))?[\s.!]*$/i;
const VALUED = /^(--repo|-o|--push-option|--receive-pack|--exec)$/;
/** The branches a push writes, or null when that cannot be told. */
function targets(g) {
  const pos = []; let all = false; const del = [];
  for (let i = 0; i < g.args.length; i++) {
    const a = g.args[i];
    if (a === '--all' || a === '--mirror' || a === '--branches') all = true;
    else if (a === '--delete' || a === '-d') { if (g.args[i + 1]) del.push(g.args[++i]); }
    else if (VALUED.test(a)) i++;
    else if (!/^-/.test(a)) pos.push(a);
  }
  const refs = pos.slice(1).concat(del); if (all) return ['*'];
  const head = () => { const r = g.dir ? cp.spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: g.dir, encoding: 'utf8' }) : null; return r && r.status === 0 ? r.stdout.trim() : null; };
  if (!refs.length) return [head()];
  return refs.map((r) => { const b = (r.includes(':') ? r.slice(r.lastIndexOf(':') + 1) : r).replace(/^\+/, '').replace(/^refs\/heads\//, ''); return b === 'HEAD' ? head() : b; });
}
/** The project a push runs in: in a home its projects/<x> (or the home), else the root. */
const projectOf = (ctx, dir) => (ctx.home ? (dir && ctx.H.projectOf(ctx.home, dir)) || ctx.home : ctx.root);
/** The branches of the project a push runs in that work is released from, [{ name, key }]: branches.main (else "main") and, when a
 *  config names it, branches.develop. Each from the project's own config, else the home's. */
function guarded(ctx, dir) {
  const own = dir && ctx.home ? ctx.H.projectOf(ctx.home, dir) : null;
  const read = (d, key) => ((ctx.L.readJson(d + '/agentio.config.json', null) || {}).branches || {})[key];
  const of = (key) => (own && !ctx.H.same(own, ctx.home) && read(own, key)) || read(ctx.root, key);
  const main = of('main') || 'main';
  const develop = of('develop');
  return [{ name: main, key: 'main' }].concat(typeof develop === 'string' && develop && develop !== main ? [{ name: develop, key: 'develop' }] : []);
}
/** Their names in one phrase: "main", or "main or develop". */
const namesOf = (ctx, dir) => guarded(ctx, dir).map((b) => b.name).join(' or ');
module.exports = {
  id: 'push-main', targets, // targets: also read by the pre-push rule (rules/prepush.js)
  covers: ['src/guides/git'],
  event: ['PreToolUse', 'UserPromptSubmit'], applies: 'any task', defaultOn: true,
  what: 'A push to branches.main or branches.develop that the user did not ask for ("push ok" allows one, for one project, for 10 minutes)',
  run(input, ctx) {
    if (ctx.event === 'UserPromptSubmit') {
      const m = PUSH_OK.exec(String(input.prompt || '').trim()); if (!m) return null; // the whole message, nothing else
      const say = (text) => ({ context: [{ text: '[push-main] ' + text, priority: ANSWER }] });
      let proj = ctx.home ? null : ctx.root;
      if (ctx.home && m[1]) {
        const n = m[1]; const hit = ctx.H.byName(ctx.home, ctx.H.names(ctx.home).find((x) => x.toLowerCase() === n.toLowerCase()) || n); // case never counts
        if (!hit) return say('Nothing was allowed: no project "' + n + '". Projects: ' + ['home'].concat(ctx.H.names(ctx.home)).join(', ') + '.');
        proj = hit;
      } else if (ctx.home) {
        proj = ctx.H.activeProject(ctx.home, input.cwd);
        if (!proj) return say('Nothing was allowed: it is not clear which project "push ok" is for (flows are open in ' + ctx.H.openProjects(ctx.home).map((p) => ctx.H.nameOf(ctx.home, p)).join(', ') + '). Ask the user in one line to type "push ok <name>".');
      }
      if (m[1] && !ctx.home && m[1].toLowerCase() !== path.basename(ctx.root).toLowerCase()) return say('Nothing was allowed: this project is ' + path.basename(ctx.root) + ', not "' + m[1] + '".');
      fs.mkdirSync(ctx.L.stateHome(), { recursive: true }); fs.writeFileSync(consentFile(ctx, proj), JSON.stringify({ until: Date.now() + VALID_MS }));
      const name = ctx.home ? ctx.H.nameOf(ctx.home, proj) : path.basename(proj);
      const receipt = R.record(proj, input, 'one push to ' + namesOf(ctx, proj) + ' of project ' + name);
      return { context: [{ text: receipt, priority: ANSWER }, { text: '[push-main] The user allowed one push to ' + namesOf(ctx, proj) + ' of ' + name + ' (within ' + VALID_MIN + ' minutes; one push only).', priority: ANSWER }] };
    }
    if (input.tool_name !== 'Bash' && input.tool_name !== 'PowerShell') return null;
    const spend = []; // the consents this push uses, spent by commit() only if no rule (the pre-push gate, ...) blocks the call
    for (const g of C.gitCalls((input.tool_input || {}).command, input.cwd)) {
      if (g.sub !== 'push') continue;
      const held = guarded(ctx, g.dir);
      const to = targets(g);
      const hit = held.find((h) => to.includes(h.name)) || (to.includes('*') ? held[0] : null);
      if (!hit) continue;
      const proj = projectOf(ctx, g.dir); const f = consentFile(ctx, proj); const ok = (ctx.L.readJson(f, null) || {}).until > Date.now();
      if (ok) { if (!spend.includes(f)) spend.push(f); continue; } // one push only, used up by commit()
      const ask = ctx.home ? '"push ok ' + (ctx.H.same(proj, ctx.home) ? 'home' : ctx.H.nameOf(ctx.home, proj)) + '"' : '"push ok"';
      return { block: 'this pushes to ' + hit.name + ' (branches.' + hit.key + ' in agentio.config.json), and the user did not ask for it. Ask the user; a message that is exactly ' + ask + ' allows one push of this project within ' + VALID_MIN + ' minutes.' };
    }
    return spend.length ? { commit: () => { for (const f of spend) fs.rmSync(f, { force: true }); } } : null;
  },
};
