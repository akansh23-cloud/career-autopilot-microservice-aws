# API_COMPATIBILITY_MATRIX

Statement of compatibility for every public route group. "Compatible" means:
same path, same method, same request contract, same response shape, same
status codes, same auth/CSRF/rate-limit behavior as the monolith. The full
per-route table (all 234 routes with source line numbers) is in
docs/migration/ROUTE_INVENTORY.md.

| Route group | Served by | Status | Compatibility evidence |
|---|---|---|---|
| `/auth/google/*, /auth/dev-login, /auth/me, /auth/logout` | auth-service | **migrated** | handlers verbatim (server.js 1413–1523); contract tests assert /auth/me never-500 shape |
| `/auth/:provider/* (linkedin/indeed), /auth/status, /auth/config` | auth-service | **migrated** | handlers verbatim (server.js 1525–1640); contract tests assert status/config shapes |
| `/apply/:provider/submit` | auth-service | **migrated** | verbatim 202/401 stub behind requireAuth (PROTECTED_PREFIXES parity) |
| `/profile/* (linkedin, preferences, career)` | profile-service | **migrated** | handlers verbatim (server.js 1644–1716); mounted behind requireAuth like PROTECTED_PREFIXES |
| `/api/user/state, /api/user/profile` | profile-service | **migrated** | verbatim incl. allowed-keys whitelist + persistenceStatus 200/500/503 semantics |
| `/support/faqs, /support/chat, /support/tickets, /support/tickets/my` | support-service | **migrated** | handlers + KB verbatim; same limiter + zod schemas; AI fallback unchanged |
| `/api/payments/create-order, /verify, /webhook, /subscription-status` | billing-service | **migrated** | handlers verbatim; raw-body webhook bytes proven intact through BFF by tests; timing-safe HMACs |
| `/api/health, /api/ready, /api/admin/errors, /api/account/export, DELETE /api/account` | admin-ops-service | **migrated** | opsRoutes.js moved whole-file verbatim |
| `/api/admin/users, /api/admin/users/:id{,/visibility,/admin-notes,/featured}` | admin-ops-service | **migrated** | verbatim incl. parseDirectoryQuery clamping + per-result status mapping |
| `/api/resume/*` (analyze, tailor, versions, save-analysis), `/api/resume/ats-audit`, `/api/resume/jd-match`, `/api/templates/analyze-custom-template` | resume-service | **migrated** (Sprint A) | handlers verbatim (server.js 1743–1955, 5059–5093 + resumeOsRoutes.js); deterministic score out of 100 unchanged; contract tests authored |
| `/jobs/*` (search, sources, verify, diagnostics), `/api/jobs`, `/opportunities/*` (providers, search, details, prep-plan, convert-to-resume) | jobs-service | **migrated** (Sprint A) | handlers verbatim (server.js 194–1132, 3575–3993); `/opportunities` confirmed from code as discovery/job-related, owned by jobs-service |
| `/dashboard/summary`, `/api/applications/package` | tracker-service | **migrated** (Sprint A) | handlers verbatim (server.js 3526–3565, 2708–2747); per-user funnel + deterministic application package |
| `/contacts/*` (find, referrals, providers, diagnostics) | outreach-service | **migrated** (Sprint A) | handlers verbatim (server.js 2972–3369); compliant provider lookups; stateless |
| `/api/intelligence/*` (sources, search, create-project, send-to-patent, resume-output, save-memory) | career-intelligence-service | **migrated** (Sprint A) | careerIntelligenceRoutes.js + 80-file deterministic engine closure vendored verbatim; feature-flagged `CAREER_INTELLIGENCE_ENABLED` |
| `/api/inspirations/*`, `/api/roadmaps/*` | monolith | proxied | inspirations/project-domain inline routes; NOT implemented by career-intelligence-service, so explicitly pinned to the monolith (no 404 on CI cutover) |
| `/api/projects/*, /api/project-builder, /api/project-intelligence, /api/workspace, /api/architecture, /api/creator` | monolith (→ project-service) | proxied/pending (Sprint B) | unmodified |
| `/api/marketplace/*, /api/network, /api/recruiter, /api/readiness, /api/skills` | monolith (→ marketplace-service) | proxied/pending (Sprint B) | unmodified |
| `/api/patent, /api/patents, /api/problem-intelligence` | monolith (→ patent-service) | proxied/pending (Sprint B) | unmodified |
| `/api/integrations/github/* (incl. raw-body webhook)` | monolith (→ integrations-service) | proxied/pending | unmodified; BFF preserves raw bytes on this path too |
| `/ai/*` | monolith | proxied | unmodified |
| `all remaining /api/admin/* (verification queue, ops)` | monolith | proxied | explicit longest-prefix split: only users/errors go to admin-ops-service |
| `/, /health, /health/db, static assets` | BFF (SPA) + monolith (health) | compatible | BFF serves dist with SPA fallback; /health proxied |

## Behavior-compatibility notes
- **401 shape** everywhere: `{error:'auth_required',message:'Please sign in to continue.'}`.
- **persistenceStatus** semantics (200 ok / 500 failed / 503 db-off) preserved on every write route.
- **Webhooks** (`/api/payments/webhook`, `/api/integrations/github/webhook`) get raw bytes end-to-end; the BFF never JSON-parses request bodies.
- **CSRF + rate limits + quotas**: identical middleware (shared packages), same env-tunable limits.
- **Cookies**: `career_autopilot.sid`, `ca_user`, `ca_oauth_<provider>`, `ca_csrf` — same names, same signing secret, same flags.
- **No frontend changes**: apps/web sources are byte-identical except vite.config root/outDir/proxy-target.
