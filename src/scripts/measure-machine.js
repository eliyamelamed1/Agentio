'use strict';
// Why is the test run slow on this machine? Times the things a test run does many times: starting node, starting git,
// creating small files, copying a folder tree; counts the node processes alive now; runs one slow test file.
//   node src/scripts/measure-machine.js                 all in the normal temp folder
//   node src/scripts/measure-machine.js --tmp D:\at     the same, with every temp file under that folder (to compare a folder
//                                                   the antivirus skips with one it scans)
//   node src/scripts/measure-machine.js --no-test       without the test file (about 10 seconds in all)
// Changes nothing: it writes only under the temp folder and removes what it wrote. Prints one table and one JSON line.
const fs = require('fs'); const os = require('os'); const path = require('path'); const cp = require('child_process');
const ROOT = path.join(__dirname, '..', '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const base = arg('--tmp') ? path.resolve(arg('--tmp')) : os.tmpdir();
fs.mkdirSync(base, { recursive: true });
const dir = fs.mkdtempSync(path.join(base, 'agentio-measure-'));
const env = Object.assign({}, process.env, { TMPDIR: dir, TEMP: dir, TMP: dir });
const ms = (fn) => { const t = process.hrtime.bigint(); fn(); return Number(process.hrtime.bigint() - t) / 1e6; };
const each = (n, fn) => Math.round((ms(() => { for (let i = 0; i < n; i++) fn(i); }) / n) * 10) / 10;
const quiet = { stdio: 'ignore', env, windowsHide: true };
const out = { platform: process.platform, node: process.version, cpus: os.cpus().length, tmp: dir };

out.nodeStartMs = each(10, () => cp.spawnSync(process.execPath, ['-e', '0'], quiet));
out.gitStartMs = each(10, () => cp.spawnSync('git', ['--version'], quiet));
out.shellStartMs = each(10, () => cp.spawnSync('node -e 0', Object.assign({ shell: true }, quiet)));

const files = path.join(dir, 'files'); fs.mkdirSync(files);
out.create2000FilesMs = Math.round(ms(() => { for (let i = 0; i < 2000; i++) fs.writeFileSync(path.join(files, 'f' + i + '.js'), "'use strict';\nmodule.exports = " + i + ';\n'); }));
out.copy2000FilesMs = Math.round(ms(() => fs.cpSync(files, path.join(dir, 'copy'), { recursive: true })));
out.remove4000FilesMs = Math.round(ms(() => { fs.rmSync(files, { recursive: true, force: true }); fs.rmSync(path.join(dir, 'copy'), { recursive: true, force: true }); }));

// Node processes alive now: runs left behind by a check that was cut slow everything after them.
const list = process.platform === 'win32' ? cp.spawnSync('tasklist', ['/FI', 'IMAGENAME eq node.exe', '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true })
  : cp.spawnSync('ps', ['-eo', 'comm='], { encoding: 'utf8' });
out.liveNodeProcesses = String(list.stdout || '').split(/\r?\n/).filter((l) => /(^|["/])node(\.exe)?("|$)/.test(l.trim().split(',')[0])).length; // this script is one of them

if (process.platform === 'win32') { // what the antivirus is set to; needs no admin rights to read the state, may need them for the lists
  const ps = (c) => { const r = cp.spawnSync('powershell', ['-NoProfile', '-Command', c], { encoding: 'utf8', windowsHide: true, timeout: 20000 }); return String(r.stdout || '').trim() || null; };
  out.realTimeProtection = ps('(Get-MpComputerStatus).RealTimeProtectionEnabled');
  out.excludedPaths = ps('(Get-MpPreference).ExclusionPath -join ";"');
  out.excludedProcesses = ps('(Get-MpPreference).ExclusionProcess -join ";"');
}

if (!process.argv.includes('--no-test')) {
  const t = arg('--test') || 'src/scripts/test/guide.test.js';
  let code = null;
  out.testFile = t; out.testFileMs = Math.round(ms(() => { code = cp.spawnSync(process.execPath, ['run-tests.js', '--only', t], { cwd: ROOT, stdio: 'ignore', env, windowsHide: true }).status; }));
  out.testFileExit = code;
}
// A folder still in use (Windows: a process left behind holds a file in it) must not cost the numbers measured above.
try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { out.tmpLeft = e.code || String(e.message); }

// For scale, a 4-core Linux machine on 2026-12-15: node start 32 ms, git start 3 ms, 2000 files created in 41 ms and copied in 43 ms.
const rows = Object.entries(out).map(([k, v]) => '  ' + k.padEnd(22) + String(v));
console.log(['Machine measurement', ...rows, '', 'Paste this line back:', JSON.stringify(out)].join('\n'));
