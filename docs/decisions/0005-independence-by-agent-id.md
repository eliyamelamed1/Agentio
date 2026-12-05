# 0005 Independence by agent id, signed header as fallback

- **Decision:** Who wrote it does not review it. The hooks record which agent wrote each file (the hook input's agent id; none = the main agent) and refuse a review written by an author of what it reviews (strong mode). Before any agent id is seen, a signed header (role, model, "I did not write this", the hash) is checked (weak mode). The record's hash is taken from the content the reviewer intended to write, from the tool input.
- **Why:** The agent id is the only identity the platform gives; the intended-content hash catches a record changed by anything else between the write and the check.
- **Rejected:** The signed header alone (the main agent could sign one itself); hashing the file on disk afterwards (a background change could be recorded as the reviewer's).
- **Date:** 2026-12-05
