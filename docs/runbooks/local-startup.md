# Runbook: local startup fails

1. `pnpm install` clean? Node ≥20, `corepack enable`.
2. Port collision: BFF 8080, monolith 3000, services 4001–4016, Mongo 27017.
   `lsof -i :8080` etc.
3. BFF up but APIs 502: check `MONOLITH_URL` and `curl localhost:3000/health`.
   `curl localhost:8080/gateway/routes` shows the live table + configured
   upstreams.
4. SPA 404s on `/`: build it (`pnpm build:web`) or set `WEB_DIST_DIR`.
5. Everything 503 with "Database temporarily unavailable": prod-mode DB gate —
   either start Mongo or unset `NODE_ENV=production` locally.
6. Login loops in bare (no-Mongo) multi-process dev: expected MemoryStore
   limitation — use docker-compose or set `MONGODB_URI` (ADR-0003).
