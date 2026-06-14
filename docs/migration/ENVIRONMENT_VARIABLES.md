# ENVIRONMENT_VARIABLES

**Rule of the migration: every monolith env var keeps its exact name and
meaning.** Services read the same vars through the same shared config/security
modules. The only NEW variables are the gateway-topology ones (section 2).

## 1. Existing variables (unchanged — used by monolith AND extracted services)

### Core
| Var | Used by | Notes |
|---|---|---|
| `MONGODB_URI` | all backends, workers | unset = local-first degraded mode |
| `SESSION_SECRET` | all backends | signs sessions, `ca_user`, `ca_oauth_*`, CSRF — MUST be identical across every service + monolith |
| `NODE_ENV`, `PORT`, `VERCEL` | all | unchanged semantics |
| `FRONTEND_ORIGIN`, `ALLOWED_ORIGINS` | all | CORS allowlist + OAuth returnTo default |
| `COOKIE_SECURE`, `COOKIE_SAMESITE`, `COOKIE_CROSS_SITE` | all | cookie flags (config.js) |
| `DISABLE_CSP` | monolith, BFF-static | helmet CSP toggle |
| `ADMIN_EMAILS` | auth, billing, admin-ops, monolith | admin allowlist |
| `ALLOW_DEV_LOGIN` | auth-service, monolith | 1/0/auto |

### Auth providers
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`,
`GOOGLE_SCOPE`, `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`,
`LINKEDIN_REDIRECT_URI`, `LINKEDIN_SCOPE`, `INDEED_CLIENT_ID`,
`INDEED_CLIENT_SECRET`, `INDEED_REDIRECT_URI`, `INDEED_SCOPE`,
`INDEED_AUTH_URL`, `INDEED_TOKEN_URL`, `INDEED_ME_URL`,
`OAUTH_TOKEN_ENCRYPTION_KEY` → **auth-service** (+ monolith). LinkedIn/Indeed
client IDs are also read (presence-only) by profile-service for the
`/profile/career` capability probe.

### Payments
`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` →
**billing-service** (+ monolith).

### AI
`ANTHROPIC_API_KEY` → support-service, monolith (resume/projects/patent AI),
later ai-orchestrator-service only.

### Job search / connectors (monolith → jobs/outreach/career-intel services later)
`RAPIDAPI_KEY`, `RAPID_API_KEY`, `X_RAPIDAPI_KEY`, `RAPIDAPI_HOST`,
`JSEARCH_COUNTRY`, `JSEARCH_NUM_PAGES`, `JSEARCH_CACHE_TTL_MS`,
`ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `ADZUNA_COUNTRY`, `USAJOBS_API_KEY`,
`USAJOBS_EMAIL`, `DEFAULT_JOB_LOCATION`, `JOB_CACHE_TTL_MS`,
`JOB_FETCH_TIMEOUT`, `JOB_VERIFY_TIMEOUT`, `JOB_SEARCH_BUDGET`,
`STRICT_JOB_VERIFICATION`, `OPP_DEFAULT_LOCATION`, `OPP_FETCH_TIMEOUT`,
`HUNTER_API_KEY`/`HUNTERIO_API_KEY`/`HUNTER_KEY`, `APOLLO_API_KEY`,
`SNOV_API_KEY`/`SNOV_CLIENT_ID`+`SNOV_CLIENT_SECRET`,
`PDL_API_KEY`/`PEOPLE_DATA_LABS_API_KEY`/`PEOPLEDATALABS_API_KEY`,
`ROCKETREACH_API_KEY`, `SERPAPI_KEY`, `PRODUCTHUNT_TOKEN`/`PRODUCT_HUNT_TOKEN`,
`LIVE_PRIOR_ART_DISABLED`, `LIVE_PRIOR_ART_TEST_OVERRIDE`, `UPLOAD_DIR`.

### GitHub integration (monolith → integrations-service later)
`GITHUB_APP_ID`, `GITHUB_APP_NAME`, `GITHUB_APP_CLIENT_ID`,
`GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_PRIVATE_KEY`,
`GITHUB_APP_WEBHOOK_SECRET`, `GITHUB_APP_INSTALLATION_CALLBACK_URL`,
`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_OAUTH_CALLBACK_URL`,
`GITHUB_OAUTH_SCOPES`, `GITHUB_TOKEN`.

### Rate limits / quotas (all backends via shared security/quota modules)
`RATE_GLOBAL_PER_MIN`, `RATE_AI_PER_HOUR`, `RATE_JOBS_PER_HOUR`,
`RATE_CONTACTS_PER_HOUR`, `RATE_GENERATION_PER_HOUR`, `RATE_GITHUB_PER_HOUR`,
`RATE_TICKETS_PER_HOUR`, `QUOTA_DISABLED`, `QUOTA_ENFORCE`.

## 2. NEW variables (gateway topology + workers)

| Var | Component | Default | Purpose |
|---|---|---|---|
| `MONOLITH_URL` | BFF | `http://localhost:3000` | default upstream for everything not extracted |
| `AUTH_SERVICE_URL` | BFF | unset | cutover switch for /auth + /apply (unset = monolith) |
| `PROFILE_SERVICE_URL` | BFF | unset | /profile + /api/user |
| `SUPPORT_SERVICE_URL` | BFF | unset | /support |
| `BILLING_SERVICE_URL` | BFF | unset | /api/payments |
| `ADMIN_OPS_SERVICE_URL` | BFF | unset | /api/health, /api/ready, /api/admin/users*, /api/admin/errors, /api/account* |
| `RESUME_SERVICE_URL`, `JOBS_SERVICE_URL`, `TRACKER_SERVICE_URL`, `PROJECT_SERVICE_URL`, `MARKETPLACE_SERVICE_URL`, `PATENT_SERVICE_URL`, `CAREER_INTELLIGENCE_SERVICE_URL`, `OUTREACH_SERVICE_URL`, `INTEGRATIONS_SERVICE_URL`, `NOTIFICATION_SERVICE_URL`, `AI_ORCHESTRATOR_SERVICE_URL` | BFF | unset | future cutovers (routes marked `pending`) |
| `FORCE_MONOLITH` | BFF | unset | `1` = global instant rollback |
| `BFF_PORT` | BFF | `8080` | listen port |
| `BFF_RATE_LIMIT_RPM` | BFF | `600` | outer token bucket per IP |
| `WEB_DIST_DIR` | BFF | `../web/dist` | SPA static dir |
| `AUTH_SERVICE_PORT` (4001), `PROFILE_SERVICE_PORT` (4002), `RESUME_SERVICE_PORT` (4003), `JOBS_SERVICE_PORT` (4004), `TRACKER_SERVICE_PORT` (4005), `PROJECT_SERVICE_PORT` (4006), `MARKETPLACE_SERVICE_PORT` (4007), `PATENT_SERVICE_PORT` (4008), `CAREER_INTELLIGENCE_SERVICE_PORT` (4009), `OUTREACH_SERVICE_PORT` (4010), `INTEGRATIONS_SERVICE_PORT` (4011), `BILLING_SERVICE_PORT` (4012), `SUPPORT_SERVICE_PORT` (4013), `ADMIN_OPS_SERVICE_PORT` (4014), `NOTIFICATION_SERVICE_PORT` (4015), `AI_ORCHESTRATOR_SERVICE_PORT` (4016) | each service | shown | listen ports |
| `NOTIFY_WEBHOOK_URL` | notification-worker | unset | optional generic/Slack webhook |
| `CLEANUP_SWEEP_INTERVAL_MS` | cleanup-worker | 900000 | purge sweep interval |
| `CLEANUP_SWEEP_LIMIT` | cleanup-worker | 25 | purge batch size |
| `VITE_PROXY_TARGET` | apps/web dev | `http://localhost:8080` | dev-server API proxy target |
| `SMOKE_BASE_URL` | scripts/smoke | `http://localhost:8080` | smoke target |

## 3. Minimum sets
- **Bare local dev:** *(nothing)* — dev login auto-enables, DB-off degraded mode.
- **Local full-fidelity:** `MONGODB_URI`, `SESSION_SECRET`.
- **Production:** `MONGODB_URI`, `SESSION_SECRET`, `GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI`, `ADMIN_EMAILS`, `RAZORPAY_*`, `ANTHROPIC_API_KEY`, `MONOLITH_URL` + the five `*_SERVICE_URL`s, plus whichever connector keys the deployment uses. `SESSION_SECRET` identical on every process.
