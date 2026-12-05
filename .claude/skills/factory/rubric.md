# Definition rubric

What the `definition-checker` scores before a card is built. Each point says what "good enough" (2) means and who fills it.
The checker writes a proposal for every point below 3, the user's points too: the user reacts to a proposal (agree, pick
another, add a note) instead of writing from scratch.

## Score

| score | means |
|---|---|
| 0 | missing: nothing in the ask or the sources |
| 1 | vague: a guess, or two readings possible |
| 2 | good enough to build |
| 3 | precise: a tester could derive the checks from it |
| n/a | does not apply, with a one-line reason; left out of the score |

`understanding = sum ÷ (3 × points checked) × 100`, rounded down. **Bar:** 90% (95% for the top risk tier), every checked
point at 2 or more. The bar is never 100%: it is a tripwire, not a lock. The questions page shows the score and what is still
unknown.

## Filled by

- **user**: only the user can answer; the checker proposes and asks.
- **agents**: filled from the code, the docs and the decisions; shown as "proposed", never asked.
- **user-if**: agents fill it, and ask only when the named trigger fires.

## The points

| # | group | point | good enough (2) | filled by |
|---|---|---|---|---|
| 1 | product | need and who | "<who> can't <X> today, so <what goes wrong>" | user |
| 2 | product | outcome | what is true when it is done, in the user's words, and how we will know | user |
| 3 | product | scope | at least one "not doing" line; small enough for one card, else split | user |
| 4 | experience | place | where the user starts, what changes, what happens before and after | user |
| 5 | experience | look | reuses existing patterns, or needs a new one; empty, loading and error states named | user-if: a new pattern |
| 6 | experience | words on screen | every new label and message drafted, in the tone of nearby screens | user-if: visible |
| 7 | rules and risk | rules and edge cases | every new rule stated; edges answered (signed out, not the owner, double tap, empty and maximum, old data) | user |
| 8 | rules and risk | data and privacy | what new data is stored, who sees it, anything deleted or rewritten | user-if: deleting user data |
| 9 | rules and risk | cost and limits | calls per use against any limit; any new service or monthly spend | user-if: new spend |
| 10 | engineering | architecture | modules touched (reuse first), new route or outside call, migration yes or no, risk tier | user-if: hard to undo |
| 11 | engineering | tests | plain-language cases with their level | agents |
| 12 | engineering | done criteria | Given / When / Then acceptance lines | agents |
| 13 | engineering | what else can break | "<what could break> → <how we will notice>" | agents |
| 14 | delivery | priority and dependencies | place in the queue, what it waits on; duplicates flagged | user |

## Short forms by task type

| type | points checked | extra |
|---|---|---|
| feature | all 14 | |
| bug | 7, 11, 12, 13, 14, plus a bug report | the report replaces 1–3: steps, expected vs actual, where, how bad |
| refactor, tooling, docs | 1, 3, 10, 11, 14 | |
| research | 1, 2, 3, 14 | outcome = the question the research answers |

## Ideas

Besides questions, up to 3 ideas per round: something the user did not ask for that would make the task better. Each names
the point it changes. An added idea becomes scope; a skipped one is noted on the card and not raised again.

## Never asked

What the code, the docs or the decisions index answers: look it up and show it as proposed. What a decision record already
settled, or rejected: list it under "decided" on the questions page instead.
