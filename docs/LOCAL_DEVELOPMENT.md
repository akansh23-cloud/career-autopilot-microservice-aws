# LOCAL_DEVELOPMENT

## Prerequisites
- Node 20+ (`corepack enable` for pnpm)
- Docker + docker compose (for the full stack)
- A `.env` file at the repo root (copy the variable list from
  docs/migration/ENVIRONMENT_VARIABLES.md — for bare local dev you need
  nothing at all; `ALLOW_DEV_LOGIN` auto-enables when Google OAuth is unset
  and NODE_ENV ≠ production)

## One-time setup
```bash
pnpm install
```

## Option A — full stack via docker compose (recommended)
```bash
pnpm build:web                                  # builds apps/web/dist (served by the BFF)
docker compose -f infra/docker-compose/local.yml up --build
# → http://localhost:8080  (BFF: SPA + API)
#   monolith :3000, auth :4001, profile :4002, billing :4012,
#   support :4013, admin-ops :4014, Mongo :27017
pnpm smoke                                      # end-to-end smoke vs the BFF
```
Mongo is included, so sessions are shared across all services exactly as in
production.

## Option B — bare processes (fastest inner loop)
```bash
# 1. backend monolith (serves everything not yet extracted)
node legacy/monolith/server.js                  # :3000

# 2. the services you're working on (any subset)
AUTH_SERVICE_PORT=4001    pnpm --filter @career-autopilot/auth-service dev
PROFILE_SERVICE_PORT=4002 pnpm --filter @career-autopilot/profile-service dev
SUPPORT_SERVICE_PORT=4013 pnpm --filter @career-autopilot/support-service dev
BILLING_SERVICE_PORT=4012 pnpm --filter @career-autopilot/billing-service dev
ADMIN_OPS_SERVICE_PORT=4014 pnpm --filter @career-autopilot/admin-ops-service dev

# 3. the BFF, told where everything lives (unset a URL → instant fallback to monolith)
MONOLITH_URL=http://localhost:3000 \
AUTH_SERVICE_URL=http://localhost:4001 \
PROFILE_SERVICE_URL=http://localhost:4002 \
SUPPORT_SERVICE_URL=http://localhost:4013 \
BILLING_SERVICE_URL=http://localhost:4012 \
ADMIN_OPS_SERVICE_URL=http://localhost:4014 \
pnpm --filter @career-autopilot/bff dev         # :8080

# 4. frontend with hot reload (proxies API to the BFF)
pnpm --filter @career-autopilot/web dev         # :5173
```
Without `MONGODB_URI`, everything still boots in local-first degraded mode,
but sessions are per-process (see MIGRATION_REPORT limitation #2) — start a
local Mongo (`docker run -p 27017:27017 mongo:7`) and set
`MONGODB_URI=mongodb://localhost:27017/career-autopilot` for
production-identical behavior.

## Tests
```bash
pnpm test                 # turbo: all package/service/app test suites
pnpm test:bff             # gateway routing + live-proxy suite (8 tests)
pnpm --filter @career-autopilot/auth-service test     # per-service contract tests
pnpm smoke                # against a running stack (default http://localhost:8080)
cd legacy/monolith && npm test    # the monolith's own original suite still runs
```

## Common tasks
- **Rebuild the SPA the BFF serves:** `pnpm build:web`
- **Run the monolith standalone (pre-migration mode):**
  `pnpm build:web && pnpm sync:legacy-ui && node legacy/monolith/server.js`
- **Check what the gateway is routing where:** `curl localhost:8080/gateway/routes`
- **Global rollback to monolith:** restart the BFF with `FORCE_MONOLITH=1`
- **Sanity-check Mongo:** `pnpm seed:dev`

## Repo layout
```
apps/web            React/Vite SPA (unchanged sources)
apps/bff            gateway: routing table in src/routes.js
services/<name>     hexagonal: src/api/http, src/domain, src/infrastructure
workers/<name>      outbox consumers (shared runWorker runtime)
packages/<name>     shared kernel; legacy-compat is the temporary bridge
legacy/monolith     the original backend, byte-identical, still runnable
infra/              docker-compose, k8s, helm, terraform
docs/               architecture, adr, api, migration, runbooks
scripts/            smoke, seed-dev, sync-legacy-ui, migrate-data
```
