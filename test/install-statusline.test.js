'use strict';
// The installer says how to put the flow's phase list in the user's status line; it never edits the user's settings.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const path = require('path');
const T = require('./tmp');
const HOME = T.make('sl-home-'); process.env.HOME = HOME; process.env.USERPROFILE = HOME;
const S = require('../src/scripts/install/settings.js');
const file = path.join(HOME, '.claude', 'settings.json');
const put = (o) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(o)); };

test('no status line: one line says what to set, and the settings are not touched', () => {
  put({}); assert.match(S.statusLine('/r/kit'), /"statusLine".*flow-statusline\.js/); assert.equal(fs.readFileSync(file, 'utf8'), '{}');
});
test('a status line the user has: the line says how to chain it', () => {
  put({ statusLine: { type: 'command', command: 'mine.sh' } }); assert.match(S.statusLine('/r/kit'), /--then \\"<your command>\\"/);
});
test('ours already there: nothing to say', () => {
  put({ statusLine: { type: 'command', command: S.statusLineCommand('/r/kit') } }); assert.equal(S.statusLine('/r/kit'), null);
});
