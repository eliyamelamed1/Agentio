# Independence: who wrote it does not review it

A plan, code, a page or a research result is reviewed by an agent that did not write it. The reviewer gets the artifact and the
task, never the author's reasoning. The author never edits the review record.

This is the one place the rule is written. The flow skill and the role files point here.

## How it holds

By the shape of the roles, not by a run-time guard: each role file says `writes:` or `reviews:` (classes: plan, code, tests, page,
result), no role does both for one class, and every class has a reviewer. `node src/team/lib.js --check` enforces that, and the
test suite runs it. `roles.json` (generated) is the same table for tools that read it.

The flow skill spawns a fresh reviewer per artifact; the main agent runs the flow and is never the reviewer. A reviewer that records
its findings writes them with the `Write` tool. There is no signature, hash or author log: the old guard that checked those was
removed in the 2026-12 rebuild (docs/rebuild-2026-12-21/DECISIONS.md), so the rule is a convention the roles and the flow follow,
not a lock.

Chats have no hooks either way: the rule is a checklist line (reviewer = a fresh agent given the artifact only).
