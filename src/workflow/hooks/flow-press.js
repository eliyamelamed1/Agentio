#!/usr/bin/env node
'use strict';
// PostToolUse hook on the comments tool (ArtifactComments) only. In a session that watches its page, a button pressed on a stop page
// arrives as a notification, and the agent reads it with the comments tool, never as a prompt (issue 125, flow 2). Never the
// notifications tool: its output relays other sessions' messages, which can carry a frame of their own making. This hook reads only
// what the comments tool printed, never the agent's words: a comment counts as the owner's press when
// - it sits inside the tool's frame ("=== BEGIN ARTIFACT COMMENTS <token>" ... the same token's END line), on a tool-emitted
//   attribution row "[the user (owner), posted by the artifact, sent to you — <time>]" (the owner's account, sent by the page itself);
//   a viewer's own lines start with "<token>| ", so a comment body cannot make that row;
// - its thread is anchored on the button its Mode line names (interview: #auto / #plan; plan page: #ok for Auto, #impl for Implement);
// - its last two lines are "Page: <stamp>" and "Mode: <mode>", the stamp naming the page shown now (the questions page's flow-page
//   meta, recorded by STATE asked; the plan page's plan hash), and on the questions page it is not older than that stop;
// - its thread and time were not counted before (state.pressSeen).
// The press then goes through flow-turn.js as the cloud app's own comment prompt, so it is read by the same rules as a typed press.
const L = require('./flow-lib');
const H = require('./flow-home');

const TOOL = /^ArtifactComments$/;
const OWNER_PRESS = 'the user (owner), posted by the artifact, sent to you';
const SEEN_MAX = 50;

/** The tool's printed text: a string, or the content blocks of an MCP result. */
function printed(resp) {
  if (typeof resp === 'string') return resp;
  const blocks = Array.isArray(resp) ? resp : resp && Array.isArray(resp.content) ? resp.content : null;
  return blocks ? blocks.map((b) => (b && typeof b.text === 'string' ? b.text : '')).join('\n') : '';
}

/** Every comment in the tool's frames: { thread, anchor, who, at, lines }. */
function comments(out) {
  const got = [];
  for (const b of out.matchAll(/^=== BEGIN ARTIFACT COMMENTS ([0-9a-f]{6,32}) —.*$/gm)) {
    const tok = b[1];
    const from = b.index + b[0].length;
    const end = out.indexOf('\n=== END ARTIFACT COMMENTS ' + tok + ' ===', from);
    if (end < 0) continue;
    const body = out.slice(from, end).split('\n');
    const viewer = '      ' + tok + '| ';
    let thread = null;
    let anchor = null;
    let cur = null;
    for (const line of body) {
      if (line.startsWith(viewer) || line === viewer.trimEnd()) { if (cur) cur.lines.push(line.slice(viewer.length)); continue; }
      cur = null;
      const t = /^Thread (\S+)$/.exec(line);
      if (t) { thread = t[1]; anchor = null; continue; }
      const a = /^ {2}\[anchored at\] (\S+)$/.exec(line);
      if (a && thread) { anchor = a[1]; continue; }
      const w = /^ {2}\[(.+) — (\d{4}-\d\d-\d\dT\d\d:\d\d)\]$/.exec(line);
      if (w && thread) { cur = { thread, anchor, who: w[1], at: w[2], lines: [] }; got.push(cur); }
    }
  }
  return got;
}

/** The press a comment is for this project's open stop, or null: { kind: 'questions'|'plan', mode, text }. */
function pressOf(c, dir, state) {
  if (c.who !== OWNER_PRESS) return null;
  const lines = c.lines.map((l) => l.trim()).filter(Boolean);
  const mode = /^Mode: (auto|plan|implement)$/.exec(lines[lines.length - 1] || '');
  const page = /^Page: ([0-9a-f]{8,64})$/.exec(lines[lines.length - 2] || '');
  if (!mode || !page) return null;
  if (state.phase === 'questions' && state.asked && !state.answered) {
    if (mode[1] === 'implement' || c.anchor !== '#' + mode[1] || page[1] !== state.pageStamp) return null;
    if (!state.askedAt || c.at < String(state.askedAt).slice(0, 16)) return null; // an older stop's press
    return { kind: 'questions', mode: mode[1], text: c.lines.join('\n') };
  }
  if (mode[1] === 'plan' || c.anchor !== (mode[1] === 'auto' ? '#ok' : '#impl') || page[1] !== L.planHash(dir)) return null;
  return { kind: 'plan', mode: mode[1], text: c.lines.join('\n') };
}

/** The cloud app's prompt for a comment the page sent to Claude (flow-said.js cloudComment reads it). */
function frame(text, anchor) {
  const tok = require('crypto').randomBytes(8).toString('hex');
  return '[Artifact comment sent to Claude]\n\n=== BEGIN ARTIFACT COMMENT ' + tok + ' ===\n' + text.split('\n').map((l) => (l ? '> ' + l : '>')).join('\n')
    + '\n=== END ARTIFACT COMMENT ' + tok + ' ===\n\n<comment-anchor-context source="artifact content: entry document">\nElement path: ' + anchor + '\n</comment-anchor-context>\n\nThis comment was sent from the artifact\'s own page, and I am looking at that page.';
}

function run(input) {
  if (!input || input.hook_event_name !== 'PostToolUse' || !TOOL.test(String(input.tool_name || ''))) return '';
  const root = L.projectDir(input);
  const dir = H.isHome(root) ? H.activeProject(root, input.cwd) : root;
  const state = dir ? L.readState(dir) : null;
  if (!state || !state.active || state.paused) return '';
  const seen = Array.isArray(state.pressSeen) ? state.pressSeen : [];
  const found = comments(printed(input.tool_response));
  for (const c of found.slice().reverse()) { // the newest last in the tool's order: read it first
    const p = pressOf(c, dir, state);
    const key = c.thread + '@' + c.at;
    if (!p || seen.includes(key)) continue;
    state.pressSeen = seen.concat(key).slice(-SEEN_MAX);
    L.writeState(dir, state);
    const said = require('./flow-turn').run(Object.assign({}, input, { hook_event_name: 'UserPromptSubmit', prompt: frame(p.text, c.anchor) }));
    return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: '[flow] The owner\'s press on the ' + p.kind + ' page was read from the comments tool (Mode: ' + p.mode + ').\n' + said } });
  }
  return '';
}

module.exports = { run, comments, pressOf, frame, OWNER_PRESS };
if (require.main === module) process.stdout.write(run(L.readStdin()));
