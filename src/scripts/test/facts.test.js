'use strict';
const TMP = require('../../../test/tmp.js');
// The facts scan: no private fact (an app's name, a ticket key, the owner's name, private paths, Hebrew letters) in a file that ships.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const S = require(path.join(ROOT, 'src', 'scripts', 'facts-scan.js'));
// Built from pieces so that this test file does not hold a private fact in one piece.
const COMPANY = 'Kay' + 'hut', DB = 'PG' + 'lite', DOMAIN = 'rec' + 'ipe', STACK = 'Ne' + 'on';
const APP = 'zb' + 'ite', KEY = 'KA' + 'N-123', FIRST = 'Eli' + 'ya', PATH_ = 'app/' + 'server/src', HOST = 'neon' + '.tech', HEB = '\u05e9\u05dc\u05d5\u05dd';
const tmp = () => TMP.make('agentiofacts-');
const put = (d, f, text) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), text); };

test('The real repo passes the scan: no private fact outside the config, the license, vendor and the allowlist', () => {
  const r = S.scanRepo(ROOT);
  assert.deepEqual(r.findings.map((f) => f.file + ':' + f.line + ' ' + f.pattern + ' ' + f.text), []);
});
test('Hebrew is allowed only in the kit\'s own UI string files and their tests, nothing wider (owner, 18 Dec)', () => {
  const allow = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'scripts', 'facts-allow.json'), 'utf8')).allow.filter((a) => a.pattern === 'hebrew' && /Hebrew UI/.test(a.reason)); // the language switch's entries (older ones keep their own reasons)
  assert.deepEqual(allow.map((a) => a.path).sort(), ['.claude/skills/flow/parts/interview-chat.js', '.claude/skills/flow/parts/interview-he.json', '.claude/skills/flow/parts/interview-live.js', 'src/workflow/skills/flow/parts/interview-chat.js', 'src/workflow/skills/flow/parts/interview-he.json', 'src/workflow/skills/flow/parts/interview-live.js',
    'src/workflow/skills/flow/test/interview-look.test.js', 'src/workflow/skills/flow/test/pages-look.test.js']);
  for (const a of allow) assert.ok(!/[*?]/.test(a.path) && /Hebrew UI/.test(a.reason), a.path + ': an exact path with its reason');
  // Every Hebrew entry with a glob: the engine's approval words (older), and the built pages' goldens, which carry the look's own strings
  // (the look is the default, owner 18 Dec). Nothing wider.
  const globs = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'scripts', 'facts-allow.json'), 'utf8')).allow.filter((a) => a.pattern === 'hebrew' && /[*?]/.test(a.path));
  assert.deepEqual(globs.map((a) => a.path), ['**/hooks/flow-lib.js', 'src/workflow/skills/flow/test/fixtures/pages/*.html']);
  assert.match(globs[1].reason, /goldens of the built pages/);
  const d = tmp(); put(d, 'src/notes.md', 'note ' + HEB + '\n'); put(d, 'src/workflow/skills/flow/parts/interview-he.json', '{"a":"' + HEB + '"}\n');
  const r = S.scanRepo(d, { allow });
  assert.deepEqual(r.findings.map((f) => f.file + ' ' + f.pattern), ['src/notes.md hebrew'], 'any other file with Hebrew still fails');
});

test('Any Agentio file that matches a private-fact pattern outside the config and allowlist fails the scan and names file, line and pattern', () => {
  const d = tmp();
  put(d, 'src/guides/x/SKILL.md', 'fine line\nuse ' + APP + ' here\nand ' + KEY + ' there\n');
  put(d, 'a.js', '// by ' + FIRST + '\nconst p = "' + PATH_ + '";\n');
  put(d, 'b.md', 'see https://x.' + HOST + '/db\nsay ' + HEB + '\n');
  put(d, 'c.md', 'C:/Us' + 'ers/someone/Desktop/x\n');
  // A chance run of letters inside an embedded image's base64 names nothing; the same letters in the line's own text still fail.
  put(d, 'e.html', '<img src="data:image/png;base64,AAAA' + APP + 'BBBB==">\n<img src="data:image/png;base64,AAAA"> ' + APP + '\n');
  const r = S.scanRepo(d);
  assert.equal(r.findings.some((f) => f.file === 'e.html' && f.line === 1), false, 'base64 of an image is not text');
  assert.ok(r.findings.some((f) => f.file === 'e.html' && f.line === 2 && f.pattern === 'private-app-name'), 'text beside an image still counts');
  const hit = (file, line, pattern) => assert.ok(r.findings.some((f) => f.file === file && f.line === line && f.pattern === pattern), file + ':' + line + ' ' + pattern + '\n' + JSON.stringify(r.findings));
  hit('src/guides/x/SKILL.md', 2, 'private-app-name'); hit('src/guides/x/SKILL.md', 3, 'ticket-key');
  hit('a.js', 1, 'owner-name'); hit('a.js', 2, 'private-app-path');
  hit('b.md', 1, 'private-host'); hit('b.md', 2, 'hebrew'); hit('c.md', 1, 'machine-path');
  assert.equal(r.findings.some((f) => f.line === 1 && f.file === 'src/guides/x/SKILL.md'), false, 'a clean line is not reported');
  assert.match(S.format(r.findings), /guides\/x\/SKILL\.md:2/);
  // the command line exits 1 and prints the line
  const out = cp.spawnSync(process.execPath, [path.join(ROOT, 'src', 'scripts', 'facts-scan.js'), d], { encoding: 'utf8' });
  assert.equal(out.status, 1); assert.match(out.stdout + out.stderr, /guides\/x\/SKILL\.md:2/);
});
test('The scan matches every spelling of the app name and ticket key, not only one', () => {
  for (const t of [APP, APP.toUpperCase(), APP[0].toUpperCase() + APP.slice(1), 'my-' + APP + '-v2']) assert.ok(S.scanText('f.md', t, []).length, t);
  for (const t of ['KA' + 'N-1', 'KA' + 'N-99999', 'ka' + 'n-12']) assert.ok(S.scanText('f.md', t, []).some((f) => f.pattern === 'ticket-key'), t);
  for (const t of ['KANBAN', 'KA' + 'N-', 'ka' + 'n- ', 'a plan', 'zbit', 'recipes']) assert.deepEqual(S.scanText('f.md', t, []), [], 'not a fact: ' + t);
});
test('The excluded places are not scanned: the license and vendor copies; docs/ is scanned like any folder', () => {
  const d = tmp();
  for (const f of ['src/vendor/a/b/SKILL.md', 'src/vendor/a/b/reference/x.md', 'src/vendor/a/LICENSE', 'src/vendor/a/NOTICE.md', '.claude/skills/flow/vendor/a/b/SKILL.md', '.claude/skills/flow/vendor/a/LICENSE']) put(d, f, APP + ' ' + KEY + ' ' + HEB + '\n');
  assert.deepEqual(S.scanRepo(d).findings, []);

  put(d, 'docs/other/x.md', APP + '\n'); assert.equal(S.scanRepo(d).findings.length, 1, 'only the listed places are excluded, not docs');
  put(d, 'docs/decisions/new-file.md', APP + '\n'); assert.ok(S.scanRepo(d).findings.some((f) => f.file === 'docs/decisions/new-file.md'), 'a NEW file under docs/decisions is scanned');
  assert.equal(S.EXCLUDED.some((g) => /docs\//.test(g)), false);
});
test('The root LICENSE is excluded only for its MIT text block: the generated third-party section is scanned', () => {
  const d = tmp(); const mit = 'MIT License\n\nCopyright (c) 2026 ' + FIRST + '\n\nPermission is hereby granted.\n\n';
  put(d, 'LICENSE', mit + 'Third-party skills\n------------------\ngithub.com/a/b · MIT · vendor/a/LICENSE\n  Copyright (c) 2026 Someone\n'); assert.deepEqual(S.scanRepo(d).findings, [], 'the MIT block may name its owner');
  put(d, 'LICENSE', mit + 'Third-party skills\n------------------\ngithub.com/a/b · MIT · vendor/a/LICENSE\n  Copyright (c) 2026 ' + APP + '\n'); const r = S.scanRepo(d).findings; assert.equal(r.length, 1, JSON.stringify(r)); assert.equal(r[0].file, 'LICENSE'); assert.equal(r[0].line, 10, 'the line number is the real one');
  put(d, 'LICENSE', mit + 'Third-party skills\n' + KEY + '\n'); assert.ok(S.scanRepo(d).findings.some((x) => x.file === 'LICENSE' && x.pattern === 'ticket-key'));
  assert.equal(S.EXCLUDED.includes('LICENSE'), false, 'not excluded whole');
  const real = S.scanRepo(path.join(__dirname, '..', '..', '..')); assert.deepEqual(real.findings, []);
});
test('The vendor exclusion is narrow: only the upstream files; SOURCE.md, LINKS.md, sources.json and vendor/README.md are ours and are scanned', () => {
  const d = tmp();
  for (const f of ['src/vendor/a/SOURCE.md', 'src/vendor/LINKS.md', 'src/vendor/sources.json', 'src/vendor/README.md']) { put(d, f, 'by ' + FIRST + '\n'); assert.ok(S.scanRepo(d).findings.some((x) => x.file === f), f + ' is scanned'); }
  put(d, 'src/vendor/a/b/SKILL.md', 'by ' + FIRST + '\n'); assert.equal(S.scanRepo(d).findings.some((x) => x.file === 'src/vendor/a/b/SKILL.md'), false, 'the upstream skill file is not');
});
test('File and folder names are scanned with the same patterns as the text', () => {
  const d = tmp(); put(d, APP + '-notes.txt', 'clean\n'); put(d, KEY + '/a.md', 'clean\n'); put(d, 'fine/ok.md', 'clean\n');
  const r = S.scanRepo(d);
  assert.deepEqual(r.findings.map((f) => f.file + ' ' + f.pattern).sort(), [APP + '-notes.txt private-app-name', KEY + '/a.md ticket-key'].sort());
  assert.ok(r.findings.every((f) => f.line === 0), 'a name hit has no line');
  assert.match(S.format(r.findings), new RegExp(APP + '-notes\\.txt'));
  const ok = S.scanRepo(d, { allow: [{ path: APP + '-notes.txt', pattern: 'private-app-name', anyLine: true, reason: 'a test of the allowlist for names' }] });
  assert.equal(ok.findings.length, 1);
});
test('Allowlist entries match path + pattern + the exact line, so another line with the same word still fails', () => {
  const d = tmp();
  put(d, 'README.md', 'Credit: ' + FIRST + ' M.\ngit clone https://example.com/' + FIRST.toLowerCase() + '/x\nAnd ' + FIRST + ' says hi\n');
  const allow = [{ path: 'README.md', pattern: 'owner-name', line: 'Credit: ' + FIRST + ' M.', reason: 'the credit line' }, { path: 'README.md', pattern: 'owner-name', lineRe: '^git clone https://example\\.com/', reason: 'the clone URL' }];
  const r = S.scanRepo(d, { allow });
  assert.deepEqual(r.findings.map((f) => f.line), [3]); assert.deepEqual(r.unusedAllow, []);
  assert.throws(() => S.scanRepo(d, { allow: [{ path: 'README.md', pattern: 'owner-name', reason: 'no line given' }] }), /line/);
  assert.equal(S.scanRepo(d, { allow: [{ path: 'README.md', pattern: 'owner-name', anyLine: true, reason: 'the whole file is allowed on purpose' }] }).findings.length, 0);
});
test('The real allowlist: README covers only the credit line and the clone URL; under docs/ only the overview page\'s clone-URL line, and the build plan is gone', () => {
  const a = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'scripts', 'facts-allow.json'), 'utf8')).allow;
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8').split('\n').filter((l) => S.PATTERNS.some((p) => p.name === 'owner-name' && p.re.test(l)));
  assert.ok(readme.length >= 1);
  for (const e of a.filter((x) => x.path === 'README.md')) assert.ok(!e.anyLine && (e.line || e.lineRe), 'README entry is line-specific');
  const fake = S.scanText('README.md', 'Also ' + FIRST + ' did a thing', a); assert.equal(fake.length, 1, 'another README line with the name fails');
  // docs/: only the overview page's clone URL (the repo lives under the owner's account), line-specific like the README's.
  const docs = a.filter((e) => /^docs\//.test(e.path));
  // ...and the trusted list of the flow reports, which is data: the owner's GitHub login, on its one "users" line.
  assert.deepEqual(docs.map((e) => e.path), ['docs/overview.html', 'docs/flow-reports/trusted.json'], 'the only allowlist entries under docs/ are the overview page and the trusted list');
  assert.ok(docs.every((e) => !e.anyLine && e.lineRe), 'every docs/ entry is line-specific');
  assert.ok(/git clone/.test(docs[0].lineRe), 'the overview entry covers the clone line only'); assert.ok(/"users"/.test(docs[1].lineRe), 'the trusted-list entry covers the users line only');
  assert.equal(S.scanText('docs/flow-reports/trusted.json', ' "_help": "' + FIRST + ' did a thing"', a).length, 1, 'another line of the trusted list with the name fails');
  assert.equal(S.scanText('docs/overview.html', 'Also ' + FIRST + ' did a thing', a).length, 1, 'another overview line with the name fails');
  assert.equal(fs.existsSync(path.join(ROOT, 'docs', 'plan')), false, 'the plan used to build the kit is not kept in the public repo');
  assert.equal(S.scanText('docs/plan/new.md', APP, a).length, 1);
  assert.equal(S.scanText('docs/decisions/0001-x.md', APP, a).length, 1);
});
test('Stack and domain words: company, test-database and stack choices are banned in guides and root docs; domain words in guides only', () => {
  for (const f of ['src/guides/x/SKILL.md', 'README.md', 'a/b.md']) for (const w of [COMPANY, DB]) assert.ok(S.scanText(f, 'we use ' + w, []).length, f + ' ' + w);
  for (const w of [STACK, STACK.toLowerCase() + ' branch', 'Ha' + 'iku', 'R' + '2', 'Fast' + 'ify', 'Driz' + 'zle']) {
    assert.ok(S.scanText('src/guides/x/SKILL.md', 'uses ' + w + ' here', []).length, 'guides: ' + w);
    assert.ok(S.scanText('README.md', 'uses ' + w + ' here', []).length, 'README: ' + w);
  }
  for (const w of [STACK, 'Ha' + 'iku', 'R' + '2']) assert.deepEqual(S.scanText('docs/x.md', 'uses ' + w + ' here', []).filter((f) => f.pattern !== 'stack-as-law'), [], 'elsewhere it is an ordinary word: ' + w);
  for (const w of [DOMAIN, DOMAIN + 's', 'co' + 'ok', 'ch' + 'ef', 'ingre' + 'dient']) {
    assert.ok(S.scanText('src/guides/x/SKILL.md', 'a ' + w + ' app', []).length, 'guides: ' + w);
    assert.deepEqual(S.scanText('docs/x.md', 'a ' + w + ' app', []), [], 'not in docs: ' + w);
  }
  assert.deepEqual(S.scanText('src/guides/x/SKILL.md', 'a Postgres example, a precooked meal? no', []), [], 'ordinary words stay fine');
});
test('An allowlist entry (path + pattern + reason) silences only that pattern in that path; a reason is required', () => {
  const d = tmp();
  put(d, 'README.md', 'by ' + FIRST + '\nbut also ' + APP + '\n');
  put(d, 'x/hooks/ok.js', 'say ' + HEB + '\n');
  put(d, 'other/ok.js', 'say ' + HEB + '\n');
  const allow = [{ path: 'README.md', pattern: 'owner-name', anyLine: true, reason: 'credit' }, { path: '**/hooks/ok.js', pattern: 'hebrew', anyLine: true, reason: 'approval words' }];
  const r = S.scanRepo(d, { allow });
  assert.deepEqual(r.findings.map((f) => f.file + ':' + f.line + ' ' + f.pattern).sort(), ['other/ok.js:1 hebrew', 'README.md:2 private-app-name'].sort());
  assert.deepEqual(r.unusedAllow, []);
  const stale = S.scanRepo(d, { allow: allow.concat([{ path: 'gone.md', pattern: '*', anyLine: true, reason: 'was needed once' }]) });
  assert.equal(stale.unusedAllow.length, 1, 'an entry that matches nothing is reported');
  assert.throws(() => S.scanRepo(d, { allow: [{ path: 'README.md', pattern: 'owner-name', anyLine: true }] }), /reason/);
  assert.throws(() => S.scanRepo(d, { allow: [{ path: 'README.md', pattern: 'no-such-pattern', anyLine: true, reason: 'x' }] }), /no-such-pattern/);
});
test('No file may name the private app: no allowlist entry covers that pattern, by name or by "*"', () => {
  const a = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'scripts', 'facts-allow.json'), 'utf8')).allow;
  assert.deepEqual(a.filter((e) => e.pattern === '*' || e.pattern === 'private-app-name').map((e) => e.path), []);
});
test('The role-scoped patterns (rule numbers, card ids, gate names, the test site) also cover the guides the roles moved into, and the decision records', () => {
  for (const f of ['src/guides/x/SKILL.md', '.claude/skills/x/SKILL.md', 'docs/decisions/0007-x.md', 'src/team/roles/x.md']) {
    for (const t of ['see rule 26', 'card 0001 ships', 'before Gate B', 'https://x-staging.onren' + 'der.com']) assert.ok(S.scanText(f, t, []).length, f + ': ' + t);
  }
  assert.deepEqual(S.scanText('src/guides/x/SKILL.md', 'the user approves the plan', []), []);
});
test('The allowlist file is small, every entry has a reason and is still needed, and no entry covers a whole folder of guides', () => {
  const file = path.join(ROOT, 'src', 'scripts', 'facts-allow.json'); const a = JSON.parse(fs.readFileSync(file, 'utf8')).allow;
  assert.ok(a.length <= 30, 'allowlist has ' + a.length + ' entries');
  for (const e of a) { assert.ok(e.reason && e.reason.length > 10, JSON.stringify(e)); assert.doesNotMatch(e.path, /^src\/guides\//, 'guides carry no private fact: ' + e.path); }
  assert.deepEqual(S.scanRepo(ROOT).unusedAllow, []);
});
test('Protected: the scanner and its allowlist are kit files while a flow is open', () => {
  const m = /const KIT_SOURCE = (\/.*\/);/.exec(fs.readFileSync(path.join(ROOT, 'src', 'workflow', 'hooks', 'flow-guard.js'), 'utf8')); assert.ok(m); const re = eval(m[1]);
  assert.ok(re.test('src/scripts/facts-scan.js')); assert.ok(re.test('src/scripts/facts-allow.json')); assert.equal(re.test('src/scripts/other.js'), false);
});
test('The scan lists files the way git does (tracked and new, not ignored), and a plain folder is walked', () => {
  const d = tmp(); cp.spawnSync('git', ['init', '-q'], { cwd: d });
  put(d, '.gitignore', 'ignored/\n'); put(d, 'ignored/x.md', APP + '\n'); put(d, 'new.md', APP + '\n');
  assert.deepEqual(S.scanRepo(d).findings.map((f) => f.file), ['new.md']);
});
