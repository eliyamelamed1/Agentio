---
name: system-guide
description: Use when a feature is delivered, changed or removed, or a limit, quota, model, cost or hosting choice changes: keep the plain-language system guide true.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# The system guide

Applies when the product has an owner-facing system guide: a plain-language file in
`{{config.paths.docs}}` that tells someone who does not read code what the system does, how, at what
limits and cost. If there is none, skip this guide. The file is only useful while it is true.

## When to update it

Update in the same change (same PR/commit) whenever any of these moves:

- A user-visible feature is added, changed or removed (flow, copy that names a feature, a screen).
- A number the reader reasons with: quotas, rate limits, size caps, timeouts, any usage ceiling.
- If the product uses AI: where, which model, what it costs, what happens without a key.
- Hosting, environments, services, what costs money.

Not for: refactors, test-only changes, styling tweaks that change no behaviour.

## How to write it

- **{{config.language}}, terse, scannable.** Headings, tables, short bullets. No prose paragraphs, no code.
- Product and service names stay as their makers write them.
- **Each feature keeps the same five parts:** what it is · how it works · limits and protections ·
  where AI is used, if it is · main files (1–3 paths, so the reader can point an agent at it).
- **Every number comes from the code** (constants files, contracts, deploy config). If it can't be
  verified, write "(not verified)" — never guess.
- Behaviour, not implementation: "the server checks the upload is really an image of a minimum size"
  — not "an image-library call on the buffer".
- Keep a "what does not exist yet" section current: move items out when they ship.
- Keep it under ~450 lines; when a section grows, cut detail, not features.

## Answering "how does X work?"

Read the section in the guide first, verify against the code, answer in the same terse shape,
and fix the guide if it was wrong.
