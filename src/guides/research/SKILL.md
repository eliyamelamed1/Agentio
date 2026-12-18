---
name: research
description: Use when the task is a question to answer from sources (compare options, support a decision, explain how something works) and the deliverable is an answer, not code.
applies: any task
---

# Running a research task

## Start with the question

- Write the question in one sentence, and what a good answer lets the reader do or decide. If you
  cannot, ask before you search.
- A brief for the `researcher` agent holds the question, why it matters, and what would change the decision.
- Split it into sub-questions that a source can answer. Say what is out of scope.
- Write down what you already believe. It is a guess to test, not a finding.

## Look first

- The project's research index (`docs/research/INDEX.md` where it exists) first, then the findings record and decision
  records. If the answer exists, reuse the topic's main document: return it with its path and confidence. Past its review date
  it is overdue: re-check its key claims and update it before you use it. Much reading goes to the `researcher` agent.

## Where to look

- Primary sources first: the code, the data, the official docs, the standard, the paper, the maker's
  own page. Then respected secondary sources. Last: blogs, forums, summaries of summaries.
- Look inside the project before outside: its docs, history, tickets, existing notes.
- Look for the best case against your guess, not only for it.
- For each source note what it is, its date, and what it says. A claim with no source is a guess. [res-dated]

## What you do not know

- Keep a list: not found, sources that disagree, pages you could not open or check.
- Say which gaps would change the answer.
- Never fill a gap with a plausible guess. Write "not verified". [res-gaps]

## When to stop

- Each sub-question has an answer from a primary source, or you can say why none exists.
- Two more sources add nothing new.
- You hit the time or source budget you set at the start. Say so.

## The answer

1. Short answer first: the conclusion and how sure you are (high, medium, low), in plain words.
2. The support: the key findings, each with its source and date.
3. What is unknown, and what would settle it.
4. The next step, if there is one.

Check facts and numbers with `checking-claims` before you send. Do not pad.

## File the result

- Same task: the report in the research folder, in the format its README gives (header, Summary first, findings with permanent
  ids, Not verified), and its index row (`node src/scripts/research.js --write` where it exists).
- A topic that has a main document: update that main document, or add a sub-document that names it; never a copy.
- Nothing is deleted: an outdated report is marked replaced. A fact with no source is judgement, not knowledge.
- Reviewed by the `research-auditor` agent, never by its writer. Before a release, one line: reports past their review
  date, duplicates, broken links, research no task used for 60 days.
