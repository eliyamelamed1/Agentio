'use strict';
// Sends the local archive of reports (.agentio/reports.jsonl: counts and medians only, never text) to the owner's private telemetry
// repo, one file per project: reports/<id>.jsonl, where <id> is a hash of the project's path and machine (no name, no path). Issue 157.
// The repo comes from agentio.config.json "telemetry": { "repo": "owner/name" }; with none, nothing leaves the machine.
// Uses the GitHub tool (gh) the owner is signed in with; it creates or replaces the file through the contents API.
const fs = require('fs'); const path = require('path'); const os = require('os'); const cp = require('child_process'); const crypto = require('crypto');
const REPO = /^[\w.-]+\/[\w.-]+$/;
const idOf = (project) => crypto.createHash('sha256').update(path.resolve(project) + '\n' + os.hostname()).digest('hex').slice(0, 12);
function repoOf(project) {
  try { const c = JSON.parse(fs.readFileSync(path.join(project, 'agentio.config.json'), 'utf8')); const r = c && c.telemetry && c.telemetry.repo; return typeof r === 'string' && REPO.test(r) ? r : null; } catch (e) { return null; }
}
/** { ok, line }. gh(args, input) → { status, stdout, stderr } (injected in tests). */
function send(project, gh) {
  const run = gh || ((args, input) => cp.spawnSync('gh', args, { input, encoding: 'utf8', timeout: 30000 }));
  const repo = repoOf(project); const file = path.join(project, '.agentio', 'reports.jsonl');
  if (!repo) return { ok: false, line: 'No telemetry repo (agentio.config.json "telemetry": { "repo": "owner/name" }): the archive stays in .agentio/reports.jsonl.' };
  if (!fs.existsSync(file)) return { ok: false, line: 'Nothing to send: run `report` first.' };
  const text = fs.readFileSync(file, 'utf8'); const lines = text.split('\n').filter(Boolean);
  for (const l of lines) { try { const o = JSON.parse(l); if (JSON.stringify(o).length > 2000) throw new Error('too long'); } catch (e) { return { ok: false, line: 'The archive has a line that is not a report; nothing was sent.' }; } }
  const dest = 'reports/' + idOf(project) + '.jsonl'; const api = 'repos/' + repo + '/contents/' + dest;
  const cur = run(['api', api, '--jq', '.sha'], ''); const sha = cur.status === 0 ? String(cur.stdout).trim() : '';
  const body = JSON.stringify(Object.assign({ message: 'telemetry: ' + lines.length + ' reports', content: Buffer.from(text).toString('base64') }, sha ? { sha } : {}));
  const r = run(['api', '-X', 'PUT', api, '--input', '-'], body);
  return r.status === 0 ? { ok: true, line: 'Sent ' + lines.length + ' reports to ' + repo + ' (' + dest + ').' } : { ok: false, line: 'Not sent: ' + String(r.stderr || r.stdout).trim().split('\n')[0].slice(0, 160) };
}
module.exports = { send, idOf, repoOf };
