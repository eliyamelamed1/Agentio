# 0055 Kit steps are judged on an ArtifactsBench slice, three runs per side

- **Decision:** Today's slice (8 tasks, one run per side, blind judge) showed no quality gain for the kit (65.3 against 67.3); a kit step is kept or dropped on the same slice with three runs per side and the judge order swapped.
- **Why:** One run per task cannot separate the sides; the slice is public, cheap (about $4) and judged blind.
- **Rejected:** deciding from our own four visual tasks (no judge); the full 1,825-task benchmark (cost).
- **Date:** 2026-12-21
- **Status:** Approved
- **Depth:** docs/research/artifactsbench-slice-2026-12-21/README.md

## Decisions

- The kit is 19% faster and 13% dearer than plain Claude on the slice; quality within noise.
- Next: rerun with three runs per side, then the same slice without the reviewer and without the result run, to see what each step adds.
