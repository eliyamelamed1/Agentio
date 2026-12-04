#!/usr/bin/env node
'use strict';
// Agentio installer. Offline, no dependencies, Node 18+. Safe to run again.
//   node install.js <repo>          kit into <repo>/.claude/ and hooks into <repo>/.claude/settings.json
//   node install.js --cloud <repo>  same files, hooks go to the USER settings through a setup script (cloud sessions ignore a repo's hooks)
//   node install.js --chat <dir>    chat pack for Claude app conversations (no hooks there)
//   node install.js --home [dir]    a home repo: kit + hooks in <dir> (default: this kit's own folder), projects/ beside it
//   node install.js --home --check  exit 1 when the committed .claude/ copy differs from workflow/ (so it never drifts)
//   node install.js --check <repo>  the same for a repo install (both also print the always-loaded total vs its budget)
//   node install.js --remove <repo> take our hooks out of the repo's settings.json (files stay)
//   node install.js --print         print the hooks block
const fs = require('fs'); const os = require('os'); const path = require('path'); const zlib = require('zlib');
const KIT = path.join(__dirname, 'workflow'); // the one engine; targets keep the names .claude/hooks/flow-*.js and .claude/skills/flow/
const U = require(path.join(KIT, 'hooks', 'agentio-user-hooks.js'));
const { fwd } = U;
const G = require(path.join(__dirname, 'guides', 'lib.js')); // the guides: installed as skills (see guideOutputs)
const REPO_HOOKS_DIR = '${CLAUDE_PROJECT_DIR}/.claude/hooks'; // Claude Code fills this in with the repo root at run time
const USAGE = `Agentio installer

  node install.js <repo>            install the kit into <repo>/.claude/ and add its 3 hooks to <repo>/.claude/settings.json
  node install.js --cloud <repo>    same files, but no hooks in the repo; writes .claude/agentio-cloud-setup.sh for the cloud environment's setup step
  node install.js --home [dir]      a home repo: open Claude Code there, projects live in <dir>/projects/<name>/ (dir: this kit's folder by default; add --cloud for cloud sessions)
  node install.js --home --check [dir]  exit 1 and list the files when <dir>/.claude/ differs from the kit sources
  node install.js --check <repo>    the same for a repo install; both print the always-loaded total against its budget
  node install.js --chat <out-dir>  build flow-chat.skill and PROJECT-RULES.template.md for Claude app chats
  node install.js --remove <repo>   take our hooks out of <repo>/.claude/settings.json (files stay)
  node install.js --print           print the hooks block
  node install.js --help            this text

The guides in guides/ are installed as skills in <target>/.claude/skills/<guide>/, the roles in team/roles/ as agents in <target>/.claude/agents/:\na repo gets them filled in with its agentio.config.json, a home keeps the {{config.*}} values in. Your own skills and agents with the same name are kept.
Safe to run again: your own hooks and settings stay, the config file and LESSONS.md are never overwritten.`;
const die = (msg) => { console.error(msg); process.exit(1); };

function copyDir(from, to, skip) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (skip && skip(e.name, from)) continue;
    const a = path.join(from, e.name), b = path.join(to, e.name);
    if (e.isDirectory()) copyDir(a, b, skip); else fs.copyFileSync(a, b);
  }
}
function repoArg(p) {
  if (!p) die('Give the path of the repo.\n\n' + USAGE);
  const repo = path.resolve(p);
  if (!fs.existsSync(repo) || !fs.statSync(repo).isDirectory()) die('Not a folder: ' + repo + '. Nothing was installed.');
  return repo;
}
function readRepoSettings(repo) {
  const file = path.join(repo, '.claude', 'settings.json');
  const r = U.readSettings(file);
  if (r.error) die(r.error + ' Nothing was changed. Fix it first, or add the block from "node install.js --print" by hand.');
  return Object.assign({ file }, r);
}
/** Where each kit source goes under .claude/, and what is not copied. Shared by the install and by --check. */
const noTests = (n) => n === 'test';
const KIT_PARTS = [
  { from: path.join(KIT, 'hooks'), to: path.join('hooks'), skip: noTests },
  { from: path.join(KIT, 'skills', 'flow'), to: path.join('skills', 'flow'), skip: noTests },
  { from: path.join(KIT, 'vendor'), to: path.join('skills', 'flow', 'vendor'), skip: null },
  // The independence guard runs beside the hooks; the model table and its reader serve the plan page and the guard (team/INDEPENDENCE.md).
  { from: path.join(__dirname, 'guards'), to: path.join('hooks'), skip: (n) => n !== 'independence.js' },
  { from: path.join(__dirname, 'team'), to: path.join('team'), skip: (n) => !['lib.js', 'models.json', 'roles.json', 'INDEPENDENCE.md'].includes(n) },
];
const ROLES = path.join(__dirname, 'team', 'roles'); // installed as Claude Code sub-agents in .claude/agents/
/** The kit's files into the repo. LESSONS.md and the config are the repo's own once they exist. */
function copyKit(repo) {
  const c = path.join(repo, '.claude');
  const keepLessons = fs.existsSync(path.join(c, 'skills', 'flow', 'LESSONS.md'));
  for (const p of KIT_PARTS) copyDir(p.from, path.join(c, p.to), (n, from) => (p.skip && p.skip(n)) || (keepLessons && n === 'LESSONS.md' && from === p.from && p.to === path.join('skills', 'flow')));
  const cfg = path.join(repo, 'agentio.config.json');
  if (!fs.existsSync(cfg)) { fs.copyFileSync(path.join(__dirname, 'agentio.config.example.json'), cfg); return true; }
  return false;
}
/** Old installs put the same three hooks in ~/.claude. Left there they would fire a second time, so only those handlers come out. */
function removeOldGlobal() {
  const file = path.join(os.homedir(), '.claude', 'settings.json');
  const r = U.readSettings(file);
  if (r.error) { console.log('Note: could not check ' + fwd(file) + ' for old flow hooks (' + r.error + ')'); return 0; }
  const old = fwd(path.join(os.homedir(), '.claude', 'hooks')).toLowerCase() + '/flow-';
  const n = U.strip(r.s, (cmd) => fwd(cmd).toLowerCase().includes(old) && U.OURS.test(cmd));
  if (n) U.save(file, r.s, r.raw);
  return n;
}

/** The home's config, read before anything is written: a broken one stops the install with nothing changed. Null when there is none yet. */
function readConfig(dir) {
  const cfg = path.join(dir, 'agentio.config.json');
  if (!fs.existsSync(cfg)) return null;
  const raw = fs.readFileSync(cfg, 'utf8');
  let c; try { c = JSON.parse(raw.replace(/^\uFEFF/, '')); } catch (e) { die(fwd(cfg) + ' is not valid JSON (' + e.message + '). Nothing was changed. Fix it first.'); }
  if (!c || typeof c !== 'object' || Array.isArray(c)) die(fwd(cfg) + ' is not a JSON object. Nothing was changed. Fix it first.');
  return { raw, c };
}
/** A home is a repo install plus the "home": true marker, an empty projects/ folder, and projects/ kept out of the home's git.
 *  The marker is added as one line so the rest of the file keeps its bytes. */
function markHome(dir) {
  const cfg = path.join(dir, 'agentio.config.json'); const { raw, c } = readConfig(dir);
  if (c.home !== true) fs.writeFileSync(cfg, 'home' in c ? JSON.stringify(Object.assign(c, { home: true }), null, 2) + '\n' : raw.replace(/\{\s*/, (m) => '{\n  "home": true' + (Object.keys(c).length ? ',\n  ' : '\n')));
  fs.mkdirSync(path.join(dir, 'projects'), { recursive: true });
  if (!fs.existsSync(path.join(dir, 'projects', '.gitkeep'))) fs.writeFileSync(path.join(dir, 'projects', '.gitkeep'), '');
  // Each project has its own remote: the home's git must not pick them up. Missing lines are appended; existing ones stay.
  const gi = path.join(dir, '.gitignore'); const old = fs.existsSync(gi) ? fs.readFileSync(gi, 'utf8') : '';
  const missing = HOME_IGNORE.filter((l) => !old.split(/\r?\n/).includes(l));
  if (missing.length) fs.writeFileSync(gi, old + (old && !/\n$/.test(old) ? '\n' : '') + missing.join('\n') + '\n');
}
const HOME_IGNORE = ['projects/*', '!projects/.gitkeep'];
function listRel(dir, skip, rel, acc) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip && skip(e.name)) continue;
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) listRel(path.join(dir, e.name), skip, r, acc); else acc.push(r);
  }
  return acc;
}
/** Lists every file of <dir>/.claude/ that is missing, different or extra against the kit sources. LESSONS.md is edited in place, so only its presence counts. */
function checkHome(dir, notes, home) {
  if (home === undefined) home = true;
  const c = path.join(dir, '.claude'); const problems = [];
  for (const p of KIT_PARTS) {
    const to = path.join(c, p.to); const shown = (f) => '.claude/' + fwd(p.to) + '/' + f;
    const src = listRel(p.from, p.skip, '', []);
    for (const f of src) {
      const dst = path.join(to, f);
      if (!fs.existsSync(dst)) problems.push('missing  ' + shown(f));
      else if (!(p.to === path.join('skills', 'flow') && f === 'LESSONS.md') && !fs.readFileSync(dst).equals(fs.readFileSync(path.join(p.from, f)))) problems.push('differs  ' + shown(f));
    }
    // Extra files: the hooks folder may hold the user's own hooks, so only ours count there; the vendor folder is checked on its own.
    // Two parts can fill one folder (hooks/): its extras are counted once, against the files of both.
    if (KIT_PARTS.find((q) => q.to === p.to) !== p) continue;
    const all = KIT_PARTS.filter((q) => q.to === p.to).flatMap((q) => listRel(q.from, q.skip, '', []));
    const ours = p.to === 'hooks' ? (f) => /^(flow-[^/]*|agentio-[^/]*|independence\.js)$/.test(f) : (f) => !(p.to === path.join('skills', 'flow') && /^vendor(\/|$)/.test(f));
    for (const f of listRel(to, null, '', [])) if (ours(f) && !all.includes(f)) problems.push('extra    ' + shown(f));
  }
  // The guides and the roles: each file as a home install writes it. Extra files inside a guide's own folder count; the user's own
  // skills and agents beside them do not.
  const owned = {};
  for (const [set, want] of Object.entries(managedOutputs(dir, home))) {
    const { ours, kept } = classify(dir, set, want); const S = SETS[set]; owned[set] = ours;
    for (const [rel, data] of Object.entries(want)) {
      if (!ours.includes(S.name(rel))) continue;
      const dst = path.join(c, S.base, rel);
      if (!fs.existsSync(dst)) problems.push('missing  .claude/' + S.base + '/' + rel);
      else if (!fs.readFileSync(dst).equals(data)) problems.push('differs  .claude/' + S.base + '/' + rel);
    }
    if (set === 'guides') for (const n of ours) for (const f of listRel(path.join(c, 'skills', n), null, '', [])) if (!(n + '/' + f in want)) problems.push('extra    .claude/skills/' + n + '/' + f);
    notes.push(...kept.map(S.kept));
  }
  const mf = path.join(c, MANIFEST);
  if (!fs.existsSync(mf)) problems.push('missing  .claude/' + MANIFEST); else if (fs.readFileSync(mf, 'utf8') !== manifestText(owned)) problems.push('differs  .claude/' + MANIFEST);
  // The copy alone does nothing: the hooks must be wired (or the cloud setup script present) and the config must say "home".
  const cfg = U.readSettings(path.join(dir, 'agentio.config.json'));
  if (home && (cfg.error || !cfg.s || cfg.s.home !== true)) problems.push('marker   agentio.config.json has no "home": true');
  // Weaker settings count as drift too: a narrower matcher, a shorter timeout, disableAllHooks (also in settings.local.json).
  const want = U.wanted(REPO_HOOKS_DIR); const cloud = fs.existsSync(path.join(c, 'agentio-cloud-setup.sh'));
  for (const [f, hooks] of [['settings.json', !cloud], ['settings.local.json', false]]) {
    const rs = U.readSettings(path.join(c, f));
    if (rs.error) problems.push('settings ' + rs.error); else problems.push(...U.problems(rs.s, '.claude/' + f, want, hooks));
  }
  return problems;
}

/** The text Claude Code loads in every session of <dir>: the name and description of every skill and agent installed under
 *  .claude/ (the user's own too), and what flow-turn says on a prompt when no flow is open (its hooks path left out). */
function alwaysLoaded(dir) {
  const c = path.join(dir, '.claude'); const meta = (f) => { try { const m = G.parse(fs.readFileSync(f, 'utf8')).meta; return (m.name || '').length + (m.description || '').length; } catch (e) { return 0; } };
  const list = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return []; } };
  const skills = list(path.join(c, 'skills')).filter((e) => e.isDirectory()).reduce((n, e) => n + meta(path.join(c, 'skills', e.name, 'SKILL.md')), 0);
  const agents = list(path.join(c, 'agents')).filter((e) => e.isFile() && e.name.endsWith('.md')).reduce((n, e) => n + meta(path.join(c, 'agents', e.name)), 0);
  return { skills, agents, turn: noFlowText(path.join(c, 'hooks')).length, get total() { return this.skills + this.agents + this.turn; } };
}
/** What flow-turn.js in hooksDir adds to a prompt when no flow is open, run on an empty folder with an empty home. */
function noFlowText(hooksDir) {
  const turn = path.join(hooksDir, 'flow-turn.js'); if (!fs.existsSync(turn)) return '';
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'agentio-budget-')); const env = Object.assign({}, process.env, { CLAUDE_PROJECT_DIR: d, HOME: d, USERPROFILE: d }); delete env.FLOW_HOOK;
  const r = require('child_process').spawnSync(process.execPath, [turn], { input: JSON.stringify({ cwd: d, hook_event_name: 'UserPromptSubmit', session_id: 'budget', prompt: 'hello' }), encoding: 'utf8', env });
  fs.rmSync(d, { recursive: true, force: true });
  return String(r.stdout || '').split(fwd(hooksDir)).join('').split(hooksDir).join('');
}
/** One line: the always-loaded total against contextBudget.alwaysLoadedTotalChars of the target's config. Never a failure: the
 *  user's own skills and agents count too, and they are theirs to keep. */
function budgetLine(dir) {
  const a = alwaysLoaded(dir); const cfg = readConfig(dir); const b = cfg && cfg.c.contextBudget && cfg.c.contextBudget.alwaysLoadedTotalChars;
  const parts = ' (skills ' + a.skills + ', agents ' + a.agents + ', flow-turn ' + a.turn + ')';
  if (!Number.isInteger(b)) return 'Always-loaded text: ' + a.total + ' characters' + parts + '; no contextBudget.alwaysLoadedTotalChars in agentio.config.json.';
  return (a.total > b ? 'Warning: always-loaded text is over its budget: ' : 'Always-loaded text: ') + a.total + ' of ' + b + ' characters' + parts + (a.total > b ? '. Your own skills or agents may push it over; trim descriptions or raise contextBudget.alwaysLoadedTotalChars.' : '.');
}
/** What the guides become under <target>/.claude/skills/: { 'guide/path': Buffer }. A repo: every .md filled in with that repo's config
 *  (keys the config lacks but the example has show as "not set"). A home: bytes as they are, plus one header line in each SKILL.md. */
function guideOutputs(repo, home) {
  const out = {}; const example = JSON.parse(fs.readFileSync(path.join(__dirname, 'agentio.config.example.json'), 'utf8'));
  const cfg = home ? null : (readConfig(repo) || { c: example }).c;
  for (const g of G.listGuides()) {
    if (G.reservedNames().includes(g.name)) die('Guide ' + g.name + ' has the name of a skill of the kit (flow, flow-chat or a folder under workflow/skills). Rename the guide. Nothing was changed.');
    for (const f of G.guideFiles(g)) {
      const bytes = fs.readFileSync(path.join(g.dir, f)); const rel = g.name + '/' + f;
      if (!/\.md$/.test(f)) { out[rel] = bytes; continue; }
      let text;
      try { text = home ? (f === 'SKILL.md' ? G.homeCopy(bytes.toString('utf8')) : bytes.toString('utf8')) : G.repoCopy(bytes.toString('utf8'), cfg, example); }
      catch (e) { die('Guide ' + rel + ': ' + e.message + '. Nothing was changed.'); }
      out[rel] = Buffer.from(text, 'utf8');
    }
  }
  return out;
}
/** What the roles become under <target>/.claude/agents/: { '<name>.md': Buffer }. A repo: the project block filled in with its config.
 *  A home: bytes as they are; a role with {{config.*}} values also gets one header line saying where they come from. */
function agentOutputs(repo, home) {
  const out = {}; const example = JSON.parse(fs.readFileSync(path.join(__dirname, 'agentio.config.example.json'), 'utf8'));
  const cfg = home ? null : (readConfig(repo) || { c: example }).c;
  for (const f of fs.readdirSync(ROLES).filter((n) => n.endsWith('.md')).sort()) {
    const text = fs.readFileSync(path.join(ROLES, f), 'utf8');
    try { out[f] = Buffer.from(home ? (G.tokens(text).length ? G.homeCopy(text, G.HOME_HEADER.replace('guide', 'role')) : text) : G.repoCopy(text, cfg, example), 'utf8'); }
    catch (e) { die('Role ' + f + ': ' + e.message + '. Nothing was changed.'); }
  }
  return out;
}
const managedOutputs = (repo, home) => ({ guides: guideOutputs(repo, home), agents: agentOutputs(repo, home) });
/** Items THIS installer owns by name under .claude/: a guide is a folder in skills/, a role is one file in agents/. Recorded in the
 *  manifest, written only when it changes. The user's own skills and agents are never touched. */
const MANIFEST = 'agentio-installed.json';
const SETS = {
  guides: { base: 'skills', name: (rel) => rel.split('/')[0], spot: (n) => n, probe: (n) => n + '/SKILL.md', kept: (k) => 'kept your own skill `' + k.n + '`' + (k.via ? ' (' + k.via + ' has that name)' : '') + '; our guide was not installed' },
  agents: { base: 'agents', name: (rel) => rel.replace(/\.md$/, ''), spot: (n) => n + '.md', probe: (n) => n + '.md', kept: (k) => 'kept your own agent `' + k.n + '`' + (k.via ? ' (' + k.via + ' has that name)' : '') + '; our role was not installed' },
};
/** Claude Code loads a skill or an agent by the `name:` in its frontmatter, not by its file name. The user's own files under
 *  another file name that declare one of our names: { name: 'their file' }. Ours never count (their file name is ours). */
function declared(repo, set, names) {
  const S = SETS[set]; const base = path.join(repo, '.claude', S.base); const out = {}; let entries = [];
  try { entries = fs.readdirSync(base, { withFileTypes: true }); } catch (e) { return out; }
  for (const e of entries) {
    const file = set === 'agents' ? (e.isFile() && e.name.endsWith('.md') ? e.name : null) : (e.isDirectory() ? e.name + '/SKILL.md' : null);
    if (!file || names.includes(S.name(file))) continue;
    let n = null; try { n = G.parse(fs.readFileSync(path.join(base, file), 'utf8')).meta.name; } catch (err) { /* unreadable: not a name */ }
    if (n && names.includes(n) && !out[n]) out[n] = '.claude/' + S.base + '/' + file;
  }
  return out;
}
function readManifest(repo) {
  let j = {}; try { j = JSON.parse(fs.readFileSync(path.join(repo, '.claude', MANIFEST), 'utf8')) || {}; } catch (e) { /* none yet */ }
  return { guides: Array.isArray(j.guides) ? j.guides : [], agents: Array.isArray(j.agents) ? j.agents : [] };
}
const manifestText = (owned) => JSON.stringify({ _help: 'Guide skills and team agents installed by Agentio (node install.js). Other folders in .claude/skills/ and files in .claude/agents/ are yours and are never touched.', guides: (owned.guides || []).slice().sort(), agents: (owned.agents || []).slice().sort() }, null, 2) + '\n';
/** Which items may be written: ours when not there yet, in the manifest, or already holding exactly what we would write.
 *  Anything else is the user's own with the same name: kept, never changed. Returns { ours: [names], kept: [names] }. */
function classify(repo, set, outputs) {
  const S = SETS[set]; const listed = readManifest(repo)[set]; const ours = []; const kept = [];
  const names = Array.from(new Set(Object.keys(outputs).map(S.name))); const theirs = declared(repo, set, names);
  for (const n of names) {
    const base = path.join(repo, '.claude', S.base); const probe = path.join(base, S.probe(n));
    if (theirs[n]) kept.push({ n, via: theirs[n], drop: listed.includes(n) }); // the user's own file declares this name: theirs wins
    else if (!fs.existsSync(path.join(base, S.spot(n))) || listed.includes(n) || (fs.existsSync(probe) && fs.statSync(probe).isFile() && fs.readFileSync(probe).equals(outputs[S.probe(n)]))) ours.push(n); else kept.push({ n });
  }
  return { ours, kept };
}
/** Writes what is ours of each set, then the manifest. Returns { set: [kept names] }. */
function writeManaged(repo, outs) {
  const owned = {}; const kept = {};
  for (const [set, outputs] of Object.entries(outs)) {
    const S = SETS[set]; const c = classify(repo, set, outputs); owned[set] = c.ours; kept[set] = c.kept;
    // Our earlier copy of a name the user's own file now declares would load twice: it goes (it is ours, by the manifest).
    for (const k of c.kept) if (k.drop) fs.rmSync(path.join(repo, '.claude', S.base, S.spot(k.n)), { recursive: true, force: true });
    for (const [rel, data] of Object.entries(outputs)) {
      if (!c.ours.includes(S.name(rel))) continue;
      const dst = path.join(repo, '.claude', S.base, rel); fs.mkdirSync(path.dirname(dst), { recursive: true });
      if (!fs.existsSync(dst) || !fs.readFileSync(dst).equals(data)) fs.writeFileSync(dst, data);
    }
  }
  const mf = path.join(repo, '.claude', MANIFEST); const text = manifestText(owned);
  if (!fs.existsSync(mf) || fs.readFileSync(mf, 'utf8') !== text) fs.writeFileSync(mf, text);
  return kept;
}

function installRepo(repo, cloud, home) {
  const rs = cloud ? null : readRepoSettings(repo); // checked before anything is copied
  if (home) readConfig(repo); // so is the home's config
  const outs = managedOutputs(repo, home); // and the guides and roles: a bad config or a bad token stops the install before the first copy
  const madeConfig = copyKit(repo);
  const kept = writeManaged(repo, outs);
  if (home) markHome(repo);
  const count = (set) => Array.from(new Set(Object.keys(outs[set]).map(SETS[set].name))).length - kept[set].length;
  const lines = kept.guides.map(SETS.guides.kept).concat(kept.agents.map(SETS.agents.kept), ['Installed into ' + fwd(repo) + '/.claude/ (hooks, skill, vendor, ' + count('guides') + ' guides as skills, ' + count('agents') + ' roles as agents).', madeConfig ? 'Created agentio.config.json: fill in your commands.' : 'Kept your agentio.config.json.']);
  if (home) lines.push('Home repo: open Claude Code in ' + fwd(repo) + ' and put projects in projects/<name>/ (git clone <url> projects/<name>).');
  if (cloud) {
    const sh = path.join(repo, '.claude', 'agentio-cloud-setup.sh');
    fs.writeFileSync(sh, '#!/bin/sh\n# Agentio cloud setup. Cloud sessions ignore hooks in a repo\'s settings.json, so this adds them to the user settings,\n# pointing at this repo copy. Run it from the cloud environment\'s setup step. Safe to run again.\nset -e\nHERE="$(cd "$(dirname "$0")" && pwd)"\nexec node "$HERE/hooks/agentio-user-hooks.js"\n', { mode: 0o755 });
    fs.chmodSync(sh, 0o755);
    lines.push('No hooks were added to the repo settings.', 'Cloud setup: add this one line to the environment\'s setup script (run from the repo root):', '  sh .claude/agentio-cloud-setup.sh');
  } else {
    U.put(rs.s, U.wanted(REPO_HOOKS_DIR));
    lines.push(U.save(rs.file, rs.s, rs.raw) ? 'Hooks added to .claude/settings.json (first original kept as settings.json.before-agentio).' : 'Hooks already in .claude/settings.json.');
    for (const f of ['settings.json', 'settings.local.json']) {
      const r = U.readSettings(path.join(repo, '.claude', f));
      if (!r.error && r.s.disableAllHooks === true) lines.push('NOT FIXED: .claude/' + f + ' has "disableAllHooks": true, so no hook runs. You set it; delete that line by hand to turn the hooks on.');
    }
    const n = removeOldGlobal();
    if (n) lines.push('Removed ' + n + ' old flow hook(s) from ~/.claude/settings.json so nothing fires twice. Old files in ~/.claude were left in place.');
    lines.push('Commit .claude/ and agentio.config.json with your code. Restart Claude Code.');
  }
  console.log(lines.join('\n'));
}
function removeRepo(repo) {
  const r = readRepoSettings(repo);
  if (r.raw === null) { console.log('No .claude/settings.json in ' + fwd(repo) + ': nothing to remove.'); return; }
  const n = U.strip(r.s, (cmd) => U.OURS.test(cmd));
  U.save(r.file, r.s, r.raw);
  console.log('Removed ' + n + ' Agentio hook(s) from .claude/settings.json. Files were left in place.');
}

// ---- chat pack: a .skill is a ZIP with one top folder. Written by hand (store or deflate), no dependency. ----
const CRC_TABLE = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
/** entries: [{ name (forward slashes), data (Buffer) }] -> ZIP Buffer. Fixed time stamp so the same input gives the same bytes. */
function zip(entries) {
  const DOS_TIME = 0, DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01
  const parts = []; const central = []; let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8'); const packed = zlib.deflateRawSync(data); const useDeflate = packed.length < data.length;
    const body = useDeflate ? packed : data; const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(useDeflate ? 8 : 0, 8);
    lh.writeUInt16LE(DOS_TIME, 10); lh.writeUInt16LE(DOS_DATE, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(useDeflate ? 8 : 0, 10);
    ch.writeUInt16LE(DOS_TIME, 12); ch.writeUInt16LE(DOS_DATE, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(offset, 42);
    parts.push(lh, nameBuf, body); central.push(ch, nameBuf);
    offset += 30 + nameBuf.length + body.length;
  }
  const cd = Buffer.concat(central); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat(parts.concat([cd, end]));
}
function listFiles(dir, prefix, acc) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (e.isDirectory()) listFiles(path.join(dir, e.name), prefix + e.name + '/', acc); else acc.push({ name: prefix + e.name, data: fs.readFileSync(path.join(dir, e.name)) });
  }
  return acc;
}
const CHAT_SHARED = ['build-page.js', 'plan-page.js', 'page-template.html', 'plan-template.html'];
function buildChat(out) {
  if (!out) die('Give the folder to write the chat pack to.\n\n' + USAGE);
  const dir = path.resolve(out); fs.mkdirSync(dir, { recursive: true });
  const rules = fs.readFileSync(path.join(__dirname, 'chat-pack', 'PROJECT-RULES.template.md'));
  const entries = listFiles(path.join(KIT, 'skills', 'flow-chat'), 'flow-chat/', []).filter((e) => e.name !== 'flow-chat/PROJECT-RULES.template.md');
  // The page builder and its templates are the flow skill's own files, taken here so the chat can never keep an older copy.
  for (const f of CHAT_SHARED) entries.push({ name: 'flow-chat/' + f, data: fs.readFileSync(path.join(KIT, 'skills', 'flow', f)) });
  // The model table, so a ticket with no model on the chat's plan page falls back to it as in a repo.
  for (const f of ['lib.js', 'models.json']) entries.push({ name: 'flow-chat/team/' + f, data: fs.readFileSync(path.join(__dirname, 'team', f)) });
  entries.push({ name: 'flow-chat/PROJECT-RULES.template.md', data: rules });
  fs.writeFileSync(path.join(dir, 'flow-chat.skill'), zip(entries));
  fs.writeFileSync(path.join(dir, 'PROJECT-RULES.template.md'), rules);
  console.log('Chat pack in ' + fwd(dir) + ':\n  flow-chat.skill              add it as a skill in the Claude app\n  PROJECT-RULES.template.md    fill it in once per project and paste it into the chat or project instructions');
}

const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--')); const pos = args.filter((a) => !a.startsWith('--'));
const known = ['--cloud', '--chat', '--remove', '--print', '--help', '--home', '--check'];
if (flags.some((f) => !known.includes(f))) die('Unknown option: ' + flags.find((f) => !known.includes(f)) + '\n\n' + USAGE);
// One mode per run. A mixed line (--check --remove) would run the first mode the code tests, which may not be the one meant.
const modes = flags.filter((f) => ['--remove', '--print', '--chat', '--check', '--help'].includes(f)); const target = flags.filter((f) => f === '--home' || f === '--cloud');
if (modes.length > 1 || (modes.length && target.length && !(modes[0] === '--check' && target.length === 1 && target[0] === '--home')))
  die('These options cannot be combined: ' + flags.join(' ') + '. Nothing was changed.\n\n' + USAGE);
if (!args.length || flags.includes('--help')) console.log(USAGE);
else if (flags.includes('--print')) console.log(JSON.stringify({ hooks: Object.fromEntries(Object.entries(U.wanted(REPO_HOOKS_DIR)).map(([k, v]) => [k, [v]])) }, null, 2));
else if (flags.includes('--chat')) buildChat(pos[0]);
else if (flags.includes('--remove')) removeRepo(repoArg(pos[0]));
else if (flags.includes('--check')) {
  const home = flags.includes('--home'); const dir = repoArg(home ? pos[0] || __dirname : pos[0]); const notes = []; const problems = checkHome(dir, notes, home);
  console.log(budgetLine(dir)); // a warning at most, never the reason for exit 1
  // Each line says its own fix: --home repairs files, hooks, matchers and timeouts; a disableAllHooks is the user's to remove by hand.
  const byHand = problems.every((p) => /^disable/.test(p));
  const fix = 'node install.js ' + (home ? '--home' + (pos[0] ? ' ' + pos[0] : '') : pos[0]);
  if (problems.length) die((byHand ? 'The hooks are switched off in ' + fwd(dir) + '/.claude/ (' + fix + ' does not change that):' : 'The kit in ' + fwd(dir) + '/.claude/ is not as installed. Run: ' + fix + ' (fixes everything below except a disableAllHooks):') + '\n  ' + problems.join('\n  '));
  console.log(notes.concat('The kit copy in ' + fwd(dir) + '/.claude/ matches the sources.').join('\n'));
} else if (flags.includes('--home')) installRepo(repoArg(pos[0] || __dirname), flags.includes('--cloud'), true);
else installRepo(repoArg(pos[0]), flags.includes('--cloud'));
