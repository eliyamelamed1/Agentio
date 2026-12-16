'use strict';
// Once a week, when no flow is open: one line telling the agent to run the weekly-check skill. Not due, or a flow open: no text at
// all. The record lives out of the repo, per home (factory/weekly.js). "weekly skip" postpones it, with a receipt.
// Installed: .claude/guards/rules/ → .claude/factory/weekly.js; in the sources guards/rules/ → factory/weekly.js. Missing (an older
// partial install): the rule says nothing rather than failing on every prompt.
const fs = require('fs'); const path = require('path');
const WEEKLY = path.join(__dirname, '..', '..', 'factory', 'weekly.js');
module.exports = {
  id: 'weekly-check',
  covers: ['src/factory/weekly-check', 'docs/decisions/0010-weekly-check-lives-in-the-kit.md'],
  event: 'UserPromptSubmit', applies: 'any task', defaultOn: true,
  what: 'Once a week, with no flow open: one line to run the weekly-check skill ("weekly skip" postpones it); otherwise no text',
  run(input, ctx) { return fs.existsSync(WEEKLY) ? require(WEEKLY).prompt(input, ctx) : null; },
};
