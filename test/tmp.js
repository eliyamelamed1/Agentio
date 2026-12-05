'use strict';
// The one way a test makes a temp folder: make(prefix) returns a fresh folder under the temp dir and removes it (and everything in it)
// when the test file is done, also for a direct `node --test <file>`. Not a test file: it has no tests of its own.
const fs = require('fs'); const os = require('os'); const path = require('path');
const list = [];
require('node:test').after(() => { for (const d of list) { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { process.stderr.write('# temp folder left (' + e.code + '): ' + d + '\n'); } } });
/** A new folder; its name starts with prefix. */
const make = (prefix) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); list.push(d); return d; };
module.exports = { make, made: () => list.slice() };
