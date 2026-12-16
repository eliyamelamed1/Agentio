'use strict';
// What the installer copies: the kit's files into <target>/.claude/, the guides as skills, the roles as agents (with a manifest of
// what is ours), the config, and the home's own markers.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const { ROOT, KIT, fwd, die } = require('./util');
const G = require(path.join(ROOT, 'src', 'guides', 'lib.js'));
const V = require(path.join(ROOT, 'src', 'scripts', 'vendor.js'));

/** Where each kit source goes under .claude/, and what is not copied. Shared by the install and by --check (expected()).
 *  Every skip names exact paths under the part's folder: a skip by bare file name once dropped guards/rules/independence.js (the
 *  rule that records who wrote what) because guards/independence.js has the same name, and nothing noticed. */
const noTests = (rel) => rel === 'test';
const FACTORY_SKILL = ['SKILL.md', 'rubric.md', 'risk-tiers.md'];
const KIT_PARTS = [
  { from: path.join(KIT, 'hooks'), to: path.join('hooks'), skip: noTests },
  { from: path.join(KIT, 'skills', 'flow'), to: path.join('skills', 'flow'), skip: noTests },
  // Other people's skills (vendor/): only the ones the flow calls, with their licenses, inside the flow skill's folder (the paths its text
  // uses). Mirrored: the folder is all ours. Every other vendored skill is opt-in (SETS.vendor below).
  { from: path.join(ROOT, 'src', 'vendor'), to: path.join('skills', 'flow', 'vendor'), skip: V.flowSkip(), mirror: true },
  // The independence guard runs beside the hooks; the model table and its reader serve the plan page and the guard (team/INDEPENDENCE.md).
  // Only the top-level guards/independence.js goes here (flow-lib's guard() finds it beside the hooks); guards/rules/independence.js
  // is a rule like any other and goes with the rules below.
  { from: path.join(ROOT, 'src', 'guards'), to: path.join('hooks'), skip: (rel) => rel !== 'independence.js' },
  // The launcher (the one command per event in settings.json), its rules, the receipts, the pre-push gate, the context budget.
  // Mirrored: the folder is all ours, so a rule the kit no longer has does not keep running from an older copy.
  { from: path.join(ROOT, 'src', 'guards'), to: path.join('guards'), skip: (rel) => rel === 'independence.js' || rel === 'README.md' || noTests(rel), mirror: true },
  { from: path.join(ROOT, 'src', 'team'), to: path.join('team'), skip: (rel) => !['lib.js', 'models.json', 'roles.json', 'INDEPENDENCE.md'].includes(rel) },
  // The factory add-on: its code and templates (mirrored: all ours), its two skills. Off in a project until its config enables it;
  // the weekly check's rule runs from guards/rules/ like any rule. README.md and contents.js stay in the kit.
  { from: path.join(ROOT, 'src', 'factory'), to: path.join('factory'), skip: (rel) => !(/^[^/]+\.js$/.test(rel) || /^(trackers|templates)(\/|$)/.test(rel)) || rel === 'contents.js', mirror: true },
  { from: path.join(ROOT, 'src', 'factory'), to: path.join('skills', 'factory'), skip: (rel) => !FACTORY_SKILL.includes(rel) },
  { from: path.join(ROOT, 'src', 'factory', 'weekly-check'), to: path.join('skills', 'weekly-check'), skip: null },
  // The evals skill (evals/README.md): its text only. The scripts, cases and baseline stay in the kit's sources, where they run.
  { from: path.join(ROOT, 'src', 'evals'), to: path.join('skills', 'evals'), skip: (rel) => rel !== 'SKILL.md' },
];
/** Every kit file the installer places: { part, rel (under the part's folder), src, dst (under .claude/, with "/") }. The one list
 *  both the copy and --check walk, so --check can never expect less than the install places, or the other way round. */
const kitFiles = () => KIT_PARTS.flatMap((p) => listRel(p.from, p.skip, '', []).map((rel) => ({ part: p, rel, src: path.join(p.from, rel), dst: fwd(path.join(p.to, rel)) })));
const isLessons = (k) => k.part.to === path.join('skills', 'flow') && k.rel === 'LESSONS.md';
const ROLES = path.join(ROOT, 'src', 'team', 'roles'); // installed as Claude Code sub-agents in .claude/agents/
/** The kit's files into the repo. LESSONS.md and the config are the repo's own once they exist. Returns true when the config was made. */
function copyKit(repo) {
  const c = path.join(repo, '.claude');
  const keepLessons = fs.existsSync(path.join(c, 'skills', 'flow', 'LESSONS.md'));
  const files = kitFiles();
  for (const k of files) {
    if (keepLessons && isLessons(k)) continue;
    const dst = path.join(c, k.dst); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(k.src, dst);
  }
  for (const p of KIT_PARTS.filter((x) => x.mirror)) { const want = files.filter((k) => k.part === p).map((k) => k.rel); for (const f of listRel(path.join(c, p.to), null, '', [])) if (!want.includes(f)) fs.rmSync(path.join(c, p.to, f), { force: true }); pruneEmpty(path.join(c, p.to), true); }
  const cfg = path.join(repo, 'agentio.config.json');
  if (!fs.existsSync(cfg)) { fs.copyFileSync(path.join(ROOT, 'agentio.config.example.json'), cfg); return true; }
  return false;
}
/** Removes the folders under dir that hold nothing (what a mirrored part leaves when a file of ours is gone); dir itself stays. */
function pruneEmpty(dir, keep) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) pruneEmpty(path.join(dir, e.name), false);
  if (!keep && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
}
/** The target's config, read before anything is written: a broken one stops the install with nothing changed. Null when there is none. */
function readConfig(dir) {
  const cfg = path.join(dir, 'agentio.config.json');
  if (!fs.existsSync(cfg)) return null;
  const raw = fs.readFileSync(cfg, 'utf8');
  let c; try { c = JSON.parse(raw.replace(/^﻿/, '')); } catch (e) { die(fwd(cfg) + ' is not valid JSON (' + e.message + '). Nothing was changed. Fix it first.'); }
  if (!c || typeof c !== 'object' || Array.isArray(c)) die(fwd(cfg) + ' is not a JSON object. Nothing was changed. Fix it first.');
  return { raw, c };
}
const HOME_IGNORE = ['projects/*', '!projects/.gitkeep'];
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
/** Every file under dir as a path with "/". skip(rel): rel is the path under dir (rules/x.js), so a skip names one exact file or
 *  folder, never every file of that name at any depth. */
function listRel(dir, skip, rel, acc) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (skip && skip(r)) continue;
    if (e.isDirectory()) listRel(path.join(dir, e.name), skip, r, acc); else acc.push(r);
  }
  return acc;
}
const example = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'agentio.config.example.json'), 'utf8'));
/** What the guides become under <target>/.claude/skills/: { 'guide/path': Buffer }. A repo: every .md filled in with that repo's config
 *  (keys the config lacks but the example has show as "not set"). A home: bytes as they are, plus one header line in each SKILL.md. */
function guideOutputs(repo, home) {
  const out = {}; const ex = example(); const cfg = home ? null : (readConfig(repo) || { c: ex }).c;
  for (const g of G.listGuides()) {
    if (G.reservedNames().includes(g.name)) die('Guide ' + g.name + ' has the name of a skill of the kit (flow, flow-chat, factory, weekly-check or a folder under workflow/skills). Rename the guide. Nothing was changed.');
    for (const f of G.guideFiles(g)) {
      const bytes = fs.readFileSync(path.join(g.dir, f)); const rel = g.name + '/' + f;
      if (!/\.md$/.test(f)) { out[rel] = bytes; continue; }
      let text;
      try { text = home ? (f === 'SKILL.md' ? G.homeCopy(bytes.toString('utf8')) : bytes.toString('utf8')) : G.repoCopy(bytes.toString('utf8'), cfg, ex); }
      catch (e) { die('Guide ' + rel + ': ' + e.message + '. Nothing was changed.'); }
      out[rel] = Buffer.from(text, 'utf8');
    }
  }
  return out;
}
/** What the roles become under <target>/.claude/agents/: { '<name>.md': Buffer }. A repo: the project block filled in with its config.
 *  A home: bytes as they are; a role with {{config.*}} values also gets one header line saying where they come from. */
function agentOutputs(repo, home) {
  const out = {}; const ex = example(); const cfg = home ? null : (readConfig(repo) || { c: ex }).c;
  for (const f of fs.readdirSync(ROLES).filter((n) => n.endsWith('.md')).sort()) {
    const text = fs.readFileSync(path.join(ROLES, f), 'utf8');
    try { out[f] = Buffer.from(home ? (G.tokens(text).length ? G.homeCopy(text, G.HOME_HEADER.replace('guide', 'role')) : text) : G.repoCopy(text, cfg, ex), 'utf8'); }
    catch (e) { die('Role ' + f + ': ' + e.message + '. Nothing was changed.'); }
  }
  return out;
}
/** The skills the project opted into with "vendor": [...] in its agentio.config.json, as files: { '<name>/<file>': Buffer }. A bad list stops
 *  the install before anything is written. A name that is a guide or a skill of the kit is refused (two skills in one folder). */
function vendorOutputs(repo, home) {
  const cfg = readConfig(repo); let list = cfg ? cfg.c.vendor : undefined;
  const bad = V.validateOptIn(list); if (bad) die(bad + '. Nothing was changed.');
  // A home installs the union of its own list and each project's (projects/<name>/agentio.config.json "vendor", decision 0017).
  if (home) for (const p of require(path.join(KIT, 'hooks', 'agentio-packs.js')).projectNames(repo).names) {
    const pc = readConfig(path.join(repo, 'projects', p)); const pl = pc ? pc.c.vendor : undefined;
    const pb = V.validateOptIn(pl); if (pb) die('projects/' + p + '/agentio.config.json: ' + pb + '. Nothing was changed.');
    if (pl && pl.length) list = Array.from(new Set((list || []).concat(pl)));
  }
  const taken = G.listGuides().map((g) => g.name).concat(G.reservedNames());
  for (const n of list || []) if (taken.includes(n)) die('"vendor" names `' + n + '`, which is the name of a guide or a skill of the kit. Nothing was changed.');
  return V.optInOutputs(list);
}
const managedOutputs = (repo, home) => ({ guides: guideOutputs(repo, home), agents: agentOutputs(repo, home), vendor: vendorOutputs(repo, home) });
/** Items THIS installer owns by name under .claude/: a guide is a folder in skills/, a role is one file in agents/. Recorded in the
 *  manifest, written only when it changes. The user's own skills and agents are never touched. */
const MANIFEST = 'agentio-installed.json';
const SETS = {
  guides: { base: 'skills', what: 'guides', name: (rel) => rel.split('/')[0], spot: (n) => n, probe: (n) => n + '/SKILL.md', kept: (k) => 'kept your own skill `' + k.n + '`' + (k.via ? ' (' + k.via + ' has that name)' : '') + '; our guide was not installed' },
  vendor: { base: 'skills', what: 'vendored skills', name: (rel) => rel.split('/')[0], spot: (n) => n, probe: (n) => n + '/SKILL.md', kept: (k) => 'kept your own skill `' + k.n + '`' + (k.via ? ' (' + k.via + ' has that name)' : '') + '; our vendored skill was not installed' },
  agents: { base: 'agents', what: 'roles', name: (rel) => rel.replace(/\.md$/, ''), spot: (n) => n + '.md', probe: (n) => n + '.md', kept: (k) => 'kept your own agent `' + k.n + '`' + (k.via ? ' (' + k.via + ' has that name)' : '') + '; our role was not installed' },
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
  return { guides: Array.isArray(j.guides) ? j.guides : [], agents: Array.isArray(j.agents) ? j.agents : [], vendor: Array.isArray(j.vendor) ? j.vendor : [], hashes: j.hashes && typeof j.hashes === 'object' && !Array.isArray(j.hashes) ? j.hashes : {} };
}
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
/** What the manifest records per file we wrote, so a later upgrade can tell an edited file from an untouched one: { 'agents/x.md': sha256,
 *  'skills/guide/file': sha256 }. Only items of ours (outputs of `owned`). */
function hashesOf(outs, owned) {
  const h = {};
  for (const [set, outputs] of Object.entries(outs)) for (const [rel, data] of Object.entries(outputs)) if ((owned[set] || []).includes(SETS[set].name(rel))) h[SETS[set].base + '/' + rel] = sha(data);
  return h;
}
const manifestText = (owned, hashes) => JSON.stringify({ _help: 'Guide skills, vendored skills (the ones agentio.config.json lists under "vendor") and team agents installed by Agentio (node install.js), with a hash of each file as installed. Other folders in .claude/skills/ and files in .claude/agents/ are yours and are never touched; an old item of ours you edited is moved to .claude/agentio-retired/, not deleted.', guides: (owned.guides || []).slice().sort(), agents: (owned.agents || []).slice().sort(), vendor: (owned.vendor || []).slice().sort(), hashes: Object.fromEntries(Object.entries(hashes || {}).sort(([a], [b]) => (a < b ? -1 : 1))) }, null, 2) + '\n';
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
/** Names the manifest says we installed that the kit no longer has (a role or guide removed or merged in a newer version). */
function obsolete(repo, set, outputs) {
  const names = new Set(Object.keys(outputs).map(SETS[set].name));
  return readManifest(repo)[set].filter((n) => !names.has(n) && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(n));
}
/** One line per set from which obsolete items of ours were removed. */
const removedLines = (removed) => Object.entries(removed).filter(([, l]) => l.length).flatMap(([set, l]) => (set === 'vendor' ? l.map((n) => 'removed ' + n + ': no longer in this project\'s vendor list') : ['Removed ' + l.length + ' of our ' + SETS[set].what + ' the kit no longer has: ' + l.join(', ') + '.']));
const RETIRED = 'agentio-retired';
const RETIRED_WHY = { edited: 'changed since the kit installed it', unknown: 'no record of what the kit installed, so it may be edited' };
/** Whether an obsolete item of ours is exactly what we installed: every file on disk has a recorded hash that matches. No hash for a
 *  file (installed before hashes existed) or a file added by the user counts as possibly edited. Returns 'same', 'edited' or 'unknown'. */
function judge(repo, set, n, hashes) {
  const S = SETS[set]; const p = path.join(repo, '.claude', S.base, S.spot(n)); const st = fs.statSync(p);
  const files = st.isDirectory() ? listRel(p, null, '', []).map((r) => n + '/' + r) : [S.spot(n)];
  let unknown = false;
  for (const rel of files) {
    const want = hashes[S.base + '/' + rel]; if (!want) { unknown = true; continue; }
    if (sha(fs.readFileSync(path.join(repo, '.claude', S.base, rel))) !== want) return 'edited';
  }
  return unknown ? 'unknown' : 'same';
}
/** Moves an obsolete item of ours that may carry the user's edits out of the folder Claude Code loads from, to
 *  .claude/agentio-retired/<name>.md (a role) or /<name>/ (a guide). A name already taken there gets -2, -3 ... Returns the new path. */
function retire(repo, set, n) {
  const S = SETS[set]; const from = path.join(repo, '.claude', S.base, S.spot(n)); const dir = path.join(repo, '.claude', RETIRED);
  const ext = set === 'agents' ? '.md' : ''; let to = path.join(dir, n + ext); for (let i = 2; fs.existsSync(to); i++) to = path.join(dir, n + '-' + i + ext);
  fs.mkdirSync(dir, { recursive: true }); fs.renameSync(from, to); return to;
}
/** One line per retired item: what it is, where it is now, why. */
const retiredLines = (retired) => retired.map((r) => 'Kept our old ' + SETS[r.set].what.replace(/s$/, '') + ' `' + r.n + '` (' + (r.set === 'vendor' ? 'no longer in this project\'s vendor list' : 'the kit no longer has it') + ') in ' + fwd(path.join('.claude', RETIRED, path.basename(r.to))) + ': ' + RETIRED_WHY[r.why] + '. Claude Code does not load it; take what you need, then delete it.');
/** The files kept in .claude/agentio-retired/ (top-level names), for --check's one note. */
function retiredNames(repo) { try { return fs.readdirSync(path.join(repo, '.claude', RETIRED)).sort(); } catch (e) { return []; } }
/** Writes what is ours of each set, then the manifest. Items of ours (in the manifest) that the kit no longer has are removed;
 *  anything the manifest does not list is the user's and stays. An obsolete item we can show is untouched is removed; one that was edited, or that we have no hash for, moves to
 *  .claude/agentio-retired/ instead (nothing of the user's is ever deleted). Returns { kept: { set: [kept] }, removed: { set: [names] }, retired: [{ set, n, why, to }] }. */
function writeManaged(repo, outs) {
  const owned = {}; const kept = {}; const removed = {}; const retired = []; const was = readManifest(repo).hashes;
  for (const [set, outputs] of Object.entries(outs)) {
    const S = SETS[set]; const c = classify(repo, set, outputs); owned[set] = c.ours; kept[set] = c.kept; removed[set] = [];
    for (const n of obsolete(repo, set, outputs)) {
      const p = path.join(repo, '.claude', S.base, S.spot(n));
      if (!fs.existsSync(p)) continue;
      const j = judge(repo, set, n, was);
      if (j === 'same') { fs.rmSync(p, { recursive: true, force: true }); removed[set].push(n); } else retired.push({ set, n, why: j, to: retire(repo, set, n) });
    }
    // Our earlier copy of a name the user's own file now declares would load twice: it goes (it is ours, by the manifest).
    for (const k of c.kept) if (k.drop) fs.rmSync(path.join(repo, '.claude', S.base, S.spot(k.n)), { recursive: true, force: true });
    for (const [rel, data] of Object.entries(outputs)) {
      if (!c.ours.includes(S.name(rel))) continue;
      const dst = path.join(repo, '.claude', S.base, rel); fs.mkdirSync(path.dirname(dst), { recursive: true });
      if (!fs.existsSync(dst) || !fs.readFileSync(dst).equals(data)) fs.writeFileSync(dst, data);
    }
  }
  const mf = path.join(repo, '.claude', MANIFEST); const text = manifestText(owned, hashesOf(outs, owned));
  if (!fs.existsSync(mf) || fs.readFileSync(mf, 'utf8') !== text) fs.writeFileSync(mf, text);
  return { kept, removed, retired };
}
module.exports = { HOME_IGNORE, KIT_PARTS, kitFiles, isLessons, copyKit, readConfig, markHome, listRel, managedOutputs, MANIFEST, SETS, classify, obsolete, removedLines, retiredLines, retiredNames, hashesOf, RETIRED, manifestText, writeManaged };
