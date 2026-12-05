'use strict';
// docs/overview.html: its commands, counts and links are checked against the repo so the page cannot go stale.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'docs', 'overview.html'), 'utf8');
const dirs = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).filter((e) => e.isDirectory()).length;
const count = (k) => { const m = new RegExp('data-count="' + k + '">(\\d+)<').exec(page); assert.ok(m, 'no data-count ' + k); return Number(m[1]); };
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
