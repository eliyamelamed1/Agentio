'use strict';
// The merge decision of the auto-merge Action (issue 125): an open pull request into develop that carries the auto-merge label merges
// when GitHub reports it clean (the required checks passed). Drafts, forks, pull requests that change an owner-only file (the safety
// list, the files that decide the checks, the merge script and its board scripts) and pull requests still running checks do not.
const test = require('node:test'); const assert = require('node:assert');
const { decide, LABEL, ownerOnly, run } = require('../board/auto-merge');

const pr = (over) => Object.assign({
  number: 7, draft: false, base: { ref: 'develop', repo: { full_name: 'o/r' } }, head: { sha: 'abc', repo: { full_name: 'o/r' } },
  labels: [{ name: LABEL }], mergeable_state: 'clean',
}, over || {});

test('auto-merge: labeled, clean, same repo, plain files → merge', () => {
  assert.deepEqual(decide(pr(), ['src/a.js', 'docs/b.md'], 'develop'), { action: 'merge', why: 'green' });
});

test('auto-merge: no label, draft, fork or other base → skip', () => {
  assert.equal(decide(pr({ labels: [] }), ['a.js'], 'develop').action, 'skip');
  assert.equal(decide(pr({ draft: true }), ['a.js'], 'develop').action, 'skip');
  assert.equal(decide(pr({ head: { sha: 'abc', repo: { full_name: 'fork/r' } } }), ['a.js'], 'develop').action, 'skip');
  assert.equal(decide(pr({ base: { ref: 'main', repo: { full_name: 'o/r' } } }), ['a.js'], 'develop').action, 'skip');
});

test('auto-merge: an owner-only file → skip, naming the file', () => {
  for (const f of ['.github/workflows/ci.yml', 'src/guards/rules/force-push.js', 'src/workflow/hooks/flow-owner.js', 'src/scripts/board/auto-merge.js', 'src/scripts/board/data.js',
    'src/guards/rules/secrets.js', 'install.js', 'agentio.config.json', '.env', '.husky/pre-push']) {
    assert.ok(ownerOnly(f), f + ' is owner-only');
    const d = decide(pr(), ['src/ok.js', f], 'develop');
    assert.equal(d.action, 'skip', f); assert.match(d.why, new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.ok(!ownerOnly('.env.example')); assert.ok(!ownerOnly('src/workflow/hooks/flow-ship.js'));
  assert.ok(!ownerOnly('.claude/hooks/x.js'), 'the installed copy merges with its sources: CI checks it matches them (review of #125)');
});

test('auto-merge: checks not green yet → wait, never merge', () => {
  for (const s of ['unknown', 'unstable', 'blocked', 'behind', 'dirty', 'has_hooks', undefined]) {
    assert.equal(decide(pr({ mergeable_state: s }), ['a.js'], 'develop').action, 'wait', String(s));
  }
});

test('auto-merge: run merges the clean one with its head sha, waits on the rest, then starts the follow-up workflows', async () => {
  const calls = [];
  const pulls = [pr({ number: 1 }), pr({ number: 2, mergeable_state: 'blocked' }), pr({ number: 3 })];
  const files = { 1: ['src/a.js'], 2: ['src/b.js'], 3: ['.github/x.yml'] };
  const api = async (method, path, body) => {
    calls.push(method + ' ' + path + (body ? ' ' + JSON.stringify(body) : ''));
    if (method === 'GET' && /\/pulls\?/.test(path)) return pulls;
    const m = /\/pulls\/(\d+)(\/files)?/.exec(path);
    if (method === 'GET' && m && m[2]) return files[m[1]].map((filename) => ({ filename }));
    if (method === 'GET' && m) return pulls.find((p) => p.number === Number(m[1]));
    return {};
  };
  const out = await run({ api, repo: 'o/r', trunk: 'develop', log: () => {} });
  assert.deepEqual(out.merged, [1]);
  assert.ok(calls.includes('PUT repos/o/r/pulls/1/merge {"merge_method":"merge","sha":"abc"}'));
  assert.ok(!calls.some((c) => /pulls\/(2|3)\/merge/.test(c)));
  for (const w of ['board.yml', 'board-pages.yml', 'release.yml', 'ci.yml']) assert.ok(calls.some((c) => c.startsWith('POST repos/o/r/actions/workflows/' + w + '/dispatches')), w);
});

test('auto-merge: an owner-only file on the second page of the files (past the first 100) → skip, never merged (review of #125)', async () => {
  const calls = [];
  const page1 = Array.from({ length: 100 }, (_, i) => ({ filename: 'src/f' + i + '.js' }));
  const api = async (method, path) => {
    calls.push(method + ' ' + path);
    if (method === 'GET' && /\/pulls\?/.test(path)) return [pr({ number: 7 })];
    if (method === 'GET' && /\/pulls\/7\/files\?per_page=100&page=1$/.test(path)) return page1;
    if (method === 'GET' && /\/pulls\/7\/files\?per_page=100&page=2$/.test(path)) return [{ filename: '.github/workflows/ci.yml' }];
    if (method === 'GET' && /\/pulls\/7\/files/.test(path)) return [];
    if (method === 'GET' && /\/pulls\/7$/.test(path)) return pr({ number: 7 });
    return {};
  };
  const out = await run({ api, repo: 'o/r', trunk: 'develop', log: () => {} });
  assert.deepEqual(out.merged, []); assert.ok(!calls.some((c) => /pulls\/7\/merge/.test(c)));
});

test('auto-merge: a renamed owner-only file (its old name on the safety list) → skip (review of #125)', async () => {
  const calls = [];
  const api = async (method, path) => {
    calls.push(method + ' ' + path);
    if (method === 'GET' && /\/pulls\?/.test(path)) return [pr({ number: 8 })];
    if (method === 'GET' && /\/pulls\/8\/files/.test(path)) return [{ filename: 'docs/old-ci.yml', previous_filename: '.github/workflows/ci.yml', status: 'renamed' }];
    if (method === 'GET' && /\/pulls\/8$/.test(path)) return pr({ number: 8 });
    return {};
  };
  const out = await run({ api, repo: 'o/r', trunk: 'develop', log: () => {} });
  assert.deepEqual(out.merged, []); assert.ok(!calls.some((c) => /pulls\/8\/merge/.test(c)));
});

test('auto-merge: nothing merged → no follow-up workflows', async () => {
  const calls = [];
  const api = async (method, path) => { calls.push(method + ' ' + path); return /\/pulls\?/.test(path) ? [] : {}; };
  const out = await run({ api, repo: 'o/r', trunk: 'develop', log: () => {} });
  assert.deepEqual(out.merged, []); assert.ok(!calls.some((c) => /dispatches/.test(c)));
});
