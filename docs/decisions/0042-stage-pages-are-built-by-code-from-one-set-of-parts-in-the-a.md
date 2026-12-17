# 0042 Stage pages are built by code from one set of parts, in the approved new look

- **Decision:** Every stage page is generated from JSON by one parts library (skills/flow/parts); old templates are deleted; an unknown field refuses the page and names it.; Interview: questions grouped by topic; Plan and Auto mode buttons send answers to Claude as a comment ending 'Mode: auto|plan'; a comment never approves.; Option pictures are inline SVG checked by an allow-list: fixed elements and attributes, no id, class, url, script or extra entities.
- **Why:** The owner rejected the old look and approved the new samples; one parts library keeps every page consistent and testable, and pages that send to Claude must not open an approval or script path.
- **Rejected:** Keeping the old page templates beside the new parts; Copy-only Plan/Auto buttons (the owner wanted the answers sent); A deny-list for option pictures (bypassed in review)
- **Date:** 2026-12-17
