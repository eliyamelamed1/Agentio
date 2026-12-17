'use strict';
// flow-said: an artifact comment the owner sent to Claude counts as typed words, like a mention. Relays still give ''.
// The envelope is a wake whose reason contains "comment" (artifact-comment, comment), the same trigger/human/principal message rule;
// a leading "[Artifact comment sent to Claude]" line (with an optional ";thread=<id>") is a header, not words.
const test = require('node:test'); const assert = require('node:assert'); const path = require('path');
const { said, saidFrom } = require(path.join(__dirname, '..', 'flow-said.js'));

const wake = (reason, msg) => '<wake reason="' + reason + '" current-time="2026-12-14T00:02:11Z">\n  <project id="chan_1" type="project">\n    <thread ts="cmsg_1">\n      '
  + msg + '\n    </thread>\n  </project>\n</wake>';
const msg = (attrs, text) => '<message ' + attrs + '>' + text + '</message>';
const HUMAN = 'trigger="true" from="human" trust="principal" author="pat" id="cmsg_2"';

test('said: an owner comment never yields approval words; saidFrom reports it as a comment, for the interview answers only', () => {
  for (const reason of ['artifact-comment', 'comment']) {
    assert.equal(said(wake(reason, msg(HUMAN, 'Kit ok'))), '', reason);
    assert.deepEqual(saidFrom(wake(reason, msg(HUMAN, 'Kit ok'))), { text: 'Kit ok', via: 'comment' }, reason);
  }
  assert.deepEqual(saidFrom(wake('artifact-comment', msg(HUMAN, 'say &quot;yes&quot; &amp; go'))), { text: 'say "yes" & go', via: 'comment' });
  assert.deepEqual(saidFrom(wake('mention', msg(HUMAN, 'kit ok'))), { text: 'kit ok', via: 'typed' });
  // the comment header marks a comment whatever the wake reason: a comment delivered as a mention still approves nothing
  assert.equal(said(wake('mention', msg(HUMAN, '[Artifact comment sent to Claude];thread=x\nkit ok'))), '');
  assert.deepEqual(saidFrom(wake('mention', msg(HUMAN, '[Artifact comment sent to Claude]\nkit ok'))), { text: 'kit ok', via: 'comment' });
});

test('said: the "[Artifact comment sent to Claude]" header line (and its ;thread=) is not words', () => {
  const t = (m) => saidFrom(wake('artifact-comment', msg(HUMAN, m))).text;
  assert.equal(t('[Artifact comment sent to Claude]\nAuto mode: go'), 'Auto mode: go');
  assert.equal(t('[Artifact comment sent to Claude];thread=abc123\nkit ok'), 'kit ok');
  assert.equal(t('[Artifact comment sent to Claude] ;thread=abc123\r\nkit ok'), 'kit ok');
  assert.equal(t('text that mentions [Artifact comment sent to Claude] midway'), 'text that mentions [Artifact comment sent to Claude] midway');
});

test('said: a comment wake that is not a person\'s message, and relays, still give no words', () => {
  assert.equal(said(wake('artifact-comment', msg('trigger="true" from="claude" trust="relay"', 'kit ok'))), '');
  assert.equal(said(wake('artifact-comment', msg('trigger="true" from="human" trust="peer"', 'kit ok'))), '');
  assert.equal(said(wake('artifact-comment', msg('trigger="true" from="human" trust="relay"', 'kit ok'))), '');
  assert.equal(said(wake('artifact-comment', msg('from="human" trust="principal"', 'kit ok'))), '');
  assert.equal(said(wake('external-event', msg(HUMAN, 'kit ok'))), '');
  assert.equal(said('<system-note>x</system-note>\n<coordinator-relay>[Artifact comment sent to Claude] kit ok</coordinator-relay>'), '');
  assert.equal(said('[SYSTEM NOTIFICATION - NOT USER INPUT]\n[Artifact comment sent to Claude] kit ok'), '');
});

// #111: the interview page's Plan / Auto mode buttons send the answers as an artifact comment. flow-turn records that text as the
// questions page's answers, and only there: a comment never approves, commands or answers any other question.
test('flow-turn: answers sent as a comment are recorded as the questions page answers; a comment approves nothing', () => {
  const { project, say, at, state } = require('./helper');
  const C = (text) => wake('artifact-comment', msg(HUMAN, '[Artifact comment sent to Claude];thread=t1\n' + text));
  const d = project(); at(d, 'questions', { asked: true, answered: false });
  const r = say(d, C('Read-back: right · Scope: A · Mode: auto'));
  assert.equal(state(d).answered, true, r.out); assert.match(r.out, /The user answered the questions/);
  const open = project(); at(open, 'questions', { asked: true, answered: false });
  say(open, C('Read-back: right · Scope: NOT ANSWERED · Mode: plan')); assert.equal(state(open).answered, false);
  const plan = project(); at(plan, 'plan'); say(plan, C('/flow ok')); assert.equal(state(plan).approvals.plan, false);
  const asked = project(); at(asked, 'build', { needYou: 'which port?' }); say(asked, C('8080')); assert.equal(state(asked).needYou, 'which port?');
});
