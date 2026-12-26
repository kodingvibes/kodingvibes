# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev              # dev server (localhost:3000)
npm run build            # production build — the only real correctness gate
npm run lint             # eslint src (eslint.config.mjs: eslint-config-next, core-web-vitals + typescript)
npm run security:check   # npm audit --audit-level=moderate

npm run pwa:icons        # regenerate PWA icons from source
npm run images:compress  # compress images already in Supabase storage
npm run images:rewrite   # rewrite image URLs in existing posts
```

**There is no test suite** — no runner, no spec files, no `test` script. `npm run build` plus `npm run lint` is the full verification story. Don't look for tests or claim they pass.

## Versioning

Releases are automated by semantic-release (`.github/workflows/release.yml`, config in `.releaserc.json`), triggered on push to `main`. Commits must follow Conventional Commits: `feat:` → minor, `fix:`/`perf:`/`revert:` → patch, `feat!:` or `BREAKING CHANGE:` → major, `chore:`/`docs:`/`refactor:` → no bump.

The workflow only creates the tag and the GitHub release, with the automatic `GITHUB_TOKEN`; it never commits to `main`. The current version is the latest tag. `package.json#version` and `CHANGELOG.md` are frozen at 0.5.2: don't edit them, and don't read the version from them.

## Architecture

Next.js 16 App Router + React 19 + TypeScript (strict) + Tailwind, on Supabase (Postgres, Auth, Storage, Edge Functions), deployed to Vercel with `output: 'standalone'`. Path alias `@/*` → `src/*`.

### Routing and i18n are load-bearing

next-intl with 9 locales (`es` default, plus en/de/fr/it/pt/ru/zh/ja) and `localePrefix: 'always'` (`src/i18n/routing.ts`). Consequences:

- Every user-facing page lives under `src/app/[locale]/`. A page added outside it is unreachable through normal navigation.
- API routes live under `src/app/api/` and are **deliberately excluded** from the locale middleware. `src/middleware.ts` early-returns for `/_next`, `/api`, any path containing a dot, and `/auth/callback` — the OAuth callback sits at `src/app/auth/callback/route.ts`, outside `[locale]`, for exactly this reason.
- Internal links and navigation use `Link`, `useRouter`, `usePathname` and `redirect` from `@/i18n/navigation`, with paths **without** the locale prefix. `next/link` and `next/navigation`'s router drop the visitor's language (`useParams`, `useSearchParams` and `notFound` still come from `next/navigation`). For `/api/*` routes and external URLs use a plain `<a>`: `Link` would add the locale and prefetch the route.
- Adding a UI string means adding the key to all nine `messages/*.json` files.

`src/middleware.ts` also refreshes the Supabase session cookie and does IP rate limiting (300 req/60s, page routes only) in a module-level `Map`. It is per-instance and resets on cold start, so it is a speed bump, not a real limit.

### Three Supabase clients, not interchangeable

- `src/lib/supabase/server.ts` — cookie-bound session for Server Components and route handlers. Respects RLS. The default choice.
- `src/lib/supabase/client.ts` — browser client. Respects RLS.
- `src/lib/supabase/admin.ts` — service-role key, **bypasses RLS entirely**. Only for bot API routes and other trusted server paths. Validates that the key looks like a JWT and throws if unconfigured.

**Mock mode:** if `NEXT_PUBLIC_SUPABASE_URL` is missing or still the placeholder, `server.ts` and `client.ts` silently return `createMockClient()` (`src/lib/supabase/mock.ts`) so the app boots without a backend. `admin.ts` throws instead. This means a misconfigured env produces empty data rather than an error — check env before debugging "why is everything empty".

### Much of the business logic is in Postgres

Permissions, vote counting, username generation, default group membership, soft deletes, and the edit-time window are implemented as RLS policies, triggers, and `SECURITY DEFINER` functions in SQL, not in TypeScript. Bot post creation goes through an RPC (`create_post_with_api_key`) rather than a table insert.

Rules that are easy to miss from the TypeScript side:

- Channels are created directly with the `create_group()` RPC, without admin approval, at most 5 per user every 24 hours (admins exempt). `group_creation_requests` only holds requests from the old flow.
- Users can join public channels themselves, always as `member`. Private channels are joined by invitation only, through the `add_group_member()` RPC (creator, channel admins or site admins).
- `users`, `groups`, `posts` and `comments` use column-level grants. A new column that the browser must write needs adding to the matching `GRANT` in a migration, otherwise the write fails with `42501`. A new `users` column also needs a `GRANT SELECT`.
- `users.email` is not readable with the anon key or a user session. Admins search by email through `admin_search_users()`; a user's own email comes from `auth.getUser()`.
- Bans are enforced by triggers on insert (posts, comments, votes, events), which also covers the service role. The 15 minute edit window is enforced by a trigger for non-admin sessions.
- Authors and admins can read their own or any soft-deleted posts, so list queries must filter `is_deleted = false` themselves.

So a permissions or counting change usually belongs in a new migration under `supabase/migrations/`, not in a route handler. `supabase/schema.sql` is the from-scratch bootstrap; the timestamped files in `supabase/migrations/` are the incremental history. Migrations are applied through Supabase, not by any script in this repo.

Deploy order for the December 2026 migrations: apply `20261226120000` and `20261226121000` **before** deploying the app, and `20261226130000` **after**, because the previous app version still selects `users.email`.

`supabase/functions/` holds Deno edge functions (`notify-email`, `push-notification`) and is excluded from `tsconfig.json` — it does not typecheck with the app. `notify-email` needs the function secret `NOTIFY_WEBHOOK_SECRET`, equal to the Vault secret `notify_webhook_secret` that the database trigger sends. Web Push delivery is not implemented (see `PUSH_NOTIFICATIONS_SETUP.md`); in-app notifications arrive through Realtime.

### Bot API

`src/app/api/bot/*` is a public write API for community bots. Keys arrive as `x-api-key` or `Authorization: Bearer` (`src/lib/bot/auth.ts`), are stored sha256-hashed in `user_api_keys`, and reads are rate-limited per key (`src/lib/bot/query.ts`). These routes use the admin client, so validation in the route handler is the only guard before RLS is bypassed.

Concretely: any `GET` here must re-implement by hand the predicate of the RLS `SELECT` policy for the table it reads, because that policy is not applied. Posts must filter `is_deleted = false` and expose only the owner's rows, or published ones without a channel, in a public channel or in a channel the key owner belongs to (`getBotVisiblePostFilter()` in `src/lib/bot/group-permissions.ts`); comments follow the visibility of their post; votes are private per-user (`schema.sql:238-241`) and must always be scoped to the key owner. Adding a new bot read endpoint means reading the table's policy first and mirroring it.

Users manage their own keys through `src/app/api/user/api-keys/`.

### Integration with the wider KodingVibes ecosystem

- **SSO out to late.kodingvibes.com** (`src/app/api/sso/irc-token/route.ts`): a GET that mints a 5-minute HS256 JWT signed with `SSO_BRIDGE_SECRET`, issuer `kodingvibes.com`, audience `late.kodingvibes.com`. The audience and issuer must match what late-auth-service expects — a mismatch here is a silent login failure, and has already caused one.
- **Chat webhook in** (`src/app/api/chat/webhook/route.ts`): late.sh posts mention events, verified by HMAC-SHA256 in `x-chat-signature` against `CHAT_BRIDGE_WEBHOOK_SECRET`. Note `src/lib/webhook.ts` allows unsigned requests when the secret is unset and `NODE_ENV !== 'production'`.
- **NetRun card game is no longer in this repo.** `next.config.mjs` permanently redirects `/card-game` and `/:locale/card-game/*` to `https://netrun.kodingvibes.com`.

### CSP is strict and hand-maintained

`next.config.mjs` sets the full security header set including an explicit Content-Security-Policy string. Adding any third-party script, image host, iframe, or connect target requires editing that string. Image hosts live in `src/lib/image-hosts.mjs`, which feeds both `img-src` and the editor warning. Remote images additionally need an entry in `images.remotePatterns`. `images.unoptimized: true` is deliberate (Vercel image-optimization quota).

## Environment

`.env.local.example` lists every variable the app needs:

| Variable | Used by |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | all Supabase clients, OG route, sitemap |
| `SUPABASE_SERVICE_ROLE_KEY` | admin client (bot API) |
| `NEXT_PUBLIC_SITE_URL` | auth callback, SSO redirect |
| `SSO_BRIDGE_SECRET` | IRC token signing |
| `CHAT_BRIDGE_WEBHOOK_SECRET` | inbound chat webhook HMAC |

## Repo notes

Root-level topic docs (`MODERATION_AND_BANS.md`, `ADMIN_EDIT_POSTS.md`, `GROUP_MODERATORS_MANAGEMENT.md`, `CSP_NONCE_IMPLEMENTATION.md`, `OWASP_SECURITY_REPORT.md`, and others) document individual features and their migrations. Check them before reimplementing something that looks missing.

`scripts/` mixes maintenance tooling (`compress-existing-images.js`, `generate-pwa-icons.js`) with one-off Python card-art generators left over from NetRun. The Python files are dead weight relative to the current app.

User-facing copy and error messages are in Spanish. Match that in anything users will read.
