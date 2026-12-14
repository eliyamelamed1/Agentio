'use strict';
// What the person typed, from a UserPromptSubmit prompt. Claude apps that run a session for a project thread hand the hooks the
// whole wake envelope (<wake reason="mention" ...><message trigger="true" from="human" trust="principal" ...>words</message>...),
// and pass their system notices and relays from other sessions as prompts too. Only a person's own message counts: anything else
// gives no typed words at all, so it can never answer a question, approve, or say "kit ok". A plain prompt (the CLI) is unchanged.
const ENT = { '&quot;': '"', '&#34;': '"', '&#39;': "'", '&apos;': "'", '&lt;': '<', '&gt;': '>', '&amp;': '&' };
const unescape = (s) => s.replace(/&(?:quot|#34|#39|apos|lt|gt|amp);/g, (m) => ENT[m]);
const NOT_TYPED = /<coordinator-relay>|\[SYSTEM NOTIFICATION - NOT USER INPUT\]/; // a relay or an app notice (a bare reminder beside words stays)
/** The person's own words in a prompt; '' when the prompt is not a person's message. */
function said(prompt) {
  const p = String(prompt || '');
  const wake = /^\s*<wake\b([^>]*)>/.exec(p);
  if (!wake) return NOT_TYPED.test(p) ? '' : p.trim();
  if (!/\breason="(?:mention|decision-chosen)"/.test(wake[1])) return '';
  const m = /<message\b([^>]*)>([\s\S]*?)<\/message>/.exec(p); // the first message only: a later one may sit inside quoted content
  if (!m || !/\btrigger="true"/.test(m[1]) || !/\bfrom="human"/.test(m[1]) || !/\btrust="principal"/.test(m[1])) return '';
  return unescape(m[2]).trim();
}
module.exports = { said };
