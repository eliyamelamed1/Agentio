'use strict';
// A spawn runs on the model the one table gives it (team/models.json, docs/decisions/0019): a kit role with its own model (the
// reviewers, the researcher) on that model; a spawn that will write the task's code (the builder, or a general-purpose agent) and names a
// task of the open flow (the builder: else the current task) on that task's row (modelFor: the card's model, else its kind, else its
// size, else the default). A message that is exactly "model ok" allows ONE spawn on another model within 10 minutes, with a receipt.
// Never checked: read-only agents (Explore, Plan, or a role file whose tools cannot write), a user's own agent, a spawn naming no task.
// Installed: .claude/guards/rules/ -> .claude/team/lib.js; in the sources guards/rules/ -> team/lib.js. Missing: the rule is quiet.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const R = require('../receipts');
const TEAM = path.join(__dirname, '..', '..', 'team');
const ROLES = path.join(TEAM, 'roles'); // the sources only; an install has the roles in .claude/agents/
const BESIDE = path.join(__dirname, '..', '..', 'agents'); // installed: the .claude/agents/ beside .claude/guards/
const VALID_MIN = 10; const VALID_MS = VALID_MIN * 60 * 1000;
const ANSWER = 1; // the answer to the user's own "model ok": never dropped (guards/launch.js cap)
const MODEL_OK = /^\/?(?:flow\s+)?model\s+ok[\s.!]*$/i;
const SPAWN = ['Agent', 'Task'];
const READ_ONLY = ['Explore', 'Plan']; // Claude Code's built-in agents that cannot edit files (when no role file of that name exists)
// Tools that only read. An agent is read-only when EVERY tool its role file lists is one of these; "*", mcp__ tools and any tool not
// named here count as writers (a new tool is assumed to write until it is listed).
const READERS = ['read', 'grep', 'glob', 'ls', 'webfetch', 'websearch', 'todoread', 'notebookread'];
const consentFile = (ctx) => ctx.L.stateHome() + '/model-ok-' + crypto.createHash('sha1').update(ctx.L.lower(ctx.L.norm(path.resolve(ctx.dir)))).digest('hex').slice(0, 16) + '.json';
const readOr = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return null; } };
/** The role file of a spawn's agent type: the project's or the home's .claude/agents/, the install's own, else the kit's team/roles/. */
function roleText(ctx, type) {
  if (!/^[\w.-]+$/.test(type)) return null;
  for (const d of [ctx.dir + '/.claude/agents', ctx.root + '/.claude/agents', BESIDE, ROLES]) { const t = readOr(path.join(d, type + '.md')); if (t !== null) return t; }
  return null;
}
const front = (text, key) => { const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text || '')); const m = fm && new RegExp('^' + key + ':[ \\t]*(.*)$', 'm').exec(fm[1]); return m ? m[1].trim().toLowerCase() : null; };
/** A kit role: its frontmatter names what it writes or reviews (team/INDEPENDENCE.md). A user's own agent usually does not. */
const isKitRole = (text) => !!(front(text, 'writes') || front(text, 'reviews'));
/** The tools a role file lists: "tools: a, b", "tools: [\"a\", 'b']" or a YAML list under "tools:"; null when there is no tools line. */
function toolsOf(text) {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text || '')); if (!fm) return null;
  const lines = fm[1].split(/\r?\n/); const i = lines.findIndex((l) => /^tools:/.test(l)); if (i < 0) return null;
  let items = lines[i].replace(/^tools:/, '');
  if (!items.trim()) for (let k = i + 1; k < lines.length && /^\s*-\s/.test(lines[k]); k++) items += ',' + lines[k].replace(/^\s*-\s*/, '');
  return items.split(/[\s,]+/).map((x) => x.replace(/^[\["']+|[\]"']+$/g, '').trim()).filter(Boolean);
}
/** Read-only: a tools line whose every tool is a known reader. No tools line means every tool, so it can write. */
const readOnly = (text) => { const t = toolsOf(text); return !!t && t.length > 0 && t.every((x) => READERS.includes(x.toLowerCase())); };const same = (asked, want) => { const a = String(asked || '').toLowerCase(); return a === want || a.includes(want); };
const escape = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The open flow's tasks the prompt names by id (a whole word: "T1", not "T10"). */
const named = (state, prompt) => (state.tasks || []).filter((t) => t && t.id && new RegExp('(^|[^\\w-])' + escape(t.id) + '($|[^\\w-])').test(prompt));
module.exports = {
  id: 'agent-model',
  covers: ['src/team/models.json', 'src/team/MODELS.md', 'src/team/roles/builder.md', 'docs/decisions/0019-musts-are-enforced.md'],
  event: ['PreToolUse', 'UserPromptSubmit'], applies: 'any task', defaultOn: true,
  what: 'A spawn on another model than its role or task row in team/models.json ("model ok" allows one)',
  run(input, ctx) {
    if (ctx.event === 'UserPromptSubmit') {
      if (!MODEL_OK.test(String(input.prompt || '').trim())) return null; // the whole message, nothing else
      fs.mkdirSync(ctx.L.stateHome(), { recursive: true }); fs.writeFileSync(consentFile(ctx), JSON.stringify({ until: Date.now() + VALID_MS }));
      return { context: [{ text: R.record(ctx.dir, input, 'one spawn on a model of the agent\'s choice'), priority: ANSWER }, { text: '[agent-model] The user allowed one spawn on another model than team/models.json gives (within ' + VALID_MIN + ' minutes).', priority: ANSWER }] };
    }
    if (!SPAWN.includes(input.tool_name) || !fs.existsSync(path.join(TEAM, 'lib.js'))) return null;
    const ti = input.tool_input || {}; const type = String(ti.subagent_type || '').trim() || 'general-purpose'; const asked = ti.model ? String(ti.model).toLowerCase() : null;
    const T = require(path.join(TEAM, 'lib.js')); let table; try { table = T.loadTable(); } catch (e) { return null; }
    const role = roleText(ctx, type); // no type above: Claude Code's general-purpose agent
    if (role ? readOnly(role) : READ_ONLY.includes(type)) return null; // a project's own "Explore" is judged by its tools
    const kit = !!role && isKitRole(role); const own = kit && front(role, 'model');
    const writesCode = (kit && /\bcode\b/.test(front(role, 'writes') || '')) || (!role && /^general-purpose$/i.test(type));
    const flow = ctx.state && ctx.L.isOn(ctx.state) ? ctx.state : null;
    let want = null; let why = '';
    if (own) { if (!asked) return null; want = [own]; why = type + ' runs on ' + own + ' (its role file, a row of team/models.json)'; }
    else {
      if (!writesCode) return null; // a user's own agent, or a kit role with no model that does not write code
      const tasks = flow ? named(flow, String(ti.prompt || '') + ' ' + String(ti.description || '')) : [];
      const pick = tasks.length ? tasks : flow && kit && ctx.L.currentTask(flow) ? [ctx.L.currentTask(flow)] : [];
      if (pick.length) {
        const rows = pick.map((t) => Object.assign({ id: t.id }, T.modelFor(t, table)));
        want = Array.from(new Set(rows.map((m) => m.model)));
        why = rows.map((m) => 'task ' + m.id + ' runs on ' + m.model + ' (tier ' + m.tier + ', from its ' + m.source + ')').join('; ');
      } else if (kit) {
        if (asked) return null; // no task to read: any model the spawn names is its choice from the table
        return { block: type + ' has no model of its own: pass the model of its task row in team/models.json (the spawn\'s model).' };
      } else return null;
    }
    if (asked && want.some((w) => same(asked, w))) return null;
    const f = consentFile(ctx); if ((ctx.L.readJson(f, null) || {}).until > Date.now()) return { commit: () => fs.rmSync(f, { force: true }) };
    return { block: why + ', but the spawn asks for ' + (asked || 'no model (the main session\'s)') + '. Pass model: ' + want.join(' or ') + ' (team/models.json). Only the user may choose another: a message that is exactly "model ok" allows one spawn.' };
  },
};
