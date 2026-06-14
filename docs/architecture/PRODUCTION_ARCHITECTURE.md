# PRODUCTION_ARCHITECTURE

## Topology

```
                        ┌──────────────────────────────┐
  browser ── HTTPS ───▶ │  apps/bff  (gateway, :8080)  │──── serves apps/web/dist (SPA, same-origin)
                        │  streaming proxy, no body    │
                        │  parsing; longest-prefix     │
                        │  routing; X-Request-Id       │
                        └──────┬───────────────────────┘
            ┌─────────────┬────┴────────┬──────────────┬──────────────┬─────────────────┐
            ▼             ▼             ▼              ▼              ▼                 ▼
   auth-service   profile-service  support-service  billing-service  admin-ops-service  legacy/monolith (:3000)
      (:4001)        (:4002)          (:4013)          (:4012)          (:4014)         DEFAULT for everything
            │             │             │                │               │              not yet extracted
            └──────┬──────┴───────┬─────┴───────┬────────┴───────┬──────┘
                   ▼              ▼             ▼                ▼
            ┌──────────────────────────────────────────────────────────┐
            │  MongoDB (same collections as before) + shared sessions  │
            │  + platform_outbox_events (transactional outbox)         │
            └───────────────┬──────────────────────────────────────────┘
                            ▼  (poll/claim, at-least-once)
            12 workers (notification, cleanup, resume-analysis, resume-export,
            document-parser, job-refresh, job-verification, project-package,
            starter-pack, github-sync, prior-art, ai)
```

11 further services (resume, jobs, tracker, project, marketplace, patent,
career-intelligence, outreach, integrations, notification, ai-orchestrator)
are deployed as shells today; their routes ride the monolith default until
each cutover.

## Request path invariants
1. **Same-origin everything.** The SPA, every API route, OAuth callbacks and
   cookies all flow through one origin (the BFF), exactly like the monolith
   deployment — so Google OAuth redirect URIs, session cookies and CSRF keep
   working unchanged.
2. **The BFF never parses bodies.** Razorpay and GitHub webhooks reach their
   services byte-identical, which the HMAC checks require (proven by BFF
   tests).
3. **Every service runs the identical middleware chain** (service-kit):
   request-id → helmet → CORS allowlist → raw-body paths → JSON 5mb →
   serverless-safe DB gate (503 in prod when Mongo is down) → shared session
   (`career_autopilot.sid`, Mongo store) → CSRF double-submit → global rate
   limit → per-plan daily quota → /healthz //readyz.
4. **Identity is portable.** `requireAuth` accepts the session OR the
   HMAC-signed `ca_user` cookie, so any service can authenticate a request
   without calling auth-service (no synchronous auth hop, no single point of
   failure on the request path).
5. **AuthZ matrix is shared.** `requireAdmin`, plans, limits and features
   come from the same `access.js` everywhere.

## Data
- One MongoDB; collection ownership is mapped per future service
  (docs/migration/MODEL_INVENTORY.md). During the strangler phase services
  reach shared models through whitelist repository facades over
  `legacy-compat`; in Phase 6 each facade is reimplemented with
  service-owned models against the SAME collections, then legacy-compat
  shrinks to zero.
- The transactional outbox is the only new collection. Events are additive:
  no user-facing flow awaits a consumer.

## Events
27 contracts in `packages/contracts` (zod-validated, versioned envelope).
Producers call `safeEnqueue` AFTER the domain write, wrapped so event
plumbing can never fail a request. Workers consume via `runWorker`
(claim → dispatch → markPublished/markFailed, at-least-once ⇒ handlers
idempotent). Swapping the in-process poller for SNS/SQS, Kafka or NATS
changes only `packages/event-bus` internals.

## Deployment shapes
- **Local:** `infra/docker-compose/local.yml` (Mongo, monolith, BFF, 5
  extracted services, 2 active workers).
- **Kubernetes:** manifests in `infra/k8s` (deployment+service per
  component, ingress → BFF only, HPA, PDB, default-deny NetworkPolicy with
  explicit BFF→service and service→Mongo allows). Helm umbrella chart in
  `infra/helm`.
- **Terraform skeletons** in `infra/terraform` (vpc, eks, ecr, s3,
  elasticache, opensearch, secrets, cloudwatch, iam, waf-alb) — module
  boundaries laid out, to be filled per target account.

## Security posture (unchanged from monolith, now centralized)
Helmet headers, strict CORS allowlist, CSRF double-submit cookie, global +
per-feature rate limits, per-plan quotas, HMAC-signed identity cookie,
timing-safe payment signature checks, secrets only via env, admin gating by
email allowlist + DB role. The BFF adds an outer token-bucket
(`BFF_RATE_LIMIT_RPM`) and strips hop-by-hop headers.

## Observability
JSON logs with `service`, `requestId` (propagated end-to-end via
X-Request-Id), latency per request; central error handler writes ErrorLog
docs (admin error feed reads them); /healthz //readyz per service plus the
legacy /api/health //api/ready shapes for existing dashboards;
`/gateway/routes` exposes the live routing table for debugging cutovers.
