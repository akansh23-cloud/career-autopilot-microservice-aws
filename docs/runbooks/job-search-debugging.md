# Runbook: job search returns few/no results

(Still monolith-owned; applies unchanged after jobs-service extraction.)

1. `/jobs/diagnostics` and `/jobs/sources` show per-connector status — most
   "no results" cases are missing connector keys (RAPIDAPI_KEY, ADZUNA_*,
   USAJOBS_*). Missing keys skip the source, never crash.
2. Verified-only filtering: `STRICT_JOB_VERIFICATION` + verify timeouts
   (`JOB_VERIFY_TIMEOUT`) can legitimately shrink results; loosen locally to
   distinguish "no jobs" from "verification too strict".
3. Budget/timeouts: `JOB_SEARCH_BUDGET`, `JOB_FETCH_TIMEOUT` clamp slow
   sources. Cache: `JOB_CACHE_TTL_MS` may serve stale-empty briefly after
   key fixes.
4. Quota: free-plan daily search quota returns a structured quota error —
   check `/api/payments/subscription-status` limits for the user.
