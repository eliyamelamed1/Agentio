#!/usr/bin/env node
'use strict';
// Other people's skills (vendor/): what may be copied, the check, and the files generated from vendor/sources.json.
//   node src/scripts/vendor.js --check [dir]    exit 1 and print "<problem> <where>: <why>" for each problem
//   node src/scripts/vendor.js --write [dir]    write vendor/LINKS.md, the README table, the known-gaps list in vendor/README.md and the third-party section of LICENSE
//   node src/scripts/vendor.js --seal <owner> [dir]   rewrite the hash list in vendor/<owner>/SOURCE.md from the files on disk (when fetching)
// One folder per upstream author: vendor/<owner>/<skill>/..., vendor/<owner>/LICENSE (upstream text, unmodified), vendor/<owner>/SOURCE.md
// (one source line, then the sha256 of every file as fetched). vendor/sources.json is the one list of every candidate skill, copied
// or link-only. Offline, no dependencies.
const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const KIT = path.resolve(__dirname, '..', '..');

/** The licenses a skill may be copied under, and a phrase every copy of that license text holds. */
const ALLOWED_LICENSES = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'CC-BY-4.0'];
const LICENSE_SIGNS = {
  'MIT': (t) => /Permission is hereby granted, free of charge/i.test(t),
  'Apache-2.0': (t) => /Apache License\s+Version 2\.0/i.test(t),
  'BSD-2-Clause': (t) => /Redistribution and use in source and binary forms/i.test(t) && !/Neither the name/i.test(t),
  'BSD-3-Clause': (t) => /Redistribution and use in source and binary forms/i.test(t) && /Neither the name/i.test(t),
  'CC-BY-4.0': (t) => /Attribution 4\.0 International/i.test(t),
};
const CC_BY_LINK = 'https://creativecommons.org/licenses/by/4.0/';
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const FILES_HEADING = '## Files (sha256 of each file as fetched, line endings normalised)';
const LOCAL_HEADING = '## The owner\'s local changes (not applied here)';
const THIRD_PARTY = 'Third-party skills';
const VSTART = '<!-- vendor:start -->'; const VEND = '<!-- vendor:end -->';
const INSTALLS = { flow: 'with the flow', optin: 'opt-in', link: 'link only' };
/** A file that looks like bundled third-party code (minified, a UMD bundle) or is simply large: a human looks at it before it stays. */
const BUNDLED_NAME = /\.(min|umd)\.js$/i; const MAX_FILE_BYTES = 300 * 1024;
const GAPS_START = '<!-- vendor-gaps:start -->'; const GAPS_END = '<!-- vendor-gaps:end -->';
const TEXT_FILE = /\.(md|txt|ya?ml|toml)$/i;

const rd = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return null; } };
const fwd = (p) => String(p).replace(/\\/g, '/');
const dirsOf = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort(); } catch (e) { return []; } };
function filesUnder(dir, rel, acc) {
  acc = acc || []; rel = rel || '';
  let es = []; try { es = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch (e) { return acc; }
  for (const e of es.sort((a, b) => (a.name < b.name ? -1 : 1))) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) filesUnder(dir, r, acc); else acc.push(r); }
  return acc;
}
/** sha256 of a file; a text file is hashed with LF line endings so a CRLF checkout on Windows is not an edit. */
function hashFile(file) {
  let b = fs.readFileSync(file);
  if (!b.subarray(0, 8000).includes(0)) b = Buffer.from(b.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
  return crypto.createHash('sha256').update(b).digest('hex');
}
const frontName = (text) => { const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text || '')); const n = m && /^name:\s*(.+?)\s*$/m.exec(m[1]); return n ? n[1].replace(/^(["'])(.*)\1$/, '$2') : null; };

/** vendor/sources.json: { skills: [{ name, owner, upstream, license, status, reason?, flow? }] }. */
function loadSources(root) {
  const t = rd(path.join(root || KIT, 'src', 'vendor', 'sources.json'));
  if (t === null) return { skills: [], error: 'vendor/sources.json is missing' };
  try { const j = JSON.parse(t.replace(/^﻿/, '')); if (!j || !Array.isArray(j.skills)) return { skills: [], error: 'vendor/sources.json has no "skills" list' }; return j; }
  catch (e) { return { skills: [], error: 'vendor/sources.json is not valid JSON (' + e.message + ')' }; }
}

/** The source line and its extra lines of vendor/<owner>/SOURCE.md: { ok, why, url, commit, tag, fetched, license, changes, changed[], credit, notice, hashes{} }. */
function parseSource(text) {
  const out = { ok: false, why: 'no "source:" line', changed: [], hashes: {} }; if (text === null) { out.why = 'SOURCE.md is missing'; return out; }
  const line = text.split(/\r?\n/).find((l) => /^source:\s/.test(l)); const f = {};
  if (line) for (const part of line.split(' | ')) { const m = /^\s*(source|commit|tag|fetched|license|changes|changed):\s*(.*?)\s*$/.exec(part); if (m) f[m[1]] = m[2]; }
  const extra = (k) => { const m = new RegExp('^' + k + ':\\s*(.+?)\\s*$', 'm').exec(text); return m ? m[1] : null; };
  Object.assign(out, { url: f.source || null, commit: f.commit || null, tag: f.tag || null, fetched: f.fetched || null, license: f.license || null, changes: f.changes === undefined ? null : f.changes, changed: f.changed ? f.changed.split(',').map((s) => s.trim()).filter(Boolean) : [], credit: extra('credit'), notice: extra('notice'), copyright: extra('copyright') });
  const bad = [!/^https:\/\/\S+$/.test(out.url || '') && 'no https url', !(/^[0-9a-f]{7,40}$/.test(out.commit || '') || /^[\w.\-+/]+$/.test(out.tag || '')) && 'no commit or tag', !/^\d{4}-\d{2}-\d{2}$/.test(out.fetched || '') && 'no fetch date (YYYY-MM-DD)', !out.license && 'no license', !out.changes && 'no "changes:"'].filter(Boolean);
  out.ok = bad.length === 0; out.why = bad.join(', ');
  const at = text.indexOf(FILES_HEADING);
  if (at >= 0) for (const l of text.slice(at).split(/\r?\n/)) { const m = /^([0-9a-f]{64})  (.+)$/.exec(l); if (m) out.hashes[m[2]] = m[1]; }
  return out;
}

const skillDirs = (root) => dirsOf(path.join(root, 'src', 'vendor')).flatMap((o) => dirsOf(path.join(root, 'src', 'vendor', o)).map((s) => ({ owner: o, name: s, dir: path.join(root, 'src', 'vendor', o, s) })));

/** Every problem of the vendor tree and its generated files, as "<tag> <where>: <why>" strings. [] means all is well. */
function check(root) {
  root = root || KIT; const P = []; const add = (tag, where, why) => P.push(tag + ' ' + where + ': ' + why);
  const src = loadSources(root); if (src.error) add('sources-invalid', 'vendor/sources.json', src.error);
  const seen = new Set();
  for (const s of src.skills) {
    const w = 'vendor/sources.json ' + (s && s.name);
    if (!s || !NAME.test(s.name || '')) { add('sources-invalid', w, 'name must be lowercase words joined by hyphens'); continue; }
    if (seen.has(s.name)) add('duplicate-skill', s.name, 'listed twice in vendor/sources.json: one copy per skill name'); seen.add(s.name);
    if (!/^https:\/\/\S+$/.test(s.upstream || '')) add('sources-invalid', w, 'upstream must be an https URL');
    if (!s.license) add('sources-invalid', w, 'license is missing ("none found" for a link-only skill)');
    if (s.status === 'vendored') {
      if (!s.owner || !NAME.test(s.owner)) add('sources-invalid', w, 'a vendored skill names its owner folder');
      for (const b of s.bundled === undefined ? [] : Array.isArray(s.bundled) ? s.bundled : [null]) if (!b || typeof b.file !== 'string' || !b.file || typeof b.license !== 'string' || b.license.trim().length < 3) add('sources-invalid', w, '"bundled" lists { "file": path inside the skill folder, "license": that file\'s own license line }');
      if (s.reason) add('sources-invalid', w, 'a vendored skill has no "reason"');
      if (!ALLOWED_LICENSES.includes(s.license)) add('license-not-allowed', s.name, s.license + ' is not on the allowed list (' + ALLOWED_LICENSES.join(', ') + '): link only');
    } else if (s.status === 'link-only') { if (!s.reason || !String(s.reason).trim()) add('sources-invalid', w, 'a link-only skill needs a reason'); if (s.owner && dirsOf(path.join(root, 'src', 'vendor', s.owner)).includes(s.name)) add('sources-invalid', w, 'is link-only but a folder of that name is in vendor/'); }
    else add('sources-invalid', w, 'status must be "vendored" or "link-only"');
  }
  const listed = src.skills.filter((s) => s && s.status === 'vendored');
  const disk = skillDirs(root);
  // One copy per skill name: by folder name across owners, and by the name inside every SKILL.md.
  const byName = {}; for (const d of disk) (byName[d.name] = byName[d.name] || []).push(d.owner + '/' + d.name);
  for (const [n, where] of Object.entries(byName)) if (where.length > 1) add('duplicate-skill', n, 'is in vendor/ more than once (' + where.join(', ') + ')');
  const declared = {}; for (const d of disk) for (const f of filesUnder(d.dir).filter((x) => /(^|\/)SKILL\.md$/.test(x))) { const n = frontName(rd(path.join(d.dir, f))); if (n) (declared[n] = declared[n] || []).push(d.owner + '/' + d.name + '/' + f); }
  for (const [n, where] of Object.entries(declared)) if (where.length > 1 && !byName[n]) add('duplicate-skill', n, 'two SKILL.md files declare it (' + where.join(', ') + ')');
  for (const [n, where] of Object.entries(declared)) if (byName[n] && where.length > 1) add('duplicate-skill', n, 'declared by more than one SKILL.md (' + where.join(', ') + ')');
  for (const d of disk) {
    const t = rd(path.join(d.dir, 'SKILL.md'));
    if (t === null) add('no-skill-md', d.owner + '/' + d.name, 'a vendored skill folder holds a SKILL.md'); else if (frontName(t) !== d.name) add('name-mismatch', d.name, 'the folder name is the skill name, but SKILL.md says "' + frontName(t) + '"');
    if (!listed.some((s) => s.owner === d.owner && s.name === d.name)) add('unlisted-skill', d.name, 'vendor/' + d.owner + '/' + d.name + ' is in vendor/ but not in vendor/sources.json as vendored');
  }
  for (const s of listed) if (s.owner && !disk.some((d) => d.owner === s.owner && d.name === s.name)) add('missing-skill', s.name, 'is listed as vendored but vendor/' + s.owner + '/' + s.name + ' does not exist');
  // Per owner: the license text, the source line, the hashes, the license's own conditions.
  for (const o of dirsOf(path.join(root, 'src', 'vendor'))) {
    const od = path.join(root, 'src', 'vendor', o); const lic = (rd(path.join(od, 'LICENSE')) || '');
    if (!lic.trim()) add('no-license', o, 'vendor/' + o + '/LICENSE is missing or empty: without the upstream license text nothing here may be copied');
    const mine = listed.filter((s) => s.owner === o); const names = Array.from(new Set(mine.map((s) => s.license)));
    if (names.length > 1) add('sources-invalid', o, 'one owner folder, one license (' + names.join(', ') + ')');
    const L = names[0]; const sc = parseSource(rd(path.join(od, 'SOURCE.md')));
    if (L && lic.trim() && LICENSE_SIGNS[L] && !LICENSE_SIGNS[L](lic)) add('license-mismatch', o, 'vendor/' + o + '/LICENSE is not the text of ' + L);
    if (!sc.ok) { add('no-source-line', o, 'vendor/' + o + '/SOURCE.md: ' + sc.why + ' (source: <url> | commit: <sha> | fetched: <date> | license: <name> | changes: none)'); continue; }
    if (!sc.copyright) add('copyright-missing', o, 'vendor/' + o + '/SOURCE.md needs a "copyright:" line: the holder as found upstream, or "no copyright holder stated upstream"');
    if (L && sc.license !== L) add('source-license-mismatch', o, 'SOURCE.md says ' + sc.license + ', vendor/sources.json says ' + L);
    if (sc.changed.length && /^none$/i.test(sc.changes)) add('changes-none-but-changed', o, 'SOURCE.md lists changed files but says "changes: none"');
    if (!/^none$/i.test(sc.changes) && !sc.changed.length) add('changes-not-listed', o, 'SOURCE.md says there are changes but lists no "changed:" files');
    if (L === 'Apache-2.0' && !filesUnder(od).some((f) => /^NOTICE/i.test(f)) && !/^none/i.test(sc.notice || '')) add('notice-missing', o, 'Apache-2.0: keep upstream\'s NOTICE file in vendor/' + o + '/, or say "notice: none" in SOURCE.md when it has none');
    if (L === 'CC-BY-4.0') { const st = rd(path.join(od, 'SOURCE.md')); if (!sc.credit || !st.includes('creativecommons.org/licenses/by/4.0') || !sc.changes) add('attribution-missing', o, 'CC BY 4.0 needs credit (a "credit:" line), a link to the license and an indication of changes in SOURCE.md'); }
    const now = {}; for (const f of filesUnder(od)) if (f !== 'SOURCE.md') now[f] = hashFile(path.join(od, f));
    for (const f of Object.keys(now)) { if (!(f in sc.hashes)) add('added-file', o + '/' + f, 'is not in the hash list of SOURCE.md'); else if (sc.hashes[f] !== now[f]) add('changed-file', o + '/' + f, 'differs from the hash in SOURCE.md: vendored files are taken as they are, or SOURCE.md says what changed'); }
    for (const f of Object.keys(sc.hashes)) if (!(f in now)) add('removed-file', o + '/' + f, 'is in the hash list of SOURCE.md but gone');
  }
  // A minified or bundled file, or a large one, is third-party code nobody has read: it passes only when sources.json lists it with its own license line.
  for (const d of disk) {
    const entry = listed.find((s) => s.owner === d.owner && s.name === d.name); const ok = new Set(((entry && Array.isArray(entry.bundled)) ? entry.bundled : []).filter((b) => b && typeof b.license === 'string' && b.license.trim().length >= 3).map((b) => b.file));
    for (const f of filesUnder(d.dir)) {
      let size = 0; try { size = fs.statSync(path.join(d.dir, f)).size; } catch (e) { /* gone */ }
      if ((BUNDLED_NAME.test(f) || size > MAX_FILE_BYTES) && !ok.has(f)) add('bundled-file', 'vendor/' + d.owner + '/' + d.name + '/' + f, (BUNDLED_NAME.test(f) ? 'is a minified or bundled file' : 'is over ' + MAX_FILE_BYTES / 1024 + ' KB') + ': it may carry third-party code without its notice. Look at it by hand; it stays only when vendor/sources.json lists it under "bundled" with its own license line, otherwise make the skill link-only');
    }
  }
  // A skill that installs by default must not point at a vendored skill that does not.
  for (const p of references(root).problems) add('dangling-reference', p.from, p.why);
  // The generated files.
  const gen = generate(root); const cur = (f) => rd(path.join(root, f));
  if (gen['src/vendor/LINKS.md'] !== cur('src/vendor/LINKS.md')) add('links-stale', 'vendor/LINKS.md', 'is not what vendor/sources.json says: node src/scripts/vendor.js --write');
  if (gen['src/vendor/README.md'] !== undefined && gen['src/vendor/README.md'] !== cur('src/vendor/README.md')) add('gaps-stale', 'vendor/README.md', 'the known-gaps list between ' + GAPS_START + ' and ' + GAPS_END + ' is not what the reference check finds: node src/scripts/vendor.js --write');
  if (cur('README.md') !== null && gen['README.md'] !== cur('README.md')) add('readme-stale', 'README.md', 'the skills table between ' + VSTART + ' and ' + VEND + ' is not what vendor/sources.json says: node src/scripts/vendor.js --write');
  if (cur('LICENSE') !== null) { if (!/Permission is hereby granted/.test(cur('LICENSE'))) add('root-license', 'LICENSE', 'the kit\'s own license text is gone'); if (gen['LICENSE'] !== cur('LICENSE')) add('license-section-stale', 'LICENSE', 'the "' + THIRD_PARTY + '" section is not what vendor/sources.json says: node src/scripts/vendor.js --write'); }
  return P;
}

/** Which other skills each vendored skill points at: by name in backticks, by a vendor/<owner>/<skill>/ path, or by a ../<skill>/ path that leaves its own folder.
 *  A skill that installs by default (flow: true) must have every target installed by default too, and every ../ path must resolve: those are problems.
 *  The same references from an opt-in skill are warnings (listed in vendor/README.md): the project may not list the target, or it may not exist here.
 *  Returns { problems: [{ from, to, why }], warnings: [{ from, to, why }] }, both sorted. */
function references(root) {
  root = root || KIT; const all = loadSources(root).skills.filter((s) => s && s.status === 'vendored' && s.owner); const names = new Set(all.map((s) => s.name));
  const problems = []; const warnings = [];
  for (const meta of all) {
    const dir = path.join(root, 'src', 'vendor', meta.owner, meta.name); const found = new Map();
    for (const f of filesUnder(dir).filter((x) => TEXT_FILE.test(x))) {
      const text = rd(path.join(dir, f)); if (text === null) continue; const depth = f.split('/').length - 1;
      for (const m of text.matchAll(/`([a-z0-9]+(?:-[a-z0-9]+)*)`/g)) if (names.has(m[1]) && m[1] !== meta.name) found.set(m[1], { to: m[1], kind: 'skill' });
      for (const m of text.matchAll(/\bvendor\/[a-z0-9-]+\/([a-z0-9-]+)\//g)) if (names.has(m[1]) && m[1] !== meta.name) found.set(m[1], { to: m[1], kind: 'skill' });
      for (const m of text.matchAll(/(?:^|[^.\w/])((?:\.\.\/)+)([a-z0-9][a-z0-9-]*)\/([\w./-]*)/g)) {
        if (m[1].length / 3 <= depth) continue; // stays inside the skill's own folder
        if (m[2] === meta.name) continue;
        if (names.has(m[2])) found.set(m[2], { to: m[2], kind: 'skill' }); else found.set('../' + m[2], { to: m[1] + m[2] + '/' + m[3].replace(/[.,;:)]+$/, ''), kind: 'missing', name: m[2] });
      }
    }
    const isDefault = !!meta.flow;
    for (const [key, r] of found) {
      const target = all.find((s) => s.name === key);
      if (r.kind === 'missing') (isDefault ? problems : warnings).push({ from: meta.name, to: r.to, why: '`' + meta.name + '` points to `' + r.to + '`, which is not a vendored skill (not in vendor/sources.json as vendored)' });
      else if (isDefault && !target.flow) problems.push({ from: meta.name, to: key, why: '`' + meta.name + '` installs by default but points to `' + key + '`, which installs only when listed under "vendor": install it by default too ("flow": true in vendor/sources.json)' });
      else if (!isDefault && !target.flow) warnings.push({ from: meta.name, to: key, why: '`' + meta.name + '` points to `' + key + '`, which installs only when it is listed under "vendor" too' });
    }
  }
  const by = (a, b) => ((a.from + ' ' + a.to) < (b.from + ' ' + b.to) ? -1 : 1);
  return { problems: problems.sort(by), warnings: warnings.sort(by) };
}

/** The exact shell command that installs a link-only skill by hand into .claude/skills/<name>, from its upstream URL (run from the project root). */
function installCommand(s) {
  const dest = '.claude/skills/' + s.name; const m = /^https:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\/tree\/([^/]+)(?:\/(.+?))?)?\/?$/.exec(s.upstream || '');
  if (!m) return 'copy the skill folder from ' + s.upstream + ' into ' + dest;
  const url = 'https://github.com/' + m[1] + '/' + m[2] + '.git'; const ref = m[3]; const sub = m[4]; const tmp = m[2] + '-src';
  if (!sub) return 'git clone ' + url + ' ' + dest;
  const pinned = /^[0-9a-f]{40}$/.test(ref || '');
  return (pinned ? 'git clone ' + url + ' ' + tmp + ' && git -C ' + tmp + ' checkout ' + ref : 'git clone --depth 1 ' + (ref ? '--branch ' + ref + ' ' : '') + url + ' ' + tmp) + ' && cp -r ' + tmp + '/' + sub + ' ' + dest;
}

const ownerRepo = (root, owner) => { const sc = parseSource(rd(path.join(root, 'src', 'vendor', owner, 'SOURCE.md'))); return (sc.url || '').replace(/^https?:\/\//, '').replace(/\/$/, ''); };
const installOf = (s) => (s.status === 'link-only' ? INSTALLS.link : s.flow ? INSTALLS.flow : INSTALLS.optin);
const ordered = (skills) => skills.slice().sort((a, b) => ((a.owner || '~') + '/' + a.name < (b.owner || '~') + '/' + b.name ? -1 : 1));

/** What LINKS.md, the README (its table) and LICENSE (its third-party section) should hold now: { 'vendor/LINKS.md': text, 'README.md': text, 'LICENSE': text }.
 *  README and LICENSE are the current files with only the generated part replaced (a file that is not there is not in the result). */
function generate(root) {
  root = root || KIT; const all = loadSources(root).skills.filter((s) => s && s.name); const vend = ordered(all.filter((s) => s.status === 'vendored')); const link = ordered(all.filter((s) => s.status === 'link-only'));
  const links = ['# Skills Agentio does not ship (links only)', '',
    'Generated from `vendor/sources.json` by `node src/scripts/vendor.js --write`; do not edit by hand. Every skill listed there as link-only is named here with its upstream, what was found, and why it was not copied.', '',
    'Agentio copies another author\'s skill only where its license clearly allows redistribution (see [README.md](README.md)). These skills are not in this repo: use them from their authors.', ''];
  if (!link.length) links.push('_None: every candidate is copied._', '');
  for (const s of link) links.push('## `' + s.name + '`', '', '- Upstream: ' + s.upstream, '- License found: ' + s.license, '- Why it is not copied: ' + s.reason, '- Install: clone it yourself into `.claude/skills/' + s.name + '`; Agentio does not ship it. From the project root:', '', '  ```sh', '  ' + installCommand(s), '  ```', '', '  On a machine with no internet, copy the cloned folder in by hand.', '');
  const out = { 'src/vendor/LINKS.md': links.join('\n').replace(/\n+$/, '\n') };
  const table = ['| skill | license | where | installs |', '|---|---|---|---|'].concat(vend.map((s) => '| ' + s.name + ' | ' + s.license + ' | src/vendor/' + s.owner + '/' + s.name + ' | ' + installOf(s) + ' |'), link.map((s) => '| ' + s.name + ' | ' + s.license + ' | ' + s.upstream + ' | ' + INSTALLS.link + ' |')).join('\n');
  const readme = rd(path.join(root, 'README.md'));
  if (readme !== null) {
    const block = VSTART + '\n' + table + '\n' + VEND; const a = readme.indexOf(VSTART); const b = readme.indexOf(VEND);
    out['README.md'] = a >= 0 && b > a ? readme.slice(0, a) + block + readme.slice(b + VEND.length) : readme.replace(/\n*$/, '\n') + '\n## Third-party skills\n\n' + block + '\n';
  }
  const vr = rd(path.join(root, 'src', 'vendor', 'README.md'));
  if (vr !== null && vr.includes(GAPS_START) && vr.includes(GAPS_END)) {
    const w = references(root).warnings; const body = w.length ? w.map((x) => '- ' + x.why + '.').join('\n') : '_None._';
    out['src/vendor/README.md'] = vr.slice(0, vr.indexOf(GAPS_START)) + GAPS_START + '\n' + body + '\n' + vr.slice(vr.indexOf(GAPS_END));
  }
  const license = rd(path.join(root, 'LICENSE'));
  if (license !== null) {
    const m = new RegExp('^' + THIRD_PARTY + '\\r?\\n', 'm').exec(license); const head = m ? license.slice(0, m.index) : license.replace(/\s*$/, '\n\n');
    const owners = Array.from(new Set(vend.map((s) => s.owner))); const lines = [THIRD_PARTY, '-'.repeat(THIRD_PARTY.length),
      'Agentio copies the skills below, unedited, from their authors, each under its own license; the full license text of each is in src/vendor/<owner>/LICENSE.', 'Generated from src/vendor/sources.json by node src/scripts/vendor.js --write.', ''];
    for (const o of owners) { lines.push(ownerRepo(root, o) + ' · ' + (vend.find((s) => s.owner === o).license) + ' · src/vendor/' + o + '/LICENSE'); lines.push('  ' + (parseSource(rd(path.join(root, 'src', 'vendor', o, 'SOURCE.md'))).copyright || 'copyright: not recorded')); for (const s of vend.filter((x) => x.owner === o)) lines.push('  ' + s.name + ' · ' + s.license + ' · src/vendor/' + o + '/' + s.name); lines.push(''); }
    out['LICENSE'] = head + lines.join('\n');
  }
  return out;
}
/** Writes what generate() says. */
function write(root) { root = root || KIT; for (const [f, text] of Object.entries(generate(root))) fs.writeFileSync(path.join(root, f), text); }

/** Writes vendor/<owner>/SOURCE.md. With meta { url, commit|tag, fetched, license, changes, changed[], credit, notice, notes[], local[] } the whole
 *  file is made; without, the head of the existing one is kept and only the hash list is rewritten. Hashes are those of the files on disk now. */
function seal(root, owner, meta) {
  root = root || KIT; const od = path.join(root, 'src', 'vendor', owner); const file = path.join(od, 'SOURCE.md'); let head;
  if (meta) {
    const L = meta.license; const parts = ['source: ' + meta.url, meta.tag && !meta.commit ? 'tag: ' + meta.tag : 'commit: ' + meta.commit, 'fetched: ' + meta.fetched, 'license: ' + L, 'changes: ' + meta.changes];
    if (meta.changed && meta.changed.length) parts.push('changed: ' + meta.changed.join(', '));
    head = ['# Source: ' + owner, '', parts.join(' | ')];
    if (meta.copyright) head.push('copyright: ' + meta.copyright); if (meta.credit) head.push('credit: ' + meta.credit); if (meta.notice) head.push('notice: ' + meta.notice); if (L === 'CC-BY-4.0') head.push('license-link: ' + CC_BY_LINK);
    if (meta.notes && meta.notes.length) head.push('', ...meta.notes);
    if (meta.local && meta.local.length) head.push('', LOCAL_HEADING, '', ...meta.local);
    head = head.join('\n');
  } else { const t = rd(file); if (t === null) throw new Error('vendor/' + owner + '/SOURCE.md does not exist: give the source details'); const at = t.indexOf(FILES_HEADING); head = (at >= 0 ? t.slice(0, at) : t).replace(/\s*$/, ''); }
  const hashes = filesUnder(od).filter((f) => f !== 'SOURCE.md').map((f) => hashFile(path.join(od, f)) + '  ' + f);
  fs.writeFileSync(file, head + '\n\n' + FILES_HEADING + '\n\n' + hashes.join('\n') + '\n');
}

// ---- what the installer uses ----
const flowSkills = (root) => loadSources(root).skills.filter((s) => s.status === 'vendored' && s.flow);
/** skip(rel) for the install part that copies vendor/ into .claude/skills/flow/vendor/: only the skills the flow calls, and the LICENSE
 *  (and NOTICE) and SOURCE.md of each owner that has one. rel is the path under vendor/. */
function flowSkip(root) {
  const f = flowSkills(root); const owners = new Set(f.map((s) => s.owner)); const keep = new Set(f.map((s) => s.owner + '/' + s.name));
  return (rel) => {
    const p = rel.split('/');
    if (p.length === 1) return !owners.has(p[0]);
    if (p.length === 2) return !(keep.has(rel) || /^(LICENSE|NOTICE|SOURCE\.md$)/i.test(p[1]));
    return !keep.has(p[0] + '/' + p[1]);
  };
}
/** The message when a "vendor" list from agentio.config.json cannot be used, else null. */
function validateOptIn(list, root) {
  if (list === undefined || list === null) return null;
  if (!Array.isArray(list) || list.some((n) => typeof n !== 'string')) return '"vendor" must be a list of skill names, e.g. "vendor": ["task-observer"] (see vendor/README.md)';
  const src = loadSources(root).skills;
  for (const [i, n] of list.entries()) {
    if (list.indexOf(n) !== i) return '"vendor" names `' + n + '` twice';
    const s = src.find((x) => x.name === n);
    if (!s) return '"vendor" names `' + n + '`, which is not in vendor/sources.json. Valid names: ' + src.filter((x) => x.status === 'vendored').map((x) => x.name).sort().join(', ');
    if (s.status !== 'vendored') return '"vendor" names `' + n + '`, which is link-only: Agentio does not ship it (' + (s.reason || 'no reason given') + '). Take it out of the list and install it by hand. Upstream: ' + s.upstream + ' (license ' + s.license + '). From the project root: ' + installCommand(s) + ' (more in vendor/LINKS.md)';
  }
  return null;
}
/** The files of the opted-in skills as the installer writes them: { '<name>/<file>': Buffer }. The owner's LICENSE (and NOTICE) and SOURCE.md go in the
 *  skill's folder unless the skill has its own file of that name: an installed copy records its commit and license. */
function optInOutputs(list, root) {
  root = root || KIT; const out = {};
  for (const n of list || []) {
    const s = loadSources(root).skills.find((x) => x.name === n); const sd = path.join(root, 'src', 'vendor', s.owner, n); const od = path.join(root, 'src', 'vendor', s.owner); const own = filesUnder(sd);
    for (const f of own) out[n + '/' + f] = fs.readFileSync(path.join(sd, f));
    for (const f of fs.readdirSync(od, { withFileTypes: true }).filter((e) => e.isFile() && /^(LICENSE|NOTICE|SOURCE\.md$)/i.test(e.name)).map((e) => e.name)) if (!own.includes(f)) out[n + '/' + f] = fs.readFileSync(path.join(od, f));
  }
  return out;
}

/** What `node src/scripts/vendor.js --check` reads (scripts/guide.js shows it as the form check of these paths). */
const CHECKED = { cmd: 'node src/scripts/vendor.js --check', reads: ['src/vendor'] };
module.exports = { CHECKED, ALLOWED_LICENSES, MAX_FILE_BYTES, GAPS_START, GAPS_END, references, installCommand, check, generate, write, seal, loadSources, parseSource, hashFile, flowSkip, validateOptIn, optInOutputs, VSTART, VEND };

if (require.main === module) {
  const args = process.argv.slice(2); const flag = args.find((a) => a.startsWith('--')); const pos = args.filter((a) => !a.startsWith('--'));
  if (flag === '--seal') { const root = path.resolve(pos[1] || KIT); try { seal(root, pos[0]); console.log('vendor/' + pos[0] + '/SOURCE.md: hash list written.'); } catch (e) { console.error(e.message); process.exit(1); } }
  else {
    const root = path.resolve(pos[0] || KIT);
    if (flag === '--write') { write(root); console.log('vendor/LINKS.md, the README table and the third-party section of LICENSE written.'); }
    else if (flag === '--check' || !flag) { const p = check(root); const w = references(root).warnings; if (w.length) console.log('Vendor warnings (opt-in skills; listed in vendor/README.md):\n  ' + w.map((x) => x.why).join('\n  ')); if (p.length) { console.error('Vendor problems:\n  ' + p.join('\n  ')); process.exit(1); } console.log('Vendor OK: ' + loadSources(root).skills.length + ' skills listed, hashes and generated files current.'); }
    else { console.error('node src/scripts/vendor.js --check|--write [dir]  or  --seal <owner> [dir]'); process.exit(1); }
  }
}
