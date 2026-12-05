# 0003 Receipts instead of refusing approvals

- **Decision:** An approval counts when it is the whole message (`ok`, `seal ok` ...). Each accepted one leaves a receipt: one line in the same turn, and a record with time, message and session that `flow-state.js status` lists.
- **Why:** The hooks get no field that tells a typed prompt from one a background agent or another session sends; a check that refuses suspected forgeries also refused real approvals. A forged approval is made visible instead.
- **Rejected:** Refusing a prompt while the session looks busy (it lost and delayed the user's real approvals); trusting any message that contains "ok".
- **Date:** 2026-12-05
