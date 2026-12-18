'use strict';
// An approved card never stops at a questions page again (issue 125, part 4): a flow opened with --issue on an issue in the board
// column "Approved (task)" skips the questions stop. The agent decides from docs/README.md and the issue, writes each choice and its
// why under "## Choices" in .flow/DECISIONS.md, and ship puts them in the pull request. The column is In progress from the start.
// The GitHub tool is a stand-in first on the PATH that keeps the issue's labels in a file. No network.
process.env.AGENTIO_TEST_SPAWN = '1'; // a real process per call: the start runs the detached issue writer, which must outlive its call
const test = require('node:test'); const assert = require('node:assert');
const H = require('../../../guards/test/helper');
const { fs, path, tmp, git, gitInit, cli, state } = H;
const I = require(path.join(__dirname, '..', 'flow-issue.js'));

const GH = tmp('fakegh-approved-');
fs.writeFileSync(GH + '/gh-fake.js', `'use strict';
const fs = require('fs'); const D = ${JSON.stringify(GH)};
const a = process.argv.slice(2).join(' ');
const read = (f, d) => (fs.existsSync(D + '/' + f) ? JSON.parse(fs.readFileSync(D + '/' + f, 'utf8')) : d);
if (/^api repos\\/o\\/r\\/issues\\/5\\/comments\\?/.test(a)) { process.stdout.write('[]'); process.exit(0); }
if (a === 'api repos/o/r/issues/5/labels') { process.stdout.write(JSON.stringify(read('labels', []).map((name) => ({ name })))); process.exit(0); }
if (a === 'api user') { process.stdout.write(JSON.stringify({ login: 'bot' })); process.exit(0); }
if (a === 'api repos/o/r') { process.stdout.write(JSON.stringify({ permissions: { push: true } })); process.exit(0); }
process.stdout.write('{}'); process.exit(0);
`);
if (process.platform === 'win32') fs.writeFileSync(GH + '/gh.cmd', '@"' + process.execPath + '" "%~dp0gh-fake.js" %*\r\n');
else { fs.writeFileSync(GH + '/gh', '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/gh-fake.js" "$@"\n'); fs.chmodSync(GH + '/gh', 0o755); }
process.env.PATH = GH + path.delimiter + process.env.PATH;

const labels = (l) => fs.writeFileSync(GH + '/labels', JSON.stringify(l));
const repo = () => { const d = gitInit(H.project()); git(d, 'remote add origin https://github.com/o/r.git'); return d; };
const CHOICES = '# Decisions\n\n## Choices\n- Where the button goes: the footer — why: docs/README.md keeps actions in one place\n';

test('No questions after approval: when the issue is Approved, should skip the questions stop, record the choices and set the In progress column', () => {
  labels(['Approved (task)']);
  const d = repo();
  assert.equal(cli(d, 'start', 'feature', 'add login', '--issue', '5').code, 0);
  assert.equal(state(d).approvedCard, true, 'the start read the column');
  assert.equal(I.columnFor(state(d)), 'In progress');
  process.env.AGENTIO_MODE_REQUIRED = '1'; // a real flow's rule: no stop for the mode here either (the owner picks it at the plan stop)
  const none = cli(d, 'next');
  assert.notEqual(none.code, 0); assert.match(none.err, /## Choices/); assert.doesNotMatch(none.err, /questions page|interviewing the user/);
  fs.writeFileSync(path.join(d, '.flow', 'DECISIONS.md'), CHOICES);
  const r = cli(d, 'next'); delete process.env.AGENTIO_MODE_REQUIRED;
  assert.equal(r.code, 0, r.err);
  assert.equal(state(d).phase, 'plan');
  assert.ok(!state(d).mode, 'no mode was made up: the plan stop waits for the owner\'s own pick or ok');
  assert.deepEqual(state(d).choices, ['- Where the button goes: the footer — why: docs/README.md keeps actions in one place']);
  assert.equal(I.columnFor(state(d)), 'In progress');
});

test('No questions after approval: when the issue is not Approved, should keep the questions stop', () => {
  labels(['Task enrichment (interview + plan)']);
  const d = repo();
  assert.equal(cli(d, 'start', 'feature', 'add login', '--issue', '5').code, 0);
  assert.ok(!state(d).approvedCard);
  fs.writeFileSync(path.join(d, '.flow', 'DECISIONS.md'), CHOICES);
  const r = cli(d, 'next');
  assert.notEqual(r.code, 0); assert.match(r.err, /interviewing the user/);
});

test('No questions after approval: when GitHub cannot be read, should keep the questions stop', () => {
  fs.writeFileSync(GH + '/labels', '{not json');
  const d = repo();
  assert.equal(cli(d, 'start', 'feature', 'add login', '--issue', '5').code, 0);
  assert.ok(!state(d).approvedCard);
});
