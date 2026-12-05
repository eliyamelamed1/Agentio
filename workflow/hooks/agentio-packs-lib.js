'use strict';
// What every part of the project packs shares (decision 0017): the pack manifest read safely, where an item may live, the tag on merged
// hooks, and what the guard locks. Loaded by agentio-packs.js (install, check, remove), agentio-packs-run.js, flow-guard.js and
// guards/independence.js. Offline, no dependencies.
const fs = require('fs'); const path = require('path');
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/; // a skill or agent name Claude Code accepts, and so a usable prefix
const MANIFEST = 'agentio-packs.json';
const TAG = (p) => ' # agentio-pack:' + p;
const TAGGED = /# agentio-pack:([a-z0-9-]+)\s*$/;
const KINDS = ['skills', 'agents'];
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, '')); } catch (e) { return null; } };
const fwd = (p) => String(p).replace(/\\/g, '/');
/** A home: its agentio.config.json says "home": true. */
const isHome = (d) => { const c = readJson(path.join(d, 'agentio.config.json')); return !!(c && typeof c === 'object' && c.home === true); };
/** A relative path inside a project: forward slashes, no "..", not absolute, no drive. */
const safeRel = (r) => typeof r === 'string' && !!r && !/^([A-Za-z]:|[\\/])/.test(r) && !fwd(r).split('/').some((s) => s === '..' || s === '' || s === '.');

/** The pack manifest, every entry checked: project and item names are plain names (NAME), hook files plain relative paths. Anything
 *  else is dropped here, so no caller can build a path from it. { projects, skills, agents, hashes }. */
function readManifest(home) {
  const j = readJson(path.join(home, '.claude', MANIFEST)) || {}; const raw = j.projects && typeof j.projects === 'object' && !Array.isArray(j.projects) ? j.projects : {};
  const projects = {};
  for (const [p, x] of Object.entries(raw)) {
    if (!NAME.test(p) || !x || typeof x !== 'object') continue;
    const names = (k) => (Array.isArray(x[k]) ? x[k].filter((n) => typeof n === 'string' && NAME.test(n) && n.startsWith(p + '-')) : []);
    const skills = names('skills'); const agents = names('agents'); const addenda = {};
    for (const [k, v] of Object.entries(x.addenda && typeof x.addenda === 'object' ? x.addenda : {})) if ((skills.includes(k) || agents.includes(k)) && typeof v === 'string' && NAME.test(v)) addenda[k] = v;
    projects[p] = { skills, agents, addenda, hooks: Number.isInteger(x.hooks) ? x.hooks : 0, hookFiles: Array.isArray(x.hookFiles) ? x.hookFiles.filter(safeRel).map(fwd) : [] };
  }
  const all = (k) => Object.values(projects).flatMap((x) => x[k]);
  const hashes = {}; for (const [k, v] of Object.entries(j.hashes && typeof j.hashes === 'object' ? j.hashes : {})) if (safeRel(k) && typeof v === 'string') hashes[k] = v;
  return { projects, skills: all('skills'), agents: all('agents'), hashes };
}
const isLink = (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch (e) { return false; } };
/** The first symlink from <home>/.claude/<kind> down to <home>/.claude/<rel> (rel: "skills/a-x/ref/notes.md"), as ".claude/…", or null.
 *  Nothing is written or deleted through a link inside .claude/{skills,agents}: it could lead anywhere (a victim folder, ~/.bashrc).
 *  .claude itself may be a link (a dotfiles setup): by design the manifest, the settings and the copies are written through it. */
function linkIn(home, rel) {
  let cur = path.resolve(home, '.claude');
  for (const s of fwd(rel).split('/')) { cur = path.join(cur, s); if (isLink(cur)) return '.claude/' + fwd(path.relative(path.resolve(home, '.claude'), cur)); }
  return null;
}
/** Where a pack item lives: <home>/.claude/skills/<n> or <home>/.claude/agents/<n>.md, or null when the name is not a plain name, the
 *  path would leave that folder, it or a folder above it is a symlink, or (a skill folder) it holds a .git: never ours to touch. */
function spot(home, kind, n) {
  if (!KINDS.includes(kind) || typeof n !== 'string' || !NAME.test(n)) return null;
  const base = path.resolve(home, '.claude', kind); const p = path.resolve(base, kind === 'skills' ? n : n + '.md');
  if (path.dirname(p) !== base || linkIn(home, kind + '/' + path.basename(p))) return null;
  if (kind === 'skills' && fs.existsSync(path.join(p, '.git'))) return null;
  return p;
}
/** A project's hook command for the settings: agentio-packs-run.js decides per event whether it concerns the project. user: the cloud
 *  user settings, which every session of the environment reads: a repo without a pack manifest (not an Agentio home) stays quiet. */
const hookCommand = (p, cmd, user) => (user ? '[ -f "${CLAUDE_PROJECT_DIR}/.claude/' + MANIFEST + '" ] || exit 0; ' : '') + 'node "${CLAUDE_PROJECT_DIR}/.claude/hooks/agentio-packs-run.js" ' + p + " '" + cmd.replace(/'/g, "'\\''") + "'" + TAG(p);
/** The project a handler's tag names, when that project is one of known; else null (not ours: the user's own entry stays). */
const tagOf = (h, known) => { const m = h && typeof h.command === 'string' ? TAGGED.exec(h.command) : null; return m && known.includes(m[1]) ? m[1] : null; };
/** Our tagged handlers (of known projects) out of a parsed settings object; empty groups, events and "hooks" go too. */
function stripOurs(s, known) {
  let n = 0; if (!s.hooks || typeof s.hooks !== 'object') return 0;
  for (const ev of Object.keys(s.hooks)) {
    if (!Array.isArray(s.hooks[ev])) continue;
    s.hooks[ev] = s.hooks[ev].map((g) => {
      if (!g || !Array.isArray(g.hooks)) return g;
      const keep = g.hooks.filter((h) => !tagOf(h, known)); n += g.hooks.length - keep.length;
      return keep.length === g.hooks.length ? g : Object.assign({}, g, { hooks: keep });
    }).filter((g) => !g || !Array.isArray(g.hooks) || g.hooks.length);
    if (!s.hooks[ev].length) delete s.hooks[ev];
  }
  if (!Object.keys(s.hooks).length) delete s.hooks;
  return n;
}
/** The tagged handlers (of known projects) a settings object holds, as comparable keys: "<event> <matcher> <handler json>". */
function taggedKeys(s, known) {
  const out = [];
  for (const [ev, groups] of Object.entries((s && s.hooks) || {})) for (const g of Array.isArray(groups) ? groups : []) for (const h of (g && Array.isArray(g.hooks) ? g.hooks : [])) if (tagOf(h, known)) out.push(ev + ' ' + JSON.stringify(g.matcher === undefined ? null : g.matcher) + ' ' + JSON.stringify(h));
  return out;
}
/** The home a folder belongs to for pack purposes: itself when it is a home, the home of projects/<name>/ when it is one; else null. */
function homeOf(dir) {
  const d = path.resolve(dir); if (isHome(d)) return d;
  const up = path.dirname(path.dirname(d));
  return path.basename(path.dirname(d)) === 'projects' && isHome(up) ? up : null;
}
/** The kit role a pack agent adds to (the HOME's manifest "addenda"; a manifest elsewhere never counts), or null. */
function addendumRole(dir, name) {
  const h = homeOf(dir); if (!h) return null;
  for (const x of Object.values(readManifest(h).projects)) if (x.agents.includes(name) && x.addenda[name]) return x.addenda[name];
  return null;
}
/** What the guard locks during a flow, relative to the home: { files: [exact], dirs: [folder, every file under it] }. The manifest,
 *  the settings.local.json the hooks are merged into, each pack copy, each pack project's .claude/hooks/, each script its hooks run. */
function locked(home) {
  const mf = readManifest(home); const files = ['.claude/' + MANIFEST, '.claude/settings.local.json']; const dirs = [];
  for (const [p, x] of Object.entries(mf.projects)) {
    dirs.push(...x.skills.map((n) => '.claude/skills/' + n), 'projects/' + p + '/.claude/hooks');
    files.push(...x.agents.map((n) => '.claude/agents/' + n + '.md'), ...x.hookFiles.map((f) => 'projects/' + p + '/' + f));
  }
  return { files, dirs };
}
module.exports = { linkIn, isLink, NAME, MANIFEST, TAG, TAGGED, KINDS, readJson, fwd, isHome, safeRel, readManifest, spot, hookCommand, tagOf, stripOurs, taggedKeys, homeOf, addendumRole, locked };
