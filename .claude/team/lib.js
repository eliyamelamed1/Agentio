#!/usr/bin/env node
'use strict';
// team: the roles, the one model table, and the docs built from them.
//   node src/team/lib.js            list the roles
//   node src/team/lib.js --write    rewrite README.md, MODELS.md and roles.json from the roles and models.json
//   node src/team/lib.js --check    exit 1 when a role is invalid, a role writes and reviews one class, a class has no reviewer,
//                               or README.md / MODELS.md / roles.json is stale
// Offline, no dependencies, Node 18+. Installed as .claude/team/lib.js (with models.json) so the plan page and the independence
// guard can use it in any repo; the role-listing half needs guides/lib.js and therefore runs only from the kit's sources.
const fs = require('fs'); const path = require('path');

const ROLES_DIR = path.join(__dirname, 'roles');
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
const CLASSES = ['plan', 'code', 'tests', 'page', 'result']; // what a role can write or review (team/INDEPENDENCE.md)
const APPLIES = ['any task', 'code only'];
const loadTable = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'models.json'), 'utf8'));

/** "Sonnet · high", "opus / medium", "haiku" -> { model, effort }: the first word is the model, an effort word anywhere is the effort. */
function parseModel(s) {
  const words = String(s || '').toLowerCase().split(/[\s·/,|]+/).filter(Boolean);
  return { model: words[0] || null, effort: words.find((w) => EFFORTS.includes(w)) || null };
}
/** The model and effort a task runs on: the card's own model/effort when set, else security when the task declares security: true, else the table row for its kind, else for its size,
 *  else the table's default. Each field falls back on its own, so a card with only a model still gets an effort. */
function modelFor(task, table) {
  const T = table || loadTable(); const t = task || {};
  const card = parseModel(t.model); if (t.effort && EFFORTS.includes(String(t.effort).toLowerCase())) card.effort = String(t.effort).toLowerCase();
  const kind = t.kind && (T.tiers[t.kind] ? t.kind : T.kinds[String(t.kind).toLowerCase()]);
  const size = t.size && T.sizes[String(t.size).toUpperCase()];
  // Security work (decision 0020): declared (security: true or 'true'), or any file on a security path (models.json securityPaths). It runs on the
  // security row; a card model below that row is refused. A kind already on a row at or above Opus (debug, design) stays.
  const declared = (t.security === true || String(t.security).toLowerCase() === 'true') && T.tiers.security; const onPath = !declared && T.tiers.security && pathIsSecurity(t.files, T);
  const sec = declared || onPath ? 'security' : null; const secRow = sec ? T.tiers.security : null;
  const kindRank = kind && RANK[T.tiers[kind].model] !== undefined ? RANK[T.tiers[kind].model] : -1;
  const secWins = sec && !(onPath && kindRank >= RANK[secRow.model]) && !(card.model && RANK[card.model] >= RANK[secRow.model]);
  if (secWins) return { model: secRow.model, effort: card.effort && card.model && RANK[card.model] >= RANK[secRow.model] ? card.effort : secRow.effort, tier: 'security', source: declared ? 'security' : 'path' };
  const tier = kind || size || T.default; const row = T.tiers[tier];
  const source = card.model ? 'card' : kind ? 'kind' : size ? 'size' : 'default';
  return { model: card.model || row.model, effort: card.effort || row.effort, tier, source };
}
const RANK = { haiku: 0, sonnet: 1, opus: 2, fable: 3 };
/** A glob of models.json securityPaths as a RegExp: ** crosses folders, * does not; a bare name matches at any depth only when it starts with **. */
const globRe = (g) => new RegExp('^' + String(g).replace(/[.+^$(){}|[\]\\]/g, '\\$&').replace(/\*\*\//g, '\u0001').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0001/g, '(?:.*/)?').replace(/\u0000/g, '.*') + '$');
const pathIsSecurity = (files, T) => { const res = (T.securityPaths || []).map(globRe); return (Array.isArray(files) ? files : []).some((f) => { const p = String(f).replace(/\\/g, '/').replace(/^\.\//, ''); return res.some((r) => r.test(p)); }); };
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
/** How the plan page shows a model: "Sonnet · high". */
const label = (m) => cap(m.model) + (m.effort ? ' · ' + m.effort : '');

/** "[a, b]" or "a, b" -> ['a', 'b']. */
const listOf = (v) => String(v || '').replace(/^\[|\]$/g, '').split(',').map((x) => x.trim()).filter(Boolean);
/** The `reviews:` list of one role file. Used at run time by the independence guard, where guides/lib.js is not installed. */
function reviewsOf(text) {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text)); const m = fm && /^reviews:[ \t]*(.*)$/m.exec(fm[1]);
  return m ? listOf(m[1]) : [];
}
/** Whether a role file's frontmatter has a `reviews:` key at all (a user's own agent usually does not). */
const hasReviews = (text) => { const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text)); return !!(fm && /^reviews:/m.test(fm[1])); };
/** Classes whose review leaves a record file the reviewer writes (team/INDEPENDENCE.md): its role needs the Write tool. */
const RECORDED = ['plan', 'code', 'tests', 'result'];

// ---- the source half: role files, their checks, and the generated docs ----
const G = () => require(path.join(__dirname, '..', 'guides', 'lib.js'));
function listRoles(dir) {
  dir = dir || ROLES_DIR;
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort().map((f) => {
    const text = fs.readFileSync(path.join(dir, f), 'utf8'); const p = G().parse(text); const m = p.meta;
    return { name: f.replace(/\.md$/, ''), file: path.join(dir, f), text, body: p.body, meta: m, description: m.description || '', model: m.model, effort: m.effort,
      applies: m.applies, tools: listOf(m.tools), reviews: listOf(m.reviews), writes: listOf(m.writes) };
  });
}
/** Project values may appear only inside the role's "## Project block" section, as {{config.*}} tokens. */
function outsideBlock(body) { return body.split(/^## Project block[ \t]*$/m)[0]; }
function checkRoles(dir) {
  const problems = []; const T = loadTable(); const pairs = Object.values(T.tiers).map((r) => r.model + '/' + r.effort);
  for (const r of listRoles(dir)) {
    const say = (s) => problems.push(r.name + ': ' + s);
    if (r.meta.name !== r.name) say('name in the frontmatter is "' + r.meta.name + '", must be the file name');
    if (!r.description || r.description.length >= 200 || /[\r\n]/.test(r.description)) say('description must be one line under 200 characters (' + r.description.length + ')');
    // No model and no effort: the role takes its model per spawn from the table (the builder: modelFor of its task).
    if (!r.model !== !r.effort) say('needs both a model and an effort, or neither (then each spawn passes the task\'s model from team/models.json)');
    else if (r.model && !pairs.includes(r.model + '/' + r.effort)) say('model/effort ' + r.model + '/' + r.effort + ' is not a row of team/models.json');
    if (!APPLIES.includes(r.applies)) say('applies must be "any task" or "code only"');
    if (!r.tools.length) say('tools must name at least one tool');
    for (const c of r.reviews.concat(r.writes)) if (!CLASSES.includes(c)) say('unknown class "' + c + '" (use ' + CLASSES.join(', ') + ')');
    if (/\{\{config\./.test(outsideBlock(r.body))) say('a {{config.*}} value outside its "## Project block" section');
    for (const c of r.reviews) if (r.writes.includes(c)) say('writes and reviews the ' + c + ': who wrote it does not review it (team/INDEPENDENCE.md)');
    if (r.reviews.some((c) => RECORDED.includes(c)) && !r.tools.includes('Write')) say('reviews a class with a record file, so its tools need Write');
  }
  return problems;
}
/** The class rule over all roles: no role both writes and reviews a class, and every class has at least one reviewer. */
function checkClasses(roles) {
  const problems = []; roles = roles || listRoles();
  for (const c of CLASSES) {
    const w = roles.filter((r) => r.writes.includes(c)).map((r) => r.name); const v = roles.filter((r) => r.reviews.includes(c)).map((r) => r.name);
    const both = w.filter((n) => v.includes(n));
    if (both.length) problems.push('class ' + c + ': ' + both.join(', ') + ' both write and review it');
    if (!v.length) problems.push('class ' + c + ': no role reviews it');
  }
  return problems;
}

const esc = (s) => String(s).replace(/\|/g, '\\|');
/** A role's model as the README shows it: "Opus · high", or "per task" for a role whose spawn passes the task's model. */
const roleModel = (r) => (r.model ? label(r) : 'per task (MODELS.md)');
function readmeText(roles) {
  return '# team\n\nQuestion it answers: who does what, on which model, and who may review?\n\n'
    + 'Generated by `node src/team/lib.js --write` from `roles/*.md`; do not edit by hand. The roles install as Claude Code sub-agents in `.claude/agents/`.\n'
    + 'A role is a sub-agent only when it needs its own context, fewer tools, another model or an independent review; everything else is a guide '
    + '(`src/guides/`), and running the agents is the flow skill\'s job (`src/workflow/skills/flow/SKILL.md`, "Spawning agents"). Why: [docs/decisions/0007](../../docs/decisions/0007-skills-over-sub-agents.md).\n\n'
    + '- Which model for a task: [MODELS.md](MODELS.md) (from `models.json`, read by `lib.js` `modelFor`).\n'
    + '- Who may review what: [INDEPENDENCE.md](INDEPENDENCE.md), enforced by `src/guards/independence.js`.\n\n'
    + '| role | when | model | applies | writes | reviews |\n|---|---|---|---|---|---|\n'
    + roles.map((r) => '| ' + r.name + ' | ' + esc(r.description) + ' | ' + roleModel(r) + ' | ' + r.applies + ' | ' + (r.writes.join(', ') || '—') + ' | ' + (r.reviews.join(', ') || '—') + ' |').join('\n') + '\n\n'
    + '## Honest limits\n\n'
    + '- Merged roles lose their separate tool limits: one builder holds the tools that the server, client and test roles each held alone.\n'
    + '- The skill text that replaced a role (testing, architecture, task-definition ...) loads into the main session\'s context when used, not into a fresh one.\n'
    + '- No role is auto-delegated by its description: the flow spawns each agent by name, so an agent the flow does not name is not used.\n'
    + '- The builder\'s effort (`modelFor`) cannot be fixed in its file: the flow passes it only if the Agent tool has an effort setting, else it is written in the first line of the task and followed by instruction, not enforced.\n';
}
function modelsText(T) {
  const rev = (map, tier) => Object.keys(map).filter((k) => map[k] === tier).join(', ');
  return '# Models\n\nGenerated by `node src/team/lib.js --write` from `models.json`; do not edit by hand. ' + esc(T._help) + '\n\n'
    + '| tier | model | effort | when | kinds | sizes |\n|---|---|---|---|---|---|\n'
    + Object.entries(T.tiers).map(([k, r]) => '| ' + k + (k === T.default ? ' (default)' : '') + ' | ' + cap(r.model) + ' | ' + r.effort + ' | ' + esc(r.when) + ' | ' + (rev(T.kinds, k) || '—') + ' | ' + (rev(T.sizes, k) || '—') + ' |').join('\n') + '\n';
}
/** The roles' metadata the independence guard reads at run time (installed as .claude/team/roles.json): never a user's agent file. */
function rolesJson(roles) {
  const out = { _help: 'Generated by node src/team/lib.js --write from roles/*.md; do not edit by hand. What each kit role writes and reviews, read by the independence guard (team/INDEPENDENCE.md).', roles: {} };
  for (const r of roles) out.roles[r.name] = { writes: r.writes, reviews: r.reviews };
  return JSON.stringify(out, null, 2) + '\n';
}
const DOCS = () => [['README.md', readmeText(listRoles())], ['MODELS.md', modelsText(loadTable())], ['roles.json', rolesJson(listRoles())]];
function checkDocs() {
  const problems = [];
  for (const [f, want] of DOCS()) {
    const p = path.join(__dirname, f); if (!fs.existsSync(p) || fs.readFileSync(p, 'utf8') !== want) problems.push('team/' + f + ' is out of date: run node src/team/lib.js --write');
  }
  return problems;
}

/** What `node src/team/lib.js --check` reads (scripts/guide.js shows it as the form check of these paths). */
const CHECKED = { cmd: 'node src/team/lib.js --check', reads: ['src/team/roles', 'src/team/README.md', 'src/team/MODELS.md', 'src/team/roles.json', 'src/team/models.json'] };
module.exports = { CHECKED, EFFORTS, CLASSES, APPLIES, RECORDED, ROLES_DIR, loadTable, parseModel, modelFor, label, listOf, reviewsOf, hasReviews, listRoles, checkRoles, checkClasses, readmeText, modelsText, rolesJson, checkDocs };

if (require.main === module) {
  const a = process.argv.slice(2);
  if (a.includes('--write')) { for (const [f, t] of DOCS()) fs.writeFileSync(path.join(__dirname, f), t); console.log('team/README.md, team/MODELS.md and team/roles.json written.'); }
  else if (a.includes('--check')) { const p = checkRoles().concat(checkClasses(), checkDocs()); if (p.length) { console.error(p.join('\n')); process.exit(1); } console.log('team OK: ' + listRoles().length + ' roles, README.md, MODELS.md and roles.json are current; every class has a reviewer that does not write it.'); }
  else for (const r of listRoles()) console.log(r.name + ' · ' + roleModel(r) + ' · ' + r.applies + ' · ' + r.description);
}
