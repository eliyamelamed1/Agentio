'use strict';
// flow-said: an artifact comment the owner sent to Claude counts as typed words, like a mention. Relays still give ''.
// The envelope is a wake whose reason contains "comment" (artifact-comment, comment), the same trigger/human/principal message rule;
// a leading "[Artifact comment sent to Claude]" line (with an optional ";thread=<id>") is a header, not words.
const test = require('node:test'); const assert = require('node:assert'); const path = require('path');
const { said } = require(path.join(__dirname, '..', 'flow-said.js'));

const wake = (reason, msg) => '<wake reason="' + reason + '" current-time="2026-12-14T00:02:11Z">\n  <project id="chan_1" type="project">\n    <thread ts="cmsg_1">\n      '
  + msg + '\n    </thread>\n  </project>\n</wake>';
const msg = (attrs, text) => '<message ' + attrs + '>' + text + '</message>';
const HUMAN = 'trigger="true" from="human" trust="principal" author="pat" id="cmsg_2"';

test('said: an owner comment in a wake is their words', () => {
  for (const reason of ['artifact-comment', 'comment']) {
    assert.equal(said(wake(reason, msg(HUMAN, 'Kit ok'))), 'Kit ok', reason);
  }
  assert.equal(said(wake('artifact-comment', msg(HUMAN, 'say &quot;yes&quot; &amp; go'))), 'say "yes" & go');
});

test('said: the "[Artifact comment sent to Claude]" header line (and its ;thread=) is not words', () => {
  assert.equal(said(wake('artifact-comment', msg(HUMAN, '[Artifact comment sent to Claude]\nAuto mode: go'))), 'Auto mode: go');
  assert.equal(said(wake('artifact-comment', msg(HUMAN, '[Artifact comment sent to Claude];thread=abc123\nkit ok'))), 'kit ok');
  assert.equal(said(wake('artifact-comment', msg(HUMAN, '[Artifact comment sent to Claude] ;thread=abc123\r\nkit ok'))), 'kit ok');
  assert.equal(said(wake('artifact-comment', msg(HUMAN, 'text that mentions [Artifact comment sent to Claude] midway'))), 'text that mentions [Artifact comment sent to Claude] midway');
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
