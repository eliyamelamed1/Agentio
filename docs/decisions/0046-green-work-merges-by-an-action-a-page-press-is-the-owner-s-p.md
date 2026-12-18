# 0046 Green work merges by an Action; a page press is the owner's pick; run pages keep no typed words

- **Decision:** Into develop with the auto-merge Action, ship sets the auto-merge label and the Action merges when clean; elsewhere GitHub's own; one owner-only list for both; only ship sets the label.; A button pressed on a live stop page is the owner's pick and approval; another session's message never counts; an approved card has no interview stop; the issue shows the mode.; The run folder an Auto flow commits keeps every phrase the owner typed as its sha256, in place, in every form the page carries it.
- **Why:** The owner wants green work in develop with no click, also from a cloud session (no GraphQL) and when already green, the press itself as the approval, and none of their words in the public repo.
- **Rejected:** GitHub's own auto-merge everywhere: it needs GraphQL (refused in the cloud) and refuses a pull request already green.; A pull_request trigger for the Action: a branch would run its own copy of the merge script with a write token.; A relayed message or a typed comment as the owner's pick: any session or page text could forge it.
- **Date:** 2026-12-18
