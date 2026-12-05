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
const READ_ONLY = ['Explore', 'Plan']; // Claude Code's built-in agents that cannot edit files
const WRITE_TOOLS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Bash', 'PowerShell'];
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
/** A role file whose tools list names no tool that writes (no tools line: every tool, so it can write). */
const readOnly = (text) => { const t = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text || '')); const m = t && /^tools:[ \t]*(.*)$/m.exec(t[1]); return !!m && !m[1].split(/[\s,]+/).some((x) => WRITE_TOOLS.includes(x)); };
const same = (asked, want) => { const a = String(asked || '').toLowerCase(); return a === want || a.includes(want); };
const escape = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The open flow's tasks the prompt names by id (a whole word: "T1", not "T10"). */
const named = (state, prompt) => (state.tasks || []).filter((t) => t && t.id && new RegExp('(^|[^\\w-])' + escape(t.id) + '($|[^\\w-])').test(prompt));
module.exports = {
  id: 'agent-model',
  covers: ['team/models.json', 'team/MODELS.md', 'team/roles/builder.md', 'docs/decisions/0019-musts-are-enforced.md'],
  event: ['PreToolUse', 'UserPromptSubmit'], applies: 'any task', defaultOn: true,
  what: 'A spawn on another model than its role or task row in team/models.json ("model ok" allows one)',
  run(input, ctx) {
    if (ctx.event === 'UserPromptSubmit') {
      if (!MODEL_OK.test(String(input.prompt || '').trim())) return null; // the whole message, nothing else
      fs.mkdirSync(ctx.L.stateHome(), { recursive: true }); fs.writeFileSync(consentFile(ctx), JSON.stringify({ until: Date.now() + VALID_MS }));
      return { context: [{ text: R.record(ctx.dir, input, 'one spawn on a model of the agent\'s choice'), priority: ANSWER }, { text: '[agent-model] The user allowed one spawn on another model than team/models.json gives (within ' + VALID_MIN + ' minutes).', priority: ANSWER }] };
    }
    if (!SPAWN.includes(input.tool_name) || !fs.existsSync(path.join(TEAM, 'lib.js'))) return null;
    const ti = input.tool_input || {}; const type = String(ti.subagent_type || ''); const asked = ti.model ? String(ti.model).toLowerCase() : null;
    const T = require(path.join(TEAM, 'lib.js')); let table; try { table = T.loadTable(); } catch (e) { return null; }
    if (READ_ONLY.includes(type)) return null;
    const role = type ? roleText(ctx, type) : null; if (role && readOnly(role)) return null;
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
