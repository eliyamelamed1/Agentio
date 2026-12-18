#!/usr/bin/env node
'use strict';
// Facts scan: Agentio is public, so no file in it may carry a private fact (the name of a private app, a ticket key, the owner's name,
// that app's paths, Hebrew letters). Values that differ per project belong in agentio.config.json, not in a guide.
//   node src/scripts/facts-scan.js [dir]    exit 1 and print file:line pattern for every hit
// The patterns are put together from pieces on purpose: written in one piece they would match this file itself.
const fs = require('fs'); const path = require('path'); const cp = require('child_process');

const GUIDE_SCOPE = ['src/guides/**', '.claude/skills/**', 'README.md', 'AGENTS*.md', 'CLAUDE*.md', '*.md'];
// The team roles came from a private team's role files: its rulebook numbers, card ids, gate names and host stay out of them, and out
// of the guides most of that content moved into, and the kit's decision records.
const ROLE_SCOPE = ['src/team/**', '.claude/agents/**', 'src/guides/**', '.claude/skills/**', 'docs/decisions/**'];
const re = (...parts) => new RegExp(parts.join(''), 'i');
const PATTERNS = [
  { name: 'private-app-name', re: re('zb', 'ite'), why: 'the name of the private app' },
  { name: 'ticket-key', re: re('\\bKA', 'N-\\d+'), why: 'a Jira key' },
  { name: 'owner-name', re: re('eli', 'ya|mela', 'med'), why: 'the owner\'s name (credit lives in LICENSE and README)' },
  { name: 'private-app-path', re: /app\/(server|client|docs|shared)\b/, why: 'a path inside the private app' },
  { name: 'private-host', re: re('neon', '\\.tech'), why: 'a private service host' },
  { name: 'other-private-project', re: re('meta', 'emet'), why: 'the name of another private project' },
  { name: 'private-artifact-url', re: re('claude\\.ai/arti', 'fact/'), why: 'a link to a private artifact' },
  { name: 'stack-as-law', re: re('\\b(fasti', 'fy|driz', 'zle)\\b'), why: 'a stack choice of the private app' },
  { name: 'dated-owner-quote', re: re('\\(owner[, ]+(rule \\d+[, ]*)?\\d{4}-\\d{2}-\\d{2}\\)|owner rule \\d+'), why: 'a dated owner quote' },
  { name: 'machine-path', re: re('[A-Z]:[\\\\/]Us', 'ers[\\\\/]'), why: 'a path on someone\'s machine' },
  { name: 'private-company', re: re('Kay', 'hut'), why: 'the name of a private company' },
  { name: 'private-test-db', re: re('\\bPG', 'lite\\b'), why: 'a test database of the private app' },
  // Stack choices and domain words are ordinary words elsewhere; inside a guide or a root doc they read as a rule of one app.
  { name: 'stack-choice', scope: GUIDE_SCOPE, re: re('\\b(ne', 'on|r', '2|hai', 'ku|fasti', 'fy|driz', 'zle)\\b'), why: 'a stack choice of the private app, prescribed in a guide or root doc' },
  { name: 'private-domain', scope: ['src/guides/**', '.claude/skills/**'].concat(ROLE_SCOPE), re: re('\\b(reci', 'pes?|co', 'ok(s|ing|ed)?|ch', 'efs?|ingre', 'dients?)\\b'), why: 'the private app\'s domain words; use a neutral example' },
  { name: 'private-rule-number', scope: ROLE_SCOPE, re: /\brules? \d+\b/i, why: 'a numbered rule of a private rulebook; say the rule itself' },
  { name: 'private-card-id', scope: ROLE_SCOPE, re: /\bcards? \d{3,}\b/i, why: 'a card id of a private backlog' },
  { name: 'private-gate-name', scope: ROLE_SCOPE, re: /\bGate [AB]\b/, why: 'a private gate name; say "the review gate" or "the user\'s approval"' },
  { name: 'private-site', scope: ROLE_SCOPE, re: re('\\.onren', 'der\\.com'), why: 'the private app\'s test site; it belongs in urls.testSite' },
  { name: 'hebrew', re: /[\u0590-\u05FF]/, why: 'Hebrew letters (product copy of the private app)' },
];
/** The root LICENSE is scanned from this line on (the generated third-party section); above it is the kit's own MIT text, which names its owner. */
const LICENSE_SCANNED_FROM = /^Third-party skills\r?$/m;
/** Not scanned: the MIT text block of the root LICENSE (see LICENSE_SCANNED_FROM), and the upstream files of other people's skills (vendor/<owner>/<skill>/**, each owner's LICENSE and NOTICE, and the
 *  copies of those in .claude/skills/flow/vendor/). Narrow on purpose: each owner's SOURCE.md, LINKS.md, sources.json and vendor's README.md are ours and are scanned. */
const EXCLUDED = ['src/vendor/*/*/**', 'src/vendor/*/LICENSE', 'src/vendor/*/NOTICE*', '.claude/skills/flow/vendor/*/*/**', '.claude/skills/flow/vendor/*/LICENSE', '.claude/skills/flow/vendor/*/NOTICE*'];

/** A path glob: ** is any run of characters, * any run without a slash. */
function globRe(g) {
  return new RegExp('^' + g.split('**').map((p) => p.split('*').map((q) => q.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('.*') + '$');
}
const matches = (glob, file) => globRe(glob).test(file);

function loadAllow(file) {
  if (!fs.existsSync(file)) return [];
  const j = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(j) ? j : j.allow || [];
}
function checkAllow(allow) {
  for (const e of allow) {
    if (!e.path || !e.pattern || !e.reason || !String(e.reason).trim()) throw new Error('Allowlist entry needs path, pattern and a reason: ' + JSON.stringify(e));
    if (e.pattern !== '*' && !PATTERNS.some((p) => p.name === e.pattern)) throw new Error('Allowlist entry names an unknown pattern "' + e.pattern + '": ' + JSON.stringify(e));
    if (e.line === undefined && !e.lineRe && e.anyLine !== true) throw new Error('Allowlist entry needs the line it covers (line: exact text, or lineRe), or anyLine: true for a whole file: ' + JSON.stringify(e));
  }
}
/** Does this entry cover this hit? path + pattern + the line (exact text, a regex, or any line). A hit in a file NAME has line 0 and the path as its text. */
function covers(a, p, file, line, text) {
  if (!(a.pattern === '*' || a.pattern === p.name) || !matches(a.path, file)) return false;
  if (a.anyLine === true) return true;
  if (line === 0) return false;
  return a.line !== undefined ? text.trim() === String(a.line).trim() : new RegExp(a.lineRe).test(text);
}
// A scoped pattern looks at shipped text only: a part's own test/ folder (team/test, guides/test) names the words it checks for.
const inScope = (p, file) => !p.scope || (p.scope.some((g) => matches(g, file)) && !/(^|\/)test\//.test(file));

/** Every pattern hit in one file's text, and in its repo-relative path (line 0): [{ file, line, pattern, text }], minus what the allowlist covers. `used` collects entries that did cover a hit. */
function scanText(file, text, allow, used, noPath) {
  const out = [];
  const hit = (p, line, t) => {
    const e = (allow || []).find((a) => covers(a, p, file, line, t));
    if (e) { if (used) used.add(e); return; }
    out.push({ file, line, pattern: p.name, text: t.trim().slice(0, 120) });
  };
  if (!noPath) for (const p of PATTERNS) if (inScope(p, file) && p.re.test(file)) hit(p, 0, file);
  // The base64 of an embedded image (a result page's screenshots) is no text: a chance run of letters there names nothing.
  const DATA_URI = /data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+/g;
  text.split(/\r?\n/).forEach((line, i) => { const read = line.replace(DATA_URI, 'data:image'); for (const p of PATTERNS) if (inScope(p, file) && p.re.test(read)) hit(p, i + 1, line); });
  return out;
}

const SKIP_DIRS = new Set(['.git', 'node_modules', '.flow']);
/** The files git would track: tracked and new, not ignored. A folder that is not a git repo is walked. */
function listFiles(root) {
  const g = cp.spawnSync('git', ['-C', root, 'ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const top = cp.spawnSync('git', ['-C', root, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  if (g.status === 0 && top.status === 0 && fs.realpathSync(top.stdout.trim()) === fs.realpathSync(root)) return g.stdout.split('\0').filter(Boolean).filter((f) => fs.existsSync(path.join(root, f)));
  const acc = [];
  (function walk(rel) {
    for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(r); } else acc.push(r);
    }
  })('');
  return acc;
}
const isBinary = (buf) => buf.subarray(0, 8000).includes(0);

/** Scans every file of root. opts.allow replaces the allowlist file (for tests). Returns { findings, unusedAllow }. */
function scanRepo(root, opts) {
  const allow = opts && opts.allow ? opts.allow : loadAllow(path.join(root, 'src', 'scripts', 'facts-allow.json'));
  checkAllow(allow);
  const used = new Set(); const findings = [];
  for (const f of listFiles(root)) {
    if (EXCLUDED.some((g) => matches(g, f)) || f === 'src/scripts/facts-allow.json') continue;
    const buf = fs.readFileSync(path.join(root, f)); let text = isBinary(buf) ? '' : buf.toString('utf8');
    if (f === 'LICENSE') { const m = LICENSE_SCANNED_FROM.exec(text); text = m ? text.slice(0, m.index).replace(/[^\n]/g, '') + text.slice(m.index) : ''; } // blank lines keep the line numbers
    findings.push(...scanText(f, text, allow, used));
  }
  return { findings, unusedAllow: allow.filter((e) => !used.has(e)) };
}
const format = (findings) => findings.map((f) => f.file + (f.line ? ':' + f.line : ' (file name)') + '  ' + f.pattern + '  ' + f.text).join('\n');

module.exports = { PATTERNS, EXCLUDED, LICENSE_SCANNED_FROM, scanText, scanRepo, format, matches };

if (require.main === module) {
  const root = path.resolve(process.argv[2] || path.join(__dirname, '..', '..'));
  const r = scanRepo(root);
  if (r.findings.length) { console.error('Private facts found (move the value to agentio.config.json, or remove it):\n' + format(r.findings)); process.exit(1); }
  if (r.unusedAllow.length) { console.error('Allowlist entries that match nothing (delete them):\n' + r.unusedAllow.map((e) => '  ' + e.path + ' ' + e.pattern).join('\n')); process.exit(1); }
  console.log('Facts scan OK.');
}
