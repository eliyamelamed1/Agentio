# Page reading tests: do readers understand the flow's pages?

- **Question:** Can a reader who sees only a flow page say what the task is, what it costs, what they must do and what was fixed?
- **Date:** 2026-12-16
- **Review by:** 2027-01-16
- **Confidence:** low
- **Status:** current
- **Supports:** issue 31, decision 0040, issue 86 (the automatic page comprehension check, merged from issue 98)
- **Run:** unknown (model of the session, effort, minutes and source count were not recorded) · steps: four page designs, a quiz per page, Sonnet and Haiku readers, scores compared

## Summary

On 16 Dec 2026 four page designs were tested by hand: fresh Sonnet and Haiku readers answered a quiz about each page, and the
scores were compared. The test came before the design rounds that ended in decision 0040. **The scores are not in the repo or in
any issue**, so this document holds the method and what was decided from it, not the numbers. Low confidence, and a short review
date: the test becomes a repeatable check in issue 86, and its first run replaces this document's gaps.
The design outcome: [page-design-2026-12-17.md](page-design-2026-12-17.md).

## Findings

- **F1** The test: 4 designs, Sonnet and Haiku readers, a quiz about each page, scores compared. Source: issue 86 ("Merged from #98"), 2026-12-17; trust medium (a later summary by the session that ran it).
- **F2** The test came before the design was chosen: "comprehension tests with small and large readers came first". Source: decision 0040 ("Why"), 2026-12-16; trust high.
- **F3** The quiz asks what a page must make clear: what is the task, what is the price, what must I do, what was fixed. Source: issue 86 ("Merged from #98"), 2026-12-17; trust medium.
- **F4** The risk it answers: a redesign can make pages harder to read without anyone noticing. Source: issue 86, add-on plan of 2026-12-17; trust high (the stated reason, not a measured effect).
- **F5** The owner's choices for the repeatable check (17 Dec): all three pages; readers get screenshots at 390 and 1440 px; the answer key comes from the page's own data plus a few fixed hand-written questions; a drop larger than the run-to-run noise (2 runs per reader) fails and blocks the release; it runs with each release eval. Source: issue 86, "Interview answers (add-on)", 2026-12-17; trust high.

## Conclusion

Reading can be tested cheaply with fresh readers and a quiz, with a small and a larger model. Until issue 86 builds the check and
saves its scores, no number here can support a design choice: use decision 0040 and the page standard.

## Not verified

- The scores per design and per reader: they are in the 2026-12-16 session, which this document's writer could not read. None is given here.
- Which four designs were tested, the quiz's exact questions, and how answers were scored.
- Whether the readers saw screenshots or page text in the hand test.
- That the chosen design scored best: decision 0040 says the tests came first, not that they decided.
