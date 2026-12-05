---
name: task-definition
description: Use when a task is proposed or shaped, before its plan: what a well-defined task says (value, who, acceptance criteria, test cases, out of scope).
applies: any task
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# A well-defined task

A task is ready to plan when a stranger could build it and know when it is done. Score it with the `definition-checker`
agent before planning; write the answers here.

## Why: the value

- Every task serves someone, or unblocks a task that does. Name who and what changes for them, in the user's words.
- A task that serves no value on the project's list (if it keeps one) and unblocks none: one question to the user, or
  parked with the reason. A parked task comes back only with new evidence; say what is new.
- The user's product decisions stand; you do not reopen them. Real numbers only; mark anything unverified "(unverified)".

## What: the deliverable

- **Problem and who:** from the user's side, in the project's own domain words.
- **Acceptance criteria:** Given / When / Then, precise enough to derive tests from. Include the degenerate states:
  nothing selected, zero results, one item, the user's own content. [def-acceptance]
- **Test cases:** one plain sentence per case, grouped add / modify / remove / keep, and an edge checklist (empty and
  maximum values, right-to-left text if the project has it, signed out, slow network or server error, double tap, data
  stored before the change), each item covered or n/a.
- **Out of scope:** what we deliberately do not do. [def-scope]

## Rules

- Cut nice-to-haves; one task is one branch. No architecture or file layout here: that is `architecture`.
- Propose; the user decides. At most 2 new tasks proposed at a time, each with its value and its evidence.
- Check a new task against every existing one, whatever its status (proposed, done, parked, rejected ...); a duplicate is
  merged, never added twice. Task ids are never reused.
- An answer of the user that states a rule ("from now on", "always", "never") is recorded the same turn as a dated rule
  where the project keeps its rules.
