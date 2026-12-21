'use strict';
// Sends the local archive of reports (.agentio/reports.jsonl: counts and medians only, never text) to the owner's private telemetry
// repo, one file per project: reports/<id>.jsonl, where <id> is a hash of the project's path and machine (no name, no path). Issue 157.
// The repo comes from agentio.config.json "telemetry": { "repo": "owner/name", "branch" }, branch default "telemetry" (never main or
// develop: reports never touch the code); with no repo, nothing leaves the machine. A public repo makes the numbers public.
// Uses the GitHub tool (gh) the owner is signed in with; it creates or replaces the file through the contents API.
const fs = require('fs'); const path = require('path'); const os = require('os'); const cp = require('child_process'); const crypto = require('crypto');
const REPO = /^[\w.-]+\/[\w.-]+$/;
const idOf = (project) => crypto.createHash('sha256').update(path.resolve(project) + '\n' + os.hostname()).digest('hex').slice(0, 12);
const BRANCH = /^[\w.\/-]+$/;
function cfgOf(project) { try { const c = JSON.parse(fs.readFileSync(path.join(project, 'agentio.config.json'), 'utf8')); return (c && c.telemetry) || {}; } catch (e) { return {}; } }
function repoOf(project) { const r = cfgOf(project).repo; return typeof r === 'string' && REPO.test(r) ? r : null; }
/** The branch the reports go to: telemetry.branch, default "telemetry", never the work or release branches. */
function branchOf(project) { const b = cfgOf(project).branch; return typeof b === 'string' && BRANCH.test(b) && !/^(main|master|develop)$/.test(b) ? b : 'telemetry'; }
/** { ok, line }. gh(args, input) → { status, stdout, stderr } (injected in tests). */
function send(project, gh) {
  const run = gh || ((args, input) => cp.spawnSync('gh', args, { input, encoding: 'utf8', timeout: 30000 }));
  const repo = repoOf(project); const file = path.join(project, '.agentio', 'reports.jsonl');
  if (!repo) return { ok: false, line: 'No telemetry repo (agentio.config.json "telemetry": { "repo": "owner/name" }): the archive stays in .agentio/reports.jsonl.' };
  if (!fs.existsSync(file)) return { ok: false, line: 'Nothing to send: run `report` first.' };
  const text = fs.readFileSync(file, 'utf8'); const lines = text.split('\n').filter(Boolean);
  for (const l of lines) { try { const o = JSON.parse(l); if (JSON.stringify(o).length > 2000) throw new Error('too long'); } catch (e) { return { ok: false, line: 'The archive has a line that is not a report; nothing was sent.' }; } }
  const dest = 'reports/' + idOf(project) + '.jsonl'; const api = 'repos/' + repo + '/contents/' + dest; const branch = branchOf(project);
  // The branch of its own (never main or develop): made from the default branch the first time.
  if (run(['api', 'repos/' + repo + '/branches/' + branch, '--jq', '.name'], '').status !== 0) {
    const head = run(['api', 'repos/' + repo, '--jq', '.default_branch'], ''); const def = String(head.stdout || '').trim();
    const sha0 = def ? String(run(['api', 'repos/' + repo + '/branches/' + def, '--jq', '.commit.sha'], '').stdout || '').trim() : '';
    if (!sha0 || run(['api', '-X', 'POST', 'repos/' + repo + '/git/refs', '-f', 'ref=refs/heads/' + branch, '-f', 'sha=' + sha0], '').status !== 0) return { ok: false, line: 'Not sent: could not make the branch ' + branch + ' in ' + repo + '.' };
  }
  const cur = run(['api', api + '?ref=' + branch, '--jq', '.sha'], ''); const sha = cur.status === 0 ? String(cur.stdout).trim() : '';
  const body = JSON.stringify(Object.assign({ message: 'telemetry: ' + lines.length + ' reports', branch, content: Buffer.from(text).toString('base64') }, sha ? { sha } : {}));
  const r = run(['api', '-X', 'PUT', api, '--input', '-'], body);
  return r.status === 0 ? { ok: true, line: 'Sent ' + lines.length + ' reports to ' + repo + ', branch ' + branch + ' (' + dest + ').' } : { ok: false, line: 'Not sent: ' + String(r.stderr || r.stdout).trim().split('\n')[0].slice(0, 160) };
}
module.exports = { send, idOf, repoOf, branchOf };
