'use strict';
// What the person typed, from a UserPromptSubmit prompt. Claude apps that run a session for a project thread hand the hooks the
// whole wake envelope (<wake reason="mention" ...><message trigger="true" from="human" trust="principal" ...>words</message>...),
// and pass their system notices, sub-agent hand-backs and relays from other sessions as prompts too. Only a person's own message
// counts: anything else gives no typed words at all, so it can never answer a question, approve, or say "kit ok". A plain prompt
// (the CLI) is unchanged, its <system-reminder> blocks included (flow-replan fromUser decides what is the user's).
const ENT = { '&quot;': '"', '&#34;': '"', '&#39;': "'", '&apos;': "'", '&lt;': '<', '&gt;': '>', '&amp;': '&' };
const unescape = (s) => s.replace(/&(?:quot|#34|#39|apos|lt|gt|amp);/g, (m) => ENT[m]);
const NOT_TYPED = /<coordinator-relay>|\[SYSTEM NOTIFICATION - NOT USER INPUT\]/; // a relay or an app notice
// A relay can also arrive bare, without its <coordinator-relay> wrapper: the prompt then starts with the app's own relay tag.
const BARE_RELAY = /^\s*<relay\b[^>]*\bfrom=["']/;
// What an app may put before the envelope: reminders, notes, an upload line (@"/path" ...).
const LEAD = /^\s*(?:<(system-reminder|system-note)\b[^>]*>[\s\S]*?<\/\1>|@"[^"\n]*")/;
/** The person's own words in a prompt; '' when the prompt is not a person's message. */
function said(prompt) {
  const p = String(prompt || ''); let rest = p;
  for (let m = LEAD.exec(rest); m; m = LEAD.exec(rest)) rest = rest.slice(m[0].length);
  const wake = /^\s*<wake\b([^>]*)>/.exec(rest);
  // No envelope at the start: a notice (also after reminders), or an envelope behind an unknown lead (fail closed), gives no words.
  if (!wake) return NOT_TYPED.test(p) || BARE_RELAY.test(rest) || /<wake\b[^>]*\breason="/.test(p) || !require('./flow-replan').fromUser(rest) ? '' : p.trim();
  if (!/\breason="(?:mention|decision-chosen)"/.test(wake[1])) return '';
  // Message text inside a wake is escaped (&lt;), so a <message> tag is the app's own: the trigger message from a person.
  for (const m of rest.matchAll(/<message\b([^>]*)>([\s\S]*?)<\/message>/g)) {
    if (/\btrigger="true"/.test(m[1]) && /\bfrom="human"/.test(m[1]) && /\btrust="principal"/.test(m[1])) return unescape(m[2]).trim();
  }
  return '';
}
module.exports = { said };
