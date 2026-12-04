---
name: error-handling
description: Use when adding a server route, throwing or catching errors, handling failed requests on the client, or writing user-facing error messages.
applies: code only
---
Values written as `{{config.…}}` in this guide come from the current project's `agentio.config.json`.


# Error handling

Errors surface to the user as safe, readable messages; internals never leak.

## Server / backend

- **Wrap every async route/handler** so a rejection reaches a central error handler instead of
  becoming an unhandled rejection or crashing the process.
- **One central error handler shapes every error response** — don't duplicate error-shaping logic
  per route:
  - Response body has one consistent shape (e.g. `{ error: message }`).
  - Client errors (4xx) may surface the thrown error's message if it's safe/user-facing.
    Server errors (5xx) return a generic message — **never leak stack traces or internals** to
    the client.
  - If the project has error monitoring/reporting configured, report 5xx-class errors there.
- To signal a specific client error, throw with an explicit status code attached, and pull status
  codes from a constants module — not magic numbers scattered through the codebase.
- Validate input at the boundary (the route/controller), not deep inside services.

## Client / frontend

- Have exactly **one translation point from HTTP to your error type** (a shared `api` module) —
  don't scatter `fetch`/response-parsing/error-shaping logic across components.
  - Non-OK response → throw an `Error`, preferring the server's message when present, falling
    back to a generic "`<operation>` failed (`<status>`)" message.
  - A timeout/abort path throws its own clear message rather than surfacing a raw abort error.
  - Tolerate unexpected response shapes where crashing the render would be worse than a safe
    fallback — comment the *why* when you do.
- **Never let an error escape uncaught to the render layer.** Catch it where the request is made
  and convert to UI/view state:
  ```ts
  catch (e) { setStatus({ kind: 'error', message: (e as Error).message }); return null; }
  ```
  Query/mutation libraries get the same treatment in their `onError` callback.
- Render errors through one consistent status/banner component using an assertive announcement
  role (see `a11y` / `states`).

## Messages

- All user-facing error text lives in one constants/i18n module — never inline literals (see
  `code-style`).
- Internal/log messages can stay terse and technical; they are not the same string as what a user
  sees.
- Document any known environment-specific failure with a friendly message (e.g. a file being
  locked by another process while your tool tries to write it).

## Don'ts

- No silent `catch {}` — either convert to visible state, rethrow, or comment why ignoring it is
  correct.
- No bare `console.error` as the *only* handling on a user-facing code path.
- Don't duplicate error-shaping logic per route/component — centralize it once.

## Verification (pre-flight)

Before delivering, re-check: every new async handler is wrapped/caught, no raw stack trace or
internal detail reaches a client response, every new error path has a message sourced from the
messages module (not an inline literal), and no `catch {}` block was left silently swallowing.
