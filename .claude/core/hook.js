#!/usr/bin/env node
'use strict';
// The one hook of the new core. Claude Code runs:  node src/core/hook.js <Event>   (hook JSON on stdin)
//   UserPromptSubmit: the owner's whole message "go" (or "ok", "approve", "/flow ok") approves an open, unapproved plan; the reply
//     is one phase line, nothing else.
//   PreToolUse: the five safety rules (safety.js); and until the plan is approved, no project file changes (docs/ and .agentio/ stay free).
// Exit 2 with the reason on stderr blocks a tool call. Anything this hook cannot read it lets through: it is not the gate, the five
// rules are.
const cp = require('child_process'); const path = require('path');
const S = require('./state'); const safety = require('./safety'); const log = require('./log');
const APPROVAL = /^\s*(go|ok|approve|approved|\/flow ok)\s*[.!]*\s*$/i;
const WRITE = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);

const projectOf = (input) => process.env.CLAUDE_PROJECT_DIR || (input && input.cwd) || process.cwd();
const headOf = (dir) => () => { const r = cp.spawnSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: dir, encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : null; };

/** { code, stdout, stderr } for one event; never throws. */
function run(event, input) {
  input = input && typeof input === 'object' ? input : {};
  const project = projectOf(input);
  try {
    if (event === 'UserPromptSubmit') {
      let s = S.read(project); if (!s) return { code: 0, stdout: '', stderr: '' };
      if (!s.approved && APPROVAL.test(String(input.prompt || ''))) { s = S.approve(project); log.event(project, 'approved', { task: s.task }); }
      return { code: 0, stdout: S.line(s) + '\n', stderr: '' };
    }
    if (event === 'PreToolUse') {
      const why = safety.check({ tool_name: input.tool_name, tool_input: input.tool_input, head: headOf(input.cwd || project) });
      if (why) { log.event(project, 'blocked', { rule: why.slice(0, 80) }); return { code: 2, stdout: '', stderr: why + '\n' }; }
      const s = S.read(project);
      if (s && !s.approved && WRITE.has(input.tool_name)) {
        const rel = path.relative(project, path.resolve(project, String((input.tool_input || {}).file_path || ''))).split(path.sep).join('/');
        if (rel && !rel.startsWith('..') && !/^(docs|\.agentio)\//.test(rel)) return { code: 2, stdout: '', stderr: 'The plan is not approved yet: only docs/ can change. The owner approves with "go".\n' };
      }
    }
  } catch (e) { /* not the gate: let it through */ }
  return { code: 0, stdout: '', stderr: '' };
}

if (require.main === module) {
  let raw = ''; process.stdin.on('data', (d) => { raw += d; });
  process.stdin.on('end', () => {
    let input = {}; try { input = JSON.parse(raw); } catch (e) { /* no input */ }
    const r = run(process.argv[2], input);
    if (r.stdout) process.stdout.write(r.stdout);
    if (r.stderr) process.stderr.write(r.stderr);
    process.exit(r.code);
  });
}
module.exports = { run };
