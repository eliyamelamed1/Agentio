'use strict';
// A stand-in for the GitHub tool (gh), shared by the tests that run the flow against "GitHub" with no network (test/no-stops.test.js).
// As a program: logs each call (args, cwd, exit code) to <GH_FAKE_DIR>/log.jsonl and answers like gh for every call the flow makes:
// the pull request list/create (gh pr and REST /pulls), the auto-merge label (REST /issues/N/labels) and GitHub's own auto-merge, the
// branch protection and ruleset reads, the auto-merge Action's workflow file, issue create/comment/label (the retro's "- Issue:" line,
// the flow-issue code), the red-pull-request and last-run reads of STATE start. Any other call: exit 2, "unknown gh call: ...".
// As a module: install(dir) puts a gh / gh.cmd launcher in a folder (put it first on the PATH), calls(dir) reads the log, and
// actionMerge(dir, trunk) plays the auto-merge Action (src/scripts/board/auto-merge.js, its own decide()) over the pull requests here.
// The state (pull requests, issues) is <GH_FAKE_DIR>/state.json. A file in that folder changes the answers:
//   nographql   gh pr ... is refused as a cloud session refuses it (REST still works)
//   noprotect   branch protection: 404 (no protection); protectfail: 403; rulesfail: 502; rules: the rules answer (JSON text)
//   noaction    the auto-merge Action's workflow file is not on the branch (404)
//   checks      the text of this file is the pull requests' checks: "success" (the default), "failure" or "pending"
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const REPO = 'o/r';
const url = (n) => 'https://github.com/' + REPO + '/pull/' + n;

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return null; } };
const has = (D, f) => fs.existsSync(path.join(D, f));
const load = (D) => { try { return JSON.parse(fs.readFileSync(path.join(D, 'state.json'), 'utf8')); } catch (e) { return { next: 1, items: [] }; } };
const keep = (D, s) => fs.writeFileSync(path.join(D, 'state.json'), JSON.stringify(s, null, 1));
const checksOf = (D) => (read(path.join(D, 'checks')) || 'success').trim();
const names = (item) => (item.labels || []).map((n) => ({ name: n }));
/** The pull request as GitHub's REST gives it (the fields the flow and the Action read). */
function restPr(D, p) {
  return { number: p.number, html_url: url(p.number), state: p.merged ? 'closed' : 'open', merged: !!p.merged, draft: false, labels: names(p), title: p.title,
    head: { ref: p.head, sha: p.sha, repo: { full_name: REPO } }, base: { ref: p.base, repo: { full_name: REPO } },
    mergeable_state: p.merged ? 'unknown' : checksOf(D) === 'success' ? 'clean' : checksOf(D) === 'pending' ? 'unstable' : 'blocked',
    auto_merge: p.native ? { merge_method: 'merge' } : null };
}
const open = (s) => s.items.filter((i) => i.kind === 'pr' && !i.merged);
const add = (s, item) => { const n = s.next++; const made = Object.assign({ number: n, labels: [] }, item); s.items.push(made); return made; };
const itemOf = (s, n) => s.items.find((i) => i.number === Number(n));
const form = (args) => { const o = {}; for (let i = 0; i < args.length; i++) if (args[i] === '-f' && /^[^=]+=/.test(args[i + 1] || '')) { const [k, ...v] = args[i + 1].split('='); (o[k] = o[k] || []).push(v.join('=')); } return o; };

/** One call: { code, out, err }. stdin() reads the call's standard input (only when the call is the kind that takes some). */
function answer(D, args, cwd, stdin) {
  const R = 'repos/(?:\\{owner\\}/\\{repo\\}|[\\w.-]+/[\\w.-]+)'; // gh fills the placeholders in; the flow-issue code names the repo
  const a = args.join(' '); const s = load(D); const ok = (out) => ({ code: 0, out: out === undefined ? '' : out, err: '', s }); const no = (err) => ({ code: 1, out: '', err: err + '\n' });
  const json = (v) => ok(JSON.stringify(v));
  let m;
  if (/^pr (list|create|view|merge) /.test(a) && has(D, 'nographql')) return no('HTTP 403: GitHub GraphQL is not available from Claude Code sessions; use the REST API');
  // STATE start: what is red on GitHub.
  if (/^pr list --state open /.test(a)) return json(open(s).filter((p) => checksOf(D) === 'failure').map((p) => ({ number: p.number, title: p.title, url: url(p.number), statusCheckRollup: [{ name: 'test', conclusion: 'FAILURE' }] })));
  if (/^run list /.test(a)) return json([]);
  // The pull request: found by its branch, opened (gh pr, or REST), read.
  if ((m = /^pr list --head (\S+) --base (\S+) --state open /.exec(a))) { const p = open(s).find((x) => x.head === m[1] && x.base === m[2]); return json(p ? [{ number: p.number, url: url(p.number) }] : []); }
  if (/^pr create /.test(a)) {
    const at = (f) => args[args.indexOf(f) + 1];
    const p = add(s, { kind: 'pr', head: at('--head'), base: at('--base'), title: args.includes('--title') ? at('--title') : 'filled from the commits', body: args.includes('--body-file') ? stdin() : '', cwd, sha: 'f' + Date.now().toString(16), merged: false });
    return ok(url(p.number) + '\n');
  }
  if (new RegExp('^api ' + R + '/pulls\\?state=open&base=([^ &]+)&per_page=100$').test(a)) { const base = decodeURIComponent(a.split('base=')[1].split('&')[0]); return json(open(s).filter((p) => p.base === base).map((p) => restPr(D, p))); }
  if (new RegExp('^api -X POST ' + R + '/pulls --input -$').test(a)) {
    const b = JSON.parse(stdin() || '{}'); const p = add(s, { kind: 'pr', head: b.head, base: b.base, title: b.title, body: b.body || '', cwd, sha: 'f' + Date.now().toString(16), merged: false });
    return json({ number: p.number, html_url: url(p.number) });
  }
  if ((m = new RegExp('^api ' + R + '/pulls/(\\d+)$').exec(a))) { const p = itemOf(s, m[1]); return p && p.kind === 'pr' ? json(restPr(D, p)) : no('gh: Not Found (HTTP 404)'); }
  if ((m = new RegExp('^api ' + R + '/pulls/(\\d+)/files\\?per_page=100&page=(\\d+)$').exec(a))) {
    const p = itemOf(s, m[1]); if (!p || m[2] !== '1') return json([]);
    const r = cp.spawnSync('git', ['diff', '--name-only', 'origin/' + p.base + '...' + p.head], { cwd: p.cwd, encoding: 'utf8' });
    return json(String(r.stdout || '').split(/\r?\n/).filter(Boolean).map((filename) => ({ filename })));
  }
  // GitHub's own auto-merge (gh pr merge), where no auto-merge Action merges.
  if ((m = /^pr merge (\d+) --auto --merge$/.exec(a))) { itemOf(s, m[1]).native = true; return ok(); }
  if ((m = /^pr merge (\d+) --disable-auto$/.exec(a))) { itemOf(s, m[1]).native = false; return ok(); }
  // The auto-merge label (and the labels of any issue): add, remove (404 when it is not there), read.
  if ((m = new RegExp('^api -X POST ' + R + '/issues/(\\d+)/labels -f labels\\[\\]=(.+)$').exec(a))) { const i = itemOf(s, m[1]); i.labels = Array.from(new Set(i.labels.concat(m[2]))); return json(names(i)); }
  if ((m = new RegExp('^api -X POST ' + R + '/issues/(\\d+)/labels --input -$').exec(a))) { const i = itemOf(s, m[1]); i.labels = Array.from(new Set(i.labels.concat(JSON.parse(stdin() || '{}').labels || []))); return json(names(i)); }
  if ((m = new RegExp('^api -X DELETE ' + R + '/issues/(\\d+)/labels/(.+)$').exec(a))) {
    const i = itemOf(s, m[1]); const l = decodeURIComponent(m[2]); if (!i || !i.labels.includes(l)) return no('gh: Label does not exist (HTTP 404)');
    i.labels = i.labels.filter((x) => x !== l); return json(names(i));
  }
  if ((m = new RegExp('^api ' + R + '/issues/(\\d+)/labels$').exec(a))) { const i = itemOf(s, m[1]); return json(i ? names(i) : []); }
  // Branch protection and rulesets: develop (every branch here) has required checks, "test".
  if (new RegExp('^api ' + R + '/branches/[^/ ]+/protection$').test(a)) {
    if (has(D, 'protectfail')) return no('gh: Resource not accessible by integration (HTTP 403)');
    if (has(D, 'noprotect')) return no('gh: Branch not protected (HTTP 404)');
    return json({ required_status_checks: { strict: true, contexts: ['test'] } });
  }
  if (new RegExp('^api ' + R + '/rules/branches/[^/ ?]+\\?per_page=100$').test(a)) { if (has(D, 'rulesfail')) return no('gh: Bad Gateway (HTTP 502)'); return ok(read(path.join(D, 'rules')) || '[]'); }
  // The auto-merge Action's workflow file, read to know whether the branch has the Action.
  if (new RegExp('^api ' + R + '/contents/\\.github/workflows/auto-merge\\.yml\\?ref=').test(a)) return has(D, 'noaction') ? no('gh: Not Found (HTTP 404)') : ok('{}');
  // Issues: the retro's "- Issue:" line (-f title=... --jq .number), the flow-issue code's account, comments and labels.
  if (new RegExp('^api ' + R + '/issues -f ').test(a)) {
    const f = form(args); const i = add(s, { kind: 'issue', title: (f.title || [''])[0], body: (f.body || [''])[0], labels: f['labels[]'] || [] });
    return ok(args.includes('--jq') ? i.number + '\n' : JSON.stringify({ number: i.number }));
  }
  if (a === 'api user') return json({ login: 'tester' });
  if (new RegExp('^api ' + R + '$').test(a)) return json({ full_name: REPO, permissions: { push: true } });
  if ((m = new RegExp('^api ' + R + '/issues/(\\d+)/comments(?:\\?.*)?$').exec(a))) return json((itemOf(s, m[1]) || {}).comments || []);
  if ((m = new RegExp('^api -X POST ' + R + '/issues/(\\d+)/comments --input -$').exec(a))) { const i = itemOf(s, m[1]); const c = { id: (i.comments || []).length + 1, body: JSON.parse(stdin() || '{}').body }; i.comments = (i.comments || []).concat(c); return json(c); }
  if ((m = new RegExp('^api -X PATCH ' + R + '/issues/comments/(\\d+) --input -$').exec(a))) { const b = JSON.parse(stdin() || '{}').body; for (const i of s.items) for (const c of i.comments || []) if (c.id === Number(m[1])) c.body = b; return json({ id: Number(m[1]), body: b }); }
  if (new RegExp('^api -X (POST|DELETE) ' + R + '/issues/\\d+/assignees --input -$').test(a)) return json({});
  return { code: 2, out: '', err: 'unknown gh call: ' + a + '\n', s, unknown: true };
}

/** The program: one call. */
function main() {
  const D = process.env.GH_FAKE_DIR; if (!D) { process.stderr.write('gh-fake: GH_FAKE_DIR is not set\n'); process.exit(2); }
  const args = process.argv.slice(2); let input = null; const stdin = () => { if (input === null) input = fs.readFileSync(0, 'utf8'); return input; };
  const r = answer(D, args, process.cwd(), stdin);
  if (!r.unknown) keep(D, r.s);
  fs.appendFileSync(path.join(D, 'log.jsonl'), JSON.stringify({ args, cwd: process.cwd(), code: r.code, unknown: !!r.unknown }) + '\n');
  process.stdout.write(r.out); process.stderr.write(r.err); process.exit(r.code);
}

/** Puts a gh launcher (gh, and gh.cmd on Windows) into `folder`, bound to the stand-in folder `D`; the folder goes first on the PATH.
 *  The folder must be under the OS temp folder: the kit's gh caller refuses any other gh in a test (AGENTIO_TEST=1). */
function install(folder, D) {
  fs.mkdirSync(folder, { recursive: true }); fs.mkdirSync(D, { recursive: true });
  if (process.platform === 'win32') fs.writeFileSync(path.join(folder, 'gh.cmd'), '@set "GH_FAKE_DIR=' + D + '"\r\n@"' + process.execPath + '" "' + __filename + '" %*\r\n');
  else { const f = path.join(folder, 'gh'); fs.writeFileSync(f, '#!/bin/sh\nGH_FAKE_DIR=\'' + D + '\' exec "' + process.execPath + '" \'' + __filename + '\' "$@"\n'); fs.chmodSync(f, 0o755); }
  return folder;
}
/** Every call logged so far: [{ args, cwd, code, unknown }]. */
const calls = (D) => (read(path.join(D, 'log.jsonl')) || '').split('\n').filter(Boolean).map((l) => JSON.parse(l));
/** The pull request and issue records. */
const items = (D) => load(D).items;

/** The auto-merge Action, once: merges every open pull request into `trunk` that carries the label and that GitHub reports clean
 *  (src/scripts/board/auto-merge.js decide()). Returns { merged: [numbers], said: [lines] }. */
async function actionMerge(D, trunk) {
  const AM = require(path.join(ROOT, 'src', 'scripts', 'board', 'auto-merge.js')); const said = [];
  const api = async (method, p, body) => {
    const s = load(D); let m;
    if (method === 'GET' && /^repos\/[^/]+\/[^/]+\/pulls\?state=open&base=/.test(p)) return open(s).filter((x) => x.base === trunk).map((x) => restPr(D, x));
    if (method === 'GET' && (m = /\/pulls\/(\d+)$/.exec(p))) return restPr(D, itemOf(s, m[1]));
    if (method === 'GET' && (m = /\/pulls\/(\d+)\/files\?per_page=100&page=(\d+)$/.exec(p))) {
      const x = itemOf(s, m[1]); if (m[2] !== '1') return [];
      return String(cp.spawnSync('git', ['diff', '--name-only', 'origin/' + x.base + '...' + x.head], { cwd: x.cwd, encoding: 'utf8' }).stdout || '').split(/\r?\n/).filter(Boolean).map((filename) => ({ filename }));
    }
    if (method === 'PUT' && (m = /\/pulls\/(\d+)\/merge$/.exec(p))) {
      const x = itemOf(s, m[1]); if (restPr(D, x).mergeable_state !== 'clean') throw new Error('405 not mergeable');
      x.merged = true; keep(D, s); return { merged: true, sha: body && body.sha };
    }
    if (method === 'POST' && /\/actions\/workflows\/[^/]+\/dispatches$/.test(p)) return {};
    throw new Error('unknown Action call: ' + method + ' ' + p);
  };
  const r = await AM.run({ api, repo: REPO, trunk, log: (l) => said.push(l) });
  fs.appendFileSync(path.join(D, 'log.jsonl'), JSON.stringify({ args: ['<auto-merge Action>', trunk], cwd: ROOT, code: 0, unknown: false, said }) + '\n');
  return { merged: r.merged, said };
}

/** The pull requests' checks now: "success", "failure" or "pending". */
const checks = (D) => checksOf(D);

module.exports = { install, calls, items, actionMerge, restPr, checks, REPO };
if (require.main === module) main();
