# marketplace-service

Owns **Project Marketplace**, **Readiness**, **Recruiter candidates**, and the
**Networking / Referral OS**.

**Status: EXTRACTED + READY TO CUT OVER** (set `MARKETPLACE_SERVICE_URL` on the BFF).
Until set, the BFF default-routes these prefixes to the monolith.

## Route ownership

Handlers lifted verbatim into `src/api/http/marketplaceCore.routes.js`
(from `legacy/monolith/server.js`), with the `marketplaceViewer`, `ctaFor`,
`REFERRAL_WEEKLY_LIMITS` and `planForReq` helpers copied byte-identical:

- `/api/marketplace/listings` (+ `/:id`, `/:id/save`, `/saved`, `/:id/clone`,
  `/:id/apply`, `/:id/review`, `/:id/:kind(shortlist|contact|report)`)
- `/api/readiness`
- `/api/recruiter/candidates` (**requireAdmin**)
- `/api/network/*` (profile, profile/:userId, leaderboards, candidates,
  posts (+ /:id, /:id/report), requests, shortlists)

Deterministic engines `computeMarketplaceScore` / `sortComparator` /
`LISTING_TYPES` / `LISTING_CTAS` / `computeReadiness` / `READINESS_CATEGORIES`
are imported byte-identical from `@career-autopilot/legacy-engines`. Plan/role
resolution uses `subscriptions` + `access` from `@career-autopilot/legacy-compat`
(the monolith's `paymentsStore.js` + `access.js`).

### `/api/skills` is NOT marketplace-owned

The earlier route table pointed `/api/skills` at marketplace. That was wrong:
the monolith's `/api/skills/*` handlers read the **project** skill-XP ledger
(`db.getSkillXpSummary` / `db.getVerifiedSkills`). The BFF rule was moved to
**project-service** and this service deliberately does **not** implement
`/api/skills` (a contract test asserts it 404s here).

### Admin routes stay on the monolith

`/api/admin/marketplace/*`, `/api/admin/verification-queue`,
`/api/admin/readiness-overview`, `/api/admin/users` are admin-pinned in the BFF
and remain on the monolith — they are intentionally not extracted here.

### Trust integrity

Trust score, XP and role-fit are never accepted as authoritative from the
client; they are recomputed server-side from objective inputs — behavior is
unchanged from the monolith.

## Env vars

`MARKETPLACE_SERVICE_PORT` (default 4007) plus `MONGODB_URI`, `SESSION_SECRET`.
DB-less mode degrades to empty results (frontend falls back to local storage),
exactly like the monolith.

## Rollback

- Global: `FORCE_MONOLITH=1`.
- Per-service: unset `MARKETPLACE_SERVICE_URL` → prefixes fall back to monolith.

## Local run

```
MARKETPLACE_SERVICE_PORT=4007 node services/marketplace-service/src/server.js
```

## Contract tests

```
pnpm --filter @career-autopilot/marketplace-service test
```
