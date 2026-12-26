# kodingvibes — Agent Notes

## Versioning & releases
- This repo uses [Semantic Release](https://semantic-release.gitbook.io/semantic-release) via `.github/workflows/release.yml`.
- Commits pushed to `main` must follow [Conventional Commits](https://www.conventionalcommits.org/):
  - `feat:` → minor bump
  - `fix:`, `perf:`, `revert:` → patch bump
  - `BREAKING CHANGE:` in commit body or `feat!:` / `fix!:` → major bump
  - `chore:`, `docs:`, `style:`, `refactor:`, `test:` → no version bump by themselves
- Do **not** bump `package.json#version` manually. The version is the latest git tag: the release workflow creates the tag and the GitHub release, and does not commit to `main`.
- The app is deployed to Vercel from the `kodingvibes` project; releases here are independent of Vercel deploys unless the workflow is extended to trigger them.

## Day-to-day
- Dev server: `npm run dev`
- Build: `npm run build`
- Lint: `npm run lint`
- Internal links use `@/i18n/navigation`, not `next/link`; `/api/*` and external URLs use a plain `<a>`.
- Architecture, database rules and migration order are documented in `CLAUDE.md`.
