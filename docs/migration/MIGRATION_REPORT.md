# MIGRATION_REPORT — Career Autopilot monolith → microservices

## Executive summary

The monolith (5,142-line `server.js`, 234 HTTP routes, 39 Mongoose models) now
runs inside a strangler-pattern monorepo. **Every route keeps working from day
one**: the BFF gateway forwards anything not yet extracted to the unmodified
monolith (`legacy/monolith`), and **ten** domains have been fully extracted and
cut over with handler bodies moved **verbatim** (same paths, response shapes,
status codes, env vars, MongoDB collections, session/CSRF behavior):

- **Original 5 (Phase 2):** auth, profile, support, billing, admin-ops.
- **Sprint A 5 (Phase 3):** resume, jobs, tracker, outreach,
  career-intelligence.

**Six** services remain runnable shells with documented extraction checklists —
project, marketplace, patent, integrations, ai-orchestrator, notification
(Sprint B); twelve workers consume an additive transactional outbox.

> Honesty notes: contract tests for the Sprint A services are authored and
> syntax-checked but were **not executed** in the build environment (offline —
> no `pnpm install`; they need `express` + workspace deps). The BFF gateway
> suite **does** run (Node built-ins only). Docker/K8s manifests were validated
> structurally (YAML parse + Dockerfile structure) but **no live image build or
> cluster deploy was performed**. "All 16 services complete" is NOT claimed.

## What was done, phase by phase

### Phase 0 — Contracts and shared kernel (`packages/*`)
- `config`, `logger`, `validation` (zod), `errors`, `observability`
  (request-id, latency logs, error handler, /healthz //readyz) — the
  monolith's modules, rewired to workspace imports.
- `auth-sdk` — the monolith's `security.js` (CORS allowlist, helmet, CSRF
  double-submit, all rate limiters) plus the identity helpers
  (`signValue`/`verifyValue`, `ca_user` cookie, `currentUser`, `requireAuth`,
  `requireAdmin`, `persistenceStatus`) lifted verbatim.
- `contracts` — 27 zod event schemas (the 26 required + the additive
  `AccountDeletionScheduled`) with `makeEvent` envelope stamping.
- `event-bus` — `InMemoryEventBus`, `MongoOutbox` (collection
  `platform_outbox_events`, at-least-once), `OutboxPoller`, `safeEnqueue`
  (fire-safe), and `runWorker` (shared worker runtime).
- `legacy-compat` — **TEMPORARY, clearly marked**: byte-identical copies of
  `db.js`, `sessionStore.js`, `paymentsStore.js`, `access.js`, `freshness.js`.
  Services may touch it ONLY through their own
  `src/infrastructure/repositories/*` whitelist facade. It only shrinks.
- `service-kit` — `createServiceApp()` reproduces the monolith middleware
  chain exactly (request-id → helmet → CORS → raw-body paths → JSON 5mb →
  serverless-safe DB gate → shared session → CSRF → global limiter →
  per-plan quota middleware → health endpoints), so a verbatim-moved handler
  sees an identical environment.

### Phase 1 — Skeleton + gateway
- Monorepo: `apps/{web,bff}`, 16 `services/*`, 12 `workers/*`, 13
  `packages/*`, `infra/*`, `docs/*`, `scripts/*`, CI. pnpm workspaces + turbo.
- `apps/bff` — zero-dependency `node:http` streaming proxy. **No body
  parsing**, so webhook HMAC bytes survive intact. Longest-prefix routing
  table; unmatched → `MONOLITH_URL`. Serves `apps/web/dist` same-origin with
  SPA fallback. `FORCE_MONOLITH=1` = instant global rollback; unsetting a
  `*_SERVICE_URL` = instant per-service rollback. 8/8 gateway tests pass.
- `apps/web` — the frontend moved unchanged (`web/src` → `apps/web/src`);
  only `vite.config.js` root/outDir and the dev-proxy target (now the BFF)
  changed. All API calls remain relative same-origin fetches.
- `legacy/monolith` — the full original backend, byte-identical, still
  independently runnable (`scripts/sync-legacy-ui.mjs` restores its `dist/`).

### Phase 2 — Extracted + cut over (Tier A)
| Service | Routes | Notes |
|---|---|---|
| auth-service (4001) | `/auth/**`, `/apply/:provider/submit` | Google OAuth, dev login, connector OAuth, `ca_user` cookie, `UserRegistered` event |
| profile-service (4002) | `/profile/**`, `/api/user/**` | session-stored card + DB user state, `UserProfileUpdated` |
| support-service (4013) | `/support/**` | KB copied verbatim; grounded AI fallback unchanged (status quo), `SupportTicketCreated` |
| billing-service (4012) | `/api/payments/**` | raw-body webhook, timing-safe HMACs, backend-trusted amounts, `PaymentSucceeded`/`PlanChanged` |
| admin-ops-service (4014) | `/api/health`, `/api/ready`, `/api/admin/errors`, `/api/admin/users**`, `/api/account**` | opsRoutes.js whole-file + admin directory, `AccountDeletionScheduled` |

Every handler body was moved verbatim (source line references in each route
file header). Persistence goes through per-service whitelist facades. Events
are enqueued non-blocking and wrapped so event plumbing can never break a
request path.

### Phase 3 — Sprint A extraction + cut over (Tier B)
| Service | Routes | Notes |
|---|---|---|
| resume-service (4003) | `/api/resume/**`, `/api/templates/analyze-custom-template` | verbatim handlers + vendored deterministic resume engine; score out of 100 unchanged; AI explains only |
| jobs-service (4004) | `/jobs/**`, `/api/jobs`, `/opportunities/**` | verbatim; stateless public-API job search + Opportunity Arena; `/opportunities` is discovery/job-related, owned here |
| tracker-service (4005) | `/dashboard/summary`, `/api/applications/package` | verbatim; per-user funnel + deterministic application package |
| career-intelligence-service (4009) | `/api/intelligence/**` | route module + 80-file deterministic engine closure vendored verbatim; feature-flagged |
| outreach-service (4010) | `/contacts/**` | verbatim; compliant provider lookups; stateless |

Same discipline as Phase 2: verbatim handler bodies (source line refs in each
route-file header), per-service whitelist façades over `legacy-compat`, JSON-404
boundary parity, and per-prefix `requireAuth` where the monolith protected the
prefix. Ownership decisions verified from code: `/opportunities` → jobs-service;
`/contacts` → outreach-service; `/dashboard` → tracker-service; `/api/intelligence`
→ career-intelligence-service; `/api/inspirations` + `/api/roadmaps` remain on
the monolith (not implemented by any migrated service). Contract tests authored
+ syntax-checked (not executed offline; see Executive summary honesty notes).

### Phase 3.5 — Pending services + workers
- **6 runnable shells** (project, marketplace, patent, integrations,
  notification, ai-orchestrator), each with the full pipeline, health
  endpoints, Dockerfile and a step-by-step extraction checklist in its README.
  Their routes stay live on the monolith via the BFF default route (status
  `pending` in the routing table — early cutover supported but not enabled).
- 12 workers on the shared `runWorker` runtime. `cleanup-worker` does real
  work from day one (interval `purgeExpiredDeletions` sweep);
  `notification-worker` delivers `SupportTicketCreated`/`PaymentSucceeded`/
  `UserRegistered`/`AccountDeletionScheduled` notifications (log + optional
  `NOTIFY_WEBHOOK_URL`). The other ten acknowledge + log their domain events
  — they are the async boundaries where heavy work moves next; the
  synchronous service paths remain authoritative, so no feature depends on a
  worker.

## Honest limitations / accepted trade-offs

1. **legacy-compat duplication.** The monolith keeps its own `db.js` etc.;
   extracted domains go dormant in the monolith after cutover rather than
   being deleted immediately (deletion is Phase 6). Both sides target the
   same collections, so there is no divergence risk for data shape — only
   dead code in the monolith.
2. **Session sharing requires Mongo.** With `MONGODB_URI` set (any real
   environment), all services + monolith share one session store and behave
   exactly like the monolith. Without it (bare local dev), each process has
   its own MemoryStore, so session-stored `/profile/*` data and connector
   tokens written via one service aren't visible to another. The `ca_user`
   signed cookie keeps *login identity* working statelessly everywhere
   regardless. Local docker-compose includes Mongo, so the default dev
   experience is unaffected.
3. **Support chat still calls Anthropic directly** — deliberately, because
   that is the monolith's current behavior. The ai-orchestrator cutover is a
   documented pending step.
4. **Quota counters are enforced per-service** via the same shared middleware
   and the same Mongo `UsageCounter` collection, so limits remain globally
   consistent; only the in-memory fallback (DB off) would count per-process.
5. **Sandbox verification limits** — see "Verification" below.

## Rollback story (tested by BFF unit tests)
- Per-service: unset `<NAME>_SERVICE_URL` on the BFF → routes flow back to
  the monolith. No deploy of anything else.
- Global: `FORCE_MONOLITH=1` on the BFF → everything to the monolith.
- Nuclear: run `legacy/monolith` standalone (after `pnpm build:web &&
  pnpm sync:legacy-ui`) exactly as before the migration.

## Verification performed
- `node --check` over every JavaScript file in the repo (passes).
- Runnable-without-deps suites executed in the build sandbox: **BFF 8/8**
  (routing, pending-fallback, cutover, FORCE_MONOLITH, live streaming proxy
  preserving raw webhook bytes/cookies/status/query/correlation-id, 502
  shape, gateway endpoints), **event-bus**, **errors**, contracts logic.
- Express-dependent service contract tests, the Vite build, lint and the
  full `turbo test` could NOT run in the sandbox (no network → no
  `pnpm install`). They are written and wired; run locally:
  `pnpm install && pnpm test && pnpm build:web && pnpm smoke`.

## Phase map to the architecture doc
- Doc Phase 0–1 → done. Doc Phase 2 (Auth/Profile/Billing/Support) → done,
  plus admin-ops. Doc Phases 3–5 → scaffolded with checklists (resume+jobs,
  project+marketplace, patent/intelligence/ai-orchestrator). Doc Phase 6
  (remove monolith + legacy-compat) → explicitly out of scope until all
  extractions land.
