# Minimal, readable flow pages: what the design rounds found

- **Question:** What makes the interview, plan and result pages short and readable for an owner who reads them on a phone and decides from them?
- **Date:** 2026-12-16
- **Review by:** 2027-03-16
- **Confidence:** medium
- **Status:** current
- **Supports:** decision 0040, issues 31, 100 and 102; the page standard `docs/design/pages/STANDARD.md`
- **Run:** unknown (model, effort, minutes and source count were not recorded) · steps: ten directions shown, four chosen, refined over seven rounds with the owner

## Summary

The owner kept one direction, "structured document": one frame and one voice for every page, the explanation on the left, the
checkable lists on the right, no scrolling on a desktop screen, and nothing on the page that is not a fact or a decision. The
approved rules are decision [0040](../decisions/0040-flow-pages-are-one-structured-document-in-one-frame.md) and
[STANDARD.md](../design/pages/STANDARD.md); the reference pages are in [docs/design/pages/](../design/pages/). Medium confidence:
this is one owner's judgement over several rounds, not a measurement. How well readers understood the pages:
[page-reading-tests-2026-12-17.md](page-reading-tests-2026-12-17.md).

## Findings

- **F1** Earlier pages were found noisy, then too minimal, then too big and too wide to read. Source: decision 0040 ("Why"), 2026-12-16; trust high (the owner's own words, recorded at the time).
- **F2** Ten directions were shown, four chosen, then refined over seven rounds; one was kept. Rejected: chat, dark, timeline, editorial, iOS, Swiss, glance, developer-tool and plain-government. Source: decision 0040, 2026-12-16; trust high.
- **F3** Instruction and reassurance lines ("Approve, or tell me what to change", "Nothing is built until you approve"), status badges and repeated task names add nothing: the owner called them useless. Source: STANDARD.md ("Remove"), 2026-12-16; trust high.
- **F4** One frame for all pages reads best: the same top bar with the stages as links, one why line, two columns. The interview is the exception (progress on the left, the question on the right). Source: decision 0040 and STANDARD.md (rounds 3 and 4); trust high.
- **F5** Spec and Tickets are read at a glance as tables with one short phrase per cell; the long text goes to popovers. Source: STANDARD.md (round 3 and 4); trust high.
- **F6** The size rule is "no page scrolls on a desktop screen" (1440×900 and 1366×768), not a word count. Word caps (250 / 350 / 350 open words) were proposed on 15 Dec and are not in the approved design. Source: issue 31, comments of 2026-12-15 and 2026-12-17; decision 0040; trust high.
- **F7** A "Waiting for you:" bar, a mission line, glossary links and a printable reference block (ideas from Matt Pocock's `teach` skill) were planned on 15 Dec and dropped: they contradict the "Remove" list and the "no page-specific chrome" rule. Source: issue 31, comment of 2026-12-17; trust high.
- **F8** Time is shown net (the agent's working time): gross time grows with every wait for the owner. Orange for the price and a boxed price were rejected (no meaning for cost). Source: decision 0040; trust high.
- **F9** Voice: plain, present tense, lines of at most 10 words, numbers as digits, fixed words for buttons and sections. Source: STANDARD.md ("Voice", "Fixed words"); trust high.

## Conclusion

A page change starts from decision 0040 and STANDARD.md, not from a new direction. Remove before adding; keep one frame; put detail
in popovers. A change that is visible is shown to the owner first (0036).

## Not verified

- The ten directions and the seven rounds themselves (screens, the owner's words per round) are in another session and in private pages; only their outcome is in the repo.
- That the kept direction is read faster or understood better than the others was not measured here; see the page reading tests.
- Whether the built pages still match STANDARD.md was not re-checked for this document.
