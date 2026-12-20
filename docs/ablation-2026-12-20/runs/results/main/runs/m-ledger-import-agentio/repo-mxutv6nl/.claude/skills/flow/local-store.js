'use strict';
// Pure helpers for the local interview page: answers kept by question key and fingerprint, and a free-port pick (issue 102).
const PORT_TRIES = 20;

const printOf = (q) => JSON.stringify([q && q.question, ((q && q.options) || []).map((o) => o && o.title)]);

// Positional answers (null, option index or own text) -> { [key]: { value, print } }; unanswered and keyless questions are skipped.
function toStored(questions, answers) {
  const stored = {};
  (questions || []).forEach((q, i) => {
    const value = answers && answers[i];
    if (!q || q.key == null || value === null || value === undefined) return;
    stored[q.key] = { value, print: printOf(q) };
  });
  return stored;
}

// Stored form + current questions -> positional array; an answer returns only when key, question text and option titles all match.
function fromStored(questions, stored) {
  return (questions || []).map((q) => {
    const e = q && q.key != null && stored && Object.prototype.hasOwnProperty.call(stored, q.key) ? stored[q.key] : null;
    return e && e.print === printOf(q) ? e.value : null;
  });
}

function questionsPrint(questions) {
  return JSON.stringify((questions || []).map((q) => [q && q.key, printOf(q)]));
}

// First free port of PORT_TRIES consecutive ones from start; tryPort(port) resolves true when free.
async function pickPort(start, tryPort) {
  for (let p = start; p < start + PORT_TRIES; p++) if (await tryPort(p)) return p;
  throw new Error('no free port found in ' + start + '-' + (start + PORT_TRIES - 1));
}

module.exports = { PORT_TRIES, toStored, fromStored, questionsPrint, pickPort };
