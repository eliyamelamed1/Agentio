# 0050 Kept run folders pass the repo's facts scan

- **Decision:** The kept result page is an English-only build of the explain page (.flow/explain-kept.html), kept only while its stamp matches the live page.; With the facts scan, each hit the allowlist leaves becomes [private] (only the word; a Hebrew run is one hit); a file still failing is not kept and is flagged.; Projects without the scan keep the live explain page as before.
- **Why:** The run folder is committed to a public repo by the engine itself; the owner picked redact-and-keep over dropping whole files, and an English kept copy over moving Hebrew strings out of the page.
- **Rejected:** Allow-listing docs/flow-runs/*/result.html for Hebrew (owner rule: Hebrew only in UI string files); Dropping the whole log on any hit; Scanning only at ship time
- **Date:** 2026-12-18
