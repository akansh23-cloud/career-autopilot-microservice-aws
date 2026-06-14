# Career Autopilot — production microservices monorepo

Strangler-pattern migration of the Career Autopilot monolith. **Every route
keeps working from day one**: a zero-dependency BFF gateway serves the SPA
and routes APIs — extracted domains to their services, everything else to
the unmodified monolith (`legacy/monolith`).

## Extracted + cut over
**Original 5:** auth (4001) · profile (4002) · billing (4012) · support (4013) ·
admin-ops (4014).
**Sprint A 5:** resume (4003) · jobs (4004) · tracker (4005) ·
career-intelligence (4009) · outreach (4010).
**Sprint B 6:** project (4006) · marketplace (4007) · patent (4008) ·
integrations (4011) · notification (4015) · ai-orchestrator (4016).
Handler code moved verbatim; same paths, shapes, status codes, env vars,
MongoDB collections, sessions and CSRF. Sprint B services share deterministic
engines via `packages/legacy-engines`. Cutover is per-service via
`*_SERVICE_URL`; everything else still routes to the unmodified monolith.

Routes now served by Sprint A services (when their URL is set): `/api/resume`,
`/api/templates`, `/jobs`, `/api/jobs`, `/opportunities`, `/api/applications`,
`/dashboard`, `/contacts`, `/api/intelligence`.
Routes now served by Sprint B services (when their URL is set): `/api/projects`,
`/api/project-builder`, `/api/project-intelligence`, `/api/workspace`,
`/api/architecture`, `/api/creator`, `/api/skills`, `/api/marketplace`,
`/api/network`, `/api/recruiter`, `/api/readiness`, `/api/patent`,
`/api/patents`, `/api/problem-intelligence`, `/api/integrations`, `/ai`.
Still monolith-owned (proxied, not yet implemented by any service):
`/api/inspirations`, `/api/roadmaps`, `/api/admin`. notification-service runs
async delivery + idempotency only (no public route). See
`docs/migration/FINAL_MERGE_REPORT.md` for the full ownership table.

## Quick start
```bash
pnpm install
docker compose -f infra/docker-compose/local.yml up --build
# → http://localhost:8080   (the BFF image builds + bakes the SPA itself)
pnpm smoke
```
For the bare-process path (running services with `node` directly), build the
SPA first with `pnpm build:web`. The container/K8s images build it internally.
Full env reference: docs/LOCAL_DEVELOPMENT.md.

## Where things are
| | |
|---|---|
| Gateway routing table | apps/bff/src/routes.js (+ `GET /gateway/routes` live) |
| Migration report | docs/migration/MIGRATION_REPORT.md |
| Architecture | docs/architecture/PRODUCTION_ARCHITECTURE.md |
| Route/model/feature inventories | docs/migration/ |
| Env vars (old + new) | docs/migration/ENVIRONMENT_VARIABLES.md |
| ADRs | docs/adr/ |
| Runbooks | docs/runbooks/ |
| Rollback | unset `*_SERVICE_URL` (per service) or `FORCE_MONOLITH=1` (global) |

## Tests
```bash
pnpm test          # all workspaces (turbo)
pnpm test:bff      # gateway proxy suite
pnpm smoke         # end-to-end vs a running stack
cd legacy/monolith && npm test   # the original monolith suite, still green
```

## AWS Fargate deployment

This zip includes AWS ECS Fargate deployment scaffolding under `infra/aws-fargate/` and the runbook at `docs/deployment/AWS_FARGATE_FULL_MICROSERVICES.md`.
