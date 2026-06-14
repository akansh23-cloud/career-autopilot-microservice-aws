# Runbook: an extracted service is failing

1. Confirm blast radius: only that service's route group (see
   docs/migration/API_COMPATIBILITY_MATRIX.md). Everything else is unaffected.
2. **Instant rollback:** unset that service's `*_SERVICE_URL` on the BFF and
   restart the BFF (seconds). Routes flow back to the monolith, which still
   contains the identical handlers. Global fallback: `FORCE_MONOLITH=1`.
3. Diagnose: `curl <svc>/healthz` (process up?) and `/readyz` (Mongo
   reachable?). Logs are JSON with `service` + `requestId`; correlate with the
   BFF log line for the same `X-Request-Id`.
4. Common causes: missing `SESSION_SECRET` parity (401s where session auth
   expected — `ca_user` keeps basic login working), Mongo down (503s in
   prod), env var missing for that domain (e.g. RAZORPAY_* on billing).
5. Re-cutover after fix: set the URL again; run `pnpm smoke`.
