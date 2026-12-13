'use strict';
// docs/overview.html: its commands, counts and links are checked against the repo so the page cannot go stale.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'docs', 'overview.html'), 'utf8');
const dirs = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).filter((e) => e.isDirectory()).length;
const count = (k) => { const m = new RegExp('data-count="' + k + '">(\\d+)<').exec(page); assert.ok(m, 'no data-count ' + k); return Number(m[1]); };
const cp = require('child_process');
const jd = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const num = (k) => { const m = new RegExp('data-n="' + k + '">(\\d+)<').exec(page); assert.ok(m, 'no data-n ' + k); return Number(m[1]); };
const text = page.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

test('counts match the repo', () => {
  assert.strictEqual(count('agents'), fs.readdirSync(path.join(ROOT, 'team', 'roles')).filter((f) => f.endsWith('.md')).length);
  assert.strictEqual(count('guides'), dirs('guides'));
  assert.strictEqual(count('decisions'), fs.readdirSync(path.join(ROOT, 'docs', 'decisions')).filter((f) => /^\d{4}-.*\.md$/.test(f)).length);
  assert.ok(text.includes(count('agents') + ' agents'), 'the diagram names the agent count');
  assert.ok(text.includes(count('guides') + ' how-to skills'), 'the diagram names the guide count');
});

test('every install command uses a flag install.js knows', () => {
  const src = fs.readFileSync(path.join(ROOT, 'install.js'), 'utf8');
  const known = /const known = \[([^\]]*)\]/.exec(src)[1].match(/--[a-z-]+/g);
  const used = new Set(); for (const m of text.matchAll(/node install\.js ((?:--[a-z-]+ ?)+)/g)) m[1].trim().split(/\s+/).forEach((f) => used.add(f));
  for (const f of ['--home', '--check', '--doctor', '--cloud', '--chat']) assert.ok(used.has(f), 'page shows ' + f);
  for (const f of used) assert.ok(known.includes(f), f + ' is not an install.js flag');
});

test('relative links exist, nothing external is loaded', () => {
  for (const m of page.matchAll(/href="([^"#]+)"/g)) if (!/^https?:/.test(m[1])) assert.ok(fs.existsSync(path.join(ROOT, 'docs', m[1])), m[1] + ' is missing');
  assert.ok(!/(src|href)="https?:/.test(page) && !/url\(\s*https?:/.test(page) && !/<script/.test(page), 'no external load, no script');
  for (const l of ['guide.html', 'VERIFY.md', 'decisions/INDEX.md']) assert.ok(page.includes('href="' + l + '"'), 'links ' + l);
});

test('the evidence labels are the guide page\'s, and the honesty line stays', () => {
  const guide = fs.readFileSync(path.join(ROOT, 'docs', 'guide.html'), 'utf8');
  for (const l of ['enforced', 'coverage', 'form checked', 'instruction only']) { assert.ok(guide.includes('>' + l + '</span>'), 'guide has ' + l); assert.ok(page.includes('>' + l + '</span>'), 'overview has ' + l); }
  assert.ok(/tamper-evident, not tamper-proof/.test(text));
});

test('the README links the page', () => assert.ok(fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8').includes('docs/overview.html')));

test('roles split, stops and scoreboard match the repo', () => {
  const roles = Object.values(jd('team/roles.json').roles);
  assert.strictEqual(count('builders'), roles.filter((r) => r.writes.includes('code')).length);
  assert.strictEqual(count('reviewers'), roles.filter((r) => r.reviews.length).length);
  assert.strictEqual(count('researchers'), roles.filter((r) => r.writes.includes('result')).length);
  assert.strictEqual(count('builders') + count('reviewers') + count('researchers'), count('agents'));
  const flow = fs.readFileSync(path.join(ROOT, 'workflow', 'skills', 'flow', 'SKILL.md'), 'utf8');
  assert.ok(/3 user stops/.test(flow) && /three times/.test(text), 'three stops, as the flow skill says');
  assert.strictEqual((page.match(/class="bx you"/g) || []).length, 3, 'the diagram shows three stops');
  const T = JSON.parse(cp.execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'guide.js'), '--json'], { encoding: 'utf8', maxBuffer: 1 << 28 })).kit.totals;
  assert.deepStrictEqual([num('enforced'), num('coverage'), num('form'), num('instruction')], [T.enforced, T.coverage, T.form, T.instruction]);
  assert.strictEqual(num('rated'), T.enforced + T.notEnforced);
  // The numbers follow the repo without a hand edit: scripts/guide.js sets them, and the engine runs it when a flow adds a decision.
  const next = require(path.join(ROOT, 'scripts', 'guide.js')).overviewText(ROOT, Object.assign({}, T, { decisions: T.decisions + 1, form: T.form + 1, notEnforced: T.notEnforced + 1 }));
  assert.match(next, new RegExp('data-count="decisions">' + (T.decisions + 1) + '<')); assert.match(next, new RegExp('data-n="form">' + (T.form + 1) + '<'));
  assert.match(next, new RegExp('data-n="rated">' + (T.enforced + T.notEnforced + 1) + '<')); assert.match(next, new RegExp('data-n="enforced">' + T.enforced + '<'));
  assert.strictEqual(next.replace(/data-(n|count)="\w+">\d+</g, ''), page.replace(/\r\n/g, '\n').replace(/data-(n|count)="\w+">\d+</g, ''), 'only the numbers change');
});

test('Node version, platforms and license match the repo', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(/Node 18\+/.test(readme) && /Node 18\+/.test(text));
  const ci = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
  assert.ok(/ubuntu/.test(ci) && /windows/.test(ci) && /Windows and Linux/.test(text));
  assert.ok(/^MIT/.test(fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8')) && /MIT\./.test(text));
  for (const c of ['node install.js <your-repo>', 'agentio-cloud-setup.sh']) assert.ok(text.includes(c), c);
});
