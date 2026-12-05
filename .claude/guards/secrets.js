'use strict';
// What a secret looks like, in one place for every rule and for the firings log: API keys and tokens, an AWS secret key assigned to
// its name, private keys, and a database address with a password in it (local ones excepted: a test database on localhost is not a
// secret). Documentation examples and placeholders are not secrets (placeholder() below).
const SECRET = new RegExp([
  /\b(?:sk-ant-[\w-]{20,}|sk-[A-Za-z0-9]{32,}|ghp_[A-Za-z0-9]{30,}|github_pat_\w{30,}|gl(?:pat|dt)-[\w-]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[\w-]{10,}|AIza[\w-]{35})/.source, // token shapes
  /(?:aws_secret_access_key|AWS_SECRET_ACCESS_KEY)\s*[=:]\s*["']?[A-Za-z0-9/+]{40}(?![A-Za-z0-9/+])/.source, // an AWS secret key: 40 base64 characters after its name
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/.source,
  /postgres(?:ql)?:\/\/[^:\s/]+:[^@\s]+@(?!localhost|127\.0\.0\.1)[^\s'"]+|mongodb(?:\+srv)?:\/\/[^:\s/]+:[^@\s]+@(?!localhost|127\.0\.0\.1)[^\s'"]+/.source,
].join('|'));
const ANY = new RegExp(SECRET.source, 'g');
// A password in any link, local ones included: the log is read by other tools, so nothing that looks like one is kept.
const LINK_PASSWORD = /\b([a-z][\w+.-]*:\/\/)[^:\s/@]+:[^@\s]+@/gi;
const REMOVED = '[secret removed]';
/** A documentation example or a placeholder, not a real secret: AWS's documented example values (they end in EXAMPLE, e.g.
 *  AKIAIOSFODNN7EXAMPLE and wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY), a value of one repeated character (sk-ant-xxxx..., 0000...),
 *  or one with a long x run (sk-ant-api03-xxxxxxxx). Private keys and database links are never placeholders. */
function placeholder(m) {
  if (/PRIVATE KEY|:\/\//i.test(m)) return false;
  const value = m.replace(/^(aws_secret_access_key|AWS_SECRET_ACCESS_KEY)\s*[=:]\s*["']?/, '').replace(/^(sk-ant-(api\d+-)?|sk-|ghp_|github_pat_|gl(pat|dt)-|xox[baprs]-|AIza)/, '');
  return /EXAMPLE/.test(value) || /^(.)\1*$/.test(value.replace(/[-_]/g, '')) || /x{8,}/i.test(value);
}
/** What kind of secret a text holds ("an API key or token", "a private key", "a database password"), or null. */
function kindOf(text) {
  for (const m of String(text || '').matchAll(ANY)) {
    if (placeholder(m[0])) continue;
    return /PRIVATE KEY/i.test(m[0]) ? 'a private key' : /:\/\//.test(m[0]) ? 'a database password' : 'an API key or token';
  }
  return null;
}
/** The text with every key, token and link password replaced (placeholders too: the log keeps nothing key-shaped). */
const redact = (text) => String(text).replace(LINK_PASSWORD, '$1' + REMOVED + '@').replace(ANY, REMOVED);
module.exports = { SECRET, REMOVED, kindOf, redact, placeholder };
