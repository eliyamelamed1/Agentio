# 0058 After each release, develop follows main

- **Decision:** A push to main opens a pull request main → develop, labelled `auto-merge` and `no-record`, merged by the auto-merge workflow when green; the decision-record check skips pull requests from main.
- **Why:** The owner wants develop and main to hold the same content after a release; the release merge commit otherwise stays only on main.
- **Rejected:** pushing main to develop directly (pushes to develop are blocked); doing it by hand after each release.
- **Date:** 2026-12-21
- **Status:** Approved
- **Depth:** .github/workflows/sync-develop.yml
