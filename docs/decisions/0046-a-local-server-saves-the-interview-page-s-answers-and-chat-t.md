# 0046 A local server saves the interview page's answers and chat; the typed line stays the only pick

- **Decision:** On the owner's machine STATE serve runs a server on 127.0.0.1 that saves the page's answers and chat into .flow/; next, a stop or a new flow ends it, as does 2 idle hours.; At the questions stop the typed flow auto, flow plan or ok takes the saved answers when every question has one; Plan or Auto is never read from the saved file.; In a cloud session, or with no free port of 20, the engine prints why and starts nothing; the offline page and the pasted line stay.
- **Why:** Owner, 17 Dec: answers were lost on refresh, the page's chat never reached Claude, and the answers had to be pasted. An answer is kept only while its question's key, text and option titles are unchanged, so a wrong one is never taken silently.
- **Rejected:** Saving only on published pages: local pages would keep the paste; Reading Plan or Auto from the saved file: an agent can write it (0041); Taking saved answers only after a page button was pressed: nothing told the owner
- **Date:** 2026-12-18
