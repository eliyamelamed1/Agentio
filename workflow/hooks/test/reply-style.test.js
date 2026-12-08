'use strict';
// T9: every reply is checked against the ADHD rules (vendor/ayghri/i-have-adhd/SKILL.md) by the Stop hook before the user sees it.
const test = require('node:test'); const assert = require('node:assert'); const path = require('path');
const { project, hook, state, at, fs } = require('./helper');
const ST = require('../flow-style');

const prose = (n) => Array.from({ length: n }, (_, i) => 'The parser reads line ' + (i + 1) + ' of the input file.').join('\n');
/** A transcript the way Claude Code writes it: the user's message, then the reply as text blocks. */
let made = 0;
function transcript(reply, user) {
  const f = path.join(project(), 'session-' + (++made) + '.jsonl');
  const lines = [{ type: 'user', message: { role: 'user', content: user || 'fix the parser' } }, { type: 'assistant', message: { id: 'm1', role: 'assistant', content: [{ type: 'text', text: reply }], stop_reason: 'end_turn' } }];
  fs.writeFileSync(f, lines.map((e) => JSON.stringify(e)).join('\n') + '\n'); return f;
}
const stop = (d, sid, tp, again) => hook('flow-proof.js', d, { hook_event_name: 'Stop', session_id: sid, transcript_path: tp, stop_hook_active: !!again });
const prompt = (d, sid, text) => hook('flow-turn.js', d, { hook_event_name: 'UserPromptSubmit', session_id: sid, prompt: text });
const BAD = prose(30) + '\nLet me know if you want more.';
// Hebrew text is kept as base64: no Hebrew letter may sit in a shipped file (test/facts.test.js).
const heb = (b64) => Buffer.from(b64, 'base64').toString('utf8');

test('problems(): a 30-line prose reply ending "let me know" names both problems', () => {
  const p = ST.problems(BAD); assert.ok(p.some((x) => /31 lines/.test(x)), p.join(' | ')); assert.ok(p.some((x) => /let me know/i.test(x)), p.join(' | '));
});
test('problems(): a short reply with a numbered list passes', () => {
  assert.deepEqual(ST.problems('Run `npm test` now.\n1. Open `src/auth.ts`\n2. Replace `verifyToken`\n3. Run `npm test -- auth`\nNext: paste the first failing line.'), []);
});
test('problems(): a reply that is one long code block, or a table, passes', () => {
  const code = 'Patch below.\n```js\n' + Array.from({ length: 60 }, (_, i) => 'const x' + i + ' = ' + 'y'.repeat(250) + ';').join('\n') + '\n```';
  assert.deepEqual(ST.problems(code), []);
  const table = 'Results:\n| file | result |\n|---|---|\n' + Array.from({ length: 30 }, (_, i) => '| f' + i + '.js | pass |').join('\n');
  assert.deepEqual(ST.problems(table), []);
});
test('problems(): a filler opener is caught', () => {
  for (const o of ['Sure! Here is the fix.', 'Great question, the cause is X.', 'Let me look at the parser.', "I'll start by reading the file.", "Here's what I found."]) assert.ok(ST.problems(o + '\nEdit line 4.').some((x) => /opener/.test(x)), o);
  assert.deepEqual(ST.problems('Edit `src/a.js:4`: the guard is inverted.'), []);
});
test('problems(): unnumbered step prose is caught; the flow step list does not count as prose', () => {
  assert.ok(ST.problems('Fix found.\nFirst, open the file.\nThen edit line 4.\nFinally run the tests.').includes('number the steps'));
  const steps = ['1 Interview ✅', '2 Plan ✅', '3 Tests first ✅', '4 Build (Current)', '5 Verify', '6 Simplify', '7 Review', '8 Retro', '9 Explain'];
  assert.deepEqual(ST.problems(steps.join('\n') + '\n' + prose(10)), []);
});
test('problems(): a wall-of-text line is caught; a Hebrew reply is checked by length only', () => {
  assert.ok(ST.problems('Cause: ' + 'word '.repeat(60)).some((x) => /characters/.test(x)));
  const he = heb('15HXk9en16rXmSDXkNeqINeU16fXldeR16Ug15XXqteZ16fXoNeq15kg15DXqiDXlNep15LXmdeQ15Qu'); // "I checked the file and fixed the error."
  assert.deepEqual(ST.problems(heb('15HXmNeXISA=') + he + '\nLet me know ' + he), []); // "Sure! ...": filler words are English-only
  assert.ok(ST.problems(Array(14).fill(he).join('\n')).some((x) => /14 lines/.test(x)));
});
test('the Stop hook sends a bad reply back twice, then lets it through and leaves a note for the next turn (no flow open)', () => {
  const d = project(); const tp = transcript(BAD);
  for (const again of [false, true]) { const r = stop(d, 's-back', tp, again); assert.equal(r.code, 2, r.err); assert.match(r.err, /^\[style\] Rewrite before the user sees it: .*31 lines.*let me know.*Rules: next action first, numbered steps, at most 12 lines\./is); }
  assert.equal(stop(d, 's-back', tp, true).code, 0, 'the third reply goes out');
  const next = prompt(d, 's-back', 'ok go on with the parser').out;
  assert.match(next, /\[style\] The last reply broke the ADHD rules: .*31 lines/);
  assert.doesNotMatch(prompt(d, 's-back', 'and the next one').out, /The last reply broke/, 'said once');
  assert.equal(stop(d, 's-back', transcript('Parser fixed: run `npm test`.'), false).code, 0, 'a good reply goes out');
  assert.equal(stop(d, 's-back', tp, false).code, 2, 'a new turn starts the count again');
});
test('"in full" in the user\'s last message skips the check for that turn', () => {
  const d = project(); prompt(d, 's-full', 'show me the plan in full please');
  assert.equal(stop(d, 's-full', transcript(BAD, 'show me the plan in full please'), false).code, 0);
  prompt(d, 's-full', heb('15HXkden16nXlCDXlNeh15HXqCDXkdek15nXqNeV15g=')); // "please explain in detail" assert.equal(stop(d, 's-full', transcript(BAD), false).code, 0);
  prompt(d, 's-full', 'thanks, now fix it'); assert.equal(stop(d, 's-full', transcript(BAD), false).code, 2);
});
test('red checks win over style: the red message, one red round, no style send-back counted', () => {
  const d = project(); at(d, 'build'); const tp = transcript(BAD);
  const r = stop(d, 's-red', tp, false); assert.equal(r.code, 2); assert.match(r.err, /\[flow-proof\] Not done: checks are red/); assert.doesNotMatch(r.err, /\[style\]/);
  assert.equal(state(d).proofRounds, 1);
  fs.writeFileSync(d + '/green', '');
  const g = stop(d, 's-red', tp, true); assert.equal(g.code, 2); assert.match(g.err, /^\[style\]/); assert.equal(state(d).proofRounds, 0);
  assert.equal(stop(d, 's-red', tp, true).code, 2, 'the red stop did not use up a send-back');
  assert.equal(stop(d, 's-red', tp, true).code, 0); assert.equal(state(d).proofRounds, 0, 'style never adds a red round');
});
test('no transcript, or no reply in it: no check, never a block', () => {
  const d = project();
  assert.equal(hook('flow-proof.js', d, { hook_event_name: 'Stop', session_id: 's-none' }).code, 0);
  assert.equal(stop(d, 's-none', d + '/missing.jsonl', false).code, 0);
  const f = d + '/t.jsonl'; fs.writeFileSync(f, JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', content: 'x' }] } }) + '\n{broken');
  assert.equal(stop(d, 's-none', f, false).code, 0); assert.equal(ST.lastReply(f), null); assert.equal(ST.lastReply(undefined), null);
});
