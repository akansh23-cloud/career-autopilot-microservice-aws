# Feature Inventory — what must keep working (and where it lives now)

Every feature below worked in the monolith and works identically through the
BFF today. "Owner (today)" is the process actually serving it; "Owner
(target)" is the service that will own it after its extraction phase.

| Feature | Key routes | Owner (today) | Owner (target) |
|---|---|---|---|
| Google sign-in + sessions + `ca_user` cookie | `/auth/google/*`, `/auth/me`, `/auth/logout` | **auth-service** (cut over) | auth-service |
| Dev login (gated) | `/auth/dev-login` | **auth-service** | auth-service |
| Connector OAuth (LinkedIn/Indeed) + status/config | `/auth/:provider/*`, `/auth/status`, `/auth/config` | **auth-service** | auth-service |
| Assisted apply stub | `/apply/:provider/submit` | **auth-service** | auth-service |
| Career profile card (LinkedIn URL, preferences) | `/profile/*` | **profile-service** (cut over) | profile-service |
| Cross-device user state (onboarding, tracker slice, XP) | `/api/user/state`, `/api/user/profile` | **profile-service** | profile-service |
| Support FAQs + grounded chat + tickets | `/support/*` | **support-service** (cut over) | support-service |
| Razorpay payments + webhook + subscription status | `/api/payments/*` | **billing-service** (cut over) | billing-service |
| Per-plan daily quotas | middleware on every service | service-kit (shared) | billing-service (policy) |
| Ops health/ready + error feed | `/api/health`, `/api/ready`, `/api/admin/errors` | **admin-ops-service** (cut over) | admin-ops-service |
| Admin user directory (visibility/notes/featured) | `/api/admin/users*` | **admin-ops-service** | admin-ops-service |
| DPDP export + account deletion (7-day grace) | `/api/account/export`, `DELETE /api/account` | **admin-ops-service** + cleanup-worker | admin-ops-service |
| Resume analysis (deterministic score, AI explains) | `/api/resume/*`, `/api/resume/ats-audit`, `/api/resume/jd-match` | **resume-service** (cut over) | resume-service |
| Resume tailoring + custom-template vision | `/api/resume/tailor`, `/api/templates/analyze-custom-template` | **resume-service** (cut over) | resume-service |
| Job search (verified-only), sources, diagnostics | `/jobs/*`, `/api/jobs` | **jobs-service** (cut over) | jobs-service |
| Dashboard summary (per-user, demo-flagged for dev) | `/dashboard/summary` | **tracker-service** (cut over) | tracker-service |
| Application package + funnel | `/api/applications/package`, `/dashboard/summary` | **tracker-service** (cut over) | tracker-service |
| Project Studio (generation, workspace, architecture, verification, XP) | `/api/projects/*` + projectBuilder/workspace/architecture routes | legacy/monolith | project-service |
| GitHub project sync + deployment-link verification | `/api/integrations/github/*` (raw-body webhook) | legacy/monolith | integrations-service |
| Marketplace + collaboration + talent directory | marketplace routes, `/api/network/candidates` | legacy/monolith | marketplace-service |
| Patent / Innovation Intelligence OS | patent + idea engine routes | legacy/monolith | patent-service |
| Collective Career Intelligence (search + bridges + memory) | `/api/intelligence/*` | **career-intelligence-service** (cut over) | career-intelligence-service |
| Inspiration Engine + problem/project intelligence | `/api/inspirations/*`, `/api/roadmaps/*`, `/api/problem-intelligence/*` | legacy/monolith | inspirations→TBD; problem-intelligence→patent-service |
| Contacts / referrals (compliant providers) | `/contacts/*` | **outreach-service** (cut over) | outreach-service |
| Opportunity Arena (hackathons/contests discovery) | `/opportunities/*` | **jobs-service** (cut over) | jobs-service |
| RAG subsystem (pluggable embeddings, Atlas vector search) | within `/api/intelligence/*` | **career-intelligence-service** (cut over) | career-intelligence-service |
| SPA serving (same-origin, deep-link fallback) | `/` + static assets | **apps/bff** (serves `apps/web/dist`) | apps/bff |
| Frontend (React/Vite, ~25 views, relative `/api` fetches) | n/a | **apps/web** | apps/web |

Cross-cutting invariants preserved everywhere:
- Same env var names (docs/migration/ENVIRONMENT_VARIABLES.md)
- Same MongoDB collections (docs/migration/MODEL_INVENTORY.md)
- Same session cookie (`career_autopilot.sid`) + CSRF double-submit + rate limits
- Same 401/403/503 shapes (`auth_required`, `forbidden`, persistenceStatus semantics)
- Raw-body HMAC webhooks receive byte-exact payloads through the BFF
- Deterministic engines own all scores; AI writes prose only
