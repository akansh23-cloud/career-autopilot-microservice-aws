# Sprint B — Microservices Migration Report

**Scope:** Extract six domains from the monolith into runnable services, matching
the pattern of the five services already completed in Phase 2 (auth, profile,
billing, support, admin-ops).

**Services delivered this sprint:** `project-service`, `marketplace-service`,
`patent-service`, `integrations-service`, `ai-orchestrator-service`,
`notification-service`.

**Guarantee:** No behavior, UI, request/response shape, status code, auth model
or MongoDB collection name changed. Every handler was lifted **verbatim** from
`legacy/monolith/server.js`. Cutover is per-service via a `*_SERVICE_URL` env var
on the BFF; rollback is instant (unset the URL, or `FORCE_MONOLITH=1`).

---

## 1. Services completed

All six follow the established pattern: `src/app.js` calls
`createServiceApp({ serviceName, rawBodyPaths })` from
`@career-autopilot/service-kit` (which reproduces the monolith middleware stack:
requestId, helmet, cors, session cookie `career_autopilot.sid`, CSRF
double-submit `ca_csrf`, rate limiters, and `/healthz` + `/readyz`), then
registers the verbatim route module(s). `src/server.js` (already present and
correct) calls `startService()`. Each service has a repository **facade** under
`src/infrastructure/repositories/` that whitelists the named DB functions it uses
and re-exports them from `@career-autopilot/legacy-compat`, so every service
shares one Mongo pool and identical persistence behavior.

| Service | Port | Routes owned | Verbatim source spans (server.js) |
|---|---|---|---|
| project-service | 4006 | `/api/projects`, `/api/project-builder`, `/api/project-intelligence`, `/api/workspace`, `/api/architecture`, `/api/creator`, **`/api/skills`** | core handlers 1969–2011, 2275–2323, 4107–4690 (Project Studio/Creator helpers + handlers); plus the 5 monolith route modules (project intelligence/builder/architecture/workspace/store) via `@career-autopilot/legacy-engines` |
| marketplace-service | 4007 | `/api/marketplace/*`, `/api/readiness`, `/api/recruiter/candidates`, `/api/network/*` | 2040–2053, 2056–2141, 2753–2765, 2796–2896 |
| patent-service | 4008 | `/api/patent`, `/api/patents`, `/api/problem-intelligence` | 4107–4127, 2329–2677; plus `registerProblemIntelligenceRoutes` from legacy-engines |
| integrations-service | 4011 | `/api/integrations/github/*` (incl. raw-body webhook) | 1254–1263, 4710–5043 |
| ai-orchestrator-service | 4016 | `/ai/messages` (verbatim) + new internal gateway `/internal/ai/{json,complete,health}` | 3376–3391 |
| notification-service | 4015 | *(no product routes)* delivery + idempotency domain + `/internal/notifications/{health,dead-letter}` | delivery logic lifted from `workers/notification-worker` |

### Shared engine bridge

A new package `@career-autopilot/legacy-engines` was introduced (a byte-identical
copy of the monolith `server/` engine tree) so services can import the exact
deterministic engines the monolith used — project intelligence/builder/architecture
route registrars, marketplace scoring + sort + listing taxonomy, readiness
scoring, the full Patent OS engine set, the synthesis/integration bridge, the
GitHub integration engine, and the AI provider stack. Its `src/db.js` shim
re-exports `connectDB`/`dbEnabled`/`User` from `legacy-compat/db` so engines and
services share **one** Mongo connection.

---

## 2. Route-ownership decisions (and one correction)

- **`/api/skills` is PROJECT-owned, not marketplace.** The pre-existing route
  table pointed `/api/skills` at marketplace. The monolith's `/api/skills/*`
  handlers read the project skill-XP ledger (`db.getSkillXpSummary`,
  `db.getVerifiedSkills`), so the BFF rule was moved to `project-service`.
  marketplace-service deliberately does **not** implement `/api/skills` — a
  contract test asserts it returns 404 there.
- **notification-service exposes no product routes.** The monolith never had
  notification HTTP endpoints; delivery has always been an async outbox consumer.
  Rather than fabricate routes, the service owns the delivery logic + idempotency
  guard (consumed by the worker) and an operator health surface only.
- **Admin stays on the monolith.** `/api/admin/*` (including
  `/api/admin/marketplace/*`, `/api/admin/verification-queue`,
  `/api/admin/readiness-overview`, `/api/admin/users` domain-owned admin) remains
  admin-pinned in the BFF. The monolith also keeps the admin GitHub credentials.
- **`/api/templates/analyze-custom-template`** stays with resume/monolith.
- **`/api/projects/analyze-github`** stays in project-service (it is the public
  project verification path, distinct from the integrations GitHub OAuth/App
  surface).

---

## 3. Routes intentionally left on the monolith

`resume` (`/api/resume`, `/api/templates`), `jobs` (`/jobs`, `/api/jobs`,
`/opportunities`), `tracker` (`/api/applications`, `/dashboard`), `outreach`
(`/contacts`), and `career-intelligence` (`/api/intelligence`,
`/api/inspirations`, `/api/roadmaps`) are out of scope for Sprint B and remain
`pending` in the BFF (they fall back to the monolith). They were not modified
except where they share the now-extracted packages.

---

## 4. BFF changes

`apps/bff/src/routes.js`:
- Moved the `/api/skills` rule from `marketplace` → `project`.
- Marked the extracted prefixes `status: 'migrated'` for project, marketplace,
  patent, integrations and aiOrchestrator. `status` is metadata only —
  `resolveUpstream` still falls back to the monolith whenever the service URL is
  unset, so this is safe and reversible.
- No notification product rule (documented inline).

`resolveUpstream` was **not** changed: pending and migrated both route to the
service only when the `*_SERVICE_URL` is set, else monolith. The raw-body
proxying path was not touched, so the integrations webhook HMAC body survives.

---

## 5. Webhook / raw-body integrity

integrations-service builds its app with
`createServiceApp({ serviceName: 'integrations-service', rawBodyPaths: ['/api/integrations/github/webhook'] })`,
and the BFF continues to proxy bytes without parsing. The GitHub App webhook
verifies HMAC against `GITHUB_APP_WEBHOOK_SECRET` exactly as the monolith did
(no secret → 200 ignored; valid signature → 200; bad signature → 401
`invalid_signature`).

---

## 6. notification-service: delivery + idempotency (single source of truth)

- Delivery logic (`deliver()` + per-event deliverers) was moved out of
  `workers/notification-worker` into
  `services/notification-service/src/domain/deliveryService.js`. The worker now
  imports `buildNotificationHandlers()` from
  `@career-autopilot/notification-service/domain`, so service and worker can
  never drift.
- New idempotency guard (`src/domain/idempotency.js`): collection
  `notification_deliveries`, **unique index `{ worker: 1, eventId: 1 }`**, status
  `processing | delivered | dead_letter`. Redelivery after success is skipped
  (closes the at-least-once gap, since `runWorker` has no dedupe and
  `OutboxPoller.markFailed` re-queues). Failures retry under
  `NOTIFICATION_MAX_ATTEMPTS` (default 8), then park as `dead_letter` (observable
  via `/internal/notifications/dead-letter`). No DB → best-effort delivery
  labelled `noStore`.
- **Honest limitation:** exactly-once delivery is impossible without distributed
  transactions; this provides strong de-duplication on the success path plus a
  bounded, operator-visible dead-letter path.
- Worker `Dockerfile` updated to `COPY services/notification-service` before the
  worker copy so the shared package resolves in the image.

---

## 7. ai-orchestrator-service

- `/ai/messages` — the public Anthropic proxy — is verbatim from the monolith
  (same 400 when `ANTHROPIC_API_KEY` is unset, same 502 on proxy failure).
- New **internal** gateway (`/internal/ai/{json,complete,health}`) wraps the same
  provider stack (`getAIProvider` + anthropic/openai/gemini/fallback clients) with
  a primary→fallback **provider chain**, per-attempt **timeout**
  (`AI_ORCHESTRATOR_TIMEOUT_MS`/`AI_TIMEOUT_MS`, default 20s), **bounded retry** on
  transient failures only (`AI_ORCHESTRATOR_MAX_RETRIES`, default 1), and
  deterministic degradation (`data:null`) so callers keep their existing
  fallbacks. Guarded by optional `INTERNAL_API_TOKEN` (`x-internal-token`); open
  in dev. Additive — no monolith caller uses it yet, so there is zero user-facing
  change.
- **Honest notes:**
  - The monolith only ever read a single shared `AI_MODEL`. `ANTHROPIC_MODEL` /
    `GEMINI_MODEL` / `OPENAI_MODEL` were not read anywhere before; they are added
    here as optional per-provider overrides layered on `AI_MODEL`. If unset,
    behavior is identical.
  - Token/cost `usage` is reported as `null`: the legacy provider clients return
    text only and do not surface upstream token usage. The field exists for when
    clients are upgraded; no numbers are fabricated.

---

## 8. Environment variables added

Wired into `infra/docker-compose/local.yml` (backend-env anchor + per-service
ports + BFF URLs) and `infra/k8s/base/config.yaml` (ConfigMap URLs/AI config +
Secret placeholders). All optional; services degrade safely when unset.

- Service URLs: `PROJECT_SERVICE_URL`, `MARKETPLACE_SERVICE_URL`,
  `PATENT_SERVICE_URL`, `INTEGRATIONS_SERVICE_URL`,
  `AI_ORCHESTRATOR_SERVICE_URL`, `NOTIFICATION_SERVICE_URL`.
- Service ports: `PROJECT_SERVICE_PORT` 4006, `MARKETPLACE_SERVICE_PORT` 4007,
  `PATENT_SERVICE_PORT` 4008, `INTEGRATIONS_SERVICE_PORT` 4011,
  `NOTIFICATION_SERVICE_PORT` 4015, `AI_ORCHESTRATOR_SERVICE_PORT` 4016.
- GitHub: `GITHUB_TOKEN`, `GITHUB_CLIENT_ID/SECRET`, `GITHUB_OAUTH_CALLBACK_URL`,
  `GITHUB_OAUTH_SCOPES`, `GITHUB_APP_ID/NAME/CLIENT_ID/CLIENT_SECRET/PRIVATE_KEY/WEBHOOK_SECRET/INSTALLATION_CALLBACK_URL`,
  `OAUTH_TOKEN_ENCRYPTION_KEY`.
- AI: `AI_PROVIDER`, `AI_MODEL`, `ANTHROPIC_MODEL`, `GEMINI_API_KEY`,
  `GEMINI_MODEL`, `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`.
- Tuning/guards: `AI_ORCHESTRATOR_TIMEOUT_MS`, `AI_ORCHESTRATOR_MAX_RETRIES`,
  `INTERNAL_API_TOKEN`, `NOTIFICATION_MAX_ATTEMPTS`, `NOTIFY_WEBHOOK_URL`.

---

## 9. CI / infra

- `.github/workflows/ci.yml`
  - **verify**: the syntax sweep already runs `node --check` over all of
    `apps services workers packages scripts`, so the new files are covered
    automatically; `pnpm lint/typecheck/test` and the monolith regression suite
    are unchanged.
  - **smoke**: now boots all 11 services (added project/marketplace/patent/
    integrations/notification/ai-orchestrator) and wires their URLs into the BFF.
  - **docker**: matrix extended with the six new service images +
    notification-service.
- `infra/docker-compose/local.yml`: six new service definitions, BFF URL +
  `depends_on` wiring, env placeholders.
- `infra/k8s`: Deployment + Service manifests for all six already exist and are
  registered in `kustomization.yaml`; this sprint wired their URLs and AI/GitHub
  config/secret placeholders into `base/config.yaml`.

---

## 10. Validation results

Run in the build sandbox (Node v22):

- **`node --check`** on every new/changed `.js` across the six services, the
  worker and the BFF — **all pass**.
- **JSON** (`package.json`) and **YAML** (docker-compose, ci.yml, k8s config) —
  **all parse**.
- **Import/export graph**: every named import from the shared packages
  (`auth-sdk`, `validation`, `legacy-engines`, `legacy-compat`, `contracts`,
  `event-bus`, `notification-service/domain`) was verified to resolve to a real
  export.
- **Contract tests — executed and passing.** Third-party deps (express, cors,
  helmet, express-session, express-rate-limit, mongoose, zod) were installed and
  the workspace packages symlinked so the suites could run for real:

  | Suite | Result |
  |---|---|
  | ai-orchestrator-service | 7/7 |
  | notification-service | 7/7 |
  | project-service | 7/7 |
  | patent-service | 7/7 |
  | integrations-service | 7/7 |
  | marketplace-service | 7/7 |
  | **Sprint B total** | **42/42** |

- **Regression check** (no breakage to prior work): `apps/bff` 10/10 (incl. the
  two new routing assertions), `auth-service` 4/4, `admin-ops-service` 4/4,
  `billing-service` 4/4, `event-bus` 2/2.

> Note on tooling: the sandbox has no `pnpm`/lockfile, so the full
> `pnpm -r test` / `pnpm lint` / `pnpm typecheck` / `pnpm build:web` were **not**
> run here — those run in CI. The per-suite `node --test` runs above are the
> authoritative local evidence. The `node --test <dir>` *directory* form reports
> a spurious child-exit code on this Node build; the file-glob form
> (`node --test test/*.test.js`, which is exactly what the package `test` scripts
> use) is clean.

---

## 11. Rollback

1. **Global:** set `FORCE_MONOLITH=1` on the BFF — every route returns to the
   monolith immediately, no redeploy of services required.
2. **Per-service:** unset the relevant `*_SERVICE_URL` on the BFF
   (`PROJECT_SERVICE_URL`, `MARKETPLACE_SERVICE_URL`, `PATENT_SERVICE_URL`,
   `INTEGRATIONS_SERVICE_URL`, `AI_ORCHESTRATOR_SERVICE_URL`) — only that domain
   falls back to the monolith. notification has no product routes, so unsetting
   `NOTIFICATION_SERVICE_URL` is a no-op for users; stop the worker to halt
   delivery (events are additive — safe to stop at any time).
3. The `legacy/monolith` tree is unchanged (byte-identical), so the fallback
   target is always the original, working implementation.

---

## 12. Known limitations / honest caveats

- Exactly-once notification delivery is not achievable without distributed
  transactions; the design gives strong success-path de-duplication + a bounded
  dead-letter path (§6).
- AI `usage` (tokens/cost) is `null` until the provider clients surface it (§7).
- `ANTHROPIC_MODEL`/`GEMINI_MODEL`/`OPENAI_MODEL` are new optional overrides; the
  monolith only used `AI_MODEL` (§7).
- Full `pnpm` workspace build/lint/typecheck were not run in the sandbox; they
  run in CI (§10).
