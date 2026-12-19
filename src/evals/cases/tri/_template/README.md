# Task project

TypeScript run directly by Node (type stripping): import local files with their `.ts` extension.

- `pnpm test` runs `test/**/*.test.ts` with `node --test`
- `pnpm run typecheck` runs `tsc --noEmit`
- `pnpm run lint` runs `biome check src test`

Code goes in `src/`, tests in `test/`.
