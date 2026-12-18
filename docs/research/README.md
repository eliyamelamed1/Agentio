# Research library

What was researched, kept so it is not done twice. One **main document** per topic; the index is [INDEX.md](INDEX.md).

## Before you research

1. Read [INDEX.md](INDEX.md). A topic that has a main document: read its Summary, open the rest only if needed, and reuse it.
2. Past its "Review by" date a document is **overdue** (`node src/scripts/research.js --overdue`): re-check its key claims, update the document and its dates, then use it.
3. New research on a topic that has a main document: update that document, or add a **sub-document** whose header says `Updates: <main file>`. Never a copy. Old versions stay in git history.
4. Nothing is deleted. A document that no longer holds gets `Status: replaced by <file>.md`.

## The format

File name: `<topic>-<YYYY-MM-DD>.md` (the topic is the name without the date). The title, then the header, one line per field:

```
# <title>

- **Question:** the question, in one sentence
- **Date:** YYYY-MM-DD
- **Review by:** YYYY-MM-DD (Date + 90 days by default; the writer may shorten it, never longer)
- **Confidence:** high | medium | low
- **Status:** current | replaced by <file>.md
- **Supports:** the decisions, issues or tasks it serves
- **Updates:** <main file>.md (a sub-document only)
- **Run:** model · effort · minutes · the steps in one line · number of sources ("unknown" for what was not recorded, never guessed)
```

Then the sections, Summary first:

- `## Summary`: the bottom line and how sure, in a few lines; links to sub-documents.
- `## Findings`: one line each, `- **F1** ...`, `- **F2** ...`, with its source, the source's date, and how far it can be trusted. A number is never reused.
- `## Conclusion`: what follows, and what it supports.
- `## Not verified`: what no source supports, or could not be checked. "none" when there is none.

More sections (data, tables, method) may follow. The full timeline, tokens and cost of a research belong to the retro log (`docs/retro/`).

## The checks

- `node src/scripts/research.js --check`: names each file and the part it lacks, a second main document of a topic, a sub-document whose main document is missing, and a stale index. The tests run it on GitHub.
- `node src/scripts/research.js --write`: rewrites INDEX.md from the headers. Run it after every change here; never edit INDEX.md by hand.
- `node src/scripts/research.js`: lists each document as fresh, overdue or replaced today. Overdue is never an error.
