---
name: bug-learning
description: Use when a bug, regression or production failure is found or fixed: pin it with a regression test, then name its class and install a mechanism so the whole class cannot recur.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Learning from a bug, twice

A fix that only repairs the symptom buys one bug. **Every bug is also a free sample of a class**,
and the class is where the leverage is. Two levels, in order — the second is the one usually skipped.

## Level 1 — pin this bug

A failing test that reproduces it, **written before the fix** and watched fail. Never fix a bug
without a test.

- Reproduce at the cheapest layer that can prove it (`testing`).
- The test name states the *consequence*, not the mechanics: *"splitting an amount in 3 parts
  does not round 1/3 down to zero"*.

## Level 2 — name the class, install a mechanism

Ask: **what kind of mistake was that, and what would make the whole kind impossible?**
Then climb the `claude-md` ladder for the class — rung 1 if you can reach it.

| The bug was | The class | The mechanism that ends it |
|---|---|---|
| A user-facing string inline in a component | free text outside consts | a lint `no-restricted-syntax` selector |
| A number nobody could explain | magic number | `no-magic-numbers` |
| A `catch {}` that swallowed a failure | silent failure | a lint rule banning empty catch, or a typed Result |
| An instruction quietly stopped being followed | instruction over budget | a size check on the always-loaded files |
| A visible bug on the deployed build that every unit test passed | a screen never opened on a real build | browser smoke flows before push, and the same flows against the site after each deploy |
| A popover jumped as its label grew | layout jump under the pointer | a layout-stability test with a box and a layout-shift budget; a new control fails until it has a case |
| Moving between pages showed a full-page loader because each visit re-asked the server | page state discarded on every mount | seed the first render from cached state, clear it on logout and after every test, and pin the instant revisit with a test |

Keep this table honest as the project grows: add each class you actually close, and mark the ones that
are still prose-only as **not built**.

### When you cannot reach rung 1

Say so explicitly and take the highest rung you can. Prefer, in order: a type that makes the state
unrepresentable · a lint rule · a test that fails on the pattern rather than the instance · a gate.
Only then prose.

## Record it

- **An incident record** in the project's incident folder, for every failure: what a user saw, the cause, why
  no check caught it, the regression test, the class and its mechanism.
- **The task record** — what broke, what a user saw, and the rule that now prevents it.
- **A decision record** when the fix changed a real decision rather than a detail.

## The question to end on

> *Would this exact bug be impossible now, or merely unlikely?*

"Unlikely" means you stopped at level 1.
