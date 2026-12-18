'use strict';
// What the person typed, from a UserPromptSubmit prompt. Claude apps that run a session for a project thread hand the hooks the
// whole wake envelope (<wake reason="mention" ...><message trigger="true" from="human" trust="principal" ...>words</message>...),
// and pass their system notices, sub-agent hand-backs and relays from other sessions as prompts too. Only a person's own message
// counts: anything else gives no typed words at all, so it can never answer a question, approve, or say "kit ok". A plain prompt
// (the CLI) is unchanged, its <system-reminder> blocks included (flow-replan fromUser decides what is the user's).
const ENT = { '&quot;': '"', '&#34;': '"', '&#39;': "'", '&apos;': "'", '&lt;': '<', '&gt;': '>', '&amp;': '&' };
const unescape = (s) => s.replace(/&(?:quot|#34|#39|apos|lt|gt|amp);/g, (m) => ENT[m]);
const NOT_TYPED = /<coordinator-relay>|<cross-session-message\b|\[SYSTEM NOTIFICATION - NOT USER INPUT\]/; // a relay (another session's message) or an app notice
// The cloud app's plain prompt for a comment sent to Claude: the header first, the comment quoted with "> " between BEGIN and END lines
// of one token; "sent from the artifact's own page" marks a page button's press (comments.sendToClaude from the viewer's click).
const QUOTE = /^=== BEGIN ARTIFACT COMMENT ([0-9a-f]{8,}) ===\r?\n([\s\S]*?)\r?\n=== END ARTIFACT COMMENT \1 ===$/m;
const FROM_PAGE = /^This comment was sent from the artifact's own page\b/m;
/** A cloud comment prompt (after the leads): { text, via: 'comment', page } or null when it is not one. A frame that is not the app's
 *  own (no matching END, a second BEGIN, a line not quoted) gives no words. */
function cloudComment(rest) {
  if (!HEADER.test(rest)) return null;
  const no = { text: '', via: 'comment', page: false };
  const q = QUOTE.exec(rest);
  if (!q || (rest.match(/^=== BEGIN ARTIFACT COMMENT /gm) || []).length !== 1) return no;
  const lines = q[2].split(/\r?\n/);
  if (!lines.every((l) => /^>(?: |$)/.test(l))) return no;
  const after = rest.slice(q.index + q[0].length);
  const anchor = (/<comment-anchor-context\b[^>]*>[\s\S]*?^Element path: (#[\w-]+)\s*$[\s\S]*?<\/comment-anchor-context>/m.exec(after) || [])[1] || null; // the element the comment is on: a press is on its button
  return { text: lines.map((l) => l.replace(/^> ?/, '')).join('\n').trim(), via: 'comment', page: FROM_PAGE.test(after), anchor };
}
// A relay can also arrive bare, without its <coordinator-relay> wrapper: the prompt then starts with the app's own relay tag.
const BARE_RELAY = /^\s*<relay\b[^>]*\bfrom=["']/;
// What an app may put before the envelope: reminders, notes, an upload line (@"/path" ...).
const LEAD = /^\s*(?:<(system-reminder|system-note)\b[^>]*>[\s\S]*?<\/\1>|@"[^"\n]*")/;
const HEADER = /^\s*\[Artifact comment sent to Claude\][^\r\n]*(?:\r?\n|$)/; // the app's header line, with an optional ;thread=<id>
/** The person's words and where they came from: via 'typed' (a message, a mention, a decision) or 'comment' (an artifact comment wake). */
function saidFrom(prompt) {
  const p = String(prompt || ''); let rest = p;
  for (let m = LEAD.exec(rest); m; m = LEAD.exec(rest)) rest = rest.slice(m[0].length);
  const wake = /^\s*<wake\b([^>]*)>/.exec(rest);
  const no = { text: '', via: 'typed' };
  // No envelope at the start: a notice (also after reminders), or an envelope behind an unknown lead (fail closed), gives no words.
  if (!wake && !NOT_TYPED.test(p)) { const c = cloudComment(rest); if (c) return c; }
  if (!wake) return NOT_TYPED.test(p) || BARE_RELAY.test(rest) || /<wake\b[^>]*\breason="/.test(p) || !require('./flow-replan').fromUser(rest) ? no : { text: p.trim(), via: 'typed' };
  // mention, decision-chosen, or an artifact comment the owner sent to Claude (reason contains "comment"; the exact envelope is a guess).
  const reason = /\breason="([^"]*)"/.exec(wake[1]);
  if (!reason || !/^(?:mention|decision-chosen|[^"]*comment[^"]*)$/.test(reason[1])) return no;
  const via = reason[1] === 'mention' || reason[1] === 'decision-chosen' ? 'typed' : 'comment'; // a comment is only an interview answer (flow-turn)
  // Message text inside a wake is escaped (&lt;), so a <message> tag is the app's own: the trigger message from a person.
  for (const m of rest.matchAll(/<message\b([^>]*)>([\s\S]*?)<\/message>/g)) {
    if (!(/\btrigger="true"/.test(m[1]) && /\bfrom="human"/.test(m[1]) && /\btrust="principal"/.test(m[1]))) continue;
    const text = unescape(m[2]);
    // The comment header marks a comment whatever the wake reason: a comment that arrives as a mention still never approves.
    return HEADER.test(text) ? { text: text.replace(HEADER, '').trim(), via: 'comment' } : { text: text.trim(), via };
  }
  return no;
}
/** The person's own typed words; '' when the prompt is not a person's message, or is an artifact comment (a comment never approves or commands). */
const said = (prompt) => { const f = saidFrom(prompt); return f.via === 'typed' ? f.text : ''; };
module.exports = { said, saidFrom };
