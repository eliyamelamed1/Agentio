# Are the kit's hooks worth it? (2026-12-14)

- **Question:** How many of the kit's hook blocks stopped a real mistake, and what did the rest cost?
- **Date:** 2026-12-14
- **Review by:** 2027-03-14
- **Confidence:** medium
- **Status:** current
- **Supports:** decisions 0024, 0028 and 0029; the knowledge map's "What we know"
- **Run:** unknown (model, effort and minutes were not recorded) · steps: read every firing, match it to its transcript, class each block · sources: 224 firing lines of 9 sessions and their transcripts

## Summary

**Bottom line:** 7 of 216 blocks (3%) stopped a real mistake. 155 (72%) were friction and 54 (25%) were dead ends. About 6.9 hours were lost (wall-clock, overlaps merged, each block capped at 30 min).
Medium confidence: the classes rest on reading each command, with no re-run (see "Not verified"). The rules have changed since (0024, 0028): the counts describe 6 to 14 Dec 2026.

## Findings

Source of every number: the firing logs and transcripts named under "Data", read 2026-12-14; trust high for the counts, medium for the classes and the minutes.

- **F1** 216 blocks in 9 sessions: 7 (3%) caught a real mistake, 155 (72%) were friction, 54 (25%) dead ends.
- **F2** About 6.9 hours lost (416 min, overlaps merged, each block capped at 30 min; the raw sum is 1704 min).
- **F3** All 7 caught were process or policy slips; none was a broken build, a secret or a destructive command.
- **F4** All 43 "checks are red" blocks of flow-proof were timeouts; none was a failing test.
- **F5** flow-guard blocked 100 times and caught 4; 81 of its blocks were "cannot tell which files" or "reaches the kit".

## Conclusion

Most blocks guessed. This supports few rules that block only where damage cannot be undone, and recording the rest (0024, 0028).

## Data

- Source: `~/.claude/flow-state/*.firings.jsonl`, 2026-12-06 08:38 to 2026-12-14 07:59 (224 lines: 216 `blocked`, 8 `context` notes). Firings written after the analysis started (2026-12-14 08:00 on) are left out.
- 9 sessions. Transcripts: `~/.claude/projects/*/<session>.jsonl` plus `<session>\subagents\*.jsonl` (41 blocks hit subagents, mostly builders).

## Table per rule

| Rule | Blocks | CAUGHT | FRICTION | DEAD-END | UNKNOWN | Median min lost / block | Min lost (merged, capped) |
|---|---|---|---|---|---|---|---|
| flow-guard | 100 | 4 | 83 | 13 | 0 | 0.27 | 172 |
| flow-proof | 86 | 0 | 47 | 39 | 0 | 4.63 | 259 |
| config-rules | 21 | 0 | 21 | 0 | 0 | 0.15 | 4 |
| prepush | 3 | 0 | 1 | 2 | 0 | 0.17 | 30 |
| rm-root | 2 | 0 | 2 | 0 | 0 | 0.13 | 0 |
| agent-model | 2 | 2 | 0 | 0 | 0 | 0.16 | 0 |
| no-bypass | 2 | 1 | 1 | 0 | 0 | 0.18 | 0 |
| **All** | **216** | **7** | **155** | **54** | **0** | | **416** |

The per-rule minutes overlap with each other, so they add up to more than the total.

### Sub-buckets

| Rule, kind | Blocks | C / F / D | Median min |
|---|---|---|---|
| flow-guard, "cannot tell which files" (variables, inline node/python, Start-Process, read-only PowerShell) | 41 | 0 / 40 / 1 | 0.26 |
| flow-guard, "runs a script that reaches the kit" / "kit hook by hand" (tests, guide.js, scratchpad scripts that only mention a hook name, commit messages) | 40 | 0 / 34 / 6 | 0.25 |
| flow-guard, kit / Claude settings locked during a flow | 11 | 0 / 5 / 6 | 3.07 |
| flow-guard, test not run red yet | 4 | 3 / 1 / 0 | 0.30 |
| flow-guard, plan not approved | 2 | 1 / 1 / 0 | 0.14 |
| flow-guard, file not in task / git on home repo | 2 | 0 / 2 / 0 | 0.3 |
| flow-proof, "checks are red": **all 43 are TIMED OUT, none was a failing test** | 43 | 0 / 43 / 0 | 7.30 |
| flow-proof, "still red after 2 rounds, stop" | 22 | 0 / 0 / 22 | 0.80 |
| flow-proof, needs "kit ok" / "seal ok" / "scope ok" from the user | 17 | 0 / 0 / 17 | 2.24 |
| flow-proof, reply format (style: lines, length) | 4 | 0 / 4 / 0 | 0.64 |

## The 7 CAUGHT

1. 2026-12-07 19:42, flow-guard: files copied into `projects/throne-game/physics` before the plan was approved. The agent fixed the plan and got the critic first.
2. 2026-12-07 19:43, agent-model: the plan critic (definition-checker) was spawned on haiku; its role needs opus.
3. 2026-12-08 09:25, agent-model: builder T1 was spawned on opus; its tier says sonnet.
4. 2026-12-08 12:18 (3 blocks), flow-guard: the builder edited `factory/cards.js` before T2's test had run red. It then ran `red` and went on.
5. 2026-12-13 13:07, no-bypass: `git -c core.hooksPath=.git/hooks commit`, which skips the kit's git hooks. The plain commit then went through.

All 7 are process or policy slips. None was a broken build, a secret, or a destructive command.

## Most costly

1. **flow-proof red check on a timeout:** 43 blocks plus 22 forced stops. Each Stop re-ran the full suite for about 4 minutes and timed out; no test ever failed. It also fired in sessions that had not touched the kit (the throne-game, Blender/Unity setup and side-question sessions). Example: 2026-12-08 13:11, session 206f26c1 (Blender setup) lost 21.6 min.
2. **flow-proof "kit ok / seal ok / scope ok":** 17 dead ends. Kit changes the user had asked for were flagged in up to 4 sessions at once. Example: 2026-12-08 10:14 to 10:32.
3. **flow-guard locking the kit and Claude settings:**
   - The user-requested `MCP_TIMEOUT` edit to `~/.claude/settings.json` was blocked 4 times between 2026-12-08 11:08 and 13:19. Even `/flow add` did not fix it; only `/flow off` did.
   - A builder stalled 52 min at 2026-12-08 09:34 until the guard itself was fixed.
4. **prepush on a timeout:** on 2026-12-13 19:08 the push of `fix/node24-test-counts` was handed to the user overnight because the full suite (about 40 min) ran over the gate's time limit.

## Method

1. Read every firing. Matched each `blocked` firing to its transcript by session id: the tool result or Stop-hook feedback that holds the reason text within -3 s to +20 s, in the main file or in any subagent file of that session.
2. "Minutes lost" is the time from the block to the next successful, non-bookkeeping tool call in the same transcript (`mcp__ccd_turn__*`, TodoWrite and ToolSearch are ignored). For dead ends this includes the time the user took to reply.
3. Totals merge overlapping intervals per session and cap each block at 30 min. Without the merge and cap, the raw sum is 1704 min.
4. Every block got a class:
   - By reason: a timeout "red" counts as FRICTION; "still red, stop" and the kit/seal/scope approvals count as DEAD-END; config-rules always counts as FRICTION, because no blocked command was writing a rule off.
   - By hand from the next 5 to 7 transcript events: the 7 CAUGHT, and 15 DEAD-END overrides where the agent's next move was to stop and hand the work to the user (for example 12-06 14:09 "I'll run them" and 12-06 14:31 "think how to work with it").
5. Deeper transcript reads: about 25 blocks, covering flow-guard, flow-proof, the subagent builders, prepush, no-bypass and agent-model.
6. The scripts are in the analysis session's scratchpad: `ctx2.js` and `classify.js`.

**Live example:** while this analysis ran, flow-guard blocked `node classify.js` because the script's text contains hook names. It is the same "reaches the kit" false positive.

## Not verified

- **Whether CAUGHT items would have done harm.** The haiku critic and the opus builder are cost and quality policy, not bugs. The 3 "not red yet" blocks enforce test-first, but the later `red` run showed "0 tests ✓", so even the red signal is doubtful.
- **Whether the kit / seal / scope approvals count as dead ends.** They are a deliberate human checkpoint on the agent changing its own guards. I counted them as DEAD-END because each flagged change was one the user had asked for.
- **Time-lost accuracy.**
  - For dead ends, the figure is mostly the user's reply time, and the 30 min cap is a choice.
  - In 7 flow-proof stops no successful tool call came afterwards, so they have no time.
  - flow-proof's own test runs inside the Stop hook (about 4 min each) are counted only through the gaps between feedbacks.
- **13 config-rules blocks** fired next to a flow-guard block on the same call, and the transcript shows only the first hook's message. They follow their twin's outcome.
- **No ground truth.** I did not re-run any blocked command to prove it was safe; "safe" rests on reading the command.
