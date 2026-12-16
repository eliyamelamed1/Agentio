'use strict';
// The pace record (.flow/PACE.md): written in retro by a fresh agent from the timeline alone (the skill's pace.md is its brief), so
// the flow is judged cold, not through its author's story. The retro gate (flow-state.js next) checks its form and refuses a change
// that removes a safety step: a pace change makes a step cheaper or catches its findings earlier, it never drops the step.
//   # PACE
//   Work time: 1h40 · waiting for you: 12m
//   ## Time sinks          1 to 3 items, each with its number
//   ## Changes             0 to 3 items: "Change: ... · Saves: ... · Risk: ..."   (or one line "- none: <reason>")
//   ## For the user        optional: a change that would reduce a check, as a proposal only; nothing here is applied in retro
const fs = require('fs');
const MAX = 3;
// A change that removes, merges away or weakens a safety step. Only the "Change:" part is read ("Saves: one review round less" is a
// saving). A word list is easy to get around, so this is a first filter, not the enforcement: PACE.md is advice; the engine's code
// keeps the stops, the red test and the review lenses, and a dropped checklist id blocks the close (depthLine).
const REMOVE = /\b(skip\w*|drop\w*|remov\w*|delet\w*|cut\w*|disabl\w*|bypass\w*|omit\w*|eliminat\w*|fold\w*|merg\w*|combin\w*|replac\w*|reduc\w*|lower\w*|relax\w*|shorten\w*|weaken\w*|optional|no longer|stop (?:running|asking|doing)|turn(?:ing)? off|switch(?:ing)? off|get rid of|without|instead of|one reviewer|single reviewer|covers? all|fewer)\b/i;
const SAFETY = /\b(reviews?|reviewers?|critics?|lens(?:es)?|tests?|red[- ]tests?|verify|verification|stops?|approvals?|seals?|gates?|hooks?|lint|typecheck|checks?|checklists?)\b|\[[a-z]+(?:-[a-z]+)+\]/i;
const section = (text, h) => (new RegExp('^## ' + h + '[ \\t]*$([\\s\\S]*?)(?=^## |(?![\\s\\S]))', 'mi').exec(text) || [null, null])[1];
const items = (sec) => String(sec || '').split(/\r?\n/).filter((l) => /^\s*(?:[-*]|\d+[.)])\s+\S/.test(l)).map((l) => l.replace(/^\s*(?:[-*]|\d+[.)])\s+/, '').trim());
/** Does the "Change:" part of an item remove a safety step? Returns the words, or null. */
function removesSafety(item) {
  const what = (/Change:\s*(.*?)(?:·\s*Saves:|$)/i.exec(item) || [null, item])[1];
  for (const sentence of what.split(/[.;]/)) { const v = REMOVE.exec(sentence); const n = SAFETY.exec(sentence); if (v && n) return (v.index < n.index ? v[0] + ' … ' + n[0] : n[0] + ' … ' + v[0]).trim(); }
  return null;
}
/** The record's problems (empty: it passes). */
function problems(text) {
  const out = []; const t = String(text || '');
  if (!/^Work time:\s*\S/m.test(t)) out.push('a line "Work time: <time> · waiting for you: <time>" is missing');
  const sinks = items(section(t, 'Time sinks'));
  if (section(t, 'Time sinks') === null || !sinks.length) out.push('"## Time sinks" with 1 to ' + MAX + ' items is missing');
  else { if (sinks.length > MAX) out.push('"## Time sinks" has ' + sinks.length + ' items, limit ' + MAX); sinks.forEach((s, i) => { if (!/\d/.test(s)) out.push('time sink ' + (i + 1) + ' has no number: say how long it took (from the timeline)'); }); }
  const sec = section(t, 'Changes'); const ch = items(sec);
  if (sec === null) out.push('"## Changes" is missing (0 to ' + MAX + ' items, or one line "- none: <reason>")');
  else if (!(ch.length === 1 && /^none:\s*\S/i.test(ch[0]))) {
    if (ch.length > MAX) out.push('"## Changes" has ' + ch.length + ' items, limit ' + MAX);
    ch.forEach((c, i) => {
      if (!/Change:\s*\S/i.test(c) || !/Saves:\s*\S/i.test(c) || !/Risk:\s*\S/i.test(c)) out.push('change ' + (i + 1) + ' needs "Change: ... · Saves: ... · Risk: ..."');
      const bad = removesSafety(c); if (bad) out.push('change ' + (i + 1) + ' removes a safety step ("' + bad + '"): refused. A pace change makes a step cheaper or catches its findings earlier (a self-check before review); a lower check goes under "## For the user", as a proposal');
    });
  }
  return out;
}
/** For the explain page: the first time sink and the changes. */
function parse(text) { const t = String(text || ''); return { sink: items(section(t, 'Time sinks'))[0] || null, changes: items(section(t, 'Changes')).filter((c) => !/^none:/i.test(c)).concat(items(section(t, 'For the user')).map((c) => 'For you to decide (not applied): ' + c)) }; }
const read = (dir) => { try { return fs.readFileSync(dir + '/.flow/PACE.md', 'utf8'); } catch (e) { return null; } };
/** Review depth, per file: the checklist ids ([sec-input]) each reviewer file holds: the flow skill's review.md (installed, and in the
 *  kit itself its source), the reviewers' agent files and the role sources. Compared per file, so an id moved or removed shows. */
function depthMap(root) {
  const path = require('path'); const files = ['.claude/skills/flow/review.md', 'src/workflow/skills/flow/review.md'];
  for (const d of ['.claude/agents', 'src/team/roles']) { try { for (const n of fs.readdirSync(path.join(root, d))) if (n.endsWith('.md')) files.push(d + '/' + n); } catch (e) { /* none */ } }
  const out = {}; for (const f of files) { let t; try { t = fs.readFileSync(path.join(root, f), 'utf8'); } catch (e) { continue; } out[f] = Array.from(new Set(Array.from(t.matchAll(/\[([a-z]+(?:-[a-z]+)+)\]/g)).map((m) => m[1]))).sort(); }
  return out;
}
const baselinePath = (L, root) => L.stateHome() + '/depth-' + require('crypto').createHash('sha1').update(L.keyLower(L.norm(require('path').resolve(root)))).digest('hex').slice(0, 16) + '.json';
/** At install: the depth the kit came with, kept out of the repo. A plain file: the guard blocks the writes it can read; a disguised
 *  command between flows could still rewrite it (tamper-evident, not tamper-proof). */
function writeBaseline(L, root) { try { require('fs').mkdirSync(L.stateHome(), { recursive: true }); fs.writeFileSync(baselinePath(L, root), JSON.stringify(depthMap(root))); } catch (e) { /* only a baseline */ } }
/** At flow start: the depth to keep, per file: what the install had and what is there now, together (a drop since install counts). */
function depthStart(L, root) { const now = depthMap(root); const base = L.readJson(baselinePath(L, root), {}) || {}; const out = {}; for (const f of new Set(Object.keys(now).concat(Object.keys(base)))) out[f] = Array.from(new Set((base[f] || []).concat(now[f] || []))).sort(); return out; }
/** One line for the start of a flow about the install's baseline: missing (a moved or re-cloned repo, an older install), or ids removed
 *  since the install; null when the baseline is there and whole. */
function depthNote(L, root) {
  const f = baselinePath(L, root); if (!fs.existsSync(f)) return 'No review-depth baseline for this kit (moved, re-cloned or installed before it): run the installer again to create one; until then only checklist items removed during a flow are caught.';
  const gone = dropped(root, L.readJson(f, {}) || {}); return gone.length ? 'Review checklist items removed since the install: ' + gone.join(', ') + '. This flow cannot close until they are back or the user types "depth ok".' : null;
}
/** The ids dropped since the start, as "[id] (file)" lines; [] when none. */
function dropped(root, depth) { if (!depth || Array.isArray(depth)) return []; const now = depthMap(root); const out = []; for (const [f, ids] of Object.entries(depth)) for (const id of ids) if (!(now[f] || []).includes(id)) out.push('[' + id + '] (' + f + ')'); return out; }
const depthLine = (gone) => 'review checklist items were removed during this flow: ' + gone.join(', ') + '. Put them back, or the user types "depth ok" to accept a lower review depth (a pace change may only propose it).';
/** The retro gate's pace part, or null: the review depth did not shrink (state.depth: the ids when retro began), and the pace record is
 *  written by a fresh agent (in strong mode its last writer is not the main agent), in form, with no change that drops a safety step;
 *  or the flow has an explicit "pace --none". IND: the independence guard (its authors log). cmd: the STATE command, for the message. */
function retroWhy(dir, root, state, IND, cmd) {
  const gone = state.depthOk ? [] : dropped(root, state.depth); if (gone.length) return depthLine(gone);
  if (state.pace && state.pace.none) return null;
  const text = read(dir);
  if (text === null) return '.flow/PACE.md is missing. Spawn one fresh agent with the flow skill\'s pace.md as its brief and give it only ' + cmd + ' timeline --json, ' + cmd + ' stats --json, the finding titles of .flow/REVIEW*.md and .flow/RETRO.md; it writes .flow/PACE.md. A trivial flow: ' + cmd + ' pace --none "<reason>".';
  // The loose way (flow-loose.js): its form problems, a change that drops a safety step and its writer are recorded ("pace") and the
  // result page lists them; the gate goes on. A missing record still refuses. The strict way refuses as before.
  const LO = require('./flow-loose'); const rec = (detail) => LO.pass(dir, state, { kind: 'pace', what: '.flow/PACE.md', detail });
  const p = problems(text); if (p.length && !rec('kept with these problems: ' + p.join('; '))) return '.flow/PACE.md is refused:\n- ' + p.join('\n- ');
  const w = IND.readLog(dir).filter((e) => String(e.file || '').toLowerCase() === '.flow/pace.md');
  if (IND.strong(dir) && (!w.length || w[w.length - 1].who === 'main') && !rec(w.length ? 'last written by the main agent, which ran the flow: it judged its own pace' : 'no recorded writer: written outside the file tools'))
    return '.flow/PACE.md must be written by a fresh agent, not by the agent that ran the flow (it judges the flow cold). Spawn one with pace.md as its brief.';
  return null;
}
/** Who last wrote .flow/PACE.md, from the guard's authors log: 'sub-agent', 'main' (weak mode, or the agent that ran the flow), or null. */
function writer(dir) { const w = require('./flow-timeline').authors(dir).filter((e) => String(e.file).toLowerCase() === '.flow/pace.md'); return w.length ? (w[w.length - 1].who === 'main' ? 'main' : 'sub-agent') : null; }
const writerLine = (by, none) => (none ? 'No PACE.md: ' + none : by === 'sub-agent' ? 'PACE.md written by a sub-agent (a fresh view)' : by === 'main' ? 'PACE.md written by the main agent (weak mode: it judged its own flow)' : 'PACE.md: writer not recorded');
module.exports = { depthNote, writer, writerLine, problems, parse, read, removesSafety, depthMap, depthStart, dropped, depthLine, writeBaseline, baselinePath, retroWhy, MAX };
