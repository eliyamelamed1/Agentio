# Ship merges a green pull request into develop by itself, also from a cloud session and when already green (REST)

- **Date:** 2026-12-18 · **Type:** feature · **Decision:** [0046-green-work-merges-by-an-action-a-page-press-is-the-owner-s-p](../decisions/0046-green-work-merges-by-an-action-a-page-press-is-the-owner-s-p.md)

## Lessons
- A plan that changes what a page shows names every old test and golden that pins the old look; the guard never opens a kit test as an extra file, so a missed one stops the change mid-build and turns it into an owner decision.
  What happened: the plan-page buttons, the default look and the private stats record all stopped on kit tests the plan did not name; they waited for the owner and moved to the next flow.
- A list that decides who may merge exists once, in code both sides read (ship and the merge Action); two lists drift, and each drift is a pull request that is labeled and never merged, or merged without the owner.
  What happened: review rounds 7 and 8 found ship and the Action disagreeing, then the shared list holding back every kit change because it named the installed copy.
- Hash what the owner typed where the page carries it, in every form the page writes it (HTML, escaped, JSON), and only in place; a global replace of short strings breaks the page.
  What happened: review rounds 3 to 9 each found another form or place (receipts, supervisor quotes, JSON, the reporting panel) or a replace that broke dates and ids.
- Issue: Parts opened while the flow is open are red in CI until the close refreshes .claude/ (install.js is refused mid-flow); flow-parts should open part pull requests only after the close, or refresh each branch's installed copy itself. (#138)

## For the repo's notes
- The cloud session's comment frame ("[Artifact comment sent to Claude]", the quote between BEGIN/END lines of one token, "sent from the artifact's own page", the anchor element path) is what the hooks read as a page press: a change in that frame breaks the press.

## For the knowledge map
- Fact: 11 fresh review rounds were needed before a PASS on this change; each found one or two real holes, mostly in the merge guard and in the private-words rule (source: .flow/history of REVIEW.md, the commit messages "Review round N").
- Open question: how the board's pickup proves a card's approval is the owner's (issue 122); today the session it opens still needs the owner's own pick at the plan stop.
