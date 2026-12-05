---
name: architecture
description: Use when a task spans modules, adds a table, contract or migration, touches security, or the integration branch is red: write the how before the build.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Architecture: the how, before the build

A task's **what** (see `task-definition`) becomes a **how** before any code is written. Read the task and the code first.

## Write down

- The modules and files the task touches, and the files it must not touch: reuse first, citing paths and exports.
- Data and migrations, each with a way back (a down step, or how to restore the data) [arch-migration]; API and contract
  changes [arch-contract].
- What else the change can break: who calls the code, who reads the data. This feeds the plan's `canBreak`. [arch-canbreak]
- Each data-model or contract decision and why. A real decision gets a decision record; a changed one is marked
  superseded, never silently edited.

Bake in: no duplication, one responsibility per unit, files under 500 lines, a test seam for every unit.

## Keep the platform healthy

- The local checks are the real check. A red integration branch outranks every feature: diagnose from the log, then fix it
  or give each failure its own task. Never retry until green; never skip a test.
- **Security:** auth, uploads, environment and dependencies get the security lens at review (`codebase-owner`).
- Long code reading goes to read-only helpers (at most 3, on disjoint areas); only their conclusions come back. The
  architecture itself is written by one hand.

This project: checks `{{config.commands.test}}`, typecheck `{{config.commands.typecheck}}`, lint `{{config.commands.lint}}`;
integration branch `{{config.branches.develop}}`.
