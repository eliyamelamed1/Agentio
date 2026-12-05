#!/usr/bin/env node
'use strict';
// Project packs: a home's projects/<name>/.claude/skills/* and .claude/agents/*.md, COPIED into the home's own .claude/ under a
// prefixed name (<name>-<skill>, <name>-<agent>), and each project's settings.json hooks merged into the home's
// .claude/settings.local.json (or, for a cloud session, the user settings), tagged so only our entries are ever replaced.
// Why: from a session opened at the home, a project's nested skills and CLAUDE.md load only after a file there is touched, its
// agents are not documented to load, and its settings.json hooks never run (docs/decisions/0017-project-packs.md).
//   node agentio-packs.js --user [home]   the cloud setup step: install the packs, project hooks into ~/.claude/settings.json
// install.js --home, --home --check and --remove load it as a module. It never writes into a project folder.
// Offline, no dependencies, Node 18+.
const fs = require('fs'); const os = require('os'); const path = require('path'); const crypto = require('crypto'); const cp = require('child_process');
const U = require('./agentio-user-hooks'); const PL = require('./agentio-packs-lib');
const { NAME, MANIFEST, TAGGED, fwd, readManifest, spot, hookCommand, stripOurs, taggedKeys, addendumRole, safeRel } = PL;
const DESC_MAX = 1024; // Claude Code's limit for a skill's description; a longer one is not prefixed
const KIT_SKILLS = ['flow', 'flow-chat', 'factory', 'weekly-check', 'evals']; // installed by the kit under these names
const SKIP_DIRS = new Set(['.git', 'node_modules']);
const EXCLUDE_START = '# >>> agentio project packs (node install.js --home writes this block; do not edit)'; const EXCLUDE_END = '# <<< agentio project packs';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const readJson = PL.readJson;
const list = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)); } catch (e) { return []; } };
const isLink = (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch (e) { return false; } };
/** Every file under dir (relative, "/"), never through a symlink: a link (file or folder) goes to links, unfollowed, so no loop. */
function files(dir, rel, acc, links) {
  for (const e of list(path.join(dir, rel))) {
    if (SKIP_DIRS.has(e.name)) continue; const r = rel ? rel + '/' + e.name : e.name; const p = path.join(dir, r);
    let st; try { st = fs.lstatSync(p); } catch (err) { continue; }
    if (st.isSymbolicLink()) { if (links) links.push(r); } else if (st.isDirectory()) files(dir, r, acc, links); else if (st.isFile()) acc.push(r);
  } return acc;
}

/** The project folders that may carry a pack: projects/<name>/ with a name usable as a prefix. Others: one note each. */
function projectNames(home) {
  const out = []; const notes = [];
  for (const e of list(path.join(home, 'projects'))) {
    let dir = false; try { dir = fs.statSync(path.join(home, 'projects', e.name)).isDirectory(); } catch (err) { /* broken link */ }
    if (!dir || /^home$/i.test(e.name) || e.name.startsWith('.')) continue;
    if (!NAME.test(e.name)) { if (hasPack(home, e.name)) notes.push('projects/' + e.name + ': not installed as a pack (a pack prefix is lower-case letters, digits and single hyphens). Rename the folder to install it.'); continue; }
    out.push(e.name);
  } return { names: out, notes };
}
const hasPack = (home, p) => list(path.join(home, 'projects', p, '.claude', 'skills')).length + list(path.join(home, 'projects', p, '.claude', 'agents')).length > 0 || fs.existsSync(path.join(home, 'projects', p, '.claude', 'settings.json'));

/** The description of a frontmatter block, one line: plain, quoted, or a folded/literal block. { value, start, end } (line indexes). */
function descLines(lines) {
  for (let i = 0; i < lines.length; i++) {
    const m = /^description:\s*(.*)$/.exec(lines[i]); if (!m) continue;
    let v = m[1].trim(); let end = i + 1;
    if (/^[>|][+-]?$/.test(v)) { const body = []; while (end < lines.length && (/^\s+\S/.test(lines[end]) || lines[end].trim() === '')) body.push(lines[end++].trim()); v = body.filter(Boolean).join(' '); }
    else if (v.startsWith('"')) { try { v = JSON.parse(v); } catch (e) { v = v.replace(/^"|"$/g, ''); } }
    else if (v.startsWith("'")) v = v.replace(/^'|'$/g, '').replace(/''/g, "'");
    return { value: v, start: i, end };
  } return null;
}
/** The text with `name:` set to the prefixed name and the description prefixed "[<project>] ". An addendum always says what it adds to:
 *  a project skill named like a kit guide "Read with <guide> when working in projects/<project>.", a project agent named like a kit role
 *  "<project> additions to <role>; read the kit role first." Returns { text, note }. */
function rewrite(text, p, target, guide, role) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/.exec(text);
  const nl = /\r\n/.test(text) ? '\r\n' : '\n';
  const lines = m ? m[1].split(/\r?\n/) : []; const body = m ? text.slice(m[0].length) : text; let note = null;
  const ni = lines.findIndex((l) => /^name:/.test(l));
  if (ni >= 0) lines[ni] = 'name: ' + target; else lines.unshift('name: ' + target);
  const d = descLines(lines); const orig = d ? d.value : '';
  let desc = null;
  if (guide || role) {
    const head = '[' + p + '] ' + (guide ? 'Read with ' + guide + ' when working in projects/' + p + '.' : p + ' additions to ' + role + '; read the kit role first.');
    desc = orig ? head + ' ' + orig : head;
    if (desc.length > DESC_MAX) { desc = desc.slice(0, DESC_MAX - 1) + '…'; note = target + ': description cut to ' + DESC_MAX + ' characters'; }
  } else if (d) {
    if (('[' + p + '] ' + orig).length <= DESC_MAX) desc = '[' + p + '] ' + orig; else { desc = orig; note = target + ': description kept without the [' + p + '] prefix (it would pass ' + DESC_MAX + ' characters)'; }
  }
  if (desc !== null) { const line = 'description: ' + JSON.stringify(desc); if (d) lines.splice(d.start, d.end - d.start, line); else lines.splice(ni >= 0 ? ni + 1 : 1, 0, line); }
  return { text: '---' + nl + lines.join(nl) + nl + '---' + nl + body, note };
}

/** What the kit itself owns in .claude/: the names a pack item may not take. Read from the kit's manifest (agentio-installed.json). */
function kitNames(home) {
  const k = readJson(path.join(home, '.claude', 'agentio-installed.json')) || {};
  const arr = (x) => (Array.isArray(x) ? x : []);
  return { guides: arr(k.guides), skills: KIT_SKILLS.concat(arr(k.guides), arr(k.vendor)), agents: arr(k.agents) };
}
/** The project files a hook command runs (relative, "/"): its path words, with "$CLAUDE_PROJECT_DIR" (any spelling) read as the project
 *  folder and --require=x / -r x read as x, plus one level of the relative require()/import of each script found. */
function scriptsOf(dir, cmd) {
  const out = []; const add = (r) => { if (safeRel(r) && !out.includes(r)) { try { if (fs.lstatSync(path.join(dir, r)).isFile()) out.push(r); } catch (e) { /* not a file */ } } };
  const text = String(cmd).replace(/\$\{CLAUDE_PROJECT_DIR(:?[-=+?][^}]*)?\}|\$CLAUDE_PROJECT_DIR\b/g, '.').replace(/["']/g, '');
  for (const w of text.split(/[\s;|&<>()]+/)) { const v = w.replace(/^--?[A-Za-z][\w-]*=/, ''); if (/[\/.]/.test(v) && !/^-/.test(v)) add(fwd(path.posix.normalize(fwd(v)))); }
  for (const s of out.slice()) {
    if (!/\.(c|m)?(j|t)s$/.test(s)) continue; let src = ''; try { src = fs.readFileSync(path.join(dir, s), 'utf8'); } catch (e) { continue; }
    for (const m of src.matchAll(/(?:require\s*\(\s*|import\s*\(\s*|\bfrom\s*|^\s*import\s*)['"](\.{1,2}\/[^'"]+)['"]/gm)) {
      const base = fwd(path.posix.normalize(path.posix.join(path.posix.dirname(s), m[1])));
      const hit = ['', '.js', '.mjs', '.cjs', '.ts', '/index.js'].map((e) => base + e).find((r) => safeRel(r) && fs.existsSync(path.join(dir, r)) && fs.lstatSync(path.join(dir, r)).isFile());
      if (hit && !out.includes(hit)) out.push(hit);
    }
  }
  return out;
}
/** The project's settings.json hooks as groups to merge: { event: [group] }. The kit's own launcher is left out (the home runs it already). */
function projectHooks(home, p, notes, user, hookFiles) {
  const file = path.join(home, 'projects', p, '.claude', 'settings.json'); if (!fs.existsSync(file)) return {};
  const s = readJson(file);
  if (!s || typeof s !== 'object') { notes.push('projects/' + p + '/.claude/settings.json is not valid JSON: its hooks were not merged.'); return {}; }
  const out = {}; let kit = 0; let other = 0;
  for (const [ev, groups] of Object.entries(s.hooks && typeof s.hooks === 'object' ? s.hooks : {})) {
    if (!Array.isArray(groups)) continue;
    for (const g of groups) {
      if (!g || !Array.isArray(g.hooks)) continue;
      const hooks = [];
      for (const h of g.hooks) {
        if (!h || h.type !== 'command' || typeof h.command !== 'string') { other++; continue; }
        if (U.OURS.test(h.command)) { kit++; continue; }
        hooks.push(Object.assign(ev === 'PreToolUse' ? { onFailure: 'block' } : {}, h, { command: hookCommand(p, h.command, user) })); // a PreToolUse that cannot run blocks
        for (const r of scriptsOf(path.join(home, 'projects', p), h.command)) if (!hookFiles.includes(r)) hookFiles.push(r); // locked during a flow
      }
      if (hooks.length) (out[ev] = out[ev] || []).push(Object.assign(g.matcher !== undefined ? { matcher: g.matcher } : {}, { hooks }));
    }
  }
  if (kit) notes.push('projects/' + p + ': its ' + kit + ' Agentio launcher hook(s) were not merged (the home runs the kit already).');
  if (other) notes.push('projects/' + p + ': ' + other + ' hook(s) that are not "type": "command" were not merged (no command to run from the project folder).');
  return out;
}

/** Everything a pack install would place: { files: { 'skills/<t>/<f>' | 'agents/<t>.md': Buffer }, projects: { p: { skills, agents, hooks } },
 *  hooks: { event: [group] }, notes }. Nothing is written. */
function plan(home, user) {
  const { names, notes } = projectNames(home); const kit = kitNames(home); const mf = readManifest(home);
  const files_ = {}; const projects = {}; const hooks = {}; const owner = {};
  const take = (kind, target, p, src) => {
    const taken = kind === 'skills' ? kit.skills : kit.agents; const spot = path.join(home, '.claude', kind, kind === 'skills' ? target : target + '.md');
    if (taken.includes(target)) { notes.push('projects/' + p + ': ' + src + ' not installed: `' + target + '` is a name of the kit.'); return false; }
    if (owner[kind + target]) { notes.push('projects/' + p + ': ' + src + ' not installed: `' + target + '` is taken by projects/' + owner[kind + target] + '.'); return false; }
    if (fs.existsSync(spot) && !mf[kind].includes(target)) { notes.push('projects/' + p + ': ' + src + ' not installed: kept your own .claude/' + kind + '/' + path.basename(spot) + '.'); return false; }
    owner[kind + target] = p; return true;
  };
  for (const p of names) {
    const base = path.join(home, 'projects', p, '.claude'); const mine = { skills: [], agents: [], addenda: {}, hooks: 0, hookFiles: [] };
    const skip = (r) => notes.push('projects/' + p + ': symlink .claude/' + r + ' skipped (a pack copies real files only).');
    if (isLink(base)) { skip(''); continue; }
    for (const k of ['skills', 'agents']) if (isLink(path.join(base, k))) skip(k);
    for (const e of isLink(path.join(base, 'skills')) ? [] : list(path.join(base, 'skills'))) {
      const dir = path.join(base, 'skills', e.name); if (e.isSymbolicLink()) { skip('skills/' + e.name); continue; }
      if (!fs.existsSync(path.join(dir, 'SKILL.md')) || !NAME.test(e.name)) continue;
      const target = p + '-' + e.name; if (!take('skills', target, p, '.claude/skills/' + e.name)) continue;
      const guide = kit.guides.includes(e.name) ? e.name : null;
      const links = []; const own = files(dir, '', [], links); links.forEach((l) => skip('skills/' + e.name + '/' + l));
      if (!own.includes('SKILL.md')) continue;
      for (const f of own) {
        let data = fs.readFileSync(path.join(dir, f));
        if (f === 'SKILL.md') { const r = rewrite(data.toString('utf8'), p, target, guide); if (r.note) notes.push('projects/' + p + ': ' + r.note + '.'); data = Buffer.from(r.text, 'utf8'); }
        files_['skills/' + target + '/' + f] = data;
      }
      mine.skills.push(target); if (guide) mine.addenda[target] = e.name;
    }
    for (const e of isLink(path.join(base, 'agents')) ? [] : list(path.join(base, 'agents'))) {
      const n = e.name.replace(/\.md$/, ''); if (!e.name.endsWith('.md') || !NAME.test(n)) continue;
      if (e.isSymbolicLink()) { skip('agents/' + e.name); continue; }
      const isFile = e.isFile();
      const target = p + '-' + n; if (!isFile || !take('agents', target, p, '.claude/agents/' + e.name)) continue;
      const role = kit.agents.includes(n) ? n : null; // an addendum of a kit role: installed beside it, never instead of it
      const r = rewrite(fs.readFileSync(path.join(base, 'agents', e.name), 'utf8'), p, target, null, role); if (r.note) notes.push('projects/' + p + ': ' + r.note + '.');
      files_['agents/' + target + '.md'] = Buffer.from(r.text, 'utf8'); mine.agents.push(target); if (role) mine.addenda[target] = role;
    }
    const h = projectHooks(home, p, notes, user, mine.hookFiles);
    for (const [ev, groups] of Object.entries(h)) { (hooks[ev] = hooks[ev] || []).push(...groups); mine.hooks += groups.reduce((n, g) => n + g.hooks.length, 0); }
    if (mine.skills.length || mine.agents.length || mine.hooks) projects[p] = mine;
  }
  return { files: files_, projects, hooks, notes };
}
const hashesOf = (fl) => Object.fromEntries(Object.keys(fl).sort().map((k) => [k, sha(fl[k])]));
const manifestText = (pl) => JSON.stringify({ _help: 'Project packs installed by Agentio (node install.js --home): copies of projects/<name>/.claude/skills and agents under a "<name>-" prefix, and how many of the project\'s hooks went into the settings. Edit the project\'s own files, then run the install again: these copies are replaced. Never committed (the home\'s .git/info/exclude lists them).', projects: Object.fromEntries(Object.keys(pl.projects).sort().map((p) => [p, pl.projects[p]])), hashes: hashesOf(pl.files) }, null, 2) + '\n';
const known = (pl, mf) => Array.from(new Set(Object.keys(pl.projects).concat(Object.keys(mf.projects)))); // projects whose tags are ours
const label = (home, f) => { const r = fwd(path.relative(home, f)); return r.startsWith('..') ? fwd(f) : r; };
const itemPath = (kind, n) => path.join(kind, kind === 'skills' ? n : n + '.md');

function mergeHooks(file, hooks, ours) {
  const r = U.readSettings(file); if (r.error) throw new Error(r.error);
  stripOurs(r.s, ours);
  for (const [ev, groups] of Object.entries(hooks)) { r.s.hooks = r.s.hooks || {}; r.s.hooks[ev] = (Array.isArray(r.s.hooks[ev]) ? r.s.hooks[ev] : []).concat(groups); }
  if (r.raw === null && !r.s.hooks) return false; // nothing to add, no file to make
  return U.save(file, r.s, r.raw, true);
}
const wantedKeys = (hooks, ours) => taggedKeys({ hooks }, ours);

/** The block in the home's git exclude file (never the committed .gitignore: the names would land in the home's history). */
function gitExclude(home, entries) {
  const g = (a) => cp.spawnSync('git', a, { cwd: home, encoding: 'utf8' });
  const r = g(['rev-parse', '--git-path', 'info/exclude']); if (r.status !== 0) return false;
  const top = g(['rev-parse', '--show-prefix']); const prefix = top.status === 0 ? top.stdout.trim() : '';
  const file = path.resolve(home, r.stdout.trim()); const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const re = new RegExp('\\n?' + EXCLUDE_START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\S]*?' + EXCLUDE_END + '\\n?');
  let text = old.replace(re, (m) => (m.startsWith('\n') && m.endsWith('\n') ? '\n' : ''));
  if (entries.length) text = text + (text && !text.endsWith('\n') ? '\n' : '') + [EXCLUDE_START].concat(entries.map((e) => '/' + prefix + e), EXCLUDE_END).join('\n') + '\n';
  if (text === old) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return true;
}
const excludeEntries = (pl, settingsLocal) => (Object.keys(pl.projects).length ? ['.claude/' + MANIFEST].concat(settingsLocal ? ['.claude/settings.local.json'] : [], Object.values(pl.projects).flatMap((x) => x.skills.map((n) => '.claude/skills/' + n + '/').concat(x.agents.map((n) => '.claude/agents/' + n + '.md')))) : []);

/** Settings file checks before anything is written: { error } or {}. */
function validate(settings) { if (!settings) return {}; const r = U.readSettings(settings); return r.error ? { error: r.error } : {}; }

/** Installs every pack. settings: the file the project hooks go to (null: none, e.g. a --cloud home on this machine). Returns lines. */
/** A symlink on the way to .claude/<rel>: noted once per run and skipped (true). Never written or deleted through. */
let linked = new Set();
function linkSkip(home, rel) { const l = PL.linkIn(home, rel); if (l) linked.add(l); return !!l; }
const linkLines = () => Array.from(linked).sort().map((l) => l + ' is a symlink: nothing was written or deleted through it. Look at where it leads, then remove it by hand.');
function install(home, settings) {
  linked = new Set();
  const c0 = path.join(home, '.claude'); const user = !!settings && fwd(path.resolve(settings)) !== fwd(path.resolve(c0, 'settings.local.json'));
  const pl = plan(home, user); const mf = readManifest(home); const c = path.join(home, '.claude'); const lines = []; const kept = [];
  // Ours by the manifest, no longer in any project: removed when untouched, kept (and no longer ours) when edited.
  for (const kind of ['skills', 'agents']) for (const n of mf[kind]) {
    if (Object.values(pl.projects).some((x) => x[kind].includes(n))) continue;
    const at = spot(home, kind, n); if (!at) { linkSkip(home, kind + '/' + (kind === 'skills' ? n : n + '.md')); continue; } if (!fs.existsSync(at)) continue;
    if (edited(home, kind, n, mf.hashes)) kept.push('.claude/' + fwd(itemPath(kind, n))); else fs.rmSync(at, { recursive: true, force: true });
  }
  for (const p of Object.keys(pl.projects)) for (const n of pl.projects[p].skills) { // a skill folder holds exactly the project's files
    const want = new Set(Object.keys(pl.files).filter((k) => k.startsWith('skills/' + n + '/')).map((k) => k.slice(('skills/' + n + '/').length)));
    const at = spot(home, 'skills', n); if (!at) continue;
    for (const f of files(at, '', [])) if (!want.has(f) && !PL.linkIn(home, 'skills/' + n + '/' + f)) fs.rmSync(path.join(at, f), { force: true });
  }
  for (const [rel, data] of Object.entries(pl.files)) { if (linkSkip(home, rel)) continue; const [kind, n] = rel.split('/'); if (!spot(home, kind, n.replace(/\.md$/, ''))) continue; const dst = path.join(c, rel); fs.mkdirSync(path.dirname(dst), { recursive: true }); if (!fs.existsSync(dst) || !fs.readFileSync(dst).equals(data)) fs.writeFileSync(dst, data); }
  const mfFile = path.join(c, MANIFEST);
  if (Object.keys(pl.projects).length) { const t = manifestText(pl); if (!fs.existsSync(mfFile) || fs.readFileSync(mfFile, 'utf8') !== t) { fs.mkdirSync(c, { recursive: true }); fs.writeFileSync(mfFile, t); } } else fs.rmSync(mfFile, { force: true });
  if (settings) mergeHooks(settings, pl.hooks, known(pl, mf));
  gitExclude(home, excludeEntries(pl, !!settings && !user));
  for (const p of Object.keys(pl.projects)) { const x = pl.projects[p]; lines.push('Project pack ' + p + ': ' + x.skills.length + ' skill(s), ' + x.agents.length + ' agent(s)' + (x.hooks ? ', ' + x.hooks + ' hook(s) into ' + (settings ? label(home, settings) : '(none here: the cloud setup script merges them)') : '') + '.'); }
  for (const k of kept) lines.push('Kept ' + k + ': its project no longer has it, but you edited the copy. It is yours now; delete it when done.');
  return lines.concat(pl.notes, linkLines());
}
/** Whether a copy of ours differs from what we wrote (by the manifest's hashes); a link or a name that is not ours counts as edited. */
function edited(home, kind, n, hashes) {
  const at = spot(home, kind, n); if (!at) return true; const links = [];
  const rels = kind === 'skills' ? files(at, '', [], links).map((f) => 'skills/' + n + '/' + f) : ['agents/' + n + '.md'];
  return links.length > 0 || isLink(at) || rels.some((r) => hashes[r] !== sha(fs.readFileSync(path.join(home, '.claude', r))));
}

/** Drift, per project: what --home --check reports. settings: where the project hooks should be (null: not checked). */
function check(home, settings) {
  linked = new Set();
  const pl = plan(home); const mf = readManifest(home); const c = path.join(home, '.claude'); const out = [];
  const fix = ' (fix: node install.js --home, then re-check)';
  for (const p of Object.keys(pl.projects).sort()) {
    const x = pl.projects[p]; const say = (s) => out.push('pack ' + p + ': ' + s + fix);
    for (const rel of Object.keys(pl.files).filter((k) => x.skills.some((n) => k.startsWith('skills/' + n + '/')) || x.agents.some((n) => k === 'agents/' + n + '.md'))) {
      const dst = path.join(c, rel); if (linkSkip(home, rel)) continue;
      if (!fs.existsSync(dst)) say('missing  .claude/' + rel); else if (!fs.readFileSync(dst).equals(pl.files[rel])) say('differs  .claude/' + rel + ' (the project changed it, or the copy was edited)');
    }
    for (const n of x.skills) { const at = spot(home, 'skills', n); const lk = []; for (const f of at ? files(at, '', [], lk) : []) if (!pl.files['skills/' + n + '/' + f]) say('extra    .claude/skills/' + n + '/' + f); lk.forEach((l) => linked.add('.claude/skills/' + n + '/' + l)); }
  }
  for (const kind of ['skills', 'agents']) for (const n of mf[kind]) {
    const at = spot(home, kind, n); if (!at) linkSkip(home, kind + '/' + (kind === 'skills' ? n : n + '.md'));
    if (Object.values(pl.projects).some((x) => x[kind].includes(n)) || !at || !fs.existsSync(at)) continue;
    const p = Object.keys(mf.projects).find((q) => (mf.projects[q][kind] || []).includes(n)) || '?';
    out.push('pack ' + p + ': extra    .claude/' + fwd(itemPath(kind, n)) + ' (the project no longer has it)' + fix);
  }
  const mfFile = path.join(c, MANIFEST); const want = Object.keys(pl.projects).length ? manifestText(pl) : null; const have = fs.existsSync(mfFile) ? fs.readFileSync(mfFile, 'utf8') : null;
  if (want !== have) out.push('packs: .claude/' + MANIFEST + (want === null ? ' lists packs no project has' : have === null ? ' is missing' : ' differs') + fix);
  if (settings) {
    const r = U.readSettings(settings); const where = label(home, settings);
    if (r.error) out.push('packs: ' + r.error);
    else {
      const ours = known(pl, mf); const have_ = taggedKeys(r.s, ours); const wantK = wantedKeys(pl.hooks, ours); const pOf = (k) => (TAGGED.exec(JSON.parse(k.slice(k.indexOf('{'))).command) || [])[1];
      const missing = wantK.filter((k) => !have_.includes(k)); const extra = have_.filter((k) => !wantK.includes(k));
      for (const p of Array.from(new Set(missing.map(pOf)))) out.push('pack ' + p + ': hooks    ' + where + ' lacks ' + missing.filter((k) => pOf(k) === p).length + ' of the project\'s hook(s)' + fix);
      for (const p of Array.from(new Set(extra.map(pOf)))) out.push('pack ' + p + ': hooks    ' + where + ' has ' + extra.filter((k) => pOf(k) === p).length + ' Agentio-written hook(s) the project no longer has' + fix);
    }
  }
  for (const l of linked) out.push('packs: link     ' + l + ' is a symlink where a pack copy belongs (remove it by hand, then node install.js --home)');
  return out;
}

/** Takes every pack out: the copies we wrote (an edited one stays, named), the manifest, our hook entries, the exclude block. */
function remove(home, settings) {
  linked = new Set();
  const mf = readManifest(home); const c = path.join(home, '.claude'); const lines = []; let n = 0;
  for (const kind of ['skills', 'agents']) for (const x of mf[kind]) {
    const at = spot(home, kind, x); if (!at) { linkSkip(home, kind + '/' + (kind === 'skills' ? x : x + '.md')); continue; } if (!fs.existsSync(at)) continue;
    if (edited(home, kind, x, mf.hashes)) lines.push('Kept .claude/' + fwd(itemPath(kind, x)) + ': you edited this copy of a project pack. Delete it by hand.'); else { fs.rmSync(at, { recursive: true, force: true }); n++; }
  }
  fs.rmSync(path.join(c, MANIFEST), { force: true });
  let h = 0;
  if (settings && fs.existsSync(settings)) { const r = U.readSettings(settings); if (r.error) lines.push('Note: ' + r.error + ' Its project hooks were left in.'); else { h = stripOurs(r.s, Object.keys(mf.projects)); U.save(settings, r.s, r.raw, true); } }
  gitExclude(home, []);
  if (n || h) lines.unshift('Removed ' + n + ' project pack item(s) and ' + h + ' project hook(s) Agentio had merged. The projects were not changed.');
  return lines.concat(linkLines());
}

module.exports = { addendumRole, projectNames, MANIFEST, DESC_MAX, TAGGED, plan, install, check, remove, descLines, validate, hookCommand, rewrite, NAME, readManifest, stripOurs, excludeStart: EXCLUDE_START };

if (require.main === module) {
  const a = process.argv.slice(2);
  if (!a.includes('--user')) { console.error('Usage: node agentio-packs.js --user [home]   (the cloud setup step; install.js --home does the rest)'); process.exit(2); }
  const home = path.resolve(a.find((x) => !x.startsWith('--')) || path.join(__dirname, '..', '..'));
  const settings = path.join(os.homedir(), '.claude', 'settings.json'); const v = validate(settings);
  if (v.error) { console.error(v.error + ' Nothing was changed.'); process.exit(1); }
  const lines = install(home, settings); console.log(lines.length ? lines.join('\n') : 'No project packs in ' + fwd(home) + '/projects/.');
}
