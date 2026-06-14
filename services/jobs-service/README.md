# jobs-service

Owns real, verified-only **job search** (`/jobs/*`) and the **Opportunity
Arena** (`/opportunities/*`). Handler bodies and the provider/source engine
were moved verbatim from `legacy/monolith/server.js` (~lines 194–1132 and
3575–3993); paths, query params, response shapes and status codes are
unchanged.

**Status: EXTRACTED + CUT OVER** (set `JOBS_SERVICE_URL` on the BFF).

## Route ownership
- `GET /jobs/diagnostics`, `GET /jobs/sources`, `POST /jobs/verify`, `GET /jobs/search`
- `GET /opportunities/providers`, `GET /opportunities/search`,
  `GET /opportunities/details/:id`, `POST /opportunities/prep-plan`,
  `POST /opportunities/convert-to-resume`

`/opportunities` ownership decision (evidence-based): these routes discover
hackathons/contests/hiring-challenges from public APIs (Codeforces, Devpost,
optional SerpAPI) and turn them into prep plans / resume artifacts. There is no
recruiter/contact/referral logic, so they are **job-board / discovery** routes
and stay with jobs-service (matching the existing BFF mapping). Contact outreach
lives in outreach-service (`/contacts/*`).

## Auth
`/jobs` and `/opportunities` are `PROTECTED_PREFIXES` in the monolith; the same
`requireAuth` gate is applied per-prefix here. Session/CSRF/limiter pipeline is
identical (from `@career-autopilot/service-kit`). `/jobs/search` keeps the
`jobsLimiter`.

## Env vars (all optional; behavior degrades gracefully if unset)
`JOBS_SERVICE_PORT` (default 4004) · `JOB_FETCH_TIMEOUT` (6000) ·
`JOB_VERIFY_TIMEOUT` (5000) · `JOB_SEARCH_BUDGET` (8000) · `JOB_CACHE_TTL_MS`
(90000) · `STRICT_JOB_VERIFICATION` · `RAPIDAPI_KEY` (+ `X_RAPIDAPI_KEY` /
`RAPID_API_KEY` aliases) · `RAPIDAPI_HOST` (jsearch.p.rapidapi.com) ·
`JSEARCH_NUM_PAGES` · `JSEARCH_COUNTRY` · `JSEARCH_CACHE_TTL_MS` ·
`ADZUNA_APP_ID` / `ADZUNA_APP_KEY` / `ADZUNA_COUNTRY` · `SERPAPI_KEY` ·
`USAJOBS_API_KEY` / `USAJOBS_EMAIL` · `DEFAULT_JOB_LOCATION` ·
`OPP_FETCH_TIMEOUT` (9000). Plus the shared session env (`SESSION_SECRET`,
`MONGODB_URI`, cookie/CORS) used by the pipeline.

No external API is ever called from the frontend — all provider calls are
server-side here, with per-fetch timeouts and an overall search budget so one
slow/failed source can never hang or fail the request.

## Rollback
- Global: `FORCE_MONOLITH=1` on the BFF routes everything to the monolith.
- Per-service: unset `JOBS_SERVICE_URL` and `/jobs/*` + `/opportunities/*`
  fall back to the monolith (BFF default route). No code change.

## Local run / test
Run: `pnpm --filter @career-autopilot/jobs-service dev`
Test: `pnpm --filter @career-autopilot/jobs-service test`
