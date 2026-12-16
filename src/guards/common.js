'use strict';
// What several guards share: where the workflow engine's hooks are, and what a file edit removes and adds.
const fs = require('fs'); const path = require('path');
// Installed: .claude/guards/ beside .claude/hooks/. In the kit's sources: guards/ beside workflow/hooks/.
const HOOKS = fs.existsSync(path.join(__dirname, '..', 'hooks', 'flow-lib.js')) ? path.join(__dirname, '..', 'hooks') : path.join(__dirname, '..', 'workflow', 'hooks');
const engine = (name) => require(path.join(HOOKS, name));
const EDITS = ['Edit', 'MultiEdit', 'Write', 'NotebookEdit'];
const readOr = (f, d) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return d; } };
/** What a file edit removes and adds: [before, after] (only the changed parts for Edit and MultiEdit). */
function texts(tool, ti) {
  if (tool === 'Edit') return [ti.old_string, ti.new_string];
  if (tool === 'MultiEdit') return [(ti.edits || []).map((e) => e && e.old_string).join('\n'), (ti.edits || []).map((e) => e && e.new_string).join('\n')];
  if (tool === 'Write') return [readOr(ti.file_path, ''), ti.content];
  return ['', ti.new_source];
}
/** The whole file as it would be after an Edit, MultiEdit or Write; null when that cannot be told (an old_string not found). */
function fileAfter(tool, ti) {
  if (tool === 'Write') return String(ti.content || '');
  let text = readOr(ti.file_path, null); if (text === null) return null;
  const edits = tool === 'Edit' ? [ti] : tool === 'MultiEdit' ? ti.edits || [] : null; if (!edits) return null;
  for (const e of edits) {
    if (!e || typeof e.old_string !== 'string' || !text.includes(e.old_string)) return null;
    text = e.replace_all ? text.split(e.old_string).join(String(e.new_string)) : text.replace(e.old_string, () => String(e.new_string));
  }
  return text;
}
module.exports = { HOOKS, engine, EDITS, texts, fileAfter, readOr };
