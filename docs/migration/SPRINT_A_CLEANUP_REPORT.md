# Sprint A — Cleanup Report

Cleanup-only sprint. No new service migrations, no Sprint B changes, no feature
redesign. The five Sprint A services (resume, jobs, tracker, outreach,
career-intelligence) stay migrated; the five original services
(auth, profile, billing, support, admin-ops) stay intact. **`legacy/monolith/server.js`
is byte-identical** (`f0453819…ef6ebf`).

---

## P0 Fix 1 — Port consistency (career-intelligence = 4009, outreach = 4010)

The Sprint A wiring used 4006/4007 for these two services, colliding with the
canonical slots for project (4006) and marketplace (4007). Corrected to the
canonical map everywhere.

### Canonical port table
| Service | Port | | Service | Port |
|---|---|---|---|---|
| resume-service | 4003 | | career-intelligence-service | **4009** |
| jobs-service | 4004 | | outreach-service | **4010** |
| tracker-service | 4005 | | integrations-service | 4011 |
| project-service | 4006 | | billing-service | 4012 |
| marketplace-service | 4007 | | support-service | 4013 |
| patent-service | 4008 | | admin-ops-service | 4014 |
| auth-service | 4001 · profile-service 4002 | | ai-orchestrator 4015 · notification 4016 |

### Where fixed (4006→4009, 4007→4010)
`infra/docker-compose/local.yml` (BFF URLs + service `*_SERVICE_PORT`),
`infra/k8s/base/config.yaml` (BFF ConfigMap URLs),
`infra/helm/career-autopilot/values.yaml`, `.github/workflows/ci.yml`
(boot ports + BFF URLs), `services/career-intelligence-service/README.md`,
`services/outreach-service/README.md`,
`docs/migration/SPRINT_A_MIGRATION_REPORT.md`,
`docs/migration/SPRINT_A_CHANGE_MANIFEST.json`, and `apps/bff/test/bff.test.js`.

### Already correct (verified, no change needed)
Each service's `src/server.js` default port, every `infra/k8s/components/*.yaml`
manifest, and `docs/migration/ENVIRONMENT_VARIABLES.md` already used 4009/4010.

### Consistency proof
A cross-file audit confirms all ten active services agree across `server.js`,
k8s component, helm, and docker-compose:

```
service                     exp   server.js  k8s   helm  compose
career-intelligence-service 4009  4009       4009  4009  4009    ✓
outreach-service            4010  4010       4010  4010  4010    ✓
(… all 10 active services ✓ …)
```

### Test added
`apps/bff/test/bff.test.js` now defines a `CANONICAL_PORTS` map and asserts:
(1) every routed `service:` entry has a `SERVICE_ENV` URL mapping; (2) the BFF
resolves to the configured canonical URL; (3) **career-intelligence uses 4009
and outreach uses 4010** explicitly.

### Out-of-scope discrepancy (flagged, not changed)
The task's canonical table lists **ai-orchestrator = 4015 / notification = 4016**,
but the repo's Sprint B *shells* currently use **ai-orchestrator = 4016 /
notification = 4015** (internally self-consistent: k8s manifest matches
`server.js`). These are Sprint B services and explicitly out of scope ("do not
touch Sprint B services"), so they were left unchanged and are flagged here for
the Sprint B owner to reconcile.

---

## P0 Fix 2 — CSRF in contract tests

`@career-autopilot/auth-sdk` (`security.js → csrfProtection`) enforces a
double-submit cookie: for **authenticated, non-safe** methods (POST/PUT/PATCH/
DELETE) the `ca_csrf` cookie must equal the `X-CSRF-Token` header, else `403
csrf_failed`. The Sprint A contract tests sent a signed `ca_user` cookie but no
CSRF pair, so every authed mutation would have hit 403.

**Fix:** each of the five contract tests now defines `const csrf = 'test-csrf-token'`
and an authed-JSON header helper that sends both halves:

```js
const jhdr = () => ({
  cookie: `${authCookie()}; ca_csrf=${csrf}`,
  'x-csrf-token': csrf,
  'content-type': 'application/json',
});
```

Applied to every authenticated mutating request, including
`POST /api/resume/analyze`, `/api/resume/ats-audit`, `/api/resume/tailor`,
`POST /jobs/verify`, `POST /contacts/find`, `POST /api/applications/package`,
and `POST /api/intelligence/search`, plus the authed validation-failure cases
(so they assert 400, not 403). Unauthenticated boundary tests intentionally omit
CSRF — it is not enforced without an identity, so they still return 401.

**Production code unchanged** — CSRF was not weakened anywhere. Files:
the five `services/*/test/contract/*.contract.test.js`.

---

## P0 Fix 3 — BFF Dockerfile frontend packaging

Previously `apps/bff/Dockerfile` copied only `apps/bff` and relied on a
docker-compose bind mount for `apps/web/dist`, so the K8s image served no
frontend.

**Fix (multi-stage, self-contained):**
- Stage `web-build` compiles the Vite SPA inside the workspace (same recipe as
  `apps/web/Dockerfile`), producing `/app/apps/web/dist`.
- The runtime stage copies the BFF source and **bakes the built dist** into the
  image at `/app/apps/web/dist` — exactly the path the gateway resolves by
  default (`server.js`: `path.resolve(__dirname, '../../web/dist')`).

This needs **no volume mount or PVC** in production. The compose host bind mount
was removed (the image self-builds dist); `infra/k8s/README.md` and the root
`README.md` were updated. The BFF itself has zero runtime deps, so the runtime
stage runs no install.

**Validation:** Dockerfile validated structurally (stage references resolve;
the COPY target matches the server's static dir). A live `docker build` was
**not** run — no Docker/network in this environment.

---

## P1 Fix 4 — Migration docs refreshed to match the BFF route table

- **`ROUTE_INVENTORY.md`** — all **234** rows recomputed directly from
  `apps/bff/src/routes.js`: **70 migrated** (5 original + 5 Sprint A services),
  **151 pending** (Sprint B), **13 proxied** (monolith-pinned, including
  `/api/inspirations` + `/api/roadmaps`).
- **`FEATURE_INVENTORY.md`** — the five Sprint A features flipped to
  "cut over"; ownership corrected (dashboard → tracker; opportunities → jobs;
  contacts → outreach; `/api/intelligence` → career-intelligence; inspiration
  engine + problem-intelligence remain monolith).
- **`API_COMPATIBILITY_MATRIX.md`** — Sprint A groups marked **migrated** with
  source-line evidence; inspirations/roadmaps shown as monolith-pinned.
- **`MIGRATION_REPORT.md`** — executive summary now states **ten** extracted
  services and **six** remaining shells; added a Phase 3 (Sprint A) section;
  added explicit honesty notes (see below).
- **root `README.md`** — "Extracted + cut over" now lists both cohorts with
  canonical ports and the migrated route list.

### Honest status (unchanged claims)
- 5 original + 5 Sprint A = **10 services migrated**. **6 Sprint B shells remain
  pending** (project, marketplace, patent, integrations, ai-orchestrator,
  notification). **"All 16 complete" is NOT claimed.**
- Contract tests are **authored + syntax-checked, not executed** (offline).
- **No Docker image build or K8s deploy was performed.**

### Ownership decisions (verified from code)
`/opportunities` → jobs-service (discovery/job-related); `/contacts` →
outreach-service; `/dashboard` → tracker-service; `/api/intelligence` →
career-intelligence-service; `/api/inspirations` + `/api/roadmaps` remain on the
monolith (not implemented by any migrated service; the BFF pins them so they
never 404 when `CAREER_INTELLIGENCE_SERVICE_URL` is set).

---

## P1 Fix 5 — Reproducible installs

### Monolith (fixed — lockfile exists)
`legacy/monolith/package-lock.json` ships with the repo, so
`legacy/monolith/Dockerfile` now copies the lockfile first and runs
`npm ci --omit=dev` instead of `npm install`. The two CI monolith steps
(regression test + smoke boot) now use `npm ci`. **`server.js` is untouched** —
only build infra changed.

### Root pnpm workspace (NOT fixed — documented honestly)
A root `pnpm-lock.yaml` is **missing** and could **not** be generated here:
the sandbox has **no network**, so `pnpm install` cannot resolve the registry.
This was **not faked**. The CI/Docker workspace installs keep their working
`--no-frozen-lockfile` flag, and a `TODO(repro)` was added above the CI install.

**Run locally to complete this (then commit the lockfile):**
```bash
pnpm install                 # generates pnpm-lock.yaml at the repo root
git add pnpm-lock.yaml
# then switch the two CI workspace installs (and service Dockerfiles, if desired)
# from `--no-frozen-lockfile` to `--frozen-lockfile`
```

---

## Validation results

| Check | Result |
|---|---|
| `legacy/monolith/server.js` byte-identical (sha256) | **PASS** — `f0453819…ef6ebf` |
| `node --check` all repo JS (294 files) + monolith server.js | **PASS** (0 failures) |
| JSON parse (50 files) | **PASS** |
| YAML parse (40 files) | **PASS** |
| BFF tests `apps/bff/test/bff.test.js` | **PASS — executed, 13/13** |
| Smoke script checks `.routes` (not `.rules`) | **PASS** |
| Port consistency (10 active services × 4 sources) | **PASS** (CI=4009, outreach=4010) |
| Contract tests (CSRF) | syntax-checked (`node --check`); **NOT executed** (no `pnpm install` offline; need `express` + workspace deps) |
| Docker image build | **NOT executed** (no Docker/network) — Dockerfiles validated structurally |
| K8s live deploy | **NOT executed** |

### What could not be validated here
- Running the contract tests (needs `pnpm install`; offline).
- Building/running the BFF or monolith Docker images (no Docker daemon/network).
- Generating the root `pnpm-lock.yaml` (no network).

These are documented above with exact local commands; none are claimed as done.

---

## Monolith integrity

`legacy/monolith/server.js` SHA256 before and after this sprint:
`f0453819d86c71a54ac9732e5062065992318a60cd7211b6eb39b79795ef6ebf` — **byte-identical**.
Only `legacy/monolith/Dockerfile` (build infra, not source) was modified.
