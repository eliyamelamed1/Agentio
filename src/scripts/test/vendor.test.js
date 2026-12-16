'use strict';
const TMP = require('../../../test/tmp.js');
// T7: other people's skills live in vendor/, copied only where the license allows, unedited, with a source line and a hash list per
// owner. scripts/vendor.js checks it and generates LINKS.md, the README table and the root LICENSE's third-party section.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const V = require(path.join(ROOT, 'src', 'scripts', 'vendor.js'));
const tmp = () => TMP.make('agentiovendor-').replace(/\\/g, '/');
const put = (d, f, text) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), text); };
const read = (d, f) => fs.readFileSync(path.join(d, f), 'utf8');
const MIT = 'MIT License\n\nCopyright (c) 2026 A Person\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software.\n';
const APACHE = '                                 Apache License\n                           Version 2.0, January 2004\n';
const CCBY = 'Attribution 4.0 International\n\n=====\n\nCreative Commons Corporation\n';
const ROOT_LICENSE = 'MIT License\n\nCopyright (c) 2026 The Kit\n\nPermission is hereby granted.\n\n';
const SKILL = (n) => '---\nname: ' + n + '\ndescription: a skill\n---\nbody of ' + n + '\n';
const META = (o) => Object.assign({ url: 'https://github.com/acme/skills', commit: 'abc1234def', fetched: '2026-12-05', license: 'MIT', changes: 'none', copyright: 'Copyright (c) 2026 A Person' }, o);

/** A small valid world: one vendored owner (acme: foo, qux), one link-only skill (bar). Built with the module's own seal/write. */
function fixture(opts) {
  opts = opts || {}; const d = tmp();
  put(d, 'src/vendor/acme/LICENSE', MIT); put(d, 'src/vendor/acme/foo/SKILL.md', SKILL('foo')); put(d, 'src/vendor/acme/foo/extra.md', 'more\r\ntext\r\n'); put(d, 'src/vendor/acme/qux/SKILL.md', SKILL('qux'));
  put(d, 'src/vendor/sources.json', JSON.stringify({ skills: [
    { name: 'foo', owner: 'acme', upstream: 'https://github.com/acme/skills/tree/main/skills/foo', license: 'MIT', status: 'vendored', flow: true },
    { name: 'qux', owner: 'acme', upstream: 'https://github.com/acme/skills/tree/main/skills/qux', license: 'MIT', status: 'vendored' },
    { name: 'bar', upstream: 'https://github.com/other/bar', license: 'none found', status: 'link-only', reason: 'no license found' }] }, null, 2));
  put(d, 'README.md', '# T\n\n<!-- vendor:start -->\n<!-- vendor:end -->\n'); put(d, 'LICENSE', ROOT_LICENSE + 'Third-party skills\n');
  V.seal(d, 'acme', META(opts.meta)); V.write(d);
  return d;
}
const tags = (d) => V.check(d).map((p) => String(p));
const has = (d, re) => tags(d).some((p) => re.test(p));

test('A fixture built by seal and write passes the check', () => { assert.deepEqual(tags(fixture()), []); });

test('A vendor folder with no LICENSE file fails the build', () => {
  const d = fixture(); fs.rmSync(path.join(d, 'src/vendor/acme/LICENSE'));
  assert.ok(has(d, /no-license.*acme/), tags(d).join('\n'));
  const e = fixture(); put(e, 'src/vendor/acme/LICENSE', ''); assert.ok(has(e, /no-license.*acme/), 'an empty LICENSE counts as none');
  const f = fixture(); put(f, 'src/vendor/other/baz/SKILL.md', SKILL('baz')); assert.ok(has(f, /no-license.*other/), 'a new owner folder with no LICENSE');
});
test('A LICENSE whose text is not the license named in sources.json fails; so does a license outside the allowed list', () => {
  const d = fixture(); put(d, 'src/vendor/acme/LICENSE', APACHE); V.seal(d, 'acme', META()); assert.ok(has(d, /license-mismatch.*acme/), tags(d).join('\n'));
  const e = fixture(); const j = JSON.parse(read(e, 'src/vendor/sources.json')); j.skills[0].license = 'CC-BY-NC-4.0'; j.skills[1].license = 'CC-BY-NC-4.0'; put(e, 'src/vendor/sources.json', JSON.stringify(j)); V.seal(e, 'acme', META({ license: 'CC-BY-NC-4.0' }));
  assert.ok(has(e, /license-not-allowed/), tags(e).join('\n'));
  assert.deepEqual(V.ALLOWED_LICENSES, ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'CC-BY-4.0']);
});

test('A vendor folder with no source line fails the build', () => {
  const none = fixture(); fs.rmSync(path.join(none, 'src/vendor/acme/SOURCE.md')); assert.ok(has(none, /no-source-line.*acme/), tags(none).join('\n'));
  const empty = fixture(); put(empty, 'src/vendor/acme/SOURCE.md', '# Source\n\nsome words but no source line\n'); assert.ok(has(empty, /no-source-line.*acme/));
  // Every part of the line counts: url, commit or tag, date, license.
  for (const [what, line] of [['url', 'source: not-a-url | commit: abc1234 | fetched: 2026-12-05 | license: MIT | changes: none'], ['commit', 'source: https://github.com/acme/skills | fetched: 2026-12-05 | license: MIT | changes: none'],
    ['date', 'source: https://github.com/acme/skills | commit: abc1234 | fetched: yesterday | license: MIT | changes: none'], ['license', 'source: https://github.com/acme/skills | commit: abc1234 | fetched: 2026-12-05 | changes: none'],
    ['changes', 'source: https://github.com/acme/skills | commit: abc1234 | fetched: 2026-12-05 | license: MIT']]) {
    const d = fixture(); put(d, 'src/vendor/acme/SOURCE.md', line + '\n'); assert.ok(has(d, /no-source-line.*acme/), what + ': ' + tags(d).join('\n'));
  }
  const tag = fixture({ meta: { commit: null, tag: 'v3.14.0' } }); assert.deepEqual(tags(tag), [], 'a tag in place of a commit is a source line too');
  const lic = fixture({ meta: { license: 'Apache-2.0' } }); assert.ok(has(lic, /source-license-mismatch.*acme/), 'the license on the source line is the one in sources.json');
});

test('A skill already in vendor is not copied twice', () => {
  const d = fixture(); put(d, 'src/vendor/acme2/LICENSE', MIT); put(d, 'src/vendor/acme2/foo/SKILL.md', SKILL('foo')); V.seal(d, 'acme2', META());
  assert.ok(has(d, /duplicate-skill.*foo/), tags(d).join('\n'));
  const e = fixture(); const j = JSON.parse(read(e, 'src/vendor/sources.json')); j.skills.push(Object.assign({}, j.skills[0])); put(e, 'src/vendor/sources.json', JSON.stringify(j)); assert.ok(has(e, /duplicate-skill.*foo/), 'the same name twice in sources.json');
  const f = fixture(); put(f, 'src/vendor/acme/foo/nested/SKILL.md', SKILL('foo')); assert.ok(has(f, /duplicate-skill.*foo|nested-skill/), 'a second SKILL.md of the same name inside a skill');
  const g = fixture(); put(g, 'src/vendor/acme/qux/SKILL.md', SKILL('foo')); V.seal(g, 'acme', META()); assert.ok(has(g, /name-mismatch.*qux/), 'the folder name is the skill name');
});

test('The link-only list names every skill that was not copied', () => {
  const d = fixture(); const links = read(d, 'src/vendor/LINKS.md');
  assert.match(links, /bar/); assert.match(links, /https:\/\/github\.com\/other\/bar/); assert.match(links, /no license found/); assert.match(links, /clone it yourself into `\.claude\/skills\/bar`/); assert.match(links, /Agentio does not ship it/);
  assert.doesNotMatch(links, /\bfoo\b/, 'a vendored skill is not on the link-only list');
  fs.writeFileSync(path.join(d, 'src/vendor/LINKS.md'), links.replace(/.*bar.*\n/g, '')); assert.ok(has(d, /links-stale/), tags(d).join('\n'));
  fs.rmSync(path.join(d, 'src/vendor/LINKS.md')); assert.ok(has(d, /links-stale/), 'a missing LINKS.md');
  // A link-only entry needs a reason and an upstream URL; a vendored one must not carry a reason.
  const e = fixture(); const j = JSON.parse(read(e, 'src/vendor/sources.json')); delete j.skills[2].reason; put(e, 'src/vendor/sources.json', JSON.stringify(j)); assert.ok(has(e, /sources-invalid.*bar/), tags(e).join('\n'));
  // A skill in no list at all (a folder in vendor/ that sources.json does not know) is not hidden.
  const f = fixture(); put(f, 'src/vendor/acme/new/SKILL.md', SKILL('new')); assert.ok(has(f, /unlisted-skill.*new/), tags(f).join('\n'));
  const g = fixture(); fs.rmSync(path.join(g, 'src/vendor/acme/qux'), { recursive: true }); assert.ok(has(g, /missing-skill.*qux/), tags(g).join('\n'));
});
test('Every skill the owner named as a candidate is in sources.json, vendored or link-only: none is dropped silently', () => {
  const names = new Set(V.loadSources(ROOT).skills.map((s) => s.name));
  for (const n of ['impeccable', 'task-observer', 'neon', 'neon-postgres', 'emil-design-eng', 'apple-design', 'animation-vocabulary', 'find-animation-opportunities', 'improve-animations', 'review-animations', 'pick-ui-library', 'prototype',
    'to-spec', 'to-tickets', 'domain-modeling', 'codebase-design', 'improve-codebase-architecture', 'grilling', 'grill-me', 'grill-with-docs', 'i-have-adhd']) assert.ok(names.has(n), n + ' is in neither list');
});

test('The generated files are checked: LINKS.md, the README table and the root LICENSE section', () => {
  const d = fixture();
  assert.match(read(d, 'README.md'), /<!-- vendor:start -->[\s\S]*foo[\s\S]*MIT[\s\S]*src\/vendor\/acme\/foo[\s\S]*<!-- vendor:end -->/);
  assert.match(read(d, 'LICENSE'), /^MIT License[\s\S]*Third-party skills\n[\s\S]*foo · MIT · src\/vendor\/acme\/foo/);
  assert.ok(read(d, 'LICENSE').startsWith(ROOT_LICENSE), 'the kit\'s own MIT text stays as it was');
  put(d, 'README.md', read(d, 'README.md').replace('qux', 'zzz')); assert.ok(has(d, /readme-stale/), tags(d).join('\n'));
  V.write(d); assert.deepEqual(tags(d), [], 'write repairs it');
  put(d, 'LICENSE', read(d, 'LICENSE').replace('qux · MIT', 'qux · GPL')); assert.ok(has(d, /license-section-stale/), tags(d).join('\n'));
  put(d, 'LICENSE', 'Not the kit text\n'); assert.ok(has(d, /root-license/) && has(d, /license-section-stale/), 'the root LICENSE must keep the kit text');
  put(d, 'LICENSE', ROOT_LICENSE + 'Third-party skills\n'); V.write(d); assert.deepEqual(tags(d), [], 'write is idempotent');
  const once = V.generate(d); assert.deepEqual(V.generate(d), once);
});

test('A file under vendor/ changed, added or removed without SOURCE.md saying so fails; a listed change passes', () => {
  const d = fixture(); put(d, 'src/vendor/acme/foo/SKILL.md', SKILL('foo') + 'one more line\n'); assert.ok(has(d, /changed-file.*acme\/foo\/SKILL\.md/), tags(d).join('\n'));
  const e = fixture(); put(e, 'src/vendor/acme/foo/new.md', 'x'); assert.ok(has(e, /added-file.*acme\/foo\/new\.md/), tags(e).join('\n'));
  const f = fixture(); fs.rmSync(path.join(f, 'src/vendor/acme/foo/extra.md')); assert.ok(has(f, /removed-file.*acme\/foo\/extra\.md/), tags(f).join('\n'));
  const g = fixture(); put(g, 'src/vendor/acme/LICENSE', MIT + '\nan edit\n'); assert.ok(has(g, /changed-file.*acme\/LICENSE/), 'the LICENSE is hashed too');
  // CRLF checkouts do not change a hash.
  const h = fixture(); put(h, 'src/vendor/acme/foo/extra.md', 'more\ntext\n'); assert.deepEqual(tags(h), [], 'line endings are not an edit');
  // A change SOURCE.md names: "changes:" says what, "changed:" lists the files; the rest still has to match.
  const i = fixture(); put(i, 'src/vendor/acme/foo/SKILL.md', SKILL('foo') + 'one more line\n'); V.seal(i, 'acme', META({ changes: 'one line added to foo', changed: ['foo/SKILL.md'] }));
  assert.deepEqual(tags(i), [], 'a named change passes: ' + tags(i).join('\n')); put(i, 'src/vendor/acme/qux/SKILL.md', SKILL('qux') + 'x\n'); assert.ok(has(i, /changed-file.*acme\/qux\/SKILL\.md/));
  const j = fixture(); put(j, 'src/vendor/acme/SOURCE.md', read(j, 'src/vendor/acme/SOURCE.md').replace('changes: none', 'changes: none | changed: foo/SKILL.md')); assert.ok(has(j, /changes-none-but-changed/), tags(j).join('\n'));
});

test('Apache-2.0 needs the NOTICE file kept (or SOURCE.md saying there is none); CC BY needs the credit, the license link and the changes', () => {
  const mk = (extra) => { const d = tmp(); put(d, 'src/vendor/ap/LICENSE', APACHE); put(d, 'src/vendor/ap/s/SKILL.md', SKILL('s')); put(d, 'src/vendor/sources.json', JSON.stringify({ skills: [{ name: 's', owner: 'ap', upstream: 'https://github.com/ap/x', license: 'Apache-2.0', status: 'vendored' }] }));
    put(d, 'README.md', '<!-- vendor:start -->\n<!-- vendor:end -->\n'); put(d, 'LICENSE', ROOT_LICENSE + 'Third-party skills\n'); if (extra.notice) put(d, 'src/vendor/ap/NOTICE.md', 'notice text\n'); V.seal(d, 'ap', META(Object.assign({ license: 'Apache-2.0' }, extra.meta))); V.write(d); return d; };
  assert.ok(has(mk({}), /notice-missing.*ap/), 'no NOTICE and no "notice: none"');
  assert.deepEqual(tags(mk({ notice: true })), [], 'a NOTICE file kept'); assert.deepEqual(tags(mk({ meta: { notice: 'none' } })), [], 'the source says upstream has none');
  const cc = (meta) => { const d = tmp(); put(d, 'src/vendor/cc/LICENSE', CCBY); put(d, 'src/vendor/cc/s/SKILL.md', SKILL('s')); put(d, 'src/vendor/sources.json', JSON.stringify({ skills: [{ name: 's', owner: 'cc', upstream: 'https://github.com/cc/x', license: 'CC-BY-4.0', status: 'vendored' }] }));
    put(d, 'README.md', '<!-- vendor:start -->\n<!-- vendor:end -->\n'); put(d, 'LICENSE', ROOT_LICENSE + 'Third-party skills\n'); V.seal(d, 'cc', META(Object.assign({ license: 'CC-BY-4.0' }, meta))); V.write(d); return d; };
  assert.ok(has(cc({}), /attribution-missing.*cc/), 'no credit line');
  assert.deepEqual(tags(cc({ credit: 'Jane Doe, https://example.org' })), [], 'credit + the license link (added by seal) + changes line');
});

test('The real repo: vendor/ passes the check, every vendored skill is a folder named as its SKILL.md says, and nothing under workflow/ is left', () => {
  assert.deepEqual(V.check(ROOT), []);
  assert.equal(fs.existsSync(path.join(ROOT, 'src', 'workflow', 'vendor')), false, 'src/workflow/vendor moved to vendor/');
  for (const s of V.loadSources(ROOT).skills.filter((x) => x.status === 'vendored')) {
    const f = path.join(ROOT, 'src', 'vendor', s.owner, s.name, 'SKILL.md'); assert.ok(fs.existsSync(f), f); assert.match(fs.readFileSync(f, 'utf8'), new RegExp('^---\\r?\\n[\\s\\S]*?\\bname:\\s*["\']?' + s.name + '["\']?\\s*\\r?\\n'), s.name);
    assert.ok(ROOT_ALLOWED.includes(s.license), s.name + ': ' + s.license);
  }
  for (const o of fs.readdirSync(path.join(ROOT, 'src', 'vendor'), { withFileTypes: true }).filter((e) => e.isDirectory())) { assert.ok(fs.existsSync(path.join(ROOT, 'src', 'vendor', o.name, 'LICENSE')), o.name + ' has no LICENSE'); assert.ok(fs.existsSync(path.join(ROOT, 'src', 'vendor', o.name, 'SOURCE.md')), o.name + ' has no SOURCE.md'); }
  const links = fs.readFileSync(path.join(ROOT, 'src', 'vendor', 'LINKS.md'), 'utf8');
  for (const s of V.loadSources(ROOT).skills.filter((x) => x.status === 'link-only')) { assert.ok(links.includes('`' + s.name + '`') && links.includes(s.upstream) && links.includes(s.reason), s.name); }
});

// ---- review fixes (T7 review) ----
const setSources = (d, fn) => { const j = JSON.parse(read(d, 'src/vendor/sources.json')); fn(j.skills); put(d, 'src/vendor/sources.json', JSON.stringify(j, null, 2)); V.write(d); };

test('A minified, bundled or large file in a vendored folder fails the check unless sources.json lists it with its own license line', () => {
  for (const name of ['lib.min.js', 'lib.umd.js', 'LIB.UMD.JS']) { const d = fixture(); put(d, 'src/vendor/acme/foo/scripts/' + name, 'x'); V.seal(d, 'acme', META()); assert.ok(has(d, new RegExp('bundled-file.*acme/foo/scripts/' + name, 'i')), name + ': ' + tags(d).join('\n')); }
  const big = fixture(); put(big, 'src/vendor/acme/foo/data.json', 'x'.repeat(V.MAX_FILE_BYTES + 1)); V.seal(big, 'acme', META()); assert.ok(has(big, /bundled-file.*acme\/foo\/data\.json.*300 KB/), tags(big).join('\n'));
  const edge = fixture(); put(edge, 'src/vendor/acme/foo/data.json', 'x'.repeat(V.MAX_FILE_BYTES)); V.seal(edge, 'acme', META()); assert.deepEqual(tags(edge), [], 'exactly 300 KB is fine');
  const ok = fixture(); put(ok, 'src/vendor/acme/foo/scripts/lib.min.js', 'x'); V.seal(ok, 'acme', META());
  setSources(ok, (s) => { s[0].bundled = [{ file: 'scripts/lib.min.js', license: 'MIT, Copyright (c) 2020 Someone Else' }]; }); assert.deepEqual(tags(ok), [], 'listed with its own license line: ' + tags(ok).join('\n'));
  setSources(ok, (s) => { s[0].bundled = [{ file: 'src/scripts/lib.min.js', license: '' }]; }); assert.ok(has(ok, /sources-invalid/) && has(ok, /bundled-file/), 'a listing with no license line does not count');
  setSources(ok, (s) => { s[0].bundled = [{ file: 'src/scripts/other.min.js', license: 'MIT, Copyright (c) 2020 X' }]; }); assert.ok(has(ok, /bundled-file.*lib\.min\.js/), 'a listing for another file does not cover it');
  assert.ok(has(ok, /bundled-file/) && !has(fixture(), /bundled-file/));
});
test('A skill installed by default must not point at a vendored skill that is opt-in or not vendored; opt-in skills only warn', () => {
  const withRef = (text, flowQux, fooFlow) => { const d = fixture(); put(d, 'src/vendor/acme/foo/SKILL.md', SKILL('foo') + text); V.seal(d, 'acme', META()); setSources(d, (s) => { s[0].flow = fooFlow !== false; if (flowQux) s[1].flow = true; }); return d; };
  const named = withRef('Call the Skill tool with `qux` for style.\n'); assert.ok(has(named, /dangling-reference foo:.*installs by default.*`qux`/s), tags(named).join('\n'));
  assert.deepEqual(tags(withRef('Call the Skill tool with `qux` for style.\n', true)), [], 'installed by default too: fine');
  assert.ok(has(withRef('See vendor/acme/qux/SKILL.md\n'), /dangling-reference.*qux/s), 'a vendor path counts');
  assert.ok(has(withRef('See ../qux/SKILL.md\n'), /dangling-reference.*qux/s), 'a sibling path counts');
  assert.ok(has(withRef('See ../ghost/SKILL.md\n'), /dangling-reference.*ghost.*not a vendored skill/s), 'a path to something that is not vendored');
  assert.deepEqual(tags(withRef('A word: qux, and `some-other-thing`, and reference/x.md\n')), [], 'plain words and unknown backticked words are not references');
  const inner = fixture(); put(inner, 'src/vendor/acme/foo/reference/a.md', 'See ../b.md and ../reference/c.md\n'); V.seal(inner, 'acme', META()); assert.deepEqual(tags(inner), [], 'a ../ path that stays inside the skill folder is not a reference');
  // From an opt-in skill: a warning, not a problem; and the warning is listed in vendor/README.md between the markers.
  const w = fixture(); put(w, 'src/vendor/acme/qux/SKILL.md', SKILL('qux') + 'See `foo` and ../ghost/SKILL.md\n'); V.seal(w, 'acme', META());
  put(w, 'src/vendor/README.md', '# vendor\n\n' + V.GAPS_START + '\n' + V.GAPS_END + '\n'); setSources(w, () => {});
  assert.deepEqual(tags(w), [], 'warnings are not problems: ' + tags(w).join('\n'));
  const refs = V.references(w); assert.deepEqual(refs.problems, []); assert.equal(refs.warnings.length, 1); assert.match(refs.warnings[0].why, /qux.*ghost/);
  assert.match(read(w, 'src/vendor/README.md'), /<!-- vendor-gaps:start -->\n- `qux` points to `..\/ghost\/SKILL\.md`[^\n]*\n<!-- vendor-gaps:end -->/);
  put(w, 'src/vendor/README.md', read(w, 'src/vendor/README.md').replace(/- `qux`[^\n]*\n/, '')); assert.ok(has(w, /gaps-stale/), 'a README that does not list the warning is stale');
  V.write(w); assert.deepEqual(tags(w), []);
});
test('Every vendored skill needs a copyright line in SOURCE.md and it reaches the root LICENSE section', () => {
  const none = fixture({ meta: { copyright: null } }); assert.ok(has(none, /copyright-missing.*acme/), tags(none).join('\n'));
  const d = fixture({ meta: { copyright: 'no copyright holder stated upstream' } }); assert.deepEqual(tags(d), []); assert.match(read(d, 'LICENSE'), /vendor\/acme\/LICENSE\n  no copyright holder stated upstream\n/);
  assert.match(read(fixture(), 'LICENSE'), /vendor\/acme\/LICENSE\n  Copyright \(c\) 2026 A Person\n/);
});
test('install command and the optional files: a link-only skill gets the exact command from its upstream URL', () => {
  const sha = 'fd00b34ef636a3b69b82e500b18370664dc9274e';
  assert.equal(V.installCommand({ name: 'x', upstream: 'https://github.com/o/r/tree/' + sha + '/.claude/skills/x' }), 'git clone https://github.com/o/r.git r-src && git -C r-src checkout ' + sha + ' && cp -r r-src/.claude/skills/x .claude/skills/x');
  assert.equal(V.installCommand({ name: 'x', upstream: 'https://github.com/o/r/tree/main/skills/x' }), 'git clone --depth 1 --branch main https://github.com/o/r.git r-src && cp -r r-src/skills/x .claude/skills/x');
  assert.equal(V.installCommand({ name: 'bar', upstream: 'https://github.com/other/bar' }), 'git clone https://github.com/other/bar.git .claude/skills/bar');
  const links = read(fixture(), 'src/vendor/LINKS.md'); assert.match(links, /```sh\n  git clone https:\/\/github\.com\/other\/bar\.git \.claude\/skills\/bar\n  ```/);
});
test('optInOutputs and the flow skip carry each owner\'s LICENSE, NOTICE and SOURCE.md next to its skills', () => {
  const d = fixture(); put(d, 'src/vendor/acme/NOTICE.md', 'n\n'); V.seal(d, 'acme', META());
  const out = V.optInOutputs(['qux'], d); assert.deepEqual(Object.keys(out).sort(), ['qux/LICENSE', 'qux/NOTICE.md', 'qux/SKILL.md', 'qux/SOURCE.md']);
  assert.match(String(out['qux/SOURCE.md']), /commit: abc1234def[\s\S]*license: MIT/);
  const skip = V.flowSkip(d); assert.equal(skip('acme/SOURCE.md'), false); assert.equal(skip('acme/LICENSE'), false); assert.equal(skip('acme/NOTICE.md'), false); assert.equal(skip('acme/foo/SKILL.md'), false); assert.equal(skip('acme/qux/SKILL.md'), true);
});
test('Opt-in messages: an unknown name lists the valid ones; a link-only name shows its upstream and the clone command', () => {
  const d = fixture(); const bad = V.validateOptIn(['nope'], d); assert.match(bad, /`nope`, which is not in vendor\/sources\.json\. Valid names: foo, qux$/);
  const link = V.validateOptIn(['bar'], d); assert.match(link, /`bar`, which is link-only/); assert.ok(link.includes('https://github.com/other/bar'), link); assert.ok(link.includes('git clone https://github.com/other/bar.git .claude/skills/bar'), link); assert.match(link, /no license found/);
  const real = V.validateOptIn(['impeccable'], ROOT); assert.ok(real.includes('https://github.com/pbakaus/impeccable/tree/') && real.includes('Apache-2.0') && real.includes('git clone https://github.com/pbakaus/impeccable.git impeccable-src && git -C impeccable-src checkout ') && real.includes('cp -r impeccable-src/.claude/skills/impeccable .claude/skills/impeccable'), real);
  assert.ok(real.includes('Valid names') === false);
});
test('The real repo: impeccable is link-only and not redistributed; every owner has its copyright line; vendor/ is small', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'src', 'vendor', 'pbakaus')), false, 'src/vendor/pbakaus is gone');
  const s = V.loadSources(ROOT).skills.find((x) => x.name === 'impeccable'); assert.equal(s.status, 'link-only'); assert.equal(s.license, 'Apache-2.0'); assert.equal(s.reason, 'bundles third-party code without its notice; large; needs the network at use time'); assert.equal(s.owner, undefined);
  const links = fs.readFileSync(path.join(ROOT, 'src', 'vendor', 'LINKS.md'), 'utf8'); assert.match(links, /## `impeccable`[\s\S]*License found: Apache-2\.0[\s\S]*git clone https:\/\/github\.com\/pbakaus\/impeccable\.git impeccable-src && git -C impeccable-src checkout [0-9a-f]{40} && cp -r impeccable-src\/\.claude\/skills\/impeccable \.claude\/skills\/impeccable/);
  const lic = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'); assert.doesNotMatch(lic, /pbakaus\/impeccable · /, 'no vendored line for it in the LICENSE section');
  const want = { ayghri: 'Copyright (c) 2026 Ayoub Ghriss', emilkowalski: 'Copyright (c) 2026 Emil Kowalski', mattpocock: 'Copyright (c) 2026 Matt Pocock', neondatabase: 'no copyright holder stated upstream', rebelytics: 'Copyright (c) 2026 Eoghan Henn / rebelytics.com' };
  for (const [o, c] of Object.entries(want)) { assert.ok(V.parseSource(fs.readFileSync(path.join(ROOT, 'src', 'vendor', o, 'SOURCE.md'), 'utf8')).copyright.startsWith(c), o); assert.ok(lic.includes('src/vendor/' + o + '/LICENSE\n  ' + c), 'LICENSE section: ' + o); }
  const size = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);
  assert.ok(size(path.join(ROOT, 'src', 'vendor')) < 1.8 * 1024 * 1024, 'src/vendor/ is ' + size(path.join(ROOT, 'src', 'vendor')) + ' bytes');
  assert.ok(fs.readFileSync(path.join(ROOT, 'docs', 'decisions', fs.readdirSync(path.join(ROOT, 'docs', 'decisions')).find((n) => n.startsWith('0012'))), 'utf8').includes('must not contain bundled third-party code without its notice'));
});
test('The real repo: every skill that installs by default only points at skills that install by default, and the opt-in gaps are listed in vendor/README.md', () => {
  const r = V.references(ROOT); assert.deepEqual(r.problems, []);
  const retro = fs.readFileSync(path.join(ROOT, 'src', 'vendor', 'mattpocock', 'retro', 'SKILL.md'), 'utf8'); assert.match(retro, /writing-for-agents/);
  assert.equal(V.loadSources(ROOT).skills.find((s) => s.name === 'writing-for-agents').flow, true, 'retro calls it, so it installs with the flow');
  const readme = fs.readFileSync(path.join(ROOT, 'src', 'vendor', 'README.md'), 'utf8'); assert.ok(r.warnings.length > 0);
  for (const w of r.warnings) assert.ok(readme.includes(w.why), 'listed in vendor/README.md: ' + w.why);
  assert.match(readme, /`apple-design` points to `\.\.\/animation-performance\/SKILL\.md`/); assert.match(fs.readFileSync(path.join(ROOT, 'src', 'vendor', 'emilkowalski', 'SOURCE.md'), 'utf8'), /## Known gaps[\s\S]*animation-performance/);
});
test('src/vendor/README.md says what the check really covers and which skills need a network; no vendored script downloads anything', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'src', 'vendor', 'README.md'), 'utf8');
  assert.match(readme, /content changed/); assert.match(readme, /Hashes are of the content: line endings and file modes are normalised/); assert.doesNotMatch(readme, /any changed file/i);
  assert.match(readme, /`neon` and `neon-postgres` tell the agent to read/); assert.match(readme, /Every other vendored skill works with no network/);
  const NET = /\b(curl|wget|urllib|requests\.(get|post)|XMLHttpRequest)\b|\bfetch\(|https?:\/\/(?!localhost|127\.0\.0\.1)/i;
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const scripts = walk(path.join(ROOT, 'src', 'vendor')).filter((f) => /\.(sh|py|js|mjs|cjs|ts|cmd|ps1)$/.test(f) || /\/scripts\/[^/.]+$/.test(f)); assert.ok(scripts.length > 5);
  const hits = scripts.filter((f) => NET.test(fs.readFileSync(f, 'utf8').split(/\r?\n/).filter((l) => !/^\s*(#|\/\/)/.test(l)).join('\n'))); assert.deepEqual(hits.map((f) => path.relative(ROOT, f)), [], 'a vendored script that reaches the network at use time');
});
const ROOT_ALLOWED = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'CC-BY-4.0'];

test('node src/scripts/vendor.js --check exits 0 on the repo and 1 on a broken one, naming the problem; --write repairs', () => {
  const run = (d, ...a) => cp.spawnSync(process.execPath, [path.join(ROOT, 'src', 'scripts', 'vendor.js'), ...a, d], { encoding: 'utf8' });
  assert.equal(run(ROOT, '--check').status, 0);
  const d = fixture(); fs.rmSync(path.join(d, 'src/vendor/acme/LICENSE')); const r = run(d, '--check'); assert.equal(r.status, 1); assert.match(r.stdout + r.stderr, /no-license/);
  const e = fixture(); put(e, 'README.md', '# T\n\n<!-- vendor:start -->\nold\n<!-- vendor:end -->\n'); assert.equal(run(e, '--check').status, 1); assert.equal(run(e, '--write').status, 0); assert.equal(run(e, '--check').status, 0);
});
