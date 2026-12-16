#!/usr/bin/env node
'use strict';
// What loads on every turn, against contextBudget.* in agentio.config.json:
//   node src/guards/context.js [dir]     a short table, biggest sources first; exit 1 over budget, naming the biggest sources and the
//                                    one added last (by git)
//   node src/guards/context.js [dir] --check   the same, named for CI: also one row per team role (role file + the guides it names + its
//                                    spawn prompt template) against contextBudget.roleChars.<role>; over it exits 1 too
//   node src/guards/context.js --rules [--write]   the table of rules (guards/rules/) and the table of layers (guards/layers.json) for guards/README.md; --write puts both there
// Counted: the rule files Claude Code loads in every session (CLAUDE.md, CLAUDE.local.md, .claude/CLAUDE.md, AGENTS.md, the user's
// ~/.claude/CLAUDE.md, and every file they @import), the name and description of every skill and agent (the repo's and the user's:
// Claude Code lists them all, whatever the task), and the text the hooks add to a prompt, measured by running the launcher with no
// flow open and with one open at its plan stop. Budgets: alwaysLoadedChars (rule files), skillDescriptionChars, agentDescriptionChars,
// alwaysLoadedTotalChars (all of that plus the hooks' no-flow text), perTurnChars (the hooks' text with a flow open).
// A home's project packs (.claude/agentio-packs.json, decision 0017) are measured per project and shown apart: they load in every
// session too, but they are the projects' text, so they never put the kit over its own budget (install.js --home --check warns instead).
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const norm = (p) => String(p).replace(/\\/g, '/');
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return null; } };
const home = () => norm(os.homedir());
/** "name: x" values of a frontmatter block. */
function meta(text) { const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text || '')); const out = {}; if (m) for (const l of m[1].split(/\r?\n/)) { const k = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(l); if (k) out[k[1]] = k[2].trim().replace(/^(["'])(.*)\1$/, '$2'); } return out; }
const nameOf = (dir, f) => { const r = norm(path.relative(dir, f)); return r.startsWith('..') || path.isAbsolute(r) ? (norm(f).startsWith(home() + '/') ? '~' + norm(f).slice(home().length) : norm(f)) : r; };

/** The rule files and their imports, each once: [{ name, file, chars }], with .missing: imports that name no file. */
function ruleFiles(dir) {
  const out = []; const seen = new Set(); out.missing = [];
  const visit = (file, by, depth) => {
    const key = norm(path.resolve(file)); if (seen.has(key) || depth > 5) return; const text = read(file);
    if (text === null) { if (by) out.missing.push(nameOf(dir, file) + ' (imported by ' + by + ')'); return; }
    seen.add(key); const name = nameOf(dir, file); out.push({ name, file: key, chars: text.length });
    // @imports outside code blocks and code spans: "@path" at the start of a word, naming a file (it has a dot or a slash).
    const plain = text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
    for (const m of plain.matchAll(/(^|\s)@([^\s`'"()<>]+)/g)) {
      const p = m[2].replace(/[.,;:]+$/, ''); if (!/[./]/.test(p)) continue;
      visit(p.startsWith('~/') ? path.join(home(), p.slice(2)) : path.resolve(path.dirname(file), p), name, depth + 1);
    }
  };
  for (const f of ['CLAUDE.md', 'CLAUDE.local.md', '.claude/CLAUDE.md', 'AGENTS.md']) if (fs.existsSync(path.join(dir, f))) visit(path.join(dir, f), null, 0);
  if (fs.existsSync(path.join(home(), '.claude', 'CLAUDE.md'))) visit(path.join(home(), '.claude', 'CLAUDE.md'), null, 0);
  return out;
}
/** Every skill or agent description: [{ name, file, chars, kind }]. */
function described(dir) {
  const out = []; const list = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return []; } };
  for (const base of Array.from(new Set([norm(path.join(dir, '.claude')), norm(path.join(home(), '.claude'))]))) {
    for (const e of list(path.join(base, 'skills')).filter((x) => x.isDirectory())) {
      const f = path.join(base, 'skills', e.name, 'SKILL.md'); const m = meta(read(f)); if (m.name || m.description) out.push({ kind: 'skill', name: 'skill ' + (m.name || e.name), file: norm(f), chars: (m.name || '').length + (m.description || '').length });
    }
    for (const e of list(path.join(base, 'agents')).filter((x) => x.isFile() && x.name.endsWith('.md'))) {
      const f = path.join(base, 'agents', e.name); const m = meta(read(f)); if (m.name || m.description) out.push({ kind: 'agent', name: 'agent ' + (m.name || e.name), file: norm(f), chars: (m.name || '').length + (m.description || '').length });
    }
  }
  return out;
}
/** The launcher a target runs: its live copy, or the kit's sources. */
function launcherOf(dir) { for (const f of ['.claude/guards/launch.js', 'src/guards/launch.js']) if (fs.existsSync(path.join(dir, f))) return path.join(dir, f); return null; }
/** What the target's hooks add to one prompt, in a throwaway project with an empty home: no flow, and a feature flow at its plan stop.
 *  The kit's own paths are left out (they differ per machine). */
/** A key of the code the hooks run (every .js and .json file of the kit tree the launcher sits in): the hook text depends on nothing
 *  else (it is measured in a throwaway project with an empty home), so it is measured once per key and kept in the temp folder. */
function codeKey(kit) {
  const h = require('crypto').createHash('sha1'); const skip = new Set(['.git', 'node_modules', 'projects', 'test', 'fixtures', 'results', 'docs', '.flow', 'temp', 'vendor']);
  const walk = (d, rel) => { let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; } for (const e of es.sort((x, y) => (x.name < y.name ? -1 : 1))) { if (skip.has(e.name)) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p, rel + '/' + e.name); else if (/\.(js|json)$/.test(e.name)) h.update(rel + '/' + e.name + '\0' + fs.readFileSync(p) + '\n'); } };
  walk(kit, ''); return h.digest('hex').slice(0, 20);
}
const hookMemo = new Map();
function hookText(dir) {
  const launch = launcherOf(dir); if (!launch) return { none: 0, open: 0 };
  const kitDir = path.resolve(path.dirname(launch), '..'); const key = codeKey(kitDir); const file = path.join(os.tmpdir(), 'agentio-hooktext', key + '.json');
  if (hookMemo.has(key)) return hookMemo.get(key);
  if (process.env.AGENTIO_NO_CACHE !== '1') { try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); if (Number.isInteger(v.none) && Number.isInteger(v.open)) { hookMemo.set(key, v); return v; } } catch (e) { /* measure it */ } }
  const v = hookTextNow(launch);
  hookMemo.set(key, v); try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.' + process.pid, JSON.stringify(v)); fs.renameSync(file + '.' + process.pid, file); } catch (e) { /* only a cache */ }
  return v;
}
function hookTextNow(launch) {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'agentio-ctx-')); const h = fs.mkdtempSync(path.join(os.tmpdir(), 'agentio-ctxhome-'));
  const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: t, HOME: h, USERPROFILE: h }); delete env.FLOW_HOOK; delete env.CLAUDE_CONFIG_DIR;
  const kit = norm(path.resolve(path.dirname(launch), '..')); const hooks = fs.existsSync(kit + '/hooks/flow-lib.js') ? kit + '/hooks' : kit + '/workflow/hooks';
  const strip = (s) => String(s || '').split(norm(t)).join('').split(kit).join('');
  const say = () => strip(cp.spawnSync(process.execPath, [launch, 'UserPromptSubmit'], { input: JSON.stringify({ cwd: t, hook_event_name: 'UserPromptSubmit', session_id: 'ctx', prompt: 'what is next?' }), encoding: 'utf8', env }).stdout);
  const none = say();
  cp.spawnSync(process.execPath, [hooks + '/flow-state.js', 'start', 'feature', 'measure the text of one turn'], { cwd: t, encoding: 'utf8', env });
  cp.spawnSync(process.execPath, ['-e', 'const L=require(process.argv[1]);const s=L.readState(process.argv[2]);s.phase="plan";L.writeState(process.argv[2],s)', hooks + '/flow-lib.js', t], { encoding: 'utf8', env });
  const open = say(); for (const d of [t, h]) fs.rmSync(d, { recursive: true, force: true });
  return { none: none.length, open: open.length };
}
const sum = (a) => a.reduce((n, x) => n + x.chars, 0);
// What a team role starts with (decision 0020): its role file, every guide the role file names in backticks (the whole SKILL.md), and
// its spawn prompt template (the sections of the flow skill's review.md named here). A role with no template: the role file is the brief.
const PROMPTS = { 'codebase-owner': ['Code review', 'Security review'], 'definition-checker': ['Plan critic'], 'research-auditor': ['Research review'] };
const firstFile = (dir, rels) => { for (const r of rels) { const t = read(path.join(dir, r)); if (t !== null) return t; } return null; };
function sectionOf(text, heading) { const m = new RegExp('^## ' + heading + '[^\\n]*\\n[\\s\\S]*?(?=^## |(?![\\s\\S]))', 'm').exec(text || ''); return m ? m[0].length : 0; }
/** [{ name, file, guides: [names], roleChars, guideChars, promptChars, chars }] for the kit's roles (their frontmatter names what they write or review). */
function roleContexts(dir) {
  const base = fs.existsSync(path.join(dir, '.claude', 'agents')) ? path.join(dir, '.claude', 'agents') : path.join(dir, 'src', 'team', 'roles'); let names = [];
  try { names = fs.readdirSync(base).filter((f) => f.endsWith('.md')).sort(); } catch (e) { return []; }
  const review = firstFile(dir, ['.claude/skills/flow/review.md', 'src/workflow/skills/flow/review.md']); const out = [];
  for (const f of names) {
    const text = read(path.join(base, f)); const m = meta(text); if (!m.writes && !m.reviews) continue; const name = f.replace(/\.md$/, '');
    const body = String(text).replace(/^---[\s\S]*?\r?\n---/, ''); const guides = []; let guideChars = 0;
    for (const g of Array.from(new Set((body.match(/`([a-z][a-z0-9-]+)`/g) || []).map((x) => x.slice(1, -1)))).sort()) {
      const t = firstFile(dir, ['.claude/skills/' + g + '/SKILL.md', 'src/guides/' + g + '/SKILL.md']); if (t !== null) { guides.push(g); guideChars += t.length; }
    }
    const promptChars = (PROMPTS[name] || []).reduce((n, h) => n + sectionOf(review, h), 0);
    out.push({ name, file: norm(path.join(base, f)), guides, roleChars: text.length, guideChars, promptChars, chars: text.length + guideChars + promptChars });
  }
  return out;
}
/** The whole measure of one target. */
function measure(dir) {
  dir = norm(path.resolve(dir || process.cwd()));
  const rules = ruleFiles(dir).map((x) => Object.assign({ kind: 'rule file' }, x)); const hooks = hookText(dir);
  const packs = packsOf(dir); const inPack = new Set(packs.flatMap((p) => p.files)); const all = described(dir); const desc = all.filter((x) => !inPack.has(x.file));
  for (const p of packs) p.chars = sum(all.filter((x) => p.files.includes(x.file)));
  const cfg = (() => { try { return JSON.parse(read(path.join(dir, 'agentio.config.json'))) || {}; } catch (e) { return {}; } })();
  const budget = cfg.contextBudget || {};
  const totals = { rules: sum(rules), skills: sum(desc.filter((x) => x.kind === 'skill')), agents: sum(desc.filter((x) => x.kind === 'agent')), hookNoFlow: hooks.none, hookFlow: hooks.open };
  totals.total = totals.rules + totals.skills + totals.agents + totals.hookNoFlow;
  const sources = rules.concat(desc, [{ kind: 'hook', name: 'hooks, no flow open', chars: hooks.none }, { kind: 'hook', name: 'hooks, flow open', chars: hooks.open }]).sort((a, b) => b.chars - a.chars);
  // The skills the project opted into with "vendor" in agentio.config.json (the manifest lists what the installer put there): their share of the skills total.
  const manifest = (() => { try { return JSON.parse(read(path.join(dir, '.claude', 'agentio-installed.json'))) || {}; } catch (e) { return {}; } })();
  const vnames = Array.isArray(manifest.vendor) ? manifest.vendor : [];
  const vend = desc.filter((x) => x.kind === 'skill' && x.file.startsWith(dir + '/.claude/skills/') && vnames.includes(x.file.slice((dir + '/.claude/skills/').length).split('/')[0]));
  const vendored = { names: vend.map((x) => x.file.slice((dir + '/.claude/skills/').length).split('/')[0]), chars: sum(vend) };
  const roles = roleContexts(dir); const rb = budget.roleChars && typeof budget.roleChars === 'object' ? budget.roleChars : {};
  const rows = [['total', totals.total, budget.alwaysLoadedTotalChars], ['rule files', totals.rules, budget.alwaysLoadedChars], ['skills', totals.skills, budget.skillDescriptionChars], ['agents', totals.agents, budget.agentDescriptionChars], ['per turn (flow open)', totals.hookFlow, budget.perTurnChars]].concat(roles.map((r) => ['role ' + r.name, r.chars, rb[r.name]]));
  const over = rows.filter(([, n, b]) => Number.isInteger(b) && n > b).map(([k, n, b]) => k + ' ' + n + ' > ' + b);
  return { dir, sources, totals, budget, rows, over, roles, vendored, packs: packs.map((p) => ({ name: p.name, chars: p.chars })), missing: rules.missing || [] };
}
/** The installed project packs (the manifest install.js --home writes): [{ name, files: [SKILL.md and agent files] }]. */
function packsOf(dir) {
  let j = null; try { j = JSON.parse(read(path.join(dir, '.claude', 'agentio-packs.json'))); } catch (e) { return []; }
  const ps = j && j.projects && typeof j.projects === 'object' ? j.projects : {}; const arr = (x) => (Array.isArray(x) ? x : []);
  return Object.keys(ps).sort().map((name) => ({ name, files: arr(ps[name] && ps[name].skills).map((n) => dir + '/.claude/skills/' + n + '/SKILL.md').concat(arr(ps[name] && ps[name].agents).map((n) => dir + '/.claude/agents/' + n + '.md')) }));
}
/** The source added last: the newest commit touching it (ties: the bigger one), or an uncommitted file. */
function lastAdded(m) {
  let best = null;
  for (const s of m.sources.filter((x) => x.file && x.file.startsWith(m.dir + '/'))) {
    const r = cp.spawnSync('git', ['log', '-1', '--format=%ct%x09%s', '--', s.file], { cwd: m.dir, encoding: 'utf8' });
    if (r.status !== 0) continue; const [t, subject] = r.stdout.trim().split('\t'); const at = t ? Number(t) : Infinity;
    if (!best || at > best.at || (at === best.at && s.chars > best.s.chars)) best = { s, at, why: t ? 'git: ' + subject : 'not committed yet' };
  }
  return best;
}
function overText(m) {
  const big = m.sources.filter((s) => s.kind !== 'hook').slice(0, 3).map((s) => s.name + ' (' + s.chars + ')');
  const last = lastAdded(m);
  const rl = (m.roles || []).filter((r) => m.over.some((o) => o.startsWith('role ' + r.name + ' '))).map((r) => r.name + ' loads: role file ' + r.roleChars + ', guides ' + r.guideChars + ' (' + r.guides.join(', ') + '), prompt ' + r.promptChars);
  const vend = m.vendored && m.vendored.names.length ? 'Your vendored skills (the "vendor" list in agentio.config.json) account for ' + m.vendored.chars + ' characters: ' + m.vendored.names.join(', ') + '. Take a name out of the list, or raise the budget.' : null;
  return ['Over budget: ' + m.over.join('; ') + '.', 'Biggest: ' + big.join(', '), ...rl, vend, last ? 'Last added: ' + last.s.name + ' (' + last.why + ')' : null].filter(Boolean).join('\n');
}
function table(m) {
  const pad = (s, n) => String(s).padEnd(n);
  const lines = m.rows.map(([k, n, b]) => pad(k, 28) + n + ' / ' + (Number.isInteger(b) ? b : '(no budget)') + (Number.isInteger(b) && n > b ? '  OVER' : ''));
  if (m.vendored && m.vendored.names.length) lines.push('', 'vendored skills (opt-in, in the skills total): ' + m.vendored.chars + ' characters in ' + m.vendored.names.length + ': ' + m.vendored.names.join(', '));
  if (m.packs && m.packs.length) lines.push('', 'project packs (not in the kit\'s budget): ' + m.packs.map((p) => p.name + ' ' + p.chars).join(', ') + ' (' + m.packs.reduce((a, p) => a + p.chars, 0) + ' characters, loaded in every session)');
  lines.push('', 'Biggest sources:'); for (const s of m.sources.slice(0, 8)) lines.push('  ' + pad(s.chars, 7) + s.name);
  for (const x of m.missing) lines.push('Missing import: ' + x);
  return lines.join('\n');
}
/** The guides the flow tells the agent to use for a task type: every installed skill tagged "any task" or "code only" ("applies:" in
 *  its frontmatter); a code task (feature, bug, refactor) uses them all, any other only the "any task" ones. */
function guidesForFlow(dir, type) {
  const tagged = described(dir).filter((x) => x.kind === 'skill').map((x) => ({ name: x.name.replace(/^skill /, ''), applies: meta(read(x.file)).applies })).filter((g) => g.applies === 'any task' || g.applies === 'code only');
  const code = ['feature', 'bug', 'refactor'].includes(type);
  return { use: tagged.filter((g) => code || g.applies === 'any task').map((g) => g.name).sort(), skip: code ? [] : tagged.filter((g) => g.applies === 'code only').map((g) => g.name).sort() };
}
/** The rules table of guards/README.md, from the rule files themselves (between the "rules" markers). */
function rulesTable() {
  const G = require('./launch');
  return '| id | event | applies | default | in agentio.config.json "rules" | what it blocks or says |\n|---|---|---|---|---|---|\n'
    + G.listRules().map((r) => '| ' + r.id + ' | ' + [].concat(r.event).join(', ') + ' | ' + r.applies + ' | ' + (r.defaultOn ? 'on' : 'off') + ' | ' + (!G.switchable(r) ? 'cannot be switched off' : r.defaultOn ? '"' + r.id + '": false' : '"' + r.id + '": true switches it on') + ' | ' + String(r.what || '').replace(/\|/g, '\\|') + ' |').join('\n') + '\n';
}
const README = path.join(__dirname, 'README.md'); const MARK = /(<!-- rules -->\n)[\s\S]*?(<!-- \/rules -->)/; const LMARK = /(<!-- layers -->\n)[\s\S]*?(<!-- \/layers -->)/;
/** The four layers (blocked before, caught after, visible afterwards, not caught) as data: guards/layers.json. */
const layers = () => JSON.parse(read(path.join(__dirname, 'layers.json'))).layers;
/** The layers table of guards/README.md, from layers.json (between the "layers" markers). */
const layersTable = () => '| | What |\n|---|---|\n' + layers().map((l) => '| **' + l.label + '**' + (l.how ? ' (' + l.how + ')' : '') + ' | ' + l.what + ' |').join('\n') + '\n';
const readmeCurrent = () => { const t = read(README) || ''; const m = MARK.exec(t); const l = LMARK.exec(t); return !!m && m[0] === m[1] + rulesTable() + m[2] && !!l && l[0] === l[1] + layersTable() + l[2]; };
/** What `node src/guards/context.js` reads and holds to a limit (scripts/guide.js shows it as the form check of these paths). */
const CHECKED = { cmd: 'node src/guards/context.js', reads: ['agentio.config.json', 'src/guards/README.md', 'src/guards/layers.json'] };
module.exports = { CHECKED, measure, ruleFiles, overText, table, guidesForFlow, hookText, rulesTable, layers, layersTable, readmeCurrent };

if (require.main === module && process.argv.includes('--rules')) {
  if (process.argv.includes('--write')) { fs.writeFileSync(README, read(README).replace(MARK, (all, a, b) => a + rulesTable() + b).replace(LMARK, (all, a, b) => a + layersTable() + b)); console.log('guards/README.md: rules and layers tables written.'); }
  else process.stdout.write(rulesTable());
} else if (require.main === module) {
  const m = measure(process.argv.slice(2).find((a) => !a.startsWith('--')) || process.cwd());
  console.log(table(m));
  if (m.over.length) { console.error(overText(m)); process.exit(1); }
}
