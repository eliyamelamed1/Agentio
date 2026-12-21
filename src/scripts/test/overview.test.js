'use strict';
// docs/overview.html: its commands, counts and links are checked against the repo so the page cannot go stale.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const page = fs.readFileSync(path.join(ROOT, 'docs', 'overview.html'), 'utf8');
const dirs = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).filter((e) => e.isDirectory() && e.name !== 'test').length; // a part's own test/ folder is not a guide
const count = (k) => { const m = new RegExp('data-count="' + k + '">(\\d+)<').exec(page); assert.ok(m, 'no data-count ' + k); return Number(m[1]); };
const text = page.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

test('counts match the repo', () => {
  assert.strictEqual(count('agents'), fs.readdirSync(path.join(ROOT, 'src', 'team', 'roles')).filter((f) => f.endsWith('.md')).length);
  assert.strictEqual(count('guides'), dirs('src/guides'));
  assert.strictEqual(count('decisions'), fs.readdirSync(path.join(ROOT, 'docs', 'decisions')).filter((f) => /^\d{4}-.*\.md$/.test(f)).length);
});
test('every install command uses a flag install.js knows', () => {
  const src = fs.readFileSync(path.join(ROOT, 'install.js'), 'utf8');
  const known = /const known = \[([^\]]*)\]/.exec(src)[1].match(/--[a-z-]+/g);
  const used = new Set(); for (const m of text.matchAll(/node install\.js ((?:--[a-z-]+ ?)+)/g)) m[1].trim().split(/\s+/).forEach((f) => used.add(f));
  for (const f of ['--home', '--check', '--doctor']) assert.ok(used.has(f), 'page shows ' + f);
  for (const f of used) assert.ok(known.includes(f), f + ' is not an install.js flag');
});
test('relative links exist, nothing external is loaded', () => {
  for (const m of page.matchAll(/href="([^"#]+)"/g)) if (!/^https?:/.test(m[1])) assert.ok(fs.existsSync(path.join(ROOT, 'docs', m[1])), m[1] + ' is missing');
  assert.ok(!/(src|href)="https?:/.test(page) && !/url\(\s*https?:/.test(page) && !/<script/.test(page), 'no external load, no script');
  for (const l of ['VERIFY.md', 'decisions/INDEX.md']) assert.ok(page.includes('href="' + l + '"'), 'links ' + l);
});
test('the five safety rules and the one stop match the core', () => {
  const safety = fs.readFileSync(path.join(ROOT, 'src', 'core', 'README.md'), 'utf8');
  assert.match(safety, /five/); assert.match(text, /five safety rules/); assert.match(text, /\bgo\b/);
  const hook = fs.readFileSync(path.join(ROOT, 'src', 'core', 'hook.js'), 'utf8'); assert.match(hook, /go\|ok/);
});
test('Node version, platforms and license match the repo', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(/Node 18\+/.test(readme) && /Node 18\+/.test(text));
  const ci = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
  assert.ok(/ubuntu/.test(ci) && /windows/.test(ci) && /Windows and Linux/.test(text));
  assert.ok(/^MIT/.test(fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8')) && /MIT\./.test(text));
});
