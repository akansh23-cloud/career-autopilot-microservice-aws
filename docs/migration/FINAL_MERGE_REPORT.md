# Final Merge Report — Sprint A cleanup ⊕ Sprint B

**Base:** `career-autopilot-microservices-platform-sprintA-cleanup` (Sprint A is authoritative)
**Merged in:** the useful service implementations and supporting files from `career-autopilot-microservices-platform-sprintB`
**Rule applied:** Sprint B reverted several Sprint A changes, so Sprint B was *not* allowed to overwrite Sprint A. Only Sprint B's new service implementations + supporting files were merged on top of the Sprint A base.

---

## 1. What was merged from Sprint A (preserved, not regressed)

All Sprint A cleanup/migration fixes were kept by using Sprint A as the base:

- **Extracted & migrated services:** resume-service, jobs-service, tracker-service, outreach-service, career-intelligence-service (full `src/api/http/*.routes.js` + `src/engines/*` + repositories + `openapi.yaml` + `test/contract/*`).
- **BFF Dockerfile** multi-stage build that compiles the SPA and **bakes `apps/web/dist`** into the runtime image (no host bind-mount). Sprint B had reverted this; the Sprint A version is kept.
- **CSRF test helper** (double-submit `ca_csrf` cookie == `x-csrf-token`/`X-CSRF-Token` header) used by the contract tests and enforced by `service-kit`.
- **smoke script `.routes` fix** — `scripts/smoke/smoke.mjs` asserts `json(r).routes` (matching the BFF `/gateway/routes` payload). Sprint B had reverted this to `.rules`.
- **Canonical ports** career-intelligence = **4009**, outreach = **4010**.
- **BFF tests = 13/13 behavior** preserved (and extended; see §4).
- **Sprint A migrated route statuses** (`/api/resume`, `/api/templates`, `/jobs`, `/api/jobs`, `/opportunities`, `/api/applications`, `/dashboard`, `/contacts`, `/api/intelligence` → `migrated`).
- **legacy monolith `server.js` byte-identical** (SHA256 unchanged — see §10).
- **legacy monolith Dockerfile** reproducible `npm ci --omit=dev` (lockfile) — Sprint B had reverted to `npm install`.

## 2. What was merged from Sprint B

- **Service implementations** (replaced Sprint A's runnable stubs): `project-service`, `marketplace-service`, `patent-service`, `integrations-service`, `ai-orchestrator-service`, `notification-service` — including their `src/api/http/*.routes.js`, repositories, `src/app.js`, `openapi.yaml`, READMEs, and `test/contract/*.contract.test.js`.
- **`packages/legacy-engines`** — the engine-layer strangler bridge (route-registration modules + deterministic engines copied byte-identical from the monolith) that the Sprint B services mount.
- **Sprint B OpenAPI files** for the six services above.
- **Sprint B contract tests** for the six services above (syntax-checked only — see §9).
- **notification-worker** rewired to import the shared delivery + idempotency implementation from `@career-autopilot/notification-service/domain` (one implementation shared by service + worker). Verified non-regressive: it handles the same four events (`SupportTicketCreated`, `PaymentSucceeded`, `UserRegistered`, `AccountDeletionScheduled`) under the same worker name `notification-worker`.
- **Sprint B docs:** `SPRINT_B_MIGRATION_REPORT.md`, `SPRINT_B_CHANGE_MANIFEST.json` (Sprint A docs retained alongside).

## 3. Conflicts resolved (shared files, manually merged)

| File | Resolution |
|---|---|
| `apps/bff/src/routes.js` | Rebuilt: Sprint A migrated rules **and** Sprint B migrated rules, both `migrated`. No `pending`. inspirations/roadmaps pinned to monolith (`proxied`). `/api/skills` → project. |
| `apps/bff/test/bff.test.js` | Merged: all 13 Sprint A behaviors kept; added Sprint B cutover test, `/api/skills` project-ownership test, and a "no pending rule" assertion. 16 tests, all pass. |
| `apps/bff/Dockerfile` | Kept Sprint A (multi-stage SPA bake). |
| `infra/docker-compose/local.yml` | Merged: all 16 services + 2 workers; shared backend-env gains Sprint B GitHub/AI/INTERNAL_API_TOKEN vars; BFF env gets all 10 service URLs; **no host dist volume** (kept Sprint A's baked-image approach). |
| `infra/k8s/base/config.yaml` | Merged ConfigMap (all service URLs + AI provider config) + Secret (Sprint A secrets + Sprint B GitHub/AI/internal secrets). |
| `infra/k8s/base/*.yaml`, `infra/k8s/kustomization.yaml` | Identical across sprints; already enumerate all 16 services + bff + monolith + 2 workers. Unchanged. |
| `infra/helm/career-autopilot/values.yaml` | Rebuilt to a **complete** 16-service component map (neither sprint had the full set). |
| `.github/workflows/ci.yml` | Merged: boots monolith + **16 services** + BFF for smoke; Docker matrix builds all 20 images; kept Sprint A `npm ci`. |
| `package.json` (root), `pnpm-workspace.yaml` | Identical across sprints; unchanged (`packages/*` already covers `legacy-engines`). |
| `docs/migration/*` | Sprint A docs kept; Sprint B unique docs added; this `FINAL_MERGE_REPORT.md` is the authoritative post-merge route/port reference. |
| `scripts/smoke/smoke.mjs` | Kept Sprint A (`.routes`). |
| `packages/legacy-compat/src/db.js` | Added `mongooseInstance()` export (see §7). |

## 4. BFF route ownership table (final)

Ownership was assigned **only where the target service actually implements the route** (verified against each service's `src/api/http/*.routes.js` and the legacy-engines route modules each `app.js` mounts).

| Prefix | Owner | Status | Evidence |
|---|---|---|---|
| `/api/admin/users`, `/api/admin/errors`, `/api/account`, `/api/health`, `/api/ready` | admin-ops | migrated | Phase 2 |
| `/api/admin` | monolith | proxied | domain-owned admin paths |
| `/api/payments` | billing | migrated | Phase 2 |
| `/api/user`, `/profile` | profile | migrated | Phase 2 |
| `/auth`, `/apply` | auth | migrated | Phase 2 |
| `/support` | support | migrated | Phase 2 |
| `/api/resume`, `/api/templates` | resume | migrated | Sprint A — resume.routes / resumeOs.routes |
| `/jobs`, `/api/jobs`, `/opportunities` | jobs | migrated | Sprint A — jobs.routes / opportunities.routes |
| `/api/applications`, `/dashboard` | tracker | migrated | Sprint A — tracker.routes |
| `/contacts` | outreach | migrated | Sprint A — contacts.routes |
| `/api/intelligence` | career-intelligence | migrated | Sprint A — careerIntelligenceRoutes |
| `/api/projects`, `/api/project-builder`, `/api/project-intelligence`, `/api/workspace`, `/api/architecture`, `/api/creator`, `/api/skills` | project | migrated | Sprint B — projectCore.routes + legacy-engines project route modules; `/api/skills` is the project skill-XP ledger |
| `/api/marketplace`, `/api/network`, `/api/recruiter`, `/api/readiness` | marketplace | migrated | Sprint B — marketplaceCore.routes (all four have real handlers) |
| `/api/patent`, `/api/patents` | patent | migrated | Sprint B — patentCore.routes |
| `/api/problem-intelligence` | patent | migrated | Sprint B — problemIntelligenceRoutes mounted in patent app.js |
| `/api/integrations` | integrations | migrated | Sprint B — githubIntegration.routes |
| `/ai` | ai-orchestrator | migrated | Sprint B — aiProxy.routes (public `/ai/messages`) |
| `/api/inspirations`, `/api/roadmaps` | monolith | proxied | NOT implemented by career-intelligence-service (it owns only `/api/intelligence/*`) → would 404 if routed |
| `/health` | monolith | proxied | legacy health |

**notification-service** intentionally has **no** BFF route: it exposes only `/internal/notifications/*` (operator health + dead-letter) and owns async delivery + idempotency consumed by the worker.

### Final route counts
- **migrated: 36**
- **proxied: 4** (`/api/admin`, `/api/inspirations`, `/api/roadmaps`, `/health`)
- **pending: 0**

## 5. Service port table (canonical)

| Service | Port | Service | Port |
|---|---|---|---|
| auth-service | 4001 | career-intelligence-service | 4009 |
| profile-service | 4002 | outreach-service | 4010 |
| resume-service | 4003 | integrations-service | 4011 |
| jobs-service | 4004 | billing-service | 4012 |
| tracker-service | 4005 | support-service | 4013 |
| project-service | 4006 | admin-ops-service | 4014 |
| marketplace-service | 4007 | notification-service | 4015 |
| patent-service | 4008 | ai-orchestrator-service | 4016 |
| bff | 8080 | monolith | 3000 |

Consistency verified across: `infra/docker-compose/local.yml`, `infra/k8s/base/config.yaml`, `infra/k8s/components/*.yaml`, `infra/helm/career-autopilot/values.yaml`, `.github/workflows/ci.yml`, and the BFF canonical-port test.

## 6. Dependency fixes

Five Sprint B services imported these workspace packages but did not declare them; added `"workspace:*"` to each `package.json`:

- `@career-autopilot/legacy-engines` → ai-orchestrator-service, integrations-service, marketplace-service, patent-service, project-service
- `@career-autopilot/validation` → ai-orchestrator-service, integrations-service, marketplace-service, patent-service, project-service

(billing/profile/support already declared `validation` correctly; left untouched.)

## 7. Test-script fixes

Replaced `"test": "node --test test/"` with `"test": "node --test \"test/**/*.test.js\""` in **all 16** service `package.json` files, so the runner reliably discovers contract tests under `test/contract/`.

## 8. mongooseInstance / idempotency fix

`packages/legacy-compat/src/db.js` now exports:

```js
export function mongooseInstance() { return mongoose; }
```

`mongoose` is already imported in that file, and existing exports are unchanged. This gives **real DB-backed persistence** to everything that called `db.mongooseInstance?.()` (which previously resolved to `undefined`): the notification idempotency guard (`notification-service/src/domain/idempotency.js` `deliveryModel()` → the `notification_deliveries` collection with the unique `{worker, eventId}` dedupe index), the per-service repositories, and the `MongoOutbox` used by auth/profile/billing/support/admin-ops. When `MONGODB_URI` is unset the guard still degrades to safe at-least-once `noStore` delivery.

## 9. Validation results

Run in this environment (offline; see §11):

- `node --check` on **495** JS/MJS files across `apps services workers packages scripts` → **0 failures**.
- `node --check legacy/monolith/server.js` → **OK**.
- **BFF tests: 16/16 pass** (`node --test apps/bff/test/bff.test.js`) — the 13 original Sprint A behaviors plus 3 added Sprint B/skills/no-pending checks.
- JSON parse of **53** JSON files → **0 failures**.
- YAML parse of **45** YAML files → **0 failures**.
- legacy-engines export check: every named import used by the services resolves to a real export.
- monolith `server.js` SHA256 **unchanged** vs the Sprint A base.

**Contract tests for the services are syntax-checked only.** They were **not executed** because the environment is offline and `pnpm install` (workspace symlinks) is unavailable. Docker image builds were **not run**.

## 10. Monolith integrity

`legacy/monolith/server.js` SHA256:

```
f0453819d86c71a54ac9732e5062065992318a60cd7211b6eb39b79795ef6ebf
```

Identical to the Sprint A base. The monolith remains the rollback target and the proxied fallback for every unset `*_SERVICE_URL` and for the proxied routes.

## 11. Known limitations

- **Contract tests / `pnpm -r test` not executed** — no network for `pnpm install`; only `node --check` (syntax) was run for service/contract code. BFF unit tests *were* executed (zero deps).
- **Docker builds not run** — no Docker daemon; the compose/CI build graph is validated structurally (Dockerfiles present, contexts/ports consistent) but images were not built.
- **`pnpm build:web` not run** — web build not exercised; the BFF Dockerfile bakes `apps/web/dist` at image build time as before.
- Existing per-sprint analytical docs (`API_COMPATIBILITY_MATRIX.md`, `ROUTE_INVENTORY.md`, `FEATURE_INVENTORY.md`, `MIGRATION_REPORT.md`) were left as the Sprint A base and may describe a Sprint-A-only snapshot; **this report (and `FINAL_MERGE_MANIFEST.json`) is the authoritative post-merge route/port reference.**
- A root `pnpm-lock.yaml` is still not committed (pre-existing); CI keeps `--no-frozen-lockfile` with the existing TODO.

## 12. Exact local commands still required

```bash
# from repo root, with network access:
pnpm install
pnpm -r test                 # runs all service contract tests (not run here)
pnpm build:web               # produces apps/web/dist (baked by the BFF image)
node scripts/smoke/smoke.mjs http://localhost:8080   # after booting the stack

# full stack via docker (requires Docker daemon):
pnpm build:web
docker compose -f infra/docker-compose/local.yml up --build
```
