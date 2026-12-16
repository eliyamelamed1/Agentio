'use strict';
// T9: the kit's own read-and-generate scripts run while a flow is open; any other script that names a kit hook is still blocked, and the
// block says how to run one test file (through the runner, in its own temp HOME). More cases: kit-scripts-more.test.js.
const test = require('node:test'); const assert = require('node:assert');
const cp = require('child_process'); const path = require('path');
const { fs, homeRepo, hcli, hbash } = require('./helper');

/** A home like Agentio: the kit marker, the decisions script and a probe script (both name a kit hook), committed; project a has a flow open. */
function kitHome() {
  const w = homeRepo(); const h = w.home;
  const put = (f, text) => { fs.mkdirSync(path.dirname(h + '/' + f), { recursive: true }); fs.writeFileSync(h + '/' + f, text); };
  put('src/workflow/hooks/flow-lib.js', '');
  put('src/scripts/decisions.js', "// reads workflow/hooks/flow-decisions.js\nrequire('../workflow/hooks/flow-decisions.js');\n");
  put('tools/probe.js', "// reads workflow/hooks/flow-decisions.js\nrequire('../workflow/hooks/flow-decisions.js');\n");
  const git = (...a) => cp.execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: h, stdio: 'pipe' });
  git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'kit');
  assert.equal(hcli(h, w.a, 'start', 'bug', 'fix a').code, 0);
  return w;
}

test('with a flow open, the kit\'s decisions script runs: node src/scripts/decisions.js --write', () => {
  const w = kitHome();
  const r = hbash(w.home, w.home, 'node src/scripts/decisions.js --write');
  assert.equal(r.code, 0, r.err);
});

test('a script outside the list that names a kit hook is still blocked, and the block names the runner for one test file', () => {
  const w = kitHome();
  const r = hbash(w.home, w.home, 'node tools/probe.js');
  assert.equal(r.code, 2, r.err);
  assert.match(r.err, /node run-tests\.js --only/);
});
