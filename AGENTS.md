# kloPIT: agent instructions

Browser-only Polish PIT-38 calculator: SvelteKit static site, TypeScript, Svelte 5 runes.
`CONTRIBUTING.md` holds the full rules; read it before changing tax logic, parsers or the database.

- Setup: `mise install && pnpm install`. Before declaring work done: `mise run check`.
- `src/core/` is pure TypeScript with no Svelte imports. Tax logic lives in `src/core/tax/`.
- Every tax rule cites its legal basis and has a test with concrete numbers.
- IndexedDB upgrades never clear input tables ("Database Schema Upgrades" in `CONTRIBUTING.md`).
- User-facing text goes in `messages/{en,pl,uk}.json`, all three together.
- No new outbound hosts: the CSP in `vite.config.ts` allows only `api.nbp.pl` and,
  after a user click, `api.gleif.org`.
- Never commit real statements; `examples/**/*.private.*` is ignored.
- Workflows: pin every `uses:` to a full SHA with a `# vX.Y.Z` comment, keep permissions per job,
  set `timeout-minutes`.
- Conventional Commits, one short subject line, no co-author or attribution lines.
- Map: `docs/PROJECT-STRUCTURE.md`. Calculation rules: `docs/HOW-IT-WORKS.md`.
