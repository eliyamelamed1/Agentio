# guards

Question it answers: what is blocked when a step is skipped?

- `independence.js`: who wrote it does not review it. The rule and its two modes: [../team/INDEPENDENCE.md](../team/INDEPENDENCE.md). Installed as `.claude/hooks/independence.js`; flow-guard records who writes what and the hash of the content each review-record write intends (from the tool input; a shell write to a record is blocked); flow-state and flow-turn refuse a review by its author, or a record that differs from what was intended. Reads the kit's roles from `team/roles.json`.

The other hooks move here in a later ticket (T5); until then they live in `workflow/hooks/`.
