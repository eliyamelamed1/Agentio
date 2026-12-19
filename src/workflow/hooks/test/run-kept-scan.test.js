'use strict';
// Kept run scan (#150): an Auto run's folder (docs/flow-runs/<id>/) is committed to a public repo. In a repo with the facts scan
// (src/scripts/facts-scan.js), what it finds becomes [private] (only the matched word; a Hebrew run counts as one hit; embedded images
// are no text), the folder name loses the word too (as "private"), and a file that still fails after that is not kept and is flagged:
// ship then accepts the folder without it. The kept page is the English copy build-page writes (.flow/explain-kept.html), only while
// its stamp matches the live explain.html.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const path = require('path'); const crypto = require('crypto');
const HH = require('./helper');
const S = require('../flow-stats');
const T = require('../flow-timeline');
const SCAN = path.join(__dirname, '..', '..', '..', 'scripts', 'facts-scan.js');
const FACTS = require(SCAN);
const { git } = require('../../../../test/git-words.js');
const tmp = (p) => require('../../../../test/tmp').make(p).replace(/\\/g, '/');

const APP = 'z' + 'bite'; // the private app's name, in two pieces so this file passes the scan
const HEB = '\u05e9\u05dc\u05d5\u05dd \u05e2\u05d5\u05dc\u05dd'; // two Hebrew words: one run
const sha1 = (t) => crypto.createHash('sha1').update(t).digest('hex');
const withScan = (d) => { fs.mkdirSync(d + '/src/scripts', { recursive: true }); fs.copyFileSync(SCAN, d + '/src/scripts/facts-scan.js'); fs.writeFileSync(d + '/src/scripts/facts-allow.json', '{"allow":[]}'); };
const live = '<html><body>the result <button id="ivsw">' + HEB + '</button></body></html>';
const keptCopy = (stampOf, body) => '<!-- kept copy of explain.html sha1:' + sha1(stampOf) + ' -->\n' + body;
const hits = (rel, text) => FACTS.scanText(rel, text, [], null, false);

test('Kept run scan: when the log names a private app, the page carries Hebrew and the stamp is stale, should write [private] in the log, drop the page and flag it', () => {
  const d = HH.project(); withScan(d); HH.at(d, 'explain');
  fs.writeFileSync(d + '/.flow/explain.html', live);
  fs.writeFileSync(d + '/.flow/explain-kept.html', keptCopy('an older explain.html', '<html><body>the result</body></html>'));
  T.add(d, { k: 'review', note: 'the reviewer read ' + APP + '-v2/app.js and ' + APP.toUpperCase() + ' docs' });
  const state = Object.assign(HH.state(d), { task: 'compare with ' + APP + ' kit' });
  const rel = S.writeRun(d, state);
  assert.doesNotMatch(rel, new RegExp(APP, 'i'), 'the folder name loses the word');
  assert.match(rel, /-private-/, 'as "private"');
  assert.ok(!fs.existsSync(d + '/' + rel + '/result.html'), 'the stale page is not kept');
  const log = fs.readFileSync(d + '/' + rel + '/log.jsonl', 'utf8');
  assert.ok(log.includes('the reviewer read [private]-v2/app.js and [private] docs'), 'only the matched word goes: ' + log.slice(0, 400));
  assert.deepEqual(hits(rel + '/log.jsonl', log), [], 'the kept log passes the scan');
  assert.deepEqual(state.runDropped.map((x) => x.file), ['result.html'], 'the dropped page is flagged');
  assert.match(state.runDropped[0].why, /stale|explain/);
});

test('Kept run scan: when the stamp matches, should keep the English copy (no stamp line), a Hebrew run as one [private], images untouched', () => {
  const d = HH.project(); withScan(d); HH.at(d, 'explain');
  fs.writeFileSync(d + '/.flow/explain.html', live);
  const img = 'data:image/png;base64,QUJD' + APP + 'REVG'; // an image whose base64 happens to spell the word
  fs.writeFileSync(d + '/.flow/explain-kept.html', keptCopy(live, '<html><body><p>said ' + HEB + ' then</p><img src="' + img + '"></body></html>'));
  const state = HH.state(d);
  const rel = S.writeRun(d, state);
  const page = fs.readFileSync(d + '/' + rel + '/result.html', 'utf8');
  assert.ok(!page.startsWith('<!--'), 'the stamp line is not kept');
  assert.ok(page.includes('<p>said [private] then</p>'), page);
  assert.ok(page.includes(img), 'the image is no text');
  assert.deepEqual(hits(rel + '/result.html', page), []);
  assert.deepEqual(state.runDropped || [], []);
});

test('Kept run scan: in a repo without the scan, should keep explain.html as today', () => {
  const d = HH.project(); HH.at(d, 'explain');
  fs.writeFileSync(d + '/.flow/explain.html', live);
  const rel = S.writeRun(d, HH.state(d));
  assert.equal(fs.readFileSync(d + '/' + rel + '/result.html', 'utf8'), live);
});

test('Kept run scan: when the page was dropped and the explain page is rebuilt, ship should write the folder again and keep the page (review fix)', () => {
  const d = HH.project(); withScan(d); HH.at(d, 'explain');
  const page = '<html><body>the result</body></html>';
  fs.writeFileSync(d + '/.flow/explain.html', page);
  const state = HH.state(d);
  state.runDir = S.writeRun(d, state);
  assert.deepEqual(state.runDropped.map((x) => x.file), ['result.html']);
  assert.equal(S.runStale(d, state), true, 'a dropped file makes ship write the folder again');
  fs.writeFileSync(d + '/.flow/explain-kept.html', keptCopy(page, page));
  state.runDir = S.writeRun(d, state);
  assert.deepEqual(state.runDropped, []);
  assert.equal(fs.readFileSync(d + '/' + state.runDir + '/result.html', 'utf8'), page);
  assert.equal(S.runStale(d, state), false, 'all kept: nothing to write again');
});

// ---- ship: a stand-in GitHub tool first on the PATH (no network), origin a bare repo ----
const GH = tmp('fakegh-keptscan-');
fs.writeFileSync(GH + '/gh-fake.js', `'use strict';
const fs = require('fs'); const D = ${JSON.stringify(GH)};
const args = process.argv.slice(2); const a = args.join(' ');
const has = (f) => fs.existsSync(D + '/' + f);
const PR = '{"number":12,"url":"https://github.com/o/r/pull/12"}';
if (/^pr list --head /.test(a)) { process.stdout.write(has('pr') ? '[' + PR + ']' : '[]'); process.exit(0); }
if (/^pr create /.test(a)) { if (args.includes('--body-file')) fs.writeFileSync(D + '/body', fs.readFileSync(0, 'utf8')); fs.writeFileSync(D + '/pr', ''); process.stdout.write('https://github.com/o/r/pull/12\\n'); process.exit(0); }
if (/\\/protection$/.test(a)) { process.stdout.write('{"required_status_checks":{"strict":true,"contexts":["test"]}}'); process.exit(0); }
if (/labels/.test(a)) { process.stdout.write('[]'); process.exit(0); }
if (/contents\\/\\.github\\/workflows\\/auto-merge\\.yml/.test(a)) { process.stdout.write('{}'); process.exit(0); }
if (/^pr merge /.test(a)) process.exit(0);
process.stderr.write('unknown gh call: ' + a + '\\n'); process.exit(2);
`);
if (process.platform === 'win32') fs.writeFileSync(GH + '/gh.cmd', '@"' + process.execPath + '" "%~dp0gh-fake.js" %*\r\n');
else { fs.writeFileSync(GH + '/gh', '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/gh-fake.js" "$@"\n'); fs.chmodSync(GH + '/gh', 0o755); }
process.env.PATH = GH + path.delimiter + process.env.PATH;
const ok = (r) => assert.equal(r.status, 0, r.stderr);
const agentWrite = (dir, rel, text, type) => {
  HH.L.guard('independence').record([{ dir, rel }], { tool_name: 'Write', agent_id: 'agent-' + type + '-1', agent_type: type, tool_input: { content: text } });
  fs.writeFileSync(dir + '/' + rel, text);
};

test('Kept run scan: when the page was dropped, ship should accept the log alone and name the drop in the pull request', () => {
  const origin = tmp('keptscanorigin-'); ok(git(origin, 'init -q --bare'));
  const d = HH.project(); withScan(d); fs.writeFileSync(d + '/.gitignore', '.flow/\n'); fs.writeFileSync(d + '/green', '');
  ok(git(d, 'init -q')); ok(git(d, 'add -A')); ok(git(d, 'commit -qm init'));
  ok(git(d, 'remote add origin "' + origin + '"')); ok(git(d, 'push -q origin main')); ok(git(d, 'push -q origin main:develop')); ok(git(d, 'switch -q -c feat/x'));
  HH.at(d, 'plan');
  agentWrite(d, '.flow/PLAN-CRITIC.md', 'Reviewer: definition-checker\nModel: test\nI did not write this.\nReviewed: plan ' + HH.L.planHash(d) + '\n- no finding\n', 'definition-checker');
  HH.say(d, 'flow auto');
  fs.mkdirSync(d + '/src', { recursive: true }); fs.writeFileSync(d + '/src/login.js', 'module.exports = 1;\n'); ok(git(d, 'add -A')); ok(git(d, 'commit -qm work'));
  fs.writeFileSync(d + '/.flow/explain.html', live); // no kept copy: the page is dropped
  HH.setState(d, { phase: 'explain', approvals: { plan: true, explain: false }, approvedPlan: HH.L.planHash(d), decision: { none: 'set by the test' }, reviewMode: 'strong' });
  require('../flow-seal').sealPlan(d, HH.state(d));
  assert.equal(HH.cli(d, 'verify').code, 0);
  agentWrite(d, '.flow/REVIEW.md', 'Reviewer: codebase-owner\nModel: test\nI did not write this.\nReviewed: code ' + HH.L.treeHash(d) + '\nRESULT: PASS\n', 'codebase-owner');
  HH.setState(d, { reviewed: require('../flow-approve').reviewed(d) });
  const a = HH.cli(d, 'auto-ok'); assert.equal(a.code, 0, a.err);
  assert.match(a.out, /result\.html[^\n]*not kept/i, 'auto-ok flags the drop');
  const s = HH.state(d); assert.ok(!fs.existsSync(d + '/' + s.runDir + '/result.html')); assert.ok(fs.existsSync(d + '/' + s.runDir + '/log.jsonl'));
  ok(git(d, 'add -A')); ok(git(d, 'commit -qm records'));
  const r = HH.cli(d, 'ship'); assert.equal(r.code, 0, r.err + r.out);
  assert.ok(!fs.existsSync(d + '/' + s.runDir + '/result.html'), 'ship does not write the dropped page back');
  const body = fs.readFileSync(GH + '/body', 'utf8');
  assert.match(body, /log: docs\/flow-runs\/[^\n]*log\.jsonl/);
  assert.doesNotMatch(body, /Result page: docs\/flow-runs/, 'the dropped page is not named as kept');
  assert.match(body, /result\.html[^\n]*not kept/i, 'the drop is flagged');
});
