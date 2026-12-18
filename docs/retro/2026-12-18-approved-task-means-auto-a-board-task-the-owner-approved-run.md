# Approved (task) means Auto: a board task the owner approved runs to Staging with no typed line

- **Date:** 2026-12-18 · **Type:** feature · **Decision:** [0046-the-owner-s-own-comment-approved-on-a-task-s-issue-is-an-aut](../decisions/0046-the-owner-s-own-comment-approved-on-a-task-s-issue-is-an-aut.md)

## Lessons
- A check that reads the outside world for an approval runs in the hook, in Claude Code's own environment, never in a command the agent starts: the agent sets that command's PATH and variables.
  What happened: the first build read GitHub from `STATE start`; a stand-in `gh` on the command's own PATH granted Auto. Found by the code reviewer, not by the plan critics.
- Before offering the owner a way to prove an act, find out who else already does that act with the owner's login: the engine, old installed copies, other agents. If any does, it is not a proof; do not put it on the questions page.
  What happened: "the label set by hand" was offered as a pick and answered; three plan critics then refused it, and the build narrowed the owner's answer to the comment alone.
- A comment's heading says nothing about who wrote it: on a public repo, take text from an issue only from the account that is allowed to write it.
  What happened: round 4 found that anyone could post a newer "Enriched plan" before the approval and have it built.

## For the repo's notes
- A kit file changed in the working tree makes `node <that file>` untrusted for the guard until it is committed: commit before running a test that runs it through the hook.
- A shell command that holds a here-document with code, or names `.flow` files beside a variable, is refused: write files with the Write or Edit tool.

## For the knowledge map
- Fact: GitHub marks a label or comment a cloud agent makes as made through the Claude app (`performed_via_github_app`); a label removal carries no mark, whoever made it. Source: the events of issue 122, 18 Dec.
- Fact: this flow needed 4 plan critic rounds and 5 review rounds; every round but the last found a real way to self-grant. Source: `.flow/PLAN-CRITIC.md`, `.flow/REVIEW.md` history of issue 122.
- Open question: can the by-hand label be made a proof (the owner's wish, answer 1)? How we will know: the follow-up issue; it needs a way to tell the owner's label from the engine's on the owner's own computer.
- Open question: should an approved card ever ask again (the owner, 18 Dec: no)? How we will know: the owner's typed words in a flow; today's read-back line 4 says it still asks.

## Not done, said first on the result page
- Only the owner's comment `approved` is the proof; the label by hand (the owner's answer 1, "or by hand also") is not built.
- "After Approved no more questions" (owner's later comment on the issue, relayed): not built; it changes a read-back line the owner confirmed here, so it needs the owner's own words.
