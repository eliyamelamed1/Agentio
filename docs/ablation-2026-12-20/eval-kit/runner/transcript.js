'use strict';
// node runner/transcript.js <resultsDir> — per run: tool calls, test runs that failed, edits, subagents, from the session transcripts. Writes <run>/trace.json.
const fs = require('fs');
const path = require('path');
const root = path.resolve(process.argv[2]);
const proj = path.join(process.env.USERPROFILE || process.env.HOME, '.claude', 'projects');
const mangle = (p) => p.replace(/[^A-Za-z0-9]/g, '-');
const FAIL = /(^|\n)(# fail [1-9]|not ok \d|✖|\d+ failing|FAIL )|AssertionError|error TS\d+/;
for (const name of fs.readdirSync(path.join(root, 'runs'))) {
  const dir = path.join(root, 'runs', name);
  const rj = path.join(dir, 'run.json');
  if (!fs.existsSync(rj)) continue;
  const run = JSON.parse(fs.readFileSync(rj, 'utf8'));
  const tdir = path.join(proj, mangle(path.join(dir, run.repo)));
  if (!fs.existsSync(tdir)) continue;
  const t = { skills: [], tools: 0, bash: 0, failedTestRuns: 0, edits: 0, agents: 0, reads: 0 };
  const ids = new Map();
  for (const f of fs.readdirSync(tdir).filter((x) => x.endsWith('.jsonl'))) {
    for (const line of fs.readFileSync(path.join(tdir, f), 'utf8').split('\n')) {
      if (!line.trim()) continue;
      let o; try { o = JSON.parse(line); } catch (e) { continue; }
      const c = o.message && o.message.content;
      if (!Array.isArray(c)) continue;
      for (const b of c) {
        if (b.type === 'tool_use') { t.tools++; ids.set(b.id, b.name); if (b.name === 'Skill') t.skills.push(b.input && b.input.skill); if (b.name === 'Bash') t.bash++; else if (b.name === 'Edit' || b.name === 'Write') t.edits++; else if (b.name === 'Agent' || b.name === 'Task') t.agents++; else if (b.name === 'Read') t.reads++; }
        if (b.type === 'tool_result' && ids.get(b.tool_use_id) === 'Bash') { const s = typeof b.content === 'string' ? b.content : JSON.stringify(b.content); if (FAIL.test(s)) t.failedTestRuns++; }
      }
    }
  }
  fs.writeFileSync(path.join(dir, 'trace.json'), JSON.stringify(t));
  console.log(name, JSON.stringify(t));
}
