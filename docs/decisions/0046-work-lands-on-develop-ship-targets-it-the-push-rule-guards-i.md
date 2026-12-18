# 0046 Work lands on develop: ship targets it, the push rule guards it, main only by the release

- **Decision:** STATE ship opens every pull request against branches.develop; no develop in the config or on origin: main, with one line saying so. This replaces 0027's line "to the main branch".; The push-main rule blocks a direct push to branches.develop like main. develop is GitHub's default branch, protected like main (pull request + 2 ci checks), no bypass for anyone.; A hotfix is a pull request to develop and reaches main by the normal release pull request; the owner alone releases develop to main.
- **Why:** The owner's answers on issue 94 (17 Dec): develop is where work lands and main is the release, but ship still targeted main, new pull requests opened against main, and nothing stopped a push to develop. One path, always tested, is simpler than a second path for urgent fixes.
- **Rejected:** Leaving the push rule on main only and relying on GitHub protection for develop; A hotfix path straight to main, or an admin bypass of the required checks; Patching each caller of mainOf instead of one function that names the landing branch
- **Date:** 2026-12-18
