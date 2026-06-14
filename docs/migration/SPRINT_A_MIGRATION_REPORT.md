# Sprint A — Microservices Migration Report

**Scope:** Promote five *shell* services to full monolith parity using the
strangler pattern: **resume-service, jobs-service, tracker-service,
outreach-service, career-intelligence-service**. No behavior, UI, response
shape, status code, auth, or DB-collection changes. Monolith remains the
fallback; rollback is a single env var.

**Node:** v22.22.2 · **Monolith `server.js`:** byte-identical before/after
(`f0453819…ef6ebf`).

---

## 1. What shipped

Each service now has: real handlers moved **verbatim** from the monolith, a
`buildApp()` composing the shared `@career-autopilot/service-kit` pipeline
(request-id, helmet, CORS, raw-body preservation, JSON parsing, DB-readiness
gate, Mongo-backed session `career_autopilot.sid`, CSRF, global + per-route
limiters, quota, `/healthz` + `/readyz`), a per-prefix `requireAuth` gate where
the monolith protected the prefix, a repository façade over
`@career-autopilot/legacy-compat` (no direct legacy imports in route code), an
`openapi.yaml`, a README (purpose / routes / env / rollback / run / test), a
JSON-404 boundary matching the monolith, and contract tests.

| Service | Owns | Source (monolith) | DB | Port |
|---|---|---|---|---|
| resume-service | `/api/resume/*`, `/api/templates/analyze-custom-template` | inline 1743–1955 + 5059–5093, `resumeOsRoutes.js` | façade | 4003 |
| jobs-service | `/jobs/*`, `/opportunities/*` | inline 194–1132 + 3575–3993 | stateless | 4004 |
| tracker-service | `/dashboard/summary`, `/api/applications/package` | inline 3526–3565 + 2708–2747 | façade | 4005 |
| career-intelligence-service | `/api/intelligence/*` | `careerIntelligenceRoutes.js` + 80-file engine closure | façade | 4009 |
| outreach-service | `/contacts/*` | inline 2972–3369 | stateless | 4010 |

158 files across the five services (incl. the 80-file vendored
career-intelligence engine closure + its db shim).

---

## 2. Routes migrated, and routes deliberately left on the monolith

**Cut over (BFF `status: migrated`)** — active when the service's
`*_SERVICE_URL` is set, else automatic monolith fallback:
`/api/resume`, `/api/templates`, `/jobs`, `/api/jobs`, `/opportunities`,
`/api/applications`, `/dashboard`, `/contacts`, `/api/intelligence`.

**Ownership corrections (verified from code):**

- **`/opportunities` belongs to jobs-service, not outreach.** The handlers
  discover hackathons / contests / hiring challenges (Codeforces, Devpost,
  optional SerpAPI) and emit prep / resume artifacts — job-board / discovery,
  with no contact or referral logic. This matches the existing BFF mapping.
- **`/api/inspirations` and `/api/roadmaps` are NOT career-intelligence
  routes.** They are inline monolith routes in the inspirations / project
  domain (they build inspirations and create project workspaces).
  career-intelligence-service implements only `/api/intelligence/*`, so these
  two prefixes were **re-pinned to the monolith** (`service: null`,
  `proxied`). This prevents a 404 that would otherwise occur the moment
  `CAREER_INTELLIGENCE_SERVICE_URL` is set. A BFF test asserts this explicitly.
- **`/api/jobs`** has no real monolith routes (it only ever resolved to the
  `/api` catch-all 404). It maps to jobs-service, whose JSON-404 boundary
  reproduces the same `{error:"not_found"}` shape, so behavior is unchanged.

**Left pending on the monolith (untouched this sprint):** project, marketplace,
patent, integrations, ai-orchestrator, notification domains
(`/api/projects`, `/api/workspace`, `/api/architecture`, `/api/marketplace`,
`/api/network`, `/api/recruiter`, `/api/readiness`, `/api/skills`,
`/api/patent(s)`, `/api/problem-intelligence`, `/api/integrations`, `/ai`, …).
XP / skill-badge routes (`/api/skills/*`) are project/marketplace-owned and are
intentionally **not** migrated here.

---

## 3. Behavior preservation notes (honest)

- **Deterministic-first preserved.** All scoring/ranking stays backend-owned
  and deterministic: the resume score comes from the vendored engine
  (`scoring-version: resume-score-v3`, out of 100 — unchanged); the application
  package and career-intelligence ranking are engine-computed. AI only adds
  prose (temperature-0 explanations / tone polish) and is fabrication-checked;
  it never recomputes a score or invents facts. With no `ANTHROPIC_API_KEY`,
  every AI path degrades to deterministic output and never fails.
- **External APIs are server-side only**, with per-fetch timeouts and overall
  budgets; missing provider keys self-disable and return compliant fallbacks
  (jobs sources, contact providers, intelligence sources) — never a crash.
- **PDF/DOCX extraction is client-side** (pdfjs-dist / mammoth in the SPA).
  The server only receives extracted `resumeText`; there is no server-side
  extraction route to migrate. Documented in resume-service README.
- **Cross-domain bridge writes preserved as-is.** career-intelligence
  `create-project` writes `project_workspaces` and `send-to-patent` writes
  `patent_ideas` via the façade — exactly the monolith behavior. Full ownership
  of those collections transfers to project-service / patent-service at their
  cutover. No collection was renamed; no aliases were required.
- **Engine duplication is intentional.** The deterministic resume engine is
  vendored into both resume-service and tracker-service (the application
  package depends on it). Per microservice independence each service owns its
  copy; the copies are byte-identical to the monolith's `server/utils/resume/*`.

---

## 4. Validation results

| Check | Result |
|---|---|
| Monolith `server.js` byte-identical (sha256) | **PASS** — `f0453819…ef6ebf` unchanged |
| `node --check` on all service + BFF + script JS (144 files) | **PASS** (0 failures) |
| `node --check` on vendored CI engine closure (81 files) | **PASS** |
| Handler bodies verbatim vs monolith slices (diff) | **PASS** — byte-identical; only register-wrapper braces added |
| BFF routing tests (`apps/bff/test/bff.test.js`) | **PASS — executed, 13/13** (incl. cutover, inspirations-pin, table-integrity, and canonical-port invariants added in the cleanup sprint) |
| Pure engines executed in isolation (resume scoring, jobFilters, applicationPackage) | **PASS** (real output produced) |
| YAML parse (10 openapi + compose + k8s + helm + ci) | **PASS** |
| All `package.json` / manifest JSON parse | **PASS** |
| Smoke script bug fix (`/gateway/routes` → `.routes`) | **FIXED**, syntax-checked |

**Contract tests** (`test/contract/*.contract.test.js`, one suite per service —
health, auth boundary, ≥1 happy path per route group, validation/failure,
monolith-boundary 404) were authored and **syntax-checked**, but **could not be
executed in this environment**: the network is disabled, so `pnpm install` is
impossible and the workspace deps (`express`, `@career-autopilot/*`) cannot be
resolved. They are written to run unmodified once dependencies are installed
(`pnpm install && pnpm -r test`) and in the CI `verify` + `smoke` jobs. The
BFF suite proves the routing/cutover contract today because it depends only on
Node built-ins.

---

## 5. Rollback (unchanged, two levers)

- **Global, instant:** set `FORCE_MONOLITH=1` on the BFF → every route resolves
  to the monolith regardless of service URLs.
- **Per-service:** unset that service's `*_SERVICE_URL` → its prefixes fall
  back to the monolith automatically (the BFF default). No code change, no
  redeploy of other services.

Cutover is the inverse: set the `*_SERVICE_URL`. The routing table's `status`
field is documentation only — resolution always falls back to the monolith
when a URL is absent, so a "migrated" service that isn't deployed is safe.

---

## 6. Infrastructure

- **docker-compose** (`infra/docker-compose/local.yml`): five services added
  with port env; BFF gains their `*_SERVICE_URL` + `depends_on`. Comment any
  URL out for per-service rollback.
- **k8s**: component manifests already existed and are wired in
  `kustomization.yaml`; added the five `*_SERVICE_URL` entries to the
  `platform-config` ConfigMap so the BFF cuts over in-cluster.
- **helm** `values.yaml`: five components added (ports 4003–4005, 4009, 4010).
- **CI** (`.github/workflows/ci.yml`): smoke job now boots all ten services +
  BFF and wires their URLs; docker build matrix gains the five images. The
  `verify` job already runs `node --check` on every JS file and `pnpm -r test`.

---

## 7. Known limitations / follow-ups

1. Contract tests are not executed here (offline, no install) — run them in CI.
2. Repository façades are temporary strangler adapters over
   `@career-autopilot/legacy-compat`; Phase 6 replaces them with service-owned
   models (collections already match, so this is a code-ownership move).
3. career-intelligence vendors an 80-file engine closure; when project/patent
   services cut over, the cross-domain bridge writes should move behind their
   APIs rather than the shared data layer.
4. `/api/inspirations` + `/api/roadmaps` remain to be assigned to the
   inspirations/project owner in a later sprint.
