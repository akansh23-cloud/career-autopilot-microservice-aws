# tracker-service

Owns the application-tracker dashboard and the application-package generator:
`/dashboard/summary` and `/api/applications/package`. Handler bodies were moved
verbatim from `legacy/monolith/server.js` (~lines 3545–3565 and 2708–2747).
Paths, request/response shapes and status codes are unchanged.

**Status: EXTRACTED + CUT OVER** (set `TRACKER_SERVICE_URL` on the BFF).

## Route ownership
- `GET /dashboard/summary` — per-user funnel (saved/applied/interview/offer),
  weekly series, resume score/delta, outreach + recruiter-reply counts.
- `POST /api/applications/package` — deterministic application package
  (tailored resume + cover letter + recruiter email + LinkedIn message +
  referral + follow-up + interview talking points).

## Data compatibility (preserved exactly)
- All aggregation runs through `db.dashboardSummary` against the **same MongoDB
  collections** as the monolith, strictly **user-scoped** (a user only ever
  sees their own records). Collection names are unchanged.
- Saved/applied state stays compatible with jobs-service: both read the same
  collections; no request/response shape or collection-name change is
  introduced. Demo (dev-login) users get clearly-flagged sample data
  (`demo:true`); with the DB off the summary is honest zeros.
- The package generator is deterministic (vendored `applicationPackageEngine` +
  resume engines) and fabrication-checked; AI (if `ANTHROPIC_API_KEY` is set
  and `enrich:true`) only refines tone and never adds facts.

## Auth
`/dashboard` is a `PROTECTED_PREFIX` in the monolith and both handlers also
carry inline `requireAuth` — both reproduced here.

## Env vars
`TRACKER_SERVICE_PORT` (default 4005) · `ANTHROPIC_API_KEY` (optional, tone
polish only) · plus the shared session/DB env (`SESSION_SECRET`, `MONGODB_URI`,
cookie/CORS).

## Rollback
- Global: `FORCE_MONOLITH=1`.
- Per-service: unset `TRACKER_SERVICE_URL` → `/dashboard/*` +
  `/api/applications/*` fall back to the monolith. No code change.

## Local run / test
Run: `pnpm --filter @career-autopilot/tracker-service dev`
Test: `pnpm --filter @career-autopilot/tracker-service test`
