# 0008 A context budget with a total cap

- **Decision:** `contextBudget` caps what loads on every turn: the rule files, the names and descriptions of all skills and of all agents, a total over all of that plus the hooks' no-flow line, and the hooks' text per turn. The caps for skills, agents and the total are tight ceilings: each sits just above the measured value, so a new description must trim another. The other two are allowances, not ceilings: the always-loaded rule files (12000; the kit has none of its own, so the room is for the user's CLAUDE.md and AGENTS.md) and the hooks' text per turn (2000 against 788 measured; the headroom keeps an approval answer and the alarms from ever being cut). `node guards/context.js` checks them; the kit's tests fail on them; `install.js --check` warns.
- **Why:** A model follows fewer rules the more it is given, and nothing says which were dropped. Separate caps alone let each part grow to its limit; the total keeps the sum down.
- **Rejected:** No cap (descriptions only grow); one cap per part without a total; caps far above the measured values (they would never bind).
- **Date:** 2026-12-05
