# 0002 Two layers: a small guard before, seals after

- **Decision:** A guard blocks the obvious shortcuts before a tool call runs (locked tests, task files, the kit); seals (fingerprints kept out of the repo) catch any other change after it happens, whatever command made it. Nothing moves on while a seal is broken.
- **Why:** Every attempt to list all shell commands that can write a file found new ones; a fingerprint does not care how a file changed.
- **Rejected:** A complete shell parser (never complete); a guard alone (a script file can still write); seals alone (the cheap cases would be caught only after the fact).
- **Date:** 2026-12-05
