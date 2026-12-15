'use strict';
// The temp-folder recorder of the installer's test files (install, home-install, guides-install, team-install, chat-pack): every folder
// the file makes with fs.mkdtempSync (kit copies) is removed when the file ends, also when run directly with node --test. Required
// before the file makes any folder. When the temp dir is this file's own (run-tests.js gives every file one and names it in
// AGENTIO_OWN_TMP), the file then fails if anything is left in it, its spawned installs' folders included: only the hook-text cache
// (guards/context.js) may stay. test/test-cleanup.test.js checks this recorder on a sample file. Not a test file: it has no tests.
const fs = require('fs'); const os = require('os'); const path = require('path');
const KEEP = new Set(['agentio-hooktext']);
const made = []; const mk = fs.mkdtempSync; fs.mkdtempSync = (...a) => { const d = mk.apply(fs, a); made.push(d); return d; };
require('node:test').after(() => {
  for (const d of made) { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { process.stderr.write('# temp folder left (' + e.code + ', still in use on Windows): ' + d + '\n'); } }
  const own = process.env.AGENTIO_OWN_TMP; if (!own || path.resolve(own) !== path.resolve(os.tmpdir())) return;
  const left = fs.readdirSync(own).filter((n) => !KEEP.has(n));
  if (left.length) throw new Error('temp folders left behind: ' + left.length + ' (' + left.slice(0, 5).join(', ') + ')');
});
module.exports = { KEEP, made: () => made.slice() };
